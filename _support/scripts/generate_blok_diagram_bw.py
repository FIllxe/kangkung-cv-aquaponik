# -*- coding: utf-8 -*-
"""
Generator Blok Diagram Sistem (Gambar 3.1) - Hitam Putih Murni & Sangat Jelas Dibaca.
Layout 3-baris (maks 2 kolom per baris) pada kanvas 7.4 x 6.6 inci (400 DPI),
sehingga saat dipasang selebar 5.50 inci di halaman A4 margin 4/3 cm,
teks tampil besar (~9-10 pt ekuivalen), lega, kontras hitam-putih murni, dan bebas tumpang tindih.
"""

import matplotlib.pyplot as plt
import matplotlib.patches as patches


def make_bw_diagram(out_paths):
    fig, ax = plt.subplots(figsize=(7.4, 6.6), dpi=400)
    fig.patch.set_facecolor("#FFFFFF")
    ax.set_facecolor("#FFFFFF")
    ax.set_xlim(0, 14.8)
    ax.set_ylim(0, 13.2)
    ax.axis("off")

    BLK = "#000000"
    WHT = "#FFFFFF"

    def draw_block(x, y, w, h, title, hdr_h=0.82, dashed=False):
        ls = "--" if dashed else "-"
        outer = patches.FancyBboxPatch(
            (x, y), w, h,
            boxstyle="round,pad=0,rounding_size=0.14",
            facecolor=WHT, edgecolor=BLK, linewidth=1.6, linestyle=ls, zorder=2
        )
        ax.add_patch(outer)
        ax.plot([x, x + w], [y + h - hdr_h, y + h - hdr_h],
                color=BLK, lw=1.1, ls=ls, zorder=3)
        ax.text(
            x + w / 2, y + h - hdr_h / 2, title,
            ha="center", va="center", fontsize=11.0, fontweight="bold",
            color=BLK, family="DejaVu Sans", zorder=4
        )

    # =========================================================================
    # BARIS 1 (ATAS): TAHAP 1 -> TAHAP 2   (y = 7.75 .. 12.85, h = 5.10)
    # =========================================================================
    Y1, H1 = 7.75, 5.10

    # TAHAP 1: AKUISISI CITRA (x = 0.25 .. 4.35, w = 4.10)
    draw_block(0.25, Y1, 4.10, H1, "1. AKUISISI CITRA")
    ax.text(
        0.52, Y1 + 3.85,
        "• Webcam USB 1080p\n"
        "• Sudut top-down\n"
        "• Area bak 2,0 × 1,1 m\n"
        "• Pajanan otomatis\n"
        "• Interval tiap 60 menit",
        ha="left", va="top", fontsize=10.2, color=BLK,
        linespacing=1.65, family="DejaVu Sans", zorder=4
    )

    # Panah 1 -> 2
    ax.annotate(
        "", xy=(5.65, Y1 + 2.35), xytext=(4.35, Y1 + 2.35),
        arrowprops=dict(arrowstyle="-|>,head_width=0.24,head_length=0.34", lw=1.6, color=BLK),
        zorder=5
    )
    ax.text(5.00, Y1 + 2.62, "Frame\nCitra", ha="center", va="bottom",
            fontsize=9.5, fontweight="bold", color=BLK, family="DejaVu Sans")

    # TAHAP 2: VISI KOMPUTER (x = 5.65 .. 14.55, w = 8.90)
    draw_block(5.65, Y1, 8.90, H1, "2. VISI KOMPUTER (RASPBERRY PI 4B)")

    # Sub-blok 2A
    ax.add_patch(patches.Rectangle(
        (5.90, Y1 + 2.40), 8.40, 1.55,
        facecolor=WHT, edgecolor=BLK, linewidth=1.0, zorder=3
    ))
    ax.text(
        10.10, Y1 + 3.18,
        "Deteksi Kontur Bak & Partisi Grid 4×6 (24 Zona)\n"
        "Canny + Quad Approx + Homografi + EMA (α = 0,2)",
        ha="center", va="center", fontsize=9.2, color=BLK,
        linespacing=1.45, family="DejaVu Sans", zorder=4
    )

    # Sub-blok 2B
    ax.add_patch(patches.Rectangle(
        (5.90, Y1 + 0.30), 8.40, 1.85,
        facecolor=WHT, edgecolor=BLK, linewidth=1.0, zorder=3
    ))
    ax.text(
        10.10, Y1 + 1.22,
        "Segmentasi HSV Adaptif (f = mean(V) / 128)\n"
        "• Tutupan Kanopi & 4 Status Kelayakan Panen\n"
        "• Deteksi Klorosis/Nekrosis & Skor PSI (0–100)",
        ha="center", va="center", fontsize=9.2, color=BLK,
        linespacing=1.45, family="DejaVu Sans", zorder=4
    )

    # =========================================================================
    # PANAH 2 -> 3 (Turun dari tengah Tahap 2: x = 10.10)
    # =========================================================================
    Y2, H2 = 4.60, 2.05
    ax.annotate(
        "", xy=(10.10, Y2 + H2), xytext=(10.10, Y1),
        arrowprops=dict(arrowstyle="-|>,head_width=0.24,head_length=0.34", lw=1.6, color=BLK),
        zorder=5
    )
    ax.text(
        10.35, (Y1 + Y2 + H2) / 2,
        "Payload JSON bed_readings v1.1\n(2–3 KB tiap 60 menit)",
        ha="left", va="center", fontsize=8.8, fontweight="bold",
        color=BLK, family="DejaVu Sans", linespacing=1.25,
        bbox=dict(facecolor=WHT, edgecolor="none", pad=1.5), zorder=6
    )

    # =========================================================================
    # BARIS 2 (TENGAH): TAHAP 3 BASIS DATA CLOUD (x = 1.40 .. 13.40, w = 12.00)
    # =========================================================================
    draw_block(1.40, Y2, 12.00, H2, "3. BASIS DATA CLOUD (FIREBASE FIRESTORE & STORAGE)")
    ax.text(
        7.40, Y2 + 0.62,
        "Menyimpan data tutupan kanopi 24 zona, status kelayakan panen, skor PSI,\n"
        "nilai PSI maks zona terburuk, serta arsip citra snapshot tiap siklus.",
        ha="center", va="center", fontsize=9.4, color=BLK,
        linespacing=1.45, family="DejaVu Sans", zorder=4
    )

    # =========================================================================
    # JALUR CABANG DARI TAHAP 3 -> TAHAP 4 (KIRI) & TAHAP 5 (KANAN)
    # =========================================================================
    BUS_Y = 3.90
    ax.plot([7.40, 7.40], [Y2, BUS_Y], color=BLK, lw=1.6, zorder=5)
    ax.plot([3.65, 11.15], [BUS_Y, BUS_Y], color=BLK, lw=1.6, zorder=5)

    Y3, H3 = 0.85, 2.40
    ax.annotate(
        "", xy=(3.65, Y3 + H3), xytext=(3.65, BUS_Y),
        arrowprops=dict(arrowstyle="-|>,head_width=0.24,head_length=0.34", lw=1.6, color=BLK),
        zorder=5
    )
    ax.annotate(
        "", xy=(11.15, Y3 + H3), xytext=(11.15, BUS_Y),
        arrowprops=dict(arrowstyle="-|>,head_width=0.24,head_length=0.34", lw=1.6, color=BLK),
        zorder=5
    )

    ax.text(
        7.40, BUS_Y + 0.12,
        "Sinkronisasi Real-Time",
        ha="center", va="bottom", fontsize=9.0, fontweight="bold",
        color=BLK, family="DejaVu Sans",
        bbox=dict(facecolor=WHT, edgecolor="none", pad=2.0), zorder=6
    )

    # =========================================================================
    # BARIS 3 (BAWAH): TAHAP 4 & TAHAP 5
    # =========================================================================
    # TAHAP 4: DASBOR WEB IoT (x = 0.25 .. 7.05, w = 6.80)
    draw_block(0.25, Y3, 6.80, H3, "4. DASBOR PEMANTAUAN WEB IoT", dashed=False)
    ax.text(
        0.52, Y3 + 1.32,
        "• Peta panas (heatmap) 4×6 & status panen\n"
        "• Grafik tren tutupan & pemantauan 24 jam\n"
        "• Metrik PSI agregat & PSI maks terburuk",
        ha="left", va="top", fontsize=9.1, color=BLK,
        linespacing=1.52, family="DejaVu Sans", zorder=4
    )

    # TAHAP 5: PENGENDALI AKTUATOR (MITRA - DASHED) (x = 7.75 .. 14.55, w = 6.80)
    draw_block(7.75, Y3, 6.80, H3, "5. PENGENDALI AKTUATOR (MITRA)", dashed=True)
    ax.text(
        8.02, Y3 + 1.32,
        "• Membaca PSI agregat, PSI maks, & zona sakit\n"
        "• Mengatur aksi pompa sirkulasi nutrisi otomatis\n"
        "• Lingkup sistem kendali mitra terintegrasi",
        ha="left", va="top", fontsize=9.1, color=BLK,
        linespacing=1.52, family="DejaVu Sans", zorder=4
    )

    # =========================================================================
    # LEGENDA BATAS KONTRIBUSI (PALING BAWAH)
    # =========================================================================
    ax.add_patch(patches.Rectangle((0.60, 0.16), 0.55, 0.30, facecolor=WHT, edgecolor=BLK, lw=1.5, ls="-"))
    ax.text(1.30, 0.31, "Lingkup Penelitian Ini (Visi Komputer & Dasbor)",
            ha="left", va="center", fontsize=9.3, color=BLK, family="DejaVu Sans")

    ax.add_patch(patches.Rectangle((8.05, 0.16), 0.55, 0.30, facecolor=WHT, edgecolor=BLK, lw=1.5, ls="--"))
    ax.text(8.75, 0.31, "Sistem Mitra Terintegrasi (Aktuator)",
            ha="left", va="center", fontsize=9.3, color=BLK, family="DejaVu Sans")

    plt.subplots_adjust(left=0.01, right=0.99, top=0.99, bottom=0.01)
    for p in out_paths:
        plt.savefig(p, dpi=400, facecolor="#FFFFFF", bbox_inches="tight", pad_inches=0.06)
        print("Saved:", p)
    plt.close(fig)


if __name__ == "__main__":
    make_bw_diagram([
        r"_support\images\blok_diagram_hd.png",
        r"_support\images\blok_diagram.png",
    ])
