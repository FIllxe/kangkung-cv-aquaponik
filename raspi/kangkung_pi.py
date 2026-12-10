#!/usr/bin/env python3
"""KANGKUNG PI LIVE — capture -> analisis -> payload -> Firebase.

Mode hemat panas: 1 siklus capture tiap `interval_menit`, idle di antaranya.
Output per siklus (folder outbox/):
  <doc_id>.jpg    snapshot beranotasi (grid + HUD) untuk dashboard
  <doc_id>.json   payload skema bed_readings v1.0 (+ fuzzy_input)
Uji sekali tanpa service:  python kangkung_pi.py --test
Sumber video file (uji tanpa kamera): isi "video_source" di config.json.
"""
import json
import sys
import time
from datetime import datetime
from pathlib import Path

import cv2
import numpy as np

BASE = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE / "modules"))

from adaptive_bed import (deteksi_sudut_bed, CornerSmoother, matriks_warp,
                          warp_bed, resize_frame, gambar_grid_dalam_box,
                          analisis_bed_lengkap)
from kangkung_cv import (get_status, get_kesehatan, BED_CONFIG,
                         normalisasi_kecerahan_adaptif)
from fuzzy_export import hitung_fuzzy
from sudut_tetap import muat_sudut_tetap, ke_piksel
from thermal_guard import dalam_batas
import camera_pi
import firebase_uplink
try:
    from growth_tracker import GrowthTracker
    _tracker = GrowthTracker(storage_dir=BASE / "growth_cycles", max_cycles=3, days_per_cycle=30)
except Exception as _e_tr:
    _tracker = None
    print(f"[INFO] GrowthTracker tidak aktif: {_e_tr}")



# ─── Util ────────────────────────────────────────────────────────────────────

def load_config():
    cfg = json.loads((BASE / "config.json").read_text(encoding="utf-8"))
    (BASE / cfg["outbox_dir"]).mkdir(parents=True, exist_ok=True)
    return cfg


def iso_ts(dt):
    return dt.isoformat(timespec="seconds") + "+07:00"


def doc_id(device_id, dt):
    return f"{device_id}_{dt.strftime('%Y%m%dT%H%M%S')}"


CSI_SOURCE = ("csi", "picamera2", "libcamera")


def ambil_frame(cfg):
    """Baca 1 frame dari kamera/video (dengan warmup). None bila gagal.

    Prioritas:
    1. Jika camera_live aktif di port 8787 (stream live web), ambil frame snapshot
       langsung via HTTP agar tidak berebut device /dev/video0 dengan camera_live.
    2. Jika camera_live tidak aktif, buka kamera CSI atau cv2.VideoCapture seperti biasa.
    """
    src = cfg["video_source"]
    if isinstance(src, int) or str(src).strip() in ("0", "/dev/video0"):
        try:
            import urllib.request
            tok_file = Path.home() / ".config/kangkung-camera.token"
            tok = tok_file.read_text(encoding="utf-8").strip() if tok_file.exists() else ""
            # /snapshot_once.jpg mengambil 1 frame on-demand aman-thread (lalu kamera otomatis OFF lagi bila standby)
            url = f"http://127.0.0.1:8787/snapshot_once.jpg?token={tok}"
            with urllib.request.urlopen(url, timeout=8.0) as resp:
                arr = np.asarray(bytearray(resp.read()), dtype=np.uint8)
                fr_live = cv2.imdecode(arr, cv2.IMREAD_COLOR)
                if fr_live is not None:
                    fr_live = resize_frame(fr_live)
                    mw = cfg.get("max_width", 960)
                    if fr_live.shape[1] > mw:
                        s = mw / fr_live.shape[1]
                        fr_live = cv2.resize(fr_live, (mw, int(fr_live.shape[0] * s)))
                    return fr_live
        except Exception:
            pass

    if isinstance(src, str) and src.lower() in CSI_SOURCE:
        try:
            frame = camera_pi.ambil_frame_csi(cfg)
        except Exception as e:
            print(f"[WARN] kamera CSI gagal: {e}")
            return None
    else:
        cap = cv2.VideoCapture(src)
        if not cap.isOpened():
            return None
        try:
            if isinstance(src, int):
                cap.set(cv2.CAP_PROP_FOURCC, cv2.VideoWriter_fourcc(*"MJPG"))
                cap.set(cv2.CAP_PROP_FRAME_WIDTH, int(cfg.get("usb_width", 1920)))
                cap.set(cv2.CAP_PROP_FRAME_HEIGHT, int(cfg.get("usb_height", 1080)))
            for _ in range(cfg.get("kamera_warmup", 5)):
                cap.read()
            ok, frame = cap.read()
            if not ok:
                return None
        finally:
            cap.release()

    frame = camera_pi.putar_frame(frame, cfg.get("camera_rotate", 0))
    frame = resize_frame(frame)
    mw = cfg.get("max_width", 960)
    if frame.shape[1] > mw:
        s = mw / frame.shape[1]
        frame = cv2.resize(frame, (mw, int(frame.shape[0] * s)))
    return frame


def _ambil_bed_pts_live(frame_shape):
    """Ambil sudut bed ternormalisasi dari camera_live (port 8787) jika deteksi 1 frame miss."""
    try:
        import urllib.request
        tok_file = Path.home() / ".config/kangkung-camera.token"
        tok = tok_file.read_text(encoding="utf-8").strip() if tok_file.exists() else ""
        url = f"http://127.0.0.1:8787/vision.json?token={tok}"
        with urllib.request.urlopen(url, timeout=1.5) as resp:
            vis = json.loads(resp.read().decode("utf-8"))
        raw_pts = vis.get("bed_pts")
        if vis.get("bed_detected") and isinstance(raw_pts, list) and len(raw_pts) == 4:
            H, W = frame_shape[:2]
            return np.float32([[float(p[0]) * W, float(p[1]) * H] for p in raw_pts])
    except Exception:
        pass
    return None


def analisis(frame, smoother):
    """Normalisasi kecerahan adaptif -> sudut bed -> warp -> mask warna -> hasil per zona + global.

    Sumber sudut bed (berurutan):
      1. "tetap"    : hasil kalibrasi di config.json (kalibrasi_sudut.py) — kamera Pi permanen
      2. "otomatis" : deteksi Canny/HSV + EMA
      3. "live"     : sudut dari camera_live (vision.json) bila deteksi 1 frame gagal
      4. "penuh"    : seluruh frame (cadangan terakhir)
    """
    frame, _ = normalisasi_kecerahan_adaptif(frame)
    norm = muat_sudut_tetap(BASE / "config.json")
    if norm is not None:
        pts, sumber = ke_piksel(norm, frame.shape), "tetap"
    else:
        pts, sumber = deteksi_sudut_bed(frame), "otomatis"
    if pts is None:
        live_pts = _ambil_bed_pts_live(frame.shape)
        if live_pts is not None:
            pts, sumber = live_pts, "live"
        else:
            print("[INFO] Kontur bed belum terdeteksi, fallback menggunakan area frame penuh.")
            H, W = frame.shape[:2]
            pts = np.float32([[0, 0], [W - 1, 0], [W - 1, H - 1], [0, H - 1]])
            sumber = "penuh"
    elif sumber == "otomatis":
        pts = smoother.update(pts)
    warped = warp_bed(frame, matriks_warp(pts))
    hasil = analisis_bed_lengkap(warped, adaptif=True)
    hasil["frame_norm"] = frame
    hasil["pts"] = pts
    hasil["sumber_sudut"] = sumber
    return hasil


def gambar_snapshot(warped, zona, frame_norm=None, pts=None, psi=None):
    """Snapshot beranotasi gaya img_5159 (grid 4x6 + border kuning di frame asli) + HUD."""
    cov = float(np.mean([v["coverage"] for v in zona.values()]))
    kun = float(np.mean([v["pct_kuning"] for v in zona.values()]))
    cok = float(np.mean([v["pct_coklat"] for v in zona.values()]))

    if frame_norm is not None and pts is not None:
        zona_list = [dict(z, zona=zid) for zid, z in zona.items()]
        disp = gambar_grid_dalam_box(frame_norm.copy(), pts, zona_list)
        siap_cnt = sum(1 for z in zona_list if z.get("status") == "siap_panen")
        H_d, W_d = disp.shape[:2]
        ov = disp.copy()
        cv2.rectangle(ov, (0, 0), (W_d, 34), (15, 18, 22), -1)
        cv2.rectangle(ov, (0, H_d - 30), (W_d, H_d), (15, 18, 22), -1)
        disp = cv2.addWeighted(ov, 0.58, disp, 0.42, 0)
        psi_str = f"{psi:.1f}%" if psi is not None else "-"
        cv2.putText(
            disp,
            f"HSV Adaptif | Panen:{siap_cnt}/24 | {datetime.now().strftime('%Y-%m-%d %H:%M')}",
            (12, 23), cv2.FONT_HERSHEY_SIMPLEX, 0.52, (230, 235, 240), 1, cv2.LINE_AA,
        )
        cv2.putText(
            disp,
            f"Cov:{cov:.1f}%  Kun:{kun:.1f}%  Cok:{cok:.1f}%  PSI:{psi_str}",
            (12, H_d - 9), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (100, 255, 150), 1, cv2.LINE_AA,
        )
        return disp

    # Fallback kanvas warp jika frame_norm/pts tidak tersedia
    disp = warped.copy()
    rows, cols = BED_CONFIG["grid_rows"], BED_CONFIG["grid_cols"]
    H, W = disp.shape[:2]
    ch, cw = H // rows, W // cols
    overlay = disp.copy()
    for r in range(rows):
        for c in range(cols):
            y1, y2 = r * ch, (r + 1) * ch if r < rows - 1 else H
            x1, x2 = c * cw, (c + 1) * cw if c < cols - 1 else W
            z = zona[f"R{r+1}C{c+1}"]
            warna = {"belum_siap": (51, 152, 255),
                     "hampir_siap": (18, 156, 243),
                     "siap_panen": (113, 204, 46),
                     "harus_panen": (60, 76, 231)}[z["status"]]
            cv2.rectangle(overlay, (x1, y1), (x2, y2), warna, -1)
            cv2.rectangle(disp, (x1, y1), (x2, y2), warna, 2)
            cv2.putText(disp, f"{z['coverage']:.0f}%", (x1 + 4, y1 + 18),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.45, (255, 255, 255), 1)
    disp = cv2.addWeighted(disp, 0.75, overlay, 0.25, 0)
    cv2.putText(disp, f"Cov:{cov:.0f}% Kun:{kun:.1f}% Cok:{cok:.1f}%",
                (12, 28), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (100, 255, 150), 2)
    cv2.putText(disp, datetime.now().strftime("%Y-%m-%d %H:%M"),
                (12, disp.shape[0] - 12),
                cv2.FONT_HERSHEY_SIMPLEX, 0.55, (200, 200, 200), 1)
    return disp


def buat_payload(cfg, hasil, suhu):
    dt = datetime.now()
    did = doc_id(cfg["device_id"], dt)
    # frame_id & captured_at_ms: kontrak minimum PSI. Waktu pengambilan dipakai
    # (bukan waktu publikasi) agar pembaca bisa menolak data usang.
    captured_ms = int(dt.timestamp() * 1000)
    fuzzy = hitung_fuzzy(hasil["piksel_zona"],
                         [z["kesehatan"] for z in hasil["zona"].values()],
                         captured_at_ms=captured_ms, frame_id=did)
    return {
        "device_id": cfg["device_id"],
        "timestamp": iso_ts(dt),
        "doc_id": did,
        "frame_id": did,
        "captured_at_ms": captured_ms,
        "mode": "PI-LIVE",
        "coverage_rata": hasil["coverage_rata"],
        "coverage_std": hasil["coverage_std"],
        "zona_siap_panen": hasil["zona_siap_panen"],
        "persen_siap": hasil["persen_siap"],
        "status_distribusi": hasil["status_distribusi"],
        "kesehatan": {
            "kuning_rata": hasil["kuning_rata"],
            "coklat_rata": hasil["coklat_rata"],
            "distribusi": hasil["kesehatan_distribusi"],
        },
        "fuzzy_input": fuzzy,
        "rekomendasi": "",
        "zona": hasil["zona"],
        "snapshot_url": None,
        "suhu_pi_c": round(suhu, 1) if suhu is not None else None,
        # Asal 4 sudut bed: tetap | otomatis | live | penuh (lihat analisis()).
        "sumber_sudut": hasil.get("sumber_sudut"),
    }, did


# ─── Siklus utama ────────────────────────────────────────────────────────────

def siklus(cfg, smoother):
    ok, suhu = dalam_batas(cfg["suhu_maks_c"])
    if not ok:
        print(f"[GUARD] Suhu {suhu:.1f}C > {cfg['suhu_maks_c']}C — "
              f"capture ditunda")
        return False

    frame = ambil_frame(cfg)
    if frame is None:
        print("[WARN] kamera/video tidak bisa dibaca")
        return False

    hasil = analisis(frame, smoother)
    if hasil is None:
        print("[WARN] bed tidak terdeteksi — coba siklus berikutnya")
        return False

    payload, did = buat_payload(cfg, hasil, suhu)
    outbox = BASE / cfg["outbox_dir"]
    outbox.mkdir(parents=True, exist_ok=True)
    snap_annotated = gambar_snapshot(
        hasil["canvas"],
        hasil["zona"],
        frame_norm=hasil.get("frame_norm"),
        pts=hasil.get("pts"),
        psi=payload["fuzzy_input"].get("psi"),
    )
    cv2.imwrite(str(outbox / f"{did}.jpg"), snap_annotated)
    (outbox / f"{did}.json").write_text(
        json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")

    # Simpan foto hasil proses ke web server lokal (galeri 1 jam + latest_snapshot)
    try:
        import base64
        import urllib.request
        ok_jpg, buf_jpg = cv2.imencode(".jpg", snap_annotated, [cv2.IMWRITE_JPEG_QUALITY, 85])
        if ok_jpg:
            body = json.dumps({
                "filename": f"{did}.jpg",
                "image_base64": base64.b64encode(buf_jpg.tobytes()).decode("ascii"),
                "meta": {
                    "timestamp": payload["timestamp"],
                    "zona_siap_panen": payload["zona_siap_panen"],
                    "psi": payload["fuzzy_input"].get("psi"),
                    "coverage": payload["coverage_rata"],
                    "source": "auto_1h",
                },
            }).encode("utf-8")
            req = urllib.request.Request(
                "http://127.0.0.1:8080/api/aquaponik/captures",
                data=body,
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=3):
                pass
    except Exception as _e_web:
        print(f"[WARN] Gagal simpan foto ke web: {_e_web}")

    # Rekam frame harian terbaik & kelola retensi siklus (FIFO maks 3 siklus)
    if _tracker is not None:
        try:
            _tracker.process_reading(did, snap_annotated, payload)
        except Exception as _e_proc:
            print(f"[WARN] Gagal update siklus pertumbuhan: {_e_proc}")

    print(f"[OK] {did}  sudut={hasil.get('sumber_sudut')}  cov={hasil['coverage_rata']}%  "
          f"kuning={payload['fuzzy_input']['kuning_pct']}%  "
          f"coklat={payload['fuzzy_input']['coklat_pct']}%  "
          f"suhu={payload['suhu_pi_c']}")
    return True


def dalam_jendela_aktif(cfg, now=None):
    """Cek apakah waktu lokal berada di jendela capture aktif (mis. [[7, 9], [15, 18]])."""
    windows = cfg.get("jendela_aktif_jam")
    if not windows:
        return True
    dt = now or datetime.now()
    now_min = dt.hour * 60 + dt.minute
    for w in windows:
        if isinstance(w, (list, tuple)) and len(w) == 2:
            start_min = int(w[0]) * 60
            end_min = int(w[1]) * 60 + 5  # toleransi +5 menit di batas akhir (mis. 09:00 / 18:00)
            if start_min <= now_min <= end_min:
                return True
    return False


def format_jendela_aktif(cfg):
    windows = cfg.get("jendela_aktif_jam")
    if not windows:
        return "24 jam"
    parts = [f"{int(w[0]):02d}:00-{int(w[1]):02d}:00" for w in windows if isinstance(w, (list, tuple)) and len(w) == 2]
    return " & ".join(parts) + " WIB" if parts else "24 jam"


def main():
    cfg = load_config()
    smoother = CornerSmoother(alpha=0.2)
    jadwal_str = format_jendela_aktif(cfg)
    print(f"[START] {cfg['device_id']}  interval={cfg['interval_menit']}m  "
          f"maks suhu={cfg['suhu_maks_c']}C  jadwal={jadwal_str}", flush=True)

    if "--test" in sys.argv:
        siklus(cfg, smoother)
        n = firebase_uplink.sync_outbox(cfg)
        print(f"[TEST] selesai. terkirim={n} (sisanya di outbox/)", flush=True)
        return

    idle_terakhir_log = 0.0
    while True:
        try:
            cfg = load_config()
            if dalam_jendela_aktif(cfg):
                siklus(cfg, smoother)
                n = firebase_uplink.sync_outbox(cfg)
                if n:
                    print(f"[UPLINK] {n} dokumen terkirim", flush=True)
                time.sleep(cfg["interval_menit"] * 60)
            else:
                now_m = time.monotonic()
                if now_m - idle_terakhir_log >= 1800:
                    print(f"[IDLE] {datetime.now().strftime('%H:%M')} WIB di luar jadwal aktif "
                          f"({format_jendela_aktif(cfg)}) — kamera standby hemat panas.", flush=True)
                    idle_terakhir_log = now_m
                # Tetap sinkronkan outbox lama jika ada, tanpa menyalakan kamera
                firebase_uplink.sync_outbox(cfg)
                time.sleep(300)  # cek ulang tiap 5 menit
        except KeyboardInterrupt:
            raise
        except Exception as e:
            print(f"[ERROR] {e} (lanjut siklus berikutnya)", flush=True)
            time.sleep(60)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\n[STOP] dihentikan user")