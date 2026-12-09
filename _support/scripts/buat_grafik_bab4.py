"""
Membuat seluruh grafik Bab 4 (Hasil dan Pembahasan) -> _support/images/bab4_*.png
Sumber data: files/output/*.csv|json (hasil skrip uji) dan data/uji_pi/burnin/*.csv.
Angka desimal pada sumbu dan label memakai koma (kaidah naskah Indonesia).

    python _support/scripts/buat_grafik_bab4.py
"""
import csv
import glob
import json
import sys
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import matplotlib.dates as mdates  # noqa: E402
import numpy as np  # noqa: E402
from matplotlib.ticker import FuncFormatter  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "files" / "output"
IMG = ROOT / "_support" / "images"
sys.path.insert(0, str(ROOT / "files"))

BIRU, ORANYE, AQUA, KUNING = "#257de0", "#f47230", "#00b894", "#f2a600"
ABU, TEKS = "#8a8a8a", "#191919"
plt.rcParams.update({
    "font.family": "Times New Roman", "font.size": 10,
    "axes.edgecolor": ABU, "axes.labelcolor": TEKS, "xtick.color": TEKS,
    "ytick.color": TEKS, "axes.spines.top": False, "axes.spines.right": False,
    "axes.grid": True, "grid.color": "#e3e3e3", "grid.linewidth": 0.6,
    "axes.axisbelow": True, "mathtext.fontset": "stix", "legend.frameon": False, "savefig.dpi": 300,
})


def koma(x, nd=2):
    return f"{x:.{nd}f}".replace(".", ",")


def fmt_koma(ax, sumbu="y", nd=None):
    def f(v, _):
        if nd is None:
            s = f"{v:g}"
        else:
            s = f"{v:.{nd}f}"
        return s.replace(".", ",")
    if "y" in sumbu:
        ax.yaxis.set_major_formatter(FuncFormatter(f))
    if "x" in sumbu:
        ax.xaxis.set_major_formatter(FuncFormatter(f))


def simpan(fig, nama):
    fig.tight_layout()
    fig.savefig(IMG / nama, bbox_inches="tight", facecolor="white")
    plt.close(fig)
    print("[OK]", nama)


def baca_csv(p):
    with open(p, encoding="utf-8") as f:
        return list(csv.DictReader(f))


# ── 1. Jitter per video ─────────────────────────────────────────────────────
def g_jitter_per_video():
    rows = [r for r in baca_csv(OUT / "uji_jitter_video_ponsel.csv")
            if r["sumber"] != "RATA-RATA"]
    nama = [r["sumber"].replace(".MOV", "").replace("IMG_", "") for r in rows]
    raw = np.array([float(r["jitter_f2f_raw"]) for r in rows])
    ema = np.array([float(r["jitter_f2f_ema"]) for r in rows])
    x = np.arange(len(rows))
    fig, ax = plt.subplots(figsize=(7.2, 3.3))
    w = 0.38
    ax.bar(x - w / 2 - 0.01, raw, w, color=ORANYE, label="Tanpa EMA (mentah)")
    ax.bar(x + w / 2 + 0.01, ema, w, color=BIRU, label="Dengan EMA α = 0,2")
    ax.axhline(5, color=TEKS, ls="--", lw=1)
    ax.text(-0.6, 5.4, "target < 5 px", ha="left", va="bottom", fontsize=9,
            bbox=dict(fc="white", ec="none", pad=1), zorder=5)
    ax.set_yscale("log")
    ax.set_yticks([1, 2, 5, 10, 20, 50, 100, 200])
    fmt_koma(ax)
    ax.set_xticks(x, nama, rotation=45, ha="right", fontsize=8.5)
    ax.set_xlabel("Video uji (IMG_xxxx)")
    ax.set_ylabel(r"$\it{Jitter}$ antar-$\it{frame}$ (px, skala log)")
    ax.legend(loc="upper right", ncol=2)
    simpan(fig, "bab4_jitter_per_video.png")


# ── 2. Runtun waktu pergeseran sudut satu video ─────────────────────────────
def g_jitter_runtun(video="IMG_5159.MOV"):
    from adaptive_bed import CornerSmoother, deteksi_sudut_bed
    from uji_jitter import iter_video
    cand = glob.glob(str(ROOT / "**" / video), recursive=True)
    if not cand:
        print("[SKIP] video tidak ditemukan:", video)
        return
    sm = CornerSmoother(alpha=0.2)
    raw, ema = [], []
    for fr in iter_video(cand[0], 2, 300):
        p = deteksi_sudut_bed(fr)
        if p is None:
            raw.append(None)
            ema.append(None if sm.pts is None else sm.pts.copy())
            continue
        p = np.asarray(p, np.float32)
        raw.append(p)
        ema.append(sm.update(p))

    def d(seq):
        out = [np.nan]
        for a, b in zip(seq[:-1], seq[1:]):
            out.append(np.nan if a is None or b is None
                       else float(np.linalg.norm(b - a, axis=1).mean()))
        return np.array(out)
    dr, de = d(raw), d(ema)
    t = np.arange(len(dr)) / 30.0
    fig, ax = plt.subplots(figsize=(7.2, 2.9))
    ax.plot(t, dr, color=ORANYE, lw=1.2, label="Tanpa EMA (mentah)")
    ax.plot(t, de, color=BIRU, lw=2, label="Dengan EMA α = 0,2")
    ax.axhline(5, color=TEKS, ls="--", lw=1)
    ax.text(0, 7, "5 px", ha="left", fontsize=9)
    ax.set_xlabel("Waktu video (s)")
    ax.set_ylabel("Pergeseran sudut (px)")
    fmt_koma(ax, "xy")
    ax.legend(loc="upper right", ncol=2)
    simpan(fig, "bab4_jitter_runtun.png")
    json.dump({"video": video, "f2f_raw": float(np.nanmean(dr)),
               "f2f_ema": float(np.nanmean(de))},
              open(OUT / "uji_jitter_runtun.json", "w"), indent=2)


# ── 3. Metrik segmentasi per citra ──────────────────────────────────────────
URUT = ["IMG_4209", "IMG_4207", "IMG_5388", "IMG_4329", "IMG_4643", "IMG_4792"]
CAHAYA = {"IMG_4209": "terang", "IMG_4207": "terang", "IMG_5388": "sedang",
          "IMG_4329": "sedang", "IMG_4643": "redup", "IMG_4792": "redup"}


def g_segmentasi_per_citra():
    rows = {r["Gambar"].replace(".jpg", ""): r
            for r in baca_csv(OUT / "evaluasi_segmentasi.csv")}
    met = [("Precision", r"Presisi ($\it{P}$)", BIRU), ("Recall", r"$\it{Recall}$ ($\it{R}$)", AQUA),
           ("F1", "Skor F1", ORANYE), ("IoU", "IoU", "#6a4ce2")]
    x = np.arange(len(URUT))
    w = 0.2
    fig, ax = plt.subplots(figsize=(7.2, 3.4))
    for i, (k, lab, c) in enumerate(met):
        v = [float(rows[s][k]) for s in URUT]
        ax.bar(x + (i - 1.5) * w, v, w - 0.02, color=c, label=lab)
    ax.axhline(0.85, color=TEKS, ls="--", lw=1)
    ax.axhline(0.80, color=TEKS, ls=":", lw=1)
    ax.text(5.62, 0.865, "F1 0,85", fontsize=8.5, ha="right")
    ax.text(5.62, 0.765, "IoU 0,80", fontsize=8.5, ha="right")
    ax.set_xticks(x, [f"{s}\n({CAHAYA[s]}, GT {koma(float(rows[s]['GT_Coverage(%)']), 1)}%)"
                      for s in URUT], fontsize=8.5)
    ax.set_ylim(0, 1.08)
    ax.set_ylabel("Nilai metrik")
    fmt_koma(ax, nd=1)
    ax.legend(loc="upper center", ncol=4, bbox_to_anchor=(0.5, 1.13))
    simpan(fig, "bab4_segmentasi_per_citra.png")


# ── 4. Tutupan kanopi GT vs sistem per zona ─────────────────────────────────
def g_tutupan_zona():
    rows = baca_csv(OUT / "uji_status_cc_gt_zona.csv")
    warna = {"terang": BIRU, "sedang": AQUA, "redup": ORANYE}
    fig, ax = plt.subplots(figsize=(5.2, 4.6))
    for b in (25, 55, 80):
        ax.axvline(b, color=ABU, lw=0.8, ls=":")
        ax.axhline(b, color=ABU, lw=0.8, ls=":")
    ax.plot([0, 100], [0, 100], color=TEKS, lw=1, ls="--", label=r"Garis ideal ($y = x$)")
    ax.grid(False)
    for grup in ("terang", "sedang", "redup"):
        g = [float(r["cc_gt"]) for r in rows if CAHAYA[r["citra"]] == grup]
        s = [float(r["cc_sistem"]) for r in rows if CAHAYA[r["citra"]] == grup]
        ax.scatter(g, s, s=22, color=warna[grup], edgecolor="white", lw=0.6,
                   label=f"Citra {grup}")
    for b, lab in ((12.5, "Belum\nsiap"), (40, "Hampir\nsiap"),
                   (67.5, "Siap\npanen"), (90, "Harus\npanen")):
        ax.text(b, 101, lab, ha="center", va="bottom", fontsize=8, color="#555")
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 100)
    ax.set_xlabel(r"CC acuan $\it{ground\ truth}$ per zona (%)")
    ax.set_ylabel("CC sistem per zona (%)")
    ax.legend(loc="lower right", fontsize=8.5)
    simpan(fig, "bab4_tutupan_zona_gt_vs_sistem.png")


# ── 5. Perbandingan metode per kelompok cahaya ──────────────────────────────
def g_perbandingan_metode():
    rows = baca_csv(OUT / "perbandingan_metode.csv")
    met = [("HSV", "HSV adaptif", BIRU), ("ExG", "ExG", ORANYE),
           ("Otsu-Hue", "Otsu-Hue", AQUA)]
    grup = ["terang", "sedang", "redup", "semua"]
    fig, axs = plt.subplots(1, 3, figsize=(7.4, 3.0),
                            gridspec_kw={"width_ratios": [1, 1, 0.7]})
    for ax, key, judul in ((axs[0], "f1", "(a) Skor F1"),
                           (axs[1], "iou", "(b) IoU")):
        x = np.arange(len(grup))
        for i, (m, lab, c) in enumerate(met):
            v = []
            for gname in grup:
                rr = [float(r[key]) for r in rows if r["metode"] == m and
                      (gname == "semua" or
                       CAHAYA[r["gambar"].replace(".jpg", "")] == gname)]
                v.append(np.mean(rr))
            ax.bar(x + (i - 1) * 0.27, v, 0.25, color=c, label=lab)
        ax.set_xticks(x, ["Terang", "Sedang", "Redup", "Semua"], fontsize=8.5)
        ax.set_ylim(0, 1)
        ax.set_title(judul, fontsize=10)
        fmt_koma(ax, nd=1)
    axs[0].axhline(0.85, color=TEKS, ls="--", lw=1)
    axs[1].axhline(0.80, color=TEKS, ls="--", lw=1)
    t = [np.mean([float(r["waktu_ms"]) for r in rows if r["metode"] == m])
         for m, _, _ in met]
    axs[2].bar(range(3), t, 0.6, color=[c for _, _, c in met])
    for i, v in enumerate(t):
        axs[2].text(i, v + 0.5, koma(v, 1), ha="center", fontsize=8.5)
    axs[2].set_xticks(range(3), ["HSV", "ExG", "Otsu"], fontsize=8.5)
    axs[2].set_title("(c) Waktu proses (ms)", fontsize=10)
    fmt_koma(axs[2])
    h, lab = axs[0].get_legend_handles_labels()
    fig.legend(h, lab, loc="upper center", ncol=3, bbox_to_anchor=(0.5, 1.07))
    simpan(fig, "bab4_perbandingan_metode.png")


# ── 6. Matriks konfusi status panen ─────────────────────────────────────────
def g_matriks_konfusi():
    d = json.load(open(OUT / "uji_status_cc_gt.json"))
    cm = np.array(d["matriks_konfusi_baris_gt_kolom_sistem"])
    lab = ["Belum\nsiap", "Hampir\nsiap", "Siap\npanen", "Harus\npanen"]
    fig, ax = plt.subplots(figsize=(4.6, 3.9))
    ax.grid(False)
    im = ax.imshow(cm, cmap="Blues", vmin=0, vmax=cm.max())
    for i in range(4):
        for j in range(4):
            ax.text(j, i, str(cm[i, j]), ha="center", va="center",
                    color="white" if cm[i, j] > cm.max() * 0.55 else TEKS,
                    fontsize=11, fontweight="bold" if i == j else "normal")
    ax.set_xticks(range(4), lab, fontsize=9)
    ax.set_yticks(range(4), lab, fontsize=9)
    ax.set_xlabel("Status sistem")
    ax.set_ylabel(r"Status acuan $\it{ground\ truth}$")
    for s in ax.spines.values():
        s.set_visible(False)
    cb = fig.colorbar(im, ax=ax, fraction=0.046, pad=0.04)
    cb.set_label("Jumlah zona")
    simpan(fig, "bab4_matriks_konfusi_status.png")


# ── 7. PSI GT vs sistem ─────────────────────────────────────────────────────
def g_psi():
    rows = baca_csv(OUT / "uji_psi_gt_zona.csv")
    g = np.array([float(r["psi_gt"]) for r in rows])
    s = np.array([float(r["psi_sistem"]) for r in rows])
    sehat = np.array([r["sehat_gt"] == "True" for r in rows])
    fig, axs = plt.subplots(1, 2, figsize=(7.4, 3.2))
    ax = axs[0]
    lim = max(g.max(), s.max()) * 1.05
    ax.plot([0, lim], [0, lim], color=TEKS, ls="--", lw=1, label=r"$y = x$")
    ax.scatter(g[sehat], s[sehat], s=18, color=BIRU, edgecolor="white", lw=0.5,
               label="Zona sehat (GT)")
    ax.scatter(g[~sehat], s[~sehat], s=18, color=ORANYE, edgecolor="white",
               lw=0.5, label="Zona bergejala (GT)")
    ax.set_xlabel(r"PSI acuan $\it{ground\ truth}$")
    ax.set_ylabel("PSI sistem")
    ax.set_title("(a) PSI per zona", fontsize=10)
    fmt_koma(ax, "xy")
    ax.legend(fontsize=8.5, loc="upper left")
    ax = axs[1]
    v = s[sehat]
    bins = [0, 0.1, 0.5, 1, 2, 5, 10, 20]
    hist, _ = np.histogram(np.clip(v, 0, 19.9), bins=bins)
    lab = ["0–0,1", "0,1–0,5", "0,5–1", "1–2", "2–5", "5–10", ">10"]
    warna = [BIRU] + [ORANYE] * (len(lab) - 1)
    ax.bar(range(len(lab)), hist, 0.7, color=warna)
    for i, h in enumerate(hist):
        ax.text(i, h + 0.8, str(h), ha="center", fontsize=8.5)
    ax.set_xticks(range(len(lab)), lab, rotation=30, fontsize=8.5)
    ax.set_xlabel("PSI sistem pada zona sehat")
    ax.set_ylabel("Jumlah zona")
    ax.set_title(f"(b) {len(v)} zona sehat menurut GT", fontsize=10)
    simpan(fig, "bab4_psi_gt_vs_sistem.png")


# ── 8. Burn-in pra-lapangan ─────────────────────────────────────────────────
def g_burnin():
    from datetime import datetime
    rows = []
    for p in sorted((ROOT / "data" / "uji_pi" / "burnin").glob("burnin_*.csv")):
        rows += baca_csv(p)
    t = [datetime.fromisoformat(r["waktu"]).replace(tzinfo=None) for r in rows]
    suhu = np.array([float(r["suhu_c"]) for r in rows])
    up = np.array([float(r["uptime_s"]) for r in rows])
    uv = np.array([int(r["throttled"], 16) & 0x1 for r in rows], bool)
    reboot = [t[i] for i in range(1, len(t)) if up[i] < up[i - 1]]
    fig, ax = plt.subplots(figsize=(7.4, 3.0))
    ax.plot(t, suhu, color=BIRU, lw=1.4, label="Suhu SoC")
    ax.scatter([t[i] for i in np.where(uv)[0]], suhu[uv], s=14, color=ORANYE,
               zorder=3, label=r"$\it{Under}$-$\it{voltage}$ aktif saat pencatatan")
    ax.axhline(70, color=TEKS, ls="--", lw=1)
    ax.text(t[0], 70.4, "batas 70 °C", fontsize=8.5)
    for i, r in enumerate(reboot):
        ax.axvline(r, color=ABU, lw=1, ls=":")
        ax.text(r, 72.8, "mulai ulang", fontsize=8, color="#555", ha="center",
                va="top", bbox=dict(fc="white", ec="none", pad=1))
    ax.set_ylim(50, 73.5)
    ax.set_ylabel("Suhu SoC (°C)")
    ax.xaxis.set_major_formatter(mdates.DateFormatter("%d/%m\n%H.%M"))
    fmt_koma(ax)
    ax.legend(loc="lower left", fontsize=8.5, ncol=2)
    simpan(fig, "bab4_burnin_suhu.png")
    # ringkasan segmen kontinu terpanjang
    seg, best, start = [], (0, 0), 0
    for i in range(1, len(rows) + 1):
        if i == len(rows) or up[i] < up[i - 1]:
            if i - start > best[1] - best[0]:
                best = (start, i)
            start = i
    a, b = best
    foto = [int(r["jumlah_foto"]) for r in rows[a:b]]
    ringkas = {
        "n_baris": len(rows), "mulai": rows[0]["waktu"], "akhir": rows[-1]["waktu"],
        "segmen_mulai": rows[a]["waktu"], "segmen_akhir": rows[b - 1]["waktu"],
        "segmen_jam": round((t[b - 1] - t[a]).total_seconds() / 3600, 2),
        "suhu_min": float(suhu.min()), "suhu_rata": round(float(suhu.mean()), 1),
        "suhu_maks": float(suhu.max()),
        "baris_uv_aktif": int(uv.sum()), "jumlah_reboot": len(reboot),
        "reboot": [str(r) for r in reboot],
        "svc_monitor_aktif_pct": round(100 * np.mean(
            [r["svc_monitor"] == "active" for r in rows]), 1),
        "foto_segmen_awal": foto[0], "foto_segmen_akhir": foto[-1],
    }
    json.dump(ringkas, open(OUT / "uji_burnin_pralapangan.json", "w"), indent=2)
    print(json.dumps(ringkas, indent=1))


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    IMG.mkdir(parents=True, exist_ok=True)
    g_jitter_per_video()
    g_jitter_runtun()
    g_segmentasi_per_citra()
    g_tutupan_zona()
    g_perbandingan_metode()
    g_matriks_konfusi()
    g_psi()
    g_burnin()
