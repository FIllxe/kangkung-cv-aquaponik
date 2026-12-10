#!/usr/bin/env python3
"""Kamera CSI On-Demand (Capture-First + Live Maks. 5 Menit).

Saat standby, kamera CSI (Picamera2) DIMATIKAN / dilepas penuh (CPU ~0%):
- /capture, /capture.jpg, /snapshot_once.jpg: nyalakan kamera sebentar -> ambil 1 frame -> proses AI -> tutup kamera lagi.
- /stream.mjpg, /raw_stream.mjpg: nyalakan kamera live maksimal `--live-max-seconds` (default 300 detik / 5 menit)
  dan otomatis mati kembali begitu 5 menit habis, tidak ada penonton, atau /stop dipanggil.
"""
import argparse
import hmac
import json
import secrets
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse
import cv2
from camera_pi import putar_frame

BASE = Path(__file__).resolve().parent
MODULES_DIR = BASE / "modules"
if MODULES_DIR.is_dir():
    sys.path.insert(0, str(MODULES_DIR))
sys.path.insert(0, str(BASE))

try:
    from adaptive_bed import (
        CornerSmoother,
        analisis_bed_lengkap,
        deteksi_sudut_bed,
        gambar_grid_dalam_box,
        matriks_warp,
        resize_frame,
        warp_bed,
    )
    from fuzzy_export import hitung_fuzzy
    from kangkung_cv import normalisasi_kecerahan_adaptif, parameter_adaptif
    from sudut_tetap import muat_sudut_tetap, ke_piksel
    _CV_READY = True
except Exception as _cv_err:
    _CV_READY = False
    print(f"[WARN] Modul CV live tidak aktif: {_cv_err}", flush=True)


def token_aman(path):
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        token = path.read_text(encoding="utf-8").strip()
        if token:
            return token
    token = secrets.token_urlsafe(18)
    path.write_text(token + "\n", encoding="utf-8")
    try:
        path.chmod(0o600)
    except OSError:
        pass
    return token


def tailscale_ip():
    try:
        result = subprocess.check_output(
            ["tailscale", "ip", "-4"], text=True, timeout=5)
        return result.strip().splitlines()[0]
    except (OSError, subprocess.SubprocessError, IndexError):
        return "127.0.0.1"


class Kamera:
    def __init__(self, width, height, fps, rotate=0, vision_enabled=True,
                 vision_interval=1.5, api_vision_url="http://127.0.0.1:8080/api/aquaponik/vision",
                 live_max_seconds=300, idle_grace_seconds=6.0, capture_warmup=0.8):
        self.width = int(width)
        self.height = int(height)
        self.period = 1 / max(0.2, min(fps, 10))
        self.rotate = int(rotate or 0) % 360
        self.vision_enabled = bool(vision_enabled and _CV_READY)
        self.vision_interval = max(0.8, float(vision_interval))
        self.api_vision_url = api_vision_url
        self.live_max_seconds = max(10, int(live_max_seconds))
        self.idle_grace_seconds = max(2.0, float(idle_grace_seconds))
        self.capture_warmup = max(0.2, float(capture_warmup))

        self.cv = threading.Condition()
        self.jpeg, self.vision_jpeg, self.clean_jpeg, self.updated, self.error = None, None, None, 0.0, None
        self._frame_lock = threading.Lock()
        self._vision_lock = threading.Lock()
        self._cam_op_lock = threading.Lock()
        self._state_lock = threading.Lock()

        self._smoother = CornerSmoother(alpha=0.25) if _CV_READY else None
        self._cached_pts = None
        self._miss_count = 0
        self._latest_bgr = None
        self._latest_seq = 0

        self.cam = None
        self._live_session_id = 0
        self._live_deadline = 0.0
        self._active_viewers = 0
        self._last_viewer_seen = 0.0
        self._stop_event = threading.Event()
        self._capture_thread = None
        self._vision_thread = None

        self.latest_vision = {
            "bed_detected": False,
            "hsv_info": {},
            "source": "standby_camera_off",
            "mode": "standby",
            "camera_active": False,
            "updated_at": "",
        }
        print(
            f"[CAMERA] Mode On-Demand aktif (Kamera OFF saat standby; Live maks. {self.live_max_seconds}s)",
            flush=True,
        )

    def _open_picamera(self, still=False):
        from picamera2 import Picamera2
        cam = Picamera2()
        cfg_fn = cam.create_still_configuration if still else cam.create_video_configuration
        cam.configure(cfg_fn(main={"size": (self.width, self.height), "format": "RGB888"}))
        cam.start()
        return cam

    @staticmethod
    def _close_picamera(cam):
        if cam is None:
            return
        try:
            cam.stop()
        except Exception:
            pass
        try:
            cam.close()
        except Exception:
            pass

    def _encode_raw_bgr(self, bgr):
        ok, data = cv2.imencode(".jpg", bgr, [cv2.IMWRITE_JPEG_QUALITY, 72])
        if ok:
            with self.cv:
                self.jpeg = data.tobytes()
                self.updated = time.monotonic()
                self.error = None
                self.cv.notify_all()
        return data.tobytes() if ok else None

    def is_live_active(self):
        with self._state_lock:
            return (
                self.cam is not None
                and not self._stop_event.is_set()
                and time.monotonic() < self._live_deadline
            )

    def live_remaining_seconds(self):
        with self._state_lock:
            if self.cam is None or self._stop_event.is_set():
                return 0
            rem = self._live_deadline - time.monotonic()
            return max(0, int(round(rem)))

    def acquire_stream_viewer(self):
        """Aktifkan sesi live (jika standby) dengan batas keras `live_max_seconds` (5 menit)."""
        with self._cam_op_lock:
            with self._state_lock:
                self._active_viewers += 1
                self._last_viewer_seen = time.monotonic()
                already_running = (
                    self.cam is not None
                    and not self._stop_event.is_set()
                    and time.monotonic() < self._live_deadline
                )
                if already_running:
                    return self._live_session_id, self._live_deadline

                # Mulai sesi live baru berbatas 5 menit
                if self.cam is not None:
                    self._close_picamera(self.cam)
                    self.cam = None

                self._live_session_id += 1
                sid = self._live_session_id
                self._stop_event.clear()
                self._live_deadline = time.monotonic() + self.live_max_seconds
                self.error = None

            try:
                cam = self._open_picamera(still=False)
            except Exception as exc:
                with self._state_lock:
                    self._active_viewers = max(0, self._active_viewers - 1)
                    self.error = str(exc)
                raise

            with self._state_lock:
                self.cam = cam
                self._capture_thread = threading.Thread(
                    target=self._loop, args=(sid,), name=f"camera-live-{sid}", daemon=True
                )
                self._capture_thread.start()
                if self.vision_enabled:
                    self._vision_thread = threading.Thread(
                        target=self._vision_loop, args=(sid,), name=f"vision-live-{sid}", daemon=True
                    )
                    self._vision_thread.start()
                print(
                    f"[CAMERA] Sesi Live #{sid} dimulai (batas otomatis {self.live_max_seconds} detik).",
                    flush=True,
                )
                return sid, self._live_deadline

    def release_stream_viewer(self, sid):
        with self._state_lock:
            self._active_viewers = max(0, self._active_viewers - 1)
            self._last_viewer_seen = time.monotonic()

    def stop_live_session(self, reason="manual_stop"):
        """Hentikan sesi live segera dan lepas kamera kembali ke mode standby."""
        with self._cam_op_lock:
            with self._state_lock:
                was_active = self.cam is not None
                self._live_session_id += 1
                self._stop_event.set()
                self._active_viewers = 0
                self._live_deadline = 0.0
                t_cap = self._capture_thread
                t_vis = self._vision_thread
                cam = self.cam
                self.cam = None
                self._capture_thread = None
                self._vision_thread = None

            for t in (t_cap, t_vis):
                if t is not None and t.is_alive() and t is not threading.current_thread():
                    t.join(timeout=2.0)

            self._close_picamera(cam)
            with self._frame_lock:
                if isinstance(self.latest_vision, dict):
                    self.latest_vision["camera_active"] = False
                    self.latest_vision["mode"] = "standby"
            if was_active:
                print(f"[CAMERA] Sesi Live dihentikan ({reason}) -> Kamera OFF (Standby).", flush=True)
            return was_active

    def _loop(self, sid):
        cam = self.cam
        try:
            while True:
                with self._state_lock:
                    if (
                        sid != self._live_session_id
                        or self._stop_event.is_set()
                        or self.cam is None
                    ):
                        break
                    now_m = time.monotonic()
                    if now_m >= self._live_deadline:
                        print(f"[CAMERA] Batas Live {self.live_max_seconds}s (5 menit) tercapai -> auto stop.", flush=True)
                        break
                    if (
                        self._active_viewers <= 0
                        and (now_m - self._last_viewer_seen) >= self.idle_grace_seconds
                    ):
                        print("[CAMERA] Tidak ada penonton aktif -> kamera otomatis standby.", flush=True)
                        break
                    cam = self.cam

                rgb = cam.capture_array()
                bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
                if self.rotate:
                    bgr = putar_frame(bgr, self.rotate)
                if self.vision_enabled:
                    with self._frame_lock:
                        self._latest_bgr = bgr.copy()
                        self._latest_seq += 1
                self._encode_raw_bgr(bgr)
                time.sleep(self.period)
        except Exception as exc:
            with self.cv:
                self.error = str(exc)
                self.cv.notify_all()
        finally:
            with self._state_lock:
                should_cleanup = (sid == self._live_session_id and self.cam is not None)
                if should_cleanup:
                    self._stop_event.set()
                    self._live_deadline = 0.0
                    self._active_viewers = 0
                    cam_to_close = self.cam
                    self.cam = None
                    self._capture_thread = None
                    self._vision_thread = None
                else:
                    cam_to_close = None
            if cam_to_close is not None:
                self._close_picamera(cam_to_close)
                with self._frame_lock:
                    if isinstance(self.latest_vision, dict):
                        self.latest_vision["camera_active"] = False
                        self.latest_vision["mode"] = "standby"
                print("[CAMERA] Kamera dilepas -> Mode Standby (CPU ~0%).", flush=True)

    def _post_vision(self, payload):
        try:
            body = json.dumps(payload, separators=(",", ":")).encode("utf-8")
            req = urllib.request.Request(
                self.api_vision_url,
                data=body,
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=0.9):
                pass
        except (urllib.error.URLError, TimeoutError, OSError):
            pass

    def _proses_frame(self, bgr, mode_label="live"):
        """Proses satu frame BGR dengan HSV Adaptif, deteksi grid 24-zona, dan PSI."""
        with self._vision_lock:
            fr = resize_frame(bgr)
            if fr.shape[1] > 960:
                scale = 960.0 / fr.shape[1]
                fr = cv2.resize(fr, (960, int(fr.shape[0] * scale)))

            fr, bright_info = normalisasi_kecerahan_adaptif(fr)

            pts = None
            # Kamera permanen: pakai sudut hasil kalibrasi (sama dengan kangkung_pi.py),
            # supaya grid di live stream identik dengan grid analisis per jam.
            norm = muat_sudut_tetap(BASE / "config.json")
            det = ke_piksel(norm, fr.shape) if norm is not None else deteksi_sudut_bed(fr)
            if norm is not None:
                pts = det
                self._cached_pts = pts
                self._miss_count = 0
            elif det is not None:
                pts = self._smoother.update(det) if self._smoother else det
                self._cached_pts = pts
                self._miss_count = 0
            else:
                if self._cached_pts is not None and self._miss_count < 8:
                    pts = self._cached_pts
                    self._miss_count += 1
                else:
                    pts = None
                    self._cached_pts = None

            now_str = time.strftime("%Y-%m-%d %H:%M:%S")
            cam_active = self.is_live_active()
            if pts is None:
                hsv_tmp = cv2.cvtColor(fr, cv2.COLOR_BGR2HSV)
                info = parameter_adaptif(hsv_tmp).get("info", {})
                payload = {
                    "bed_detected": False,
                    "hsv_info": info,
                    "source": "live_adaptive_hsv_standby",
                    "mode": mode_label,
                    "camera_active": cam_active,
                    "updated_at": now_str,
                }
                disp = fr
                ov = disp.copy()
                cv2.rectangle(ov, (0, 0), (disp.shape[1], 34), (15, 18, 22), -1)
                disp = cv2.addWeighted(ov, 0.55, disp, 0.45, 0)
                cv2.putText(
                    disp,
                    f"HSV Adaptif Standby | G:{bright_info['gamma']} V:{bright_info['v_before']:.0f}->{bright_info['v_after']:.0f} S>={info.get('s_lo')}",
                    (12, 23), cv2.FONT_HERSHEY_SIMPLEX, 0.52, (215, 225, 235), 1, cv2.LINE_AA,
                )
            else:
                warped = warp_bed(fr, matriks_warp(pts))
                hasil = analisis_bed_lengkap(warped, adaptif=True)
                captured_ms = int(time.time() * 1000)
                fid = f"live-{captured_ms}"
                fz = hitung_fuzzy(
                    hasil["piksel_zona"],
                    [z["kesehatan"] for z in hasil["zona"].values()],
                    captured_at_ms=captured_ms,
                    frame_id=fid,
                )
                psi_val = fz.get("psi")
                kun = float(fz.get("kuning_pct") or 0.0)
                cok = float(fz.get("coklat_pct") or 0.0)
                green = round(max(0.0, 100.0 - kun - cok), 2)
                info = hasil.get("info_adaptif", {})

                rekomen = "Kanopi sehat, kondisi optimal."
                if psi_val is not None and psi_val >= 35.0:
                    rekomen = f"Terdeteksi stres daun tinggi (PSI {psi_val:.1f}%), cek pH & nutrisi."
                elif kun >= 10.0 or cok >= 3.0:
                    rekomen = f"Waspada klorosis ({kun:.1f}%) / nekrosis ({cok:.1f}%)."

                suhu_pi = None
                try:
                    tp = Path("/sys/class/thermal/thermal_zone0/temp")
                    if tp.is_file():
                        suhu_pi = round(int(tp.read_text(encoding="utf-8").strip()) / 1000.0, 1)
                except Exception:
                    pass
                payload = {
                    "bed_detected": True,
                    "psi": round(float(psi_val), 2) if psi_val is not None else None,
                    "coverage": hasil["coverage_rata"],
                    "green_pct": green,
                    "yellow_pct": round(kun, 2),
                    "brown_pct": round(cok, 2),
                    "suhu_pi_c": suhu_pi,
                    "zona": hasil["zona"],
                    "fuzzy_input": fz,
                    "hsv_info": info,
                    "rekomendasi": rekomen,
                    "source": "live_adaptive_hsv",
                    "mode": mode_label,
                    "camera_active": cam_active,
                    "updated_at": now_str,
                }
                zona_list = [dict(z, zona=zid) for zid, z in hasil["zona"].items()]
                disp = gambar_grid_dalam_box(fr.copy(), pts, zona_list)
                siap_cnt = sum(1 for z in zona_list if z.get("status") == "siap_panen")
                H_d, W_d = disp.shape[:2]
                payload["bed_pts"] = [[round(float(pt[0]) / max(1, W_d), 4),
                                       round(float(pt[1]) / max(1, H_d), 4)] for pt in pts]
                ov = disp.copy()
                cv2.rectangle(ov, (0, 0), (W_d, 34), (15, 18, 22), -1)
                cv2.rectangle(ov, (0, H_d - 30), (W_d, H_d), (15, 18, 22), -1)
                disp = cv2.addWeighted(ov, 0.58, disp, 0.42, 0)
                psi_str = f"{psi_val:.1f}%" if psi_val is not None else "-"
                cv2.putText(
                    disp,
                    f"HSV Adaptif | Panen:{siap_cnt}/24 | G:{bright_info['gamma']} V:{bright_info['v_before']:.0f}->{bright_info['v_after']:.0f}",
                    (12, 23), cv2.FONT_HERSHEY_SIMPLEX, 0.52, (230, 235, 240), 1, cv2.LINE_AA,
                )
                cv2.putText(
                    disp,
                    f"Cov:{hasil['coverage_rata']:.1f}%  Kun:{kun:.1f}%  Cok:{cok:.1f}%  PSI:{psi_str}",
                    (12, H_d - 9), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (100, 255, 150), 1, cv2.LINE_AA,
                )

            ok_c, c_jpg = cv2.imencode(".jpg", fr, [cv2.IMWRITE_JPEG_QUALITY, 75])
            c_bytes = c_jpg.tobytes() if ok_c else None
            ok_v, v_jpg = cv2.imencode(".jpg", disp, [cv2.IMWRITE_JPEG_QUALITY, 75])
            v_bytes = v_jpg.tobytes() if ok_v else None
            with self._frame_lock:
                self.latest_vision = payload
                if c_bytes is not None:
                    self.clean_jpeg = c_bytes
                if v_bytes is not None:
                    self.vision_jpeg = v_bytes

            if self.api_vision_url:
                self._post_vision(payload)
            return payload, v_bytes

    def capture_once_raw(self):
        """Ambil 1 frame BGR secara on-demand; jika kamera sedang standby, buka lalu tutup seketika."""
        with self._cam_op_lock:
            if self.is_live_active():
                deadline = time.monotonic() + 1.5
                while time.monotonic() < deadline:
                    with self._frame_lock:
                        if self._latest_bgr is not None:
                            return self._latest_bgr.copy()
                    time.sleep(0.05)

            cam = None
            try:
                cam = self._open_picamera(still=True)
                time.sleep(self.capture_warmup)
                rgb = cam.capture_array()
                bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
                if self.rotate:
                    bgr = putar_frame(bgr, self.rotate)
                with self._frame_lock:
                    self._latest_bgr = bgr.copy()
                    self._latest_seq += 1
                self._encode_raw_bgr(bgr)
                return bgr
            finally:
                self._close_picamera(cam)

    def capture_and_process(self):
        """Capture 1 frame on-demand -> proses AI -> lepas kamera lagi bila tidak sedang live."""
        bgr = self.capture_once_raw()
        if bgr is None:
            return self.get_vision()
        if not self.vision_enabled:
            return dict(self.latest_vision), self._encode_raw_bgr(bgr)
        return self._proses_frame(bgr, mode_label=("live" if self.is_live_active() else "capture"))

    def _vision_loop(self, sid):
        last_seq = 0
        while True:
            time.sleep(self.vision_interval)
            with self._state_lock:
                if sid != self._live_session_id or self._stop_event.is_set() or self.cam is None:
                    break
            with self._frame_lock:
                if self._latest_bgr is None or self._latest_seq == last_seq:
                    continue
                bgr = self._latest_bgr.copy()
                last_seq = self._latest_seq
            try:
                self._proses_frame(bgr, mode_label="live")
            except Exception as exc:
                print(f"[WARN] Analisis vision live gagal: {exc}", flush=True)

    def get_cached_raw(self):
        with self.cv:
            return self.jpeg

    def get_vision(self):
        with self._frame_lock:
            vis = dict(self.latest_vision)
            vis["camera_active"] = self.is_live_active()
            vis["mode"] = "live" if vis["camera_active"] else "standby"
            vis["live_remaining_sec"] = self.live_remaining_seconds()
            return vis, self.vision_jpeg

    def get_clean_vision(self):
        with self._frame_lock:
            return self.clean_jpeg

    def health(self):
        live = self.is_live_active()
        with self.cv:
            return {
                "ok": self.error is None,
                "camera_active": live,
                "mode": "live" if live else "standby",
                "live_remaining_sec": self.live_remaining_seconds(),
                "live_max_seconds": self.live_max_seconds,
                "error": self.error,
                "frame_age_seconds": (round(time.monotonic() - self.updated, 2)
                                       if self.updated else None),
            }

    def close(self):
        self.stop_live_session(reason="server_shutdown")


def html(token):
    return f'''<!doctype html><html lang="id"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Kamera On-Demand ecofarm</title><style>
body{{margin:0;background:#101426;color:#eef1ff;font:16px system-ui;text-align:center}}
header{{padding:16px}}small{{color:#9aa4cf}}img{{display:block;width:min(100%,960px);height:auto;margin:auto;border:1px solid #39456d;border-radius:12px}}
p{{color:#9aa4cf}}a{{color:#7dd3fc}}</style>
<header><h1>Kamera ecofarm (Capture On-Demand &amp; Live Maks. 5 Menit)</h1><small>Kamera mati saat standby</small>
<img src="/capture.jpg?token={token}" alt="Snapshot kamera Raspberry Pi">
<p><a href="/capture.jpg?token={token}">Ambil Capture Baru</a> &middot; <a href="/stream.mjpg?token={token}">Mulai Live (Maks. 5 Menit)</a> &middot; <a href="/stop?token={token}">Matikan Live</a></p>'''.encode()


class Handler(BaseHTTPRequestHandler):
    def allowed(self):
        given = parse_qs(urlparse(self.path).query).get("token", [""])[0]
        return hmac.compare_digest(given, self.server.token)

    def send(self, body, kind, status=200):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        self.do_GET()

    def do_GET(self):
        path = urlparse(self.path).path
        if not self.allowed():
            return self.send(b"Unauthorized", "text/plain", 401)
        if path == "/":
            return self.send(html(self.server.token), "text/html; charset=utf-8")
        if path == "/health":
            data = json.dumps(self.server.camera.health()).encode()
            return self.send(data, "application/json")
        if path == "/vision":
            vis, _ = self.server.camera.get_vision()
            return self.send(json.dumps(vis).encode("utf-8"), "application/json")
        if path == "/stop":
            stopped = self.server.camera.stop_live_session(reason="http_stop")
            return self.send(
                json.dumps({"ok": True, "stopped": stopped, "mode": "standby", "camera_active": False}).encode("utf-8"),
                "application/json",
            )
        if path == "/capture":
            vis, _ = self.server.camera.capture_and_process()
            return self.send(json.dumps(vis).encode("utf-8"), "application/json")
        if path == "/capture.jpg":
            _, vjpg = self.server.camera.capture_and_process()
            if vjpg is None:
                return self.send(b"Capture gagal", "text/plain", 503)
            return self.send(vjpg, "image/jpeg")
        if path == "/snapshot_once.jpg":
            bgr = self.server.camera.capture_once_raw()
            raw = self.server.camera.get_cached_raw() if bgr is not None else None
            if raw is None:
                return self.send(b"Kamera gagal diambil", "text/plain", 503)
            return self.send(raw, "image/jpeg")
        if path == "/vision.jpg":
            # Jangan bangunkan kamera saat dashboard baru load; kirim cache jika ada atau 404
            _, vjpg = self.server.camera.get_vision()
            if vjpg is None:
                return self.send(b"Standby - belum ada capture di memori", "text/plain", 404)
            return self.send(vjpg, "image/jpeg")
        if path == "/clean_vision.jpg":
            cjpg = self.server.camera.get_clean_vision()
            if cjpg is None:
                return self.send(b"Standby - belum ada clean frame di memori", "text/plain", 404)
            return self.send(cjpg, "image/jpeg")
        if path == "/snapshot.jpg":
            raw = self.server.camera.get_cached_raw()
            if raw is None:
                return self.send(b"Standby - belum ada snapshot di memori", "text/plain", 404)
            return self.send(raw, "image/jpeg")
        if path == "/raw_stream.mjpg":
            return self.stream(vision=False)
        if path == "/stream.mjpg":
            return self.stream(vision=True)
        self.send(b"Not found", "text/plain", 404)

    def stream(self, vision=True):
        boundary = "kangkungframe"
        self.connection.settimeout(12)
        cam = self.server.camera
        try:
            sid, deadline = cam.acquire_stream_viewer()
        except Exception as exc:
            return self.send(f"Gagal membuka kamera: {exc}".encode("utf-8"), "text/plain", 503)

        self.send_response(200)
        self.send_header("Content-Type", f"multipart/x-mixed-replace; boundary={boundary}")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        try:
            while cam.is_live_active() and time.monotonic() < deadline:
                if vision:
                    _, frame = cam.get_vision()
                    if frame is None:
                        frame = cam.get_cached_raw()
                else:
                    frame = cam.get_cached_raw()
                if frame is not None:
                    header = (
                        f"--{boundary}\r\nContent-Type: image/jpeg\r\n"
                        f"Content-Length: {len(frame)}\r\n\r\n"
                    ).encode()
                    self.wfile.write(header + frame + b"\r\n")
                    self.wfile.flush()
                time.sleep(cam.period)
        except (BrokenPipeError, ConnectionResetError, TimeoutError, OSError):
            pass
        finally:
            cam.release_stream_viewer(sid)

    def log_message(self, fmt, *args):
        return


def main():
    cfg = json.loads((BASE / "config.json").read_text(encoding="utf-8"))
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", default="auto")
    ap.add_argument("--port", type=int, default=8787)
    ap.add_argument("--width", type=int, default=int(cfg.get("usb_width", 1920)))
    ap.add_argument("--height", type=int, default=int(cfg.get("usb_height", 1080)))
    ap.add_argument("--fps", type=float, default=2)
    ap.add_argument("--rotate", type=int, default=None,
                    help="Putar frame 0/90/180/270 derajat (default baca config.json)")
    ap.add_argument("--no-vision", action="store_true",
                    help="Matikan analisis HSV adaptif")
    ap.add_argument("--vision-interval", type=float, default=1.5,
                    help="Interval analisis HSV adaptif saat sesi live (detik)")
    ap.add_argument("--live-max-seconds", type=int, default=300,
                    help="Batas keras durasi sesi live sebelum kamera otomatis mati (detik)")
    ap.add_argument("--idle-grace-seconds", type=float, default=6.0,
                    help="Waktu tunggu setelah tidak ada penonton sebelum kamera mati")
    ap.add_argument("--api-vision-url", default="http://127.0.0.1:8080/api/aquaponik/vision",
                    help="Endpoint API vision server lokal")
    ap.add_argument("--token-file", type=Path,
                    default=Path.home() / ".config/kangkung-camera.token")
    args = ap.parse_args()
    host = "0.0.0.0" if args.host in ("auto", "0.0.0.0") else args.host
    rotate = int(args.rotate if args.rotate is not None else cfg.get("camera_rotate", 180)) % 360
    token = token_aman(args.token_file.expanduser())
    camera = Kamera(
        args.width,
        args.height,
        args.fps,
        rotate=rotate,
        vision_enabled=not args.no_vision,
        vision_interval=args.vision_interval,
        api_vision_url=args.api_vision_url,
        live_max_seconds=args.live_max_seconds,
        idle_grace_seconds=args.idle_grace_seconds,
    )
    server = ThreadingHTTPServer((host, args.port), Handler)
    server.camera, server.token = camera, token
    ts_ip = tailscale_ip()
    print(f"[CAMERA] On-Demand Server di port {args.port} ({args.width}x{args.height}, rotate={rotate} deg, live_max={args.live_max_seconds}s)")
    print(f"  - Tailscale VPN : http://{ts_ip}:{args.port}/?token={token}")
    print(f"  - Lokal LAN/WiFi: http://<IP_WIFI_RASPI>:{args.port}/?token={token}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        camera.close()
        server.server_close()


if __name__ == "__main__":
    main()
