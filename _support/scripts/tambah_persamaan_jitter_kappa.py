"""
Menambahkan Persamaan (2.10) jitter sudut dan (2.11a-c) Cohen's Kappa ke Subbab
2.2.5 proposal, agar metrik Bab 4 mengacu formulasi di Landasan Teori
(catatan dosbing no. 8 & 12). Juga menambahkan rujukan persamaan tsb di 3.5
dan kolom Acuan Tabel 3.3. Paragraf heading (bookmark) tidak disentuh.

    python _support/scripts/tambah_persamaan_jitter_kappa.py
"""
import sys
from pathlib import Path

from docx import Document

sys.path.insert(0, str(Path(__file__).resolve().parent))
from docx_naskah import Penulis  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
DOC = ROOT / "docs" / "PROPOSAL_PROTOTIPE_FELIX_ENRIQUE_2305110019.docx"


def main():
    d = Document(DOC)
    if any("(2.10)" in p.text for p in d.paragraphs):
        sys.exit("[SKIP] Persamaan 2.10 sudah ada.")
    ps = d.paragraphs
    idx = next(i for i, p in enumerate(ps)
               if p.text.startswith("Target kinerja pengujian algoritma"))
    w = Penulis(d, setelah=ps[idx - 1]._p)

    w.paragraf(
        "Stabilitas geometri hasil deteksi bed diukur dengan {i:jitter} sudut, "
        "yaitu rerata jarak Euclidean pergeseran keempat titik sudut bed antara "
        "dua {i:frame} berurutan sebagaimana Persamaan (2.10). Nilai {i:J} "
        "dihitung pada koordinat sudut mentah hasil deteksi ({i:z}{isub:t}) dan "
        "pada koordinat hasil perataan EMA ({i:x}{isub:t}) dari Persamaan (2.5), "
        "sehingga besar peredaman oleh EMA terukur secara langsung.")
    w.persamaan("J = [1 / (4(T − 1))] · Σ{sub:t=2..T} Σ{sub:k=1..4} "
                "‖p{sub:k,t} − p{sub:k,t−1}‖", "2.10")
    w.di_mana([
        ("{i:J}", "{i:jitter} sudut rata-rata (piksel)."),
        ("{i:T}", "jumlah {i:frame} yang dianalisis."),
        ("{i:p}{isub:k,t}", "koordinat titik sudut ke-{i:k} pada {i:frame} ke-{i:t} "
                          "(lebar {i:frame} 1280 piksel)."),
        ("‖·‖", "jarak Euclidean antara dua titik."),
    ])
    w.paragraf(
        "Kesesuaian klasifikasi empat status kelayakan panen antara sistem dan "
        "penilai acuan diukur dengan matriks konfusi berukuran 4 × 4 dan "
        "koefisien Cohen's Kappa [33]. Koefisien Kappa mengoreksi kesepakatan "
        "teramati terhadap kesepakatan yang terjadi secara kebetulan melalui "
        "Persamaan (2.11a) hingga Persamaan (2.11c).")
    w.persamaan("p{sub:o} = (1 / n) · Σ{sub:i} n{sub:ii}", "2.11a")
    w.persamaan("p{sub:e} = (1 / n²) · Σ{sub:i} (n{sub:i+} · n{sub:+i})", "2.11b")
    w.persamaan("κ = (p{sub:o} − p{sub:e}) / (1 − p{sub:e})", "2.11c")
    w.di_mana([
        ("{i:n}", "jumlah seluruh zona yang dinilai."),
        ("{i:n}{isub:ii}", "jumlah zona pada diagonal matriks konfusi (status "
                           "sistem sama dengan status acuan)."),
        ("{i:n}{isub:i+}", "jumlah baris ke-{i:i} (status acuan)."),
        ("{i:n}{isub:+i}", "jumlah kolom ke-{i:i} (status sistem)."),
        ("{i:p}{isub:o}", "kesepakatan teramati, setara akurasi klasifikasi."),
        ("{i:p}{isub:e}", "kesepakatan yang diharapkan terjadi secara kebetulan."),
        ("{i:κ}", "koefisien Cohen's Kappa ({i:κ} = 1 berarti sepakat sempurna; "
                  "{i:κ} ≤ 0 berarti tidak lebih baik dari kebetulan)."),
    ])

    # Rujukan di 3.5 (run tunggal, aman diganti)
    for p in d.paragraphs:
        if p.text.startswith("Metrik pengujian sistem terdiri atas"):
            r = p.runs[0]
            r.text = r.text.replace(
                "jitter sudut dalam piksel untuk stabilitas temporal",
                "jitter sudut dalam piksel (Persamaan 2.10) untuk stabilitas temporal")
            for r in p.runs:
                r.text = r.text.replace(
                    "koefisien Cohen's Kappa [33]",
                    "koefisien Cohen's Kappa [33] (Persamaan 2.11a–2.11c)")
    for t in d.tables:
        if t.rows[0].cells[0].text == "Skenario":
            for row in t.rows:
                r = row.cells[3].paragraphs[0].runs[0]
                if r.text == "Persamaan 2.5":
                    r.text = "Persamaan 2.5 & 2.10"
                elif r.text == "Subbab 2.2.4 & 3.5":
                    r.text = "Subbab 2.2.4 & Persamaan 2.11"
    d.save(DOC)
    print("[OK]", DOC.name)


if __name__ == "__main__":
    main()
