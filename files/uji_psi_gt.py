"""
=============================================================================
  UJI PSI v2.0 TERHADAP GROUND TRUTH (Bab 4 — pengujian indeks stres)
=============================================================================
  PSI acuan dihitung dari mask GT anotasi manual (buat_gt.py):
      T = <stem>_gt.png, Y = <stem>_kuning_gt.png, B = <stem>_coklat_gt.png
      G = T - Y - B
  PSI sistem dihitung dari adaptive_bed.mask_tanaman_warna() (jalur Pi):
      G = hijau, Y = kuning, B = coklat
  Keduanya memakai rumus resmi kangkung_cv.hitung_psi():
      PSI = 100 * (0,5*Y + B) / (G + Y + B)

  Keluaran per citra (bed utuh) dan per zona 4x6:
    MAE, bias (sistem - GT), korelasi Pearson r, serta uji zona SEHAT
    (zona yang menurut GT tanpa klorosis/nekrosis): PSI sistem harus 0-0,1.
  Zona dengan tanaman GT < 2% luas zona dilewati (PSI tidak terdefinisi).

  CARA PAKAI:
    python uji_psi_gt.py --images ../dataset_gt --gt ../gt
=============================================================================
"""
import argparse
import csv
import json
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from adaptive_bed import mask_tanaman_warna   # noqa: E402
from kangkung_cv import BED_CONFIG, get_kesehatan, hitung_psi  # noqa: E402

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

OUT_DIR = Path(__file__).resolve().parent / "output"
MIN_TANAMAN = 0.02          # zona dengan tanaman GT < 2% dilewati
BATAS_SEHAT = 0.1           # target PSI zona sehat (proposal: 0-0,1)


def _baca(p, shape):
    m = cv2.imread(str(p), cv2.IMREAD_GRAYSCALE)
    if m is None:
        return np.zeros(shape, bool)
    if m.shape != shape:
        m = cv2.resize(m, (shape[1], shape[0]), interpolation=cv2.INTER_NEAREST)
    return m > 127


def _gyb(g, y, b, sl):
    return int(g[sl].sum()), int(y[sl].sum()), int(b[sl].sum())


def zona_slices(shape):
    rows, cols = BED_CONFIG["grid_rows"], BED_CONFIG["grid_cols"]
    h, w = shape
    ch, cw = h // rows, w // cols
    for r in range(rows):
        for c in range(cols):
            y2 = (r + 1) * ch if r < rows - 1 else h
            x2 = (c + 1) * cw if c < cols - 1 else w
            yield f"R{r+1}C{c+1}", (slice(r * ch, y2), slice(c * cw, x2))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--images", default="../dataset_gt")
    ap.add_argument("--gt", default="../gt")
    args = ap.parse_args()

    zona_rows, bed_rows = [], []
    for img_p in sorted(Path(args.images).glob("*.jpg")):
        gt_t = Path(args.gt) / f"{img_p.stem}_gt.png"
        if not gt_t.exists():
            continue
        bgr = cv2.imread(str(img_p))
        shp = bgr.shape[:2]
        T = _baca(gt_t, shp)
        Yg = _baca(Path(args.gt) / f"{img_p.stem}_kuning_gt.png", shp) & T
        Bg = _baca(Path(args.gt) / f"{img_p.stem}_coklat_gt.png", shp) & T & ~Yg
        Gg = T & ~Yg & ~Bg

        m = mask_tanaman_warna(bgr)
        Ys = m["kuning"] > 0
        Bs = (m["coklat"] > 0) & ~Ys
        Gs = (m["hijau"] > 0) & ~Ys & ~Bs

        full = (slice(None), slice(None))
        pg, ps = hitung_psi(*_gyb(Gg, Yg, Bg, full)), hitung_psi(*_gyb(Gs, Ys, Bs, full))
        bed_rows.append({"citra": img_p.stem, "psi_gt": round(pg, 3),
                         "psi_sistem": round(ps, 3),
                         "selisih": round(ps - pg, 3)})

        for zid, sl in zona_slices(shp):
            luas = T[sl].size
            gyb_g = _gyb(Gg, Yg, Bg, sl)
            if sum(gyb_g) < MIN_TANAMAN * luas:
                continue
            gyb_s = _gyb(Gs, Ys, Bs, sl)
            psi_g = hitung_psi(*gyb_g)
            psi_s = hitung_psi(*gyb_s) if sum(gyb_s) else 0.0
            n_s = max(sum(gyb_s), 1)
            n_g = sum(gyb_g)
            st_s = get_kesehatan(100 * gyb_s[1] / n_s, 100 * gyb_s[2] / n_s)
            st_g = get_kesehatan(100 * gyb_g[1] / n_g, 100 * gyb_g[2] / n_g)
            zona_rows.append({
                "citra": img_p.stem, "zona": zid,
                "gt_kuning_px": gyb_g[1], "gt_coklat_px": gyb_g[2],
                "psi_gt": round(psi_g, 3), "psi_sistem": round(psi_s, 3),
                "selisih": round(psi_s - psi_g, 3),
                "sehat_gt": gyb_g[1] + gyb_g[2] == 0,
                "status_gt": st_g, "status_sistem": st_s,
            })

    if not zona_rows:
        sys.exit("[ERROR] Tidak ada pasangan citra-GT.")

    g = np.array([r["psi_gt"] for r in zona_rows])
    s = np.array([r["psi_sistem"] for r in zona_rows])
    sehat = [r for r in zona_rows if r["sehat_gt"]]
    sakit = [r for r in zona_rows if not r["sehat_gt"]]
    ps_sehat = np.array([r["psi_sistem"] for r in sehat]) if sehat else np.array([])
    ringkas = {
        "n_zona": len(zona_rows),
        "mae_zona": round(float(np.abs(s - g).mean()), 3),
        "bias_zona": round(float((s - g).mean()), 3),
        "pearson_r": (round(float(np.corrcoef(g, s)[0, 1]), 3)
                      if g.std() > 0 and s.std() > 0 else None),
        "n_zona_sehat_gt": len(sehat),
        "psi_sistem_sehat_rata": round(float(ps_sehat.mean()), 3) if sehat else None,
        "psi_sistem_sehat_maks": round(float(ps_sehat.max()), 3) if sehat else None,
        "sehat_lolos_0_1_pct": (round(100 * float((ps_sehat <= BATAS_SEHAT).mean()), 1)
                                if sehat else None),
        "alarm_palsu_zona_sehat": sum(r["status_sistem"] != "sehat" for r in sehat),
        "alarm_palsu_status": sum(r["status_gt"] == "sehat" and
                                  r["status_sistem"] != "sehat" for r in zona_rows),
        "status_kesehatan_cocok_pct": round(100 * float(np.mean(
            [r["status_gt"] == r["status_sistem"] for r in zona_rows])), 1),
        "status_gt_hitung": {k: sum(r["status_gt"] == k for r in zona_rows)
                             for k in ("sehat", "waspada", "sakit")},
        "status_sistem_hitung": {k: sum(r["status_sistem"] == k for r in zona_rows)
                                 for k in ("sehat", "waspada", "sakit")},
        "n_zona_bergejala_gt": len(sakit),
        "psi_gt_bergejala_rata": (round(float(np.mean([r["psi_gt"] for r in sakit])), 3)
                                  if sakit else None),
        "psi_sistem_bergejala_rata": (round(float(np.mean([r["psi_sistem"] for r in sakit])), 3)
                                      if sakit else None),
    }

    print("\nPSI BED UTUH (GT vs sistem)")
    for r in bed_rows:
        print(f"  {r['citra']:10s} GT {r['psi_gt']:7.3f}  sistem {r['psi_sistem']:7.3f}"
              f"  selisih {r['selisih']:+7.3f}")
    print("\nRINGKASAN PER ZONA")
    for k, v in ringkas.items():
        print(f"  {k:28s}: {v}")

    OUT_DIR.mkdir(exist_ok=True)
    with open(OUT_DIR / "uji_psi_gt_zona.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(zona_rows[0]))
        w.writeheader()
        w.writerows(zona_rows)
    with open(OUT_DIR / "uji_psi_gt.json", "w", encoding="utf-8") as f:
        json.dump({"bed": bed_rows, "ringkasan": ringkas,
                   "min_tanaman_zona": MIN_TANAMAN,
                   "batas_sehat": BATAS_SEHAT}, f, indent=2)
    print(f"\n[OK] {OUT_DIR / 'uji_psi_gt_zona.csv'}")


if __name__ == "__main__":
    main()
