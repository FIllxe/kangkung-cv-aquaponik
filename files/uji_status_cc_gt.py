"""
=============================================================================
  UJI KLASIFIKASI STATUS PANEN PER ZONA TERHADAP GROUND TRUTH PIKSEL (Bab 4)
=============================================================================
  CC acuan tiap zona dihitung dari mask GT anotasi manual (<stem>_gt.png),
  CC sistem dari mask_total pipeline (KangkungAnalyzer, jalur yang sama dengan
  evaluasi_segmentasi.py). Keduanya diklasifikasi dengan get_status() ke
  4 status panen (Persamaan 2.6a + ambang Subbab 2.2.4), lalu dihitung
  matriks konfusi, akurasi, dan Cohen's Kappa.

  Uji ini memisahkan galat klasifikasi yang berasal dari segmentasi; uji
  Kappa terhadap penilaian visual pengelola tetap dilakukan terpisah.

  CARA PAKAI:
    python uji_status_cc_gt.py --images ../dataset_gt --gt ../gt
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
from kangkung_cv import KangkungAnalyzer, get_status  # noqa: E402
from uji_psi_gt import zona_slices  # noqa: E402

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

OUT_DIR = Path(__file__).resolve().parent / "output"
KELAS = ["belum_siap", "hampir_siap", "siap_panen", "harus_panen"]


def cohen_kappa(cm):
    n = cm.sum()
    po = np.trace(cm) / n
    pe = float((cm.sum(0) * cm.sum(1)).sum()) / n ** 2
    return po, pe, (po - pe) / (1 - pe) if pe < 1 else 1.0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--images", default="../dataset_gt")
    ap.add_argument("--gt", default="../gt")
    args = ap.parse_args()

    rows = []
    for img_p in sorted(Path(args.images).glob("*.jpg")):
        gt_p = Path(args.gt) / f"{img_p.stem}_gt.png"
        if not gt_p.exists():
            continue
        an = KangkungAnalyzer(source=str(img_p))
        an.load_image()
        an.segment()
        pred = an.mask_total > 0
        gt = cv2.imread(str(gt_p), cv2.IMREAD_GRAYSCALE)
        if gt.shape != pred.shape:
            gt = cv2.resize(gt, (pred.shape[1], pred.shape[0]),
                            interpolation=cv2.INTER_NEAREST)
        gt = gt > 127
        for zid, sl in zona_slices(pred.shape):
            luas = gt[sl].size
            cc_g = 100 * gt[sl].sum() / luas
            cc_s = 100 * pred[sl].sum() / luas
            rows.append({"citra": img_p.stem, "zona": zid,
                         "cc_gt": round(float(cc_g), 2),
                         "cc_sistem": round(float(cc_s), 2),
                         "selisih": round(float(cc_s - cc_g), 2),
                         "status_gt": get_status(cc_g),
                         "status_sistem": get_status(cc_s)})

    if not rows:
        sys.exit("[ERROR] Tidak ada pasangan citra-GT.")

    idx = {k: i for i, k in enumerate(KELAS)}
    cm = np.zeros((4, 4), int)
    for r in rows:
        cm[idx[r["status_gt"]], idx[r["status_sistem"]]] += 1
    po, pe, kappa = cohen_kappa(cm)
    d = np.array([r["selisih"] for r in rows])
    ringkas = {
        "n_zona": len(rows),
        "akurasi_pct": round(100 * po, 1),
        "p_o": round(po, 4), "p_e": round(pe, 4), "kappa": round(kappa, 3),
        "mae_cc": round(float(np.abs(d).mean()), 2),
        "bias_cc": round(float(d.mean()), 2),
        "naik_status_pct": round(100 * float(np.mean(
            [idx[r["status_sistem"]] > idx[r["status_gt"]] for r in rows])), 1),
        "turun_status_pct": round(100 * float(np.mean(
            [idx[r["status_sistem"]] < idx[r["status_gt"]] for r in rows])), 1),
        "kelas": KELAS,
        "matriks_konfusi_baris_gt_kolom_sistem": cm.tolist(),
    }
    per_citra = {}
    for s in sorted({r["citra"] for r in rows}):
        rr = [r for r in rows if r["citra"] == s]
        per_citra[s] = round(100 * float(np.mean(
            [r["status_gt"] == r["status_sistem"] for r in rr])), 1)
    ringkas["akurasi_per_citra_pct"] = per_citra

    for k, v in ringkas.items():
        print(f"  {k:38s}: {v}")

    OUT_DIR.mkdir(exist_ok=True)
    with open(OUT_DIR / "uji_status_cc_gt_zona.csv", "w", newline="",
              encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)
    with open(OUT_DIR / "uji_status_cc_gt.json", "w", encoding="utf-8") as f:
        json.dump(ringkas, f, indent=2)
    print(f"[OK] {OUT_DIR / 'uji_status_cc_gt_zona.csv'}")


if __name__ == "__main__":
    main()
