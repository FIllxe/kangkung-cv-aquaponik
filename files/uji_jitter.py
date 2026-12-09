"""
=============================================================================
  UJI JITTER SUDUT BED (Bab 4 — stabilitas geometri, target < 5 px)
=============================================================================
  Mengukur seberapa "gemetar" 4 sudut bed hasil deteksi otomatis antar-frame,
  sebelum (RAW) dan sesudah filter EMA alpha = 0,2 (CornerSmoother).

  Metrik per sumber (koordinat frame lebar 1280 px, sama dengan pipeline):
    jitter_f2f   : rata-rata pergeseran sudut antar-frame berurutan
                   (mean ||p_t - p_{t-1}|| atas 4 sudut).
    jitter_hf    : RMS selisih sudut terhadap median bergerak terpusat
                   (jendela 15 frame) -> komponen getar frekuensi tinggi,
                   tidak terlalu terpengaruh gerak kamera yang lambat.
    p95_f2f      : persentil 95 pergeseran antar-frame (lonjakan).
    deteksi_ok   : persentase frame yang sudutnya terdeteksi.

  Catatan: video ponsel direkam genggam, sehingga jitter_f2f juga memuat
  gerak kamera sungguhan. Untuk kamera webcam terpasang statis (kondisi
  operasional), seluruh pergeseran adalah jitter murni -> gunakan --frames.

  CARA PAKAI:
    python uji_jitter.py --videos "../dataset1/**/*.MOV"
    python uji_jitter.py --frames ../data/webcam_burst      # folder JPG statis
=============================================================================
"""
import argparse
import csv
import glob
import json
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from adaptive_bed import (CornerSmoother, deteksi_sudut_bed,  # noqa: E402
                          resize_frame)

OUT_DIR = Path(__file__).resolve().parent / "output"
ALPHA = 0.2
WIN_HF = 15


def iter_video(path, step, maks):
    cap = cv2.VideoCapture(str(path))
    i = n = 0
    while n < maks:
        ok, fr = cap.read()
        if not ok:
            break
        i += 1
        if (i - 1) % step:
            continue
        n += 1
        yield resize_frame(fr)
    cap.release()


def iter_frames(folder, maks):
    files = sorted(Path(folder).glob("*.jpg"))[:maks]
    for f in files:
        fr = cv2.imread(str(f))
        if fr is not None:
            yield resize_frame(fr)


def _f2f(seq):
    """Pergeseran sudut antar-frame berurutan (mean 4 sudut) -> array."""
    d = []
    for a, b in zip(seq[:-1], seq[1:]):
        if a is None or b is None:
            continue
        d.append(float(np.linalg.norm(b - a, axis=1).mean()))
    return np.array(d)


def _hf(seq):
    """RMS selisih terhadap median bergerak terpusat (hanya frame valid)."""
    valid = np.array([s for s in seq if s is not None])
    if len(valid) < WIN_HF:
        return float("nan")
    h = WIN_HF // 2
    res = []
    for t in range(h, len(valid) - h):
        ref = np.median(valid[t - h:t + h + 1], axis=0)
        res.append(np.linalg.norm(valid[t] - ref, axis=1).mean())
    return float(np.sqrt(np.mean(np.square(res))))


def ukur(frames):
    sm = CornerSmoother(alpha=ALPHA)
    raw, ema, n = [], [], 0
    for fr in frames:
        n += 1
        p = deteksi_sudut_bed(fr)
        if p is None:
            raw.append(None)
            ema.append(None if sm.pts is None else sm.pts.copy())
            continue
        p = np.asarray(p, dtype=np.float32)
        raw.append(p)
        ema.append(sm.update(p))
    ok = sum(r is not None for r in raw)
    fr_raw, fr_ema = _f2f(raw), _f2f(ema)

    def st(a):
        return (float(a.mean()) if a.size else float("nan"),
                float(np.percentile(a, 95)) if a.size else float("nan"))
    m_raw, p_raw = st(fr_raw)
    m_ema, p_ema = st(fr_ema)
    return {
        "frame": n,
        "deteksi_ok_pct": round(100 * ok / max(n, 1), 1),
        "jitter_f2f_raw": round(m_raw, 2), "jitter_f2f_ema": round(m_ema, 2),
        "p95_f2f_raw": round(p_raw, 2), "p95_f2f_ema": round(p_ema, 2),
        "jitter_hf_raw": round(_hf(raw), 2), "jitter_hf_ema": round(_hf(ema), 2),
    }


def main():
    ap = argparse.ArgumentParser(description="Uji jitter sudut bed RAW vs EMA")
    ap.add_argument("--videos", help="glob video (mis. '../dataset1/**/*.MOV')")
    ap.add_argument("--frames", help="folder JPG berurutan (kamera statis)")
    ap.add_argument("--step", type=int, default=2,
                    help="ambil tiap N frame (60 fps -> 30 fps: 2)")
    ap.add_argument("--maks", type=int, default=300,
                    help="maks frame diproses per sumber")
    ap.add_argument("--tag", default="", help="akhiran nama file output")
    args = ap.parse_args()

    rows = []
    if args.videos:
        for v in sorted(glob.glob(args.videos, recursive=True)):
            r = ukur(iter_video(v, args.step, args.maks))
            r = {"sumber": Path(v).name, **r}
            rows.append(r)
            print(r)
    if args.frames:
        r = {"sumber": Path(args.frames).name,
             **ukur(iter_frames(args.frames, args.maks))}
        rows.append(r)
        print(r)
    if not rows:
        ap.error("beri --videos atau --frames")

    keys = [k for k in rows[0] if k not in ("sumber", "frame")]
    rata = {"sumber": "RATA-RATA", "frame": sum(r["frame"] for r in rows)}
    for k in keys:
        vals = [r[k] for r in rows if not np.isnan(r[k])]
        rata[k] = round(float(np.mean(vals)), 2) if vals else float("nan")
    rows.append(rata)
    print(rata)

    OUT_DIR.mkdir(exist_ok=True)
    tag = f"_{args.tag}" if args.tag else ""
    with open(OUT_DIR / f"uji_jitter{tag}.csv", "w", newline="",
              encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)
    with open(OUT_DIR / f"uji_jitter{tag}.json", "w", encoding="utf-8") as f:
        json.dump({"alpha": ALPHA, "step": args.step, "maks": args.maks,
                   "hasil": rows}, f, indent=2)
    print(f"[OK] {OUT_DIR / f'uji_jitter{tag}.csv'}")


if __name__ == "__main__":
    main()
