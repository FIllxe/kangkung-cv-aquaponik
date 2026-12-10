#!/usr/bin/env python3
"""Kalibrasi 4 sudut bed TETAP untuk kamera Pi yang dipasang permanen.

Hasil disimpan ke config.json -> "sudut_bed" dan langsung dipakai oleh
kangkung_pi.py (analisis per jam) dan camera_live.py (overlay live stream),
tanpa restart. Detail format: modules/sudut_tetap.py.

ALUR (Pi tanpa layar):
  1) Di Pi      : python kalibrasi_sudut.py ambil
                  -> kalibrasi_frame.jpg (frame mentah, sudah diputar camera_rotate)
  2) Salin ke laptop, lalu di laptop:
                  python raspi/kalibrasi_sudut.py klik --gambar kalibrasi_frame.jpg
                  -> klik 4 sudut LUAR bed (rim), tercetak perintah `set ...`
  3) Di Pi      : python kalibrasi_sudut.py set "x,y x,y x,y x,y"
                  -> tersimpan di config.json + kalibrasi_preview.jpg (grid 4x6)

Pi dengan layar/VNC: cukup `python kalibrasi_sudut.py klik --simpan`.

Lainnya:
  lihat     : gambar grid dari kalibrasi saat ini di frame baru (cek kamera bergeser)
  otomatis  : matikan sudut tetap, kembali ke deteksi otomatis (titik tetap disimpan)
  tetap     : aktifkan lagi titik yang tersimpan
"""
import argparse
import json
import sys
from pathlib import Path

import cv2
import numpy as np

BASE = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE / "modules"))

from adaptive_bed import (analisis_bed_lengkap, deteksi_sudut_bed,  # noqa: E402
                          gambar_grid_dalam_box, matriks_warp,
                          pilih_sudut_manual, warp_bed)
from sudut_tetap import (ke_norm, ke_piksel, simpan_sudut_tetap,  # noqa: E402
                         validasi_norm)

LEBAR_LAYAR = 1280          # jendela klik dikecilkan agar muat di layar laptop


def ambil_frame_pi():
    """Frame dengan pipeline yang SAMA dengan kangkung_pi (rotasi + resize)."""
    import kangkung_pi                     # impor lambat: hanya dibutuhkan di Pi
    cfg = kangkung_pi.load_config()
    frame = kangkung_pi.ambil_frame(cfg)
    if frame is None:
        sys.exit("[GAGAL] kamera tidak bisa dibaca (cek camera_live / video_source).")
    return frame


def baca_gambar(path):
    frame = cv2.imread(str(path))
    if frame is None:
        sys.exit(f"[GAGAL] tidak bisa membaca gambar: {path}")
    return frame


def render_preview(frame, norm, auto_pts=None):
    """Grid 4x6 beranotasi persis seperti snapshot Pi + garis deteksi otomatis (pembanding)."""
    pts = ke_piksel(norm, frame.shape)
    hasil = analisis_bed_lengkap(warp_bed(frame, matriks_warp(pts)), adaptif=True)
    zona_list = [dict(z, zona=zid) for zid, z in hasil["zona"].items()]
    disp = gambar_grid_dalam_box(frame.copy(), pts, zona_list)
    if auto_pts is not None:
        cv2.polylines(disp, [np.int32(auto_pts).reshape(-1, 1, 2)], True, (255, 0, 255), 2)
        cv2.putText(disp, "magenta = deteksi otomatis (pembanding)", (12, disp.shape[0] - 14),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 0, 255), 2, cv2.LINE_AA)
    return disp, hasil


def simpan_preview(frame, norm, out):
    try:
        auto = deteksi_sudut_bed(frame)
    except Exception:
        auto = None
    disp, hasil = render_preview(frame, norm, auto)
    cv2.imwrite(str(out), disp)
    print(f"[OK] preview grid -> {out}  (coverage rata-rata {hasil['coverage_rata']}%)")


def parse_titik(teks):
    try:
        norm = [[float(v) for v in p.split(",")] for p in teks.replace(";", " ").split()]
    except ValueError:
        norm = None
    arr = validasi_norm(norm) if norm else None
    if arr is None:
        sys.exit('[GAGAL] format titik: "x,y x,y x,y x,y" (0..1, 4 titik, luas >= 5% frame)')
    return [[round(float(a), 4), round(float(b), 4)] for a, b in arr]


def cetak_titik(norm):
    teks = " ".join(f"{x},{y}" for x, y in norm)
    print("\nTitik ternormalisasi (TL TR BR BL):")
    print(json.dumps(norm))
    print("\nJalankan di Raspberry Pi:")
    print(f'  python kalibrasi_sudut.py set "{teks}"\n')


def main():
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("perintah", choices=["ambil", "klik", "set", "lihat", "otomatis", "tetap"])
    ap.add_argument("titik", nargs="?", help='untuk `set`: "x,y x,y x,y x,y"')
    ap.add_argument("--gambar", type=Path, help="pakai file gambar, bukan kamera Pi")
    ap.add_argument("--config", type=Path, default=BASE / "config.json")
    ap.add_argument("--out", type=Path, default=Path("kalibrasi_frame.jpg"))
    ap.add_argument("--preview", type=Path, default=Path("kalibrasi_preview.jpg"))
    ap.add_argument("--simpan", action="store_true", help="`klik`: langsung tulis ke config")
    a = ap.parse_args()

    def frame_sumber():
        return baca_gambar(a.gambar) if a.gambar else ambil_frame_pi()

    def norm_tersimpan():
        sb = json.loads(a.config.read_text(encoding="utf-8")).get("sudut_bed") or {}
        return sb, validasi_norm(sb.get("titik_norm"))

    if a.perintah == "ambil":
        frame = ambil_frame_pi()
        cv2.imwrite(str(a.out), frame)
        print(f"[OK] frame {frame.shape[1]}x{frame.shape[0]} -> {a.out}")
        print("     Salin ke laptop lalu: python raspi/kalibrasi_sudut.py klik --gambar "
              f"{a.out.name}")

    elif a.perintah == "klik":
        frame = frame_sumber()
        s = min(1.0, LEBAR_LAYAR / frame.shape[1])
        tampil = cv2.resize(frame, (int(frame.shape[1] * s), int(frame.shape[0] * s))) \
            if s < 1.0 else frame
        print("Klik 4 sudut LUAR bed (tepi rim), urutan bebas. Z = undo, Q = batal.")
        pts = pilih_sudut_manual(tampil)
        if pts is None:
            sys.exit("[BATAL] tidak ada yang disimpan.")
        norm = ke_norm(pts, tampil.shape)
        cetak_titik(norm)
        simpan_preview(frame, norm, a.preview)
        if a.simpan:
            simpan_sudut_tetap(a.config, norm, frame.shape)
            print(f"[OK] tersimpan di {a.config} (mode tetap)")

    elif a.perintah == "set":
        if not a.titik:
            sys.exit('[GAGAL] contoh: python kalibrasi_sudut.py set "0.08,0.2 0.92,0.18 0.9,0.85 0.05,0.88"')
        norm = parse_titik(a.titik)
        frame = None
        try:
            frame = frame_sumber()
        except SystemExit as e:
            print(f"[INFO] preview dilewati: {e}")
        simpan_sudut_tetap(a.config, norm, frame.shape if frame is not None else None)
        print(f"[OK] tersimpan di {a.config} (mode tetap): {norm}")
        if frame is not None:
            simpan_preview(frame, norm, a.preview)

    elif a.perintah == "lihat":
        sb, norm = norm_tersimpan()
        if norm is None:
            sys.exit("[INFO] belum ada kalibrasi sudut tetap di config.json.")
        print(f"[INFO] mode={sb.get('mode')}  dikalibrasi={sb.get('dikalibrasi')}")
        simpan_preview(frame_sumber(), norm.tolist(), a.preview)
        print("     Bila grid tidak lagi pas dengan rim bed, kamera bergeser: kalibrasi ulang.")

    elif a.perintah in ("otomatis", "tetap"):
        sb, norm = norm_tersimpan()
        if a.perintah == "tetap" and norm is None:
            sys.exit("[GAGAL] belum ada titik tersimpan — jalankan `klik`/`set` dulu.")
        simpan_sudut_tetap(a.config, norm.tolist() if norm is not None else None,
                           mode=a.perintah)
        print(f"[OK] sudut_bed.mode = {a.perintah}")


if __name__ == "__main__":
    main()
