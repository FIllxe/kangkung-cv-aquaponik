"""Sudut bed tetap hasil kalibrasi (untuk kamera Pi yang dipasang permanen).

Kamera Pi tidak bergerak, jadi 4 sudut bed cukup ditentukan SEKALI lalu dipakai
di setiap capture. Ini menghindari dua kelemahan deteksi otomatis di lapangan:
  1. detektor mengunci tepi DALAM rim, sehingga daun yang menjuntai terpotong;
  2. terpal putih di dalam bed terbaca sebagai rim, sehingga quad terpotong miring.

Disimpan di raspi/config.json:
    "sudut_bed": {
      "mode": "tetap",                       # "tetap" | "otomatis"
      "titik_norm": [[x,y] x4],              # TL, TR, BR, BL; 0..1 relatif lebar/tinggi frame
      "ukuran_frame": [W, H],                # ukuran frame saat kalibrasi (info saja)
      "dikalibrasi": "2026-12-10T09:00:00"
    }
Koordinat ternormalisasi -> tetap benar walau resolusi/max_width berubah,
selama rotasi kamera (camera_rotate) dan posisi kamera tidak berubah.
"""
import json
from datetime import datetime
from pathlib import Path

import numpy as np

_cache = {"path": None, "mtime": None, "norm": None}


def _urutkan(pts):
    """[TL, TR, BR, BL] — sama dengan adaptive_bed.urutkan_sudut (tanpa impor cv2)."""
    pts = np.asarray(pts, dtype=np.float32)
    s = pts.sum(axis=1)
    d = np.diff(pts, axis=1).ravel()
    return np.float32([pts[np.argmin(s)], pts[np.argmin(d)],
                       pts[np.argmax(s)], pts[np.argmax(d)]])


def validasi_norm(norm):
    """4 titik, tiap koordinat 0..1 (toleransi kecil di luar frame), luas wajar."""
    arr = np.asarray(norm, dtype=np.float32)
    if arr.shape != (4, 2) or not np.all(np.isfinite(arr)):
        return None
    if arr.min() < -0.05 or arr.max() > 1.05:
        return None
    arr = _urutkan(arr)
    x, y = arr[:, 0], arr[:, 1]
    luas = 0.5 * abs(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1)))
    if luas < 0.05:          # < 5% frame: hampir pasti salah klik
        return None
    return arr


def muat_sudut_tetap(config_path):
    """Kembalikan titik ternormalisasi (4,2) bila mode 'tetap' & valid, else None.

    Di-cache per mtime file, jadi aman dipanggil tiap frame dan kalibrasi ulang
    langsung terpakai tanpa restart service.
    """
    p = Path(config_path)
    try:
        mtime = p.stat().st_mtime
    except OSError:
        return None
    if _cache["path"] == str(p) and _cache["mtime"] == mtime:
        return _cache["norm"]
    norm = None
    try:
        sb = json.loads(p.read_text(encoding="utf-8")).get("sudut_bed") or {}
        if str(sb.get("mode", "")).lower() == "tetap":
            norm = validasi_norm(sb.get("titik_norm"))
            if norm is None:
                print("[WARN] sudut_bed.mode=tetap tetapi titik_norm tidak valid — "
                      "kembali ke deteksi otomatis.", flush=True)
    except (ValueError, OSError) as e:
        print(f"[WARN] gagal membaca sudut_bed: {e}", flush=True)
    _cache.update(path=str(p), mtime=mtime, norm=norm)
    return norm


def ke_piksel(norm, frame_shape):
    """Titik ternormalisasi -> piksel untuk frame berukuran frame_shape (H, W, ...)."""
    H, W = frame_shape[:2]
    return np.float32([[x * (W - 1), y * (H - 1)] for x, y in norm])


def ke_norm(pts, frame_shape):
    """Titik piksel -> ternormalisasi (dibulatkan 4 desimal)."""
    H, W = frame_shape[:2]
    pts = _urutkan(pts)
    return [[round(float(x) / max(1, W - 1), 4), round(float(y) / max(1, H - 1), 4)]
            for x, y in pts]


def simpan_sudut_tetap(config_path, norm, frame_shape=None, mode="tetap"):
    """Tulis blok sudut_bed ke config.json (key lain dipertahankan)."""
    p = Path(config_path)
    cfg = json.loads(p.read_text(encoding="utf-8"))
    lama = cfg.get("sudut_bed") or {}
    titik = ([[round(float(a), 4), round(float(b), 4)] for a, b in norm]
             if norm is not None else None)
    blok = {"mode": mode,
            "titik_norm": titik,
            # Hanya ganti mode (titik sama) -> pertahankan tanggal & ukuran kalibrasi lama.
            "dikalibrasi": (lama.get("dikalibrasi") if titik == lama.get("titik_norm")
                            else None) or datetime.now().isoformat(timespec="seconds")}
    if frame_shape is not None:
        blok["ukuran_frame"] = [int(frame_shape[1]), int(frame_shape[0])]
    elif lama.get("ukuran_frame"):
        blok["ukuran_frame"] = lama["ukuran_frame"]
    cfg["sudut_bed"] = blok
    tmp = p.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(cfg, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    tmp.replace(p)            # atomik: service yang sedang membaca tidak dapat file setengah jadi
    return blok
