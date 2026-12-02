# -*- coding: utf-8 -*-
"""
Perapian akhir Bab 1-3 sebelum melanjutkan ke Bab 4:
1. Selaraskan batasan dataset (P89 Subbab 1.1, P150 Subbab 1.6 poin 7, P275 Subbab 3.4).
2. Ganti material boks kamera PETG -> ABS pada 1.5.3 (P141), 3.3.3 (P264), dan Tabel 3.1 (Table 4).
3. Selaraskan batas aktuasi mitra pada Subbab 3.3.1 (P255 vs P258).
4. Rapikan typo & ketepatan rumus di 3.3 (P250), 3.3.1 (P255), 3.3.3 (P264), 3.3.4 (P268),
   serta rapikan penomoran Lampiran 1-4 (TOC P68-P69, P255, P264, P326, P335) sambil menjaga bookmark/hyperlink.
5. Lengkapi Daftar Istilah dan Singkatan (Table 1) dengan CC/FGCC, LAI, dan HST.
"""

import docx
from docx.shared import Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn

FILES = [
    r"docs\PROPOSAL_PROTOTIPE_FELIX_ENRIQUE_2305110019.docx",
    r"docs\Draft.docx",
]


def set_body_format(p, text, indent_pt=21.6):
    p.text = text
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p.paragraph_format.first_line_indent = Pt(indent_pt)
    p.paragraph_format.left_indent = Pt(0)
    p.paragraph_format.right_indent = Pt(0)
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(0)
    p.paragraph_format.line_spacing = 1.5
    for r in p.runs:
        r.font.name = "Times New Roman"
        r.font.size = Pt(12)


def replace_wt_preserve_xml(p, old_sub, new_sub):
    """Replace text across <w:t> elements without touching bookmarks or hyperlinks."""
    replaced = False
    for t in p._p.xpath(".//w:t"):
        if t.text and old_sub in t.text:
            t.text = t.text.replace(old_sub, new_sub)
            replaced = True
    return replaced


def format_cell(cell, text, bold=False, font_size=11, align=WD_ALIGN_PARAGRAPH.LEFT):
    cell.text = text
    p = cell.paragraphs[0]
    p.alignment = align
    p.paragraph_format.first_line_indent = Pt(0)
    p.paragraph_format.space_before = Pt(2)
    p.paragraph_format.space_after = Pt(2)
    p.paragraph_format.line_spacing = 1.15
    for r in p.runs:
        r.font.name = "Times New Roman"
        r.font.size = Pt(font_size)
        r.bold = bold


def update_doc(path):
    doc = docx.Document(path)

    # 1. Subbab 1.1 (P89) - harmonisasi kalimat akhir
    p89 = doc.paragraphs[89]
    assert "Lima foto lapangan yang tersedia" in p89.text
    p89_new = p89.text.replace(
        "Lima foto lapangan yang tersedia seluruhnya sehat dengan PSI 0-0,1 sehingga foto sakit asli dan mask ground truth lima gambar menjadi agenda validasi berikutnya.",
        "Lima foto awal lapangan yang tersedia seluruhnya sehat dengan PSI 0–0,1, sehingga pengumpulan sampel gejala daun klorosis dan nekrosis alami terverifikasi sepanjang siklus tanam penuh menjadi agenda validasi operasional pada tahap pengujian.",
    )
    set_body_format(p89, p89_new)

    # 2. Subbab 1.5.3 (P141) - PETG -> ABS dan hilangkan kontradiksi IP65
    p141 = doc.paragraphs[141]
    assert "Fabrikasi selubung perangkat" in p141.text
    p141_new = p141.text.replace(
        "(1) Fabrikasi selubung perangkat (enclosure) berstandar industri IP65 yang tahan terhadap percikan air dan kelembapan ekstrem rumah kaca,",
        "(1) Peningkatan selubung perangkat dari rumah kamera cetak 3D ABS berstandar IP65 menjadi enclosure industri hasil injection molding bersertifikasi penuh,",
    )
    set_body_format(p141, p141_new)

    # 3. Subbab 1.6 Batasan Masalah poin 7 (P150)
    p150 = doc.paragraphs[150]
    assert "Data uji lapangan terbatas pada 18 rekaman video" in p150.text
    replace_wt_preserve_xml(
        p150,
        "Data uji lapangan terbatas pada 18 rekaman video dan lima (5) foto bed akuaponik yang telah dikumpulkan selama periode Juli–November 2026.",
        "Dataset awal kalibrasi algoritma terdiri atas 18 rekaman video dan lima (5) foto bed akuaponik, yang diperluas melalui pengamatan longitudinal satu siklus budidaya kangkung (25 HST) beserta sampel daun gejala stres alami terverifikasi pada periode Juli–November 2026.",
    )

    # 4. Subbab 3.3 poin 3 (P250) - typo "berlima tahap" -> "lima tahap"
    p250 = doc.paragraphs[250]
    assert "berlima tahap" in p250.text
    replace_wt_preserve_xml(p250, "berlima tahap", "lima tahap")

    # 5. Subbab 3.3.1 (P255) - typo + batas aktuasi mitra + Lampiran 3 & 4 + Gambar 3.3
    p255 = doc.paragraphs[255]
    assert "berlima tahap" in p255.text
    p255_new = p255.text
    p255_new = p255_new.replace("berlima tahap", "lima tahap")
    p255_new = p255_new.replace(
        "pengaturan pemanasan pajanan otomatis.",
        "pengaturan keseimbangan putih dan pajanan otomatis (auto white balance/exposure).",
    )
    p255_new = p255_new.replace(
        "Tahap kendali membaca nilai PSI agregat, PSI maksimum zona terburuk, serta jumlah zona sakit untuk menentukan aksi pompa sirkulasi nutrisi secara otomatis.",
        "Tahap pengendali aktuator (modul mitra terintegrasi) membaca nilai PSI agregat, PSI maksimum zona terburuk, serta jumlah zona sakit dari Firebase sebagai parameter masukan evaluasi rekomendasi aksi pompa sirkulasi nutrisi, yang pelaksanaannya tetap dibatasi aturan keselamatan persetujuan operator.",
    )
    p255_new = p255_new.replace(
        "rancangan fisik boks komponen pada gambar 3.3, desain 3D kolam dan penempatan sensor pada Lampiran 4, serta Surat Keterangan (SK) Pembimbing pada Lampiran 5 (Gambar L.9).",
        "rancangan fisik boks komponen pada Gambar 3.3, desain 3D kolam dan penempatan sensor pada Lampiran 3, serta Surat Keterangan (SK) Pembimbing pada Lampiran 4 (Gambar L.9).",
    )
    set_body_format(p255, p255_new)

    # 6. Subbab 3.3.3 (P264) - PETG -> ABS, Gambar 3.3, Lampiran 3
    p264 = doc.paragraphs[264]
    assert "PETG" in p264.text
    p264_new = p264.text
    p264_new = p264_new.replace("material PETG", "material ABS")
    p264_new = p264_new.replace("pada gambar 3.3 (Gambar L.4).", "pada Gambar 3.3.")
    p264_new = p264_new.replace("pada Lampiran 4 (", "pada Lampiran 3 (")
    set_body_format(p264, p264_new)

    # 7. Subbab 3.3.4 (P268) - ketepatan penyebutan pembagi luas zona vs piksel tanaman
    p268 = doc.paragraphs[268]
    assert "Tiap zona dihitung liputan, kuning, dan cokelat terhadap piksel tanaman" in p268.text
    p268_new = p268.text.replace(
        "Tiap zona dihitung liputan, kuning, dan cokelat terhadap piksel tanaman,",
        "Tiap zona dihitung persentase tutupan kanopi terhadap luas area zona (A_ROI) serta persentase kuning dan cokelat terhadap populasi piksel tanaman (N),",
    )
    set_body_format(p268, p268_new)

    # 8. Subbab 3.4 (P275) - selaraskan bahan uji
    p275 = doc.paragraphs[275]
    assert "lima foto lapangan, dan 18 video uji." in p275.text
    p275_new = p275.text.replace(
        "lima foto lapangan, dan 18 video uji.",
        "dataset kalibrasi awal (18 video uji dan lima foto lapangan), citra pengamatan longitudinal 25 hari tanam (HST 1–25), serta sampel daun klorosis dan nekrosis alami terverifikasi.",
    )
    set_body_format(p275, p275_new)

    # 9. Tabel 3.1 (Table 4) - PETG -> ABS
    t31 = doc.tables[4]
    for r in t31.rows:
        for c in r.cells:
            if "PETG" in c.text:
                format_cell(c, c.text.replace("PETG", "ABS"), bold=False, font_size=10)

    # 10. TOC & Body Lampiran headings (preserve bookmarks/hyperlinks!)
    replace_wt_preserve_xml(doc.paragraphs[68], "Lampiran 4:", "Lampiran 3:")
    replace_wt_preserve_xml(doc.paragraphs[69], "Lampiran 5:", "Lampiran 4:")
    replace_wt_preserve_xml(doc.paragraphs[326], "Lampiran 4:", "Lampiran 3:")
    replace_wt_preserve_xml(doc.paragraphs[335], "Lampiran 5:", "Lampiran 4:")

    # 11. Daftar Istilah (Table 1) - tambah CC/FGCC, LAI, HST (jika belum ada)
    t_ist = doc.tables[1]
    existing_abbr = {r.cells[0].text.strip() for r in t_ist.rows}
    new_terms = [
        ("CC / FGCC", "Canopy Cover / Fractional Green Canopy Cover", "persentase tutupan kanopi hijau per zona pada Persamaan 2.6a"),
        ("LAI", "Leaf Area Index", "indeks luas daun sebagai proksi akumulasi biomassa tanaman"),
        ("HST", "Hari Setelah Tanam", "satuan umur fase pertumbuhan vegetatif tanaman kangkung"),
    ]
    for abbr, full, desc in new_terms:
        if abbr not in existing_abbr:
            row = t_ist.add_row()
            format_cell(row.cells[0], abbr, bold=False, font_size=10)
            format_cell(row.cells[1], full, bold=False, font_size=10)
            format_cell(row.cells[2], desc, bold=False, font_size=10)

    # Verify bookmarks & hyperlinks
    bms = {
        b.get(qn("w:name"))
        for p in doc.paragraphs
        for b in p._p.xpath(".//w:bookmarkStart")
        if b.get(qn("w:name")) and not b.get(qn("w:name")).startswith("_")
    }
    anchors = {
        hl.get(qn("w:anchor"))
        for p in doc.paragraphs
        for hl in p._p.xpath(".//w:hyperlink")
        if hl.get(qn("w:anchor"))
    }
    broken = sorted(anchors - bms)
    assert not broken, f"Broken hyperlinks in {path}: {broken}"
    print(f"Verified {path}: bookmarks={len(bms)}, broken_links=0")
    doc.save(path)


if __name__ == "__main__":
    for fp in FILES:
        update_doc(fp)
    print("All pre-Bab-4 refinements applied and synced successfully!")
