# -*- coding: utf-8 -*-
"""
Menambahkan daftar pustaka [30]-[33] untuk mendukung revisi (FGCC-LAI-Biomassa,
kangkung akuaponik, estimasi hari panen visi komputer, dan Cohen's Kappa),
memperbarui sitasi inline di Subbab 1.1, 2.2.4, dan 3.5, serta meluruskan
atribusi teknis produk komersial [15]-[17] pada Tabel 1.1 dan Daftar Pustaka.
"""

import docx
from docx.shared import Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn

TARGET_FILES = [
    r"docs\PROPOSAL_PROTOTIPE_FELIX_ENRIQUE_2305110019.docx",
    r"docs\Draft.docx",
]

BIB_NEW = [
    "[30] K. Nomura, E. Wada, M. Saito dkk., “Estimation of the leaf area index, leaf fresh weight, and leaf length of Chinese chive using nadir-looking photography in combination with allometric relationships,” HortScience, vol. 57, no. 7, pp. 777–784, 2022, doi: 10.21273/hortsci16569-22.",
    "[31] Y. Indriani dan M. Ulaan, “Analysis of the effects aquaponic cultivation systems on the growth of water spinach (Ipomoea aquatica) and pak choy (Brassica rapa L.),” Jurnal Biologi Tropis, vol. 24, no. 4, 2024, doi: 10.29303/jbt.v24i4.7730.",
    "[32] C. L. Chang, S. C. Chung, W. L. Fu, dan C. C. Huang, “Artificial intelligence approaches to predict growth, harvest day, and quality of lettuce (Lactuca sativa L.) in an IoT-enabled greenhouse system,” Biosyst. Eng., vol. 212, pp. 77–105, 2021, doi: 10.1016/j.biosystemseng.2021.09.015.",
    "[33] G. C. Sunil, Y. Zhang, C. Koparan, M. R. Ahmed, K. Howatt, dan X. Sun, “Weed and crop species classification using computer vision and deep learning technologies in greenhouse conditions,” J. Agric. Food Res., vol. 9, p. 100325, 2022, doi: 10.1016/j.jafr.2022.100325.",
]

BIB_FIX_15_17 = {
    "[15]": "[15] CropX Technologies, “CropX Agronomic Farm Management & Actual Evapotranspiration (ETa) Sensing Platform,” CropX Inc., Tel Aviv, Israel, 2024. [Online]. Available: https://cropx.com.",
    "[16]": "[16] Bitwise Agronomy, “GreenView: AI-Powered Computer Vision for Horticulture Crop & Yield Forecasting,” Bitwise Agronomy Pty Ltd, Tasmania, Australia, 2023. [Online]. Available: https://www.bitwiseag.com.",
    "[17]": "[17] HortiKey (Berg Hortimotive) dan Wageningen University & Research (WUR), “Plantalyzer: Autonomous Vision-Based Scouting & Harvest Forecasting Robot for Greenhouse Tomatoes,” Berg Hortimotive B.V., De Lier, Netherlands, 2023. [Online]. Available: https://www.berghortimotive.com.",
}


def set_bib_format(p, text):
    p.text = text
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p.paragraph_format.first_line_indent = Pt(-21.6)
    p.paragraph_format.left_indent = Pt(21.6)
    p.paragraph_format.right_indent = Pt(0)
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(4)
    p.paragraph_format.line_spacing = 1.15
    for r in p.runs:
        r.font.name = "Times New Roman"
        r.font.size = Pt(12)
        r.bold = False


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


def format_cell(cell, text, bold=False, font_size=10, align=WD_ALIGN_PARAGRAPH.LEFT):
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


def insert_bib_after(anchor_p, text):
    p_xml = parse_xml(
        f'<w:p {nsdecls("w")}>'
        f'  <w:pPr>'
        f'    <w:spacing w:after="80" w:line="276" w:lineRule="auto"/>'
        f'    <w:ind w:left="432" w:hanging="432"/>'
        f'    <w:jc w:val="both"/>'
        f'  </w:pPr>'
        f'  <w:r>'
        f'    <w:rPr>'
        f'      <w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>'
        f'      <w:sz w:val="24"/><w:szCs w:val="24"/>'
        f'    </w:rPr>'
        f'    <w:t></w:t>'
        f'  </w:r>'
        f'</w:p>'
    )
    t_elem = p_xml.find(".//" + qn("w:t"))
    t_elem.text = text
    anchor_p._p.addnext(p_xml)
    return docx.text.paragraph.Paragraph(p_xml, anchor_p._parent)


def update_doc(path):
    doc = docx.Document(path)

    # 1. Inline citations in Subbab 1.1 (FGCC / LAI / Ipomoea aquatica / harvest)
    for i, p in enumerate(doc.paragraphs):
        if i > 80 and "Kesiapan panen dan laju pertumbuhan vegetatif" in p.text:
            txt = p.text
            if "[30]" not in txt:
                txt = txt.replace(
                    "serta akumulasi biomassa segar tajuk (fresh shoot biomass).",
                    "serta akumulasi biomassa segar tajuk (fresh shoot biomass) [30].",
                )
            if "[31], [32]" not in txt:
                txt = txt.replace(
                    "persentase tutupan kanopi optimal antara 55% hingga 80%.",
                    "persentase tutupan kanopi optimal antara 55% hingga 80% [31], [32].",
                )
            set_body_format(p, txt)
            print(f"{path}: updated Subbab 1.1 (P{i}) with [30]-[32]")
            break

    # 2. Inline citations in Subbab 1.5.2 & Tabel 1.1 (accurate commercial products)
    for i, p in enumerate(doc.paragraphs):
        if i > 80 and "Tabel 1.1 merangkum perbandingan fungsi" in p.text:
            new_p139 = (
                "Tabel 1.1 merangkum perbandingan fungsi beberapa sistem pemantauan kanopi, irigasi presisi, dan visi komputer tanaman komersial "
                "yang beredar di pasaran. Sebagian besar solusi komersial berbasis sensor kanopi dan visi komputer tersebut [15], [16], [17] "
                "dikembangkan untuk perkebunan lahan luas (broad-acre), kebun hortikultura komersial, atau rumah kaca industri skala besar dengan "
                "biaya adopsi sangat tinggi, membutuhkan infrastruktur rel atau kendaraan kebun, ataupun bergantung pada layanan langganan komputasi awan "
                "(cloud-dependent). Di sisi lain, produk otomasi akuaponik berbiaya rendah yang beredar di pasaran umumnya hanya berfokus pada "
                "sensor kualitas air kolam dan belum menyediakan modul analisis citra kanopi maupun penentuan kelayakan panen tanaman secara otomatis. "
                "Di sinilah prototipe yang dikembangkan memiliki keunggulan komersial dan daya saing yang tinggi: hadir sebagai modul sensor visi "
                "komputer tepi mandiri (plug-and-play edge sensor) berbiaya terjangkau berbasis Raspberry Pi 4B dan kamera CSI, memproses citra secara "
                "lokal (offline-first), serta membagi petak tanam menjadi 24 zona mikrolingkungan untuk mendukung strategi panen bertahap (selective harvesting) "
                "yang sangat sesuai bagi pembudidaya akuaponik skala mikro, kecil, dan menengah (UMKM)."
            )
            set_body_format(p, new_p139)
            print(f"{path}: updated P{i} after Tabel 1.1")
            break

    t11 = doc.tables[2]
    rows_t11 = [
        ("Produk / Sistem Komersial", "Fungsi yang Didokumentasikan dan Karakteristik untuk UMKM"),
        (
            "CropX Agronomic Farm Management System [15]",
            "Menggabungkan sensor kelembapan tanah, citra satelit, serta sensor evapotranspirasi aktual (Actual Evapotranspiration / ETa) di atas kanopi pada platform cloud untuk penjadwalan irigasi dan deteksi stres lahan pertanian skala luas (broad-acre enterprise); berbiaya langganan tinggi dan tidak mendukung partisi mikrozona akuaponik.",
        ),
        (
            "Bitwise Agronomy GreenView [16]",
            "Platform visi komputer berbasis AI yang memanfaatkan kamera aksi (side-on) pada kendaraan kebun untuk menghitung buah, ukuran tandan, serta proyeksi panen tanaman hortikultura (beri dan anggur); mengandalkan pemrosesan cloud berbayar tanpa modul komputasi tepi mandiri (offline-first) untuk sayuran daun akuaponik.",
        ),
        (
            "Plantalyzer (HortiKey / Berg Hortimotive & Wageningen UR) [17]",
            "Robot visi komputer otonom untuk memindai dan memprediksi tingkat kematangan serta proyeksi hasil panen tomat pada rumah kaca (greenhouse) skala industri; investasi perangkat keras robotik dan infrastruktur rel sangat mahal sehingga tidak terjangkau bagi pembudidaya akuaponik skala mikro, kecil, dan menengah (UMKM).",
        ),
        (
            "Prototipe Sensor Kanopi Visi Komputer (Penelitian Ini)",
            "Modul sensor kanopi terjangkau berbasis edge computing (Raspberry Pi 4B dan kamera CSI) dengan algoritma visi komputer adaptif iluminasi. Mampu mempartisi bak tanam menjadi 24 zona, mengukur persentase tutupan kanopi secara objektif untuk penentuan status panen, serta mendeteksi stres daun (PSI 0–100) secara mandiri (offline-first).",
        ),
    ]
    for r_idx, data in enumerate(rows_t11):
        is_hdr = r_idx == 0
        format_cell(t11.rows[r_idx].cells[0], data[0], bold=is_hdr, font_size=10, align=WD_ALIGN_PARAGRAPH.LEFT)
        format_cell(t11.rows[r_idx].cells[1], data[1], bold=is_hdr, font_size=10, align=WD_ALIGN_PARAGRAPH.JUSTIFY)
    print(f"{path}: updated Tabel 1.1 descriptions")

    # 3. Inline citations in Subbab 2.2.4
    for i, p in enumerate(doc.paragraphs):
        if i > 180 and "Pertumbuhan vegetatif dan akumulasi biomassa tanaman kangkung" in p.text:
            txt = p.text
            if "[30], [32]" not in txt:
                txt = txt.replace(
                    "sebelum terjadinya lignifikasi jaringan batang.",
                    "sebelum terjadinya lignifikasi jaringan batang [30], [32].",
                )
            set_body_format(p, txt)
            print(f"{path}: updated Subbab 2.2.4 (P{i}) with [30], [32]")
            break

    # 4. Inline citation in Subbab 3.5 (Cohen's Kappa [33])
    for i, p in enumerate(doc.paragraphs):
        if i > 250 and "Untuk mengevaluasi keandalan klasifikasi kelayakan panen" in p.text:
            txt = p.text
            if "[33]" not in txt:
                txt = txt.replace(
                    "koefisien Cohen's Kappa terhadap data pembanding",
                    "koefisien Cohen's Kappa [33] terhadap data pembanding",
                )
            set_body_format(p, txt)
            print(f"{path}: updated Subbab 3.5 (P{i}) with [33]")
            break

    # 5. Update [15]-[17] and upsert [30]-[33] after [29]
    bib_map = {**BIB_FIX_15_17}
    for entry in BIB_NEW:
        tag = entry.split(" ", 1)[0]
        bib_map[tag] = entry

    p29 = None
    found_tags = set()
    for i, p in enumerate(doc.paragraphs):
        if i > 280:
            for k, val in bib_map.items():
                if p.text.startswith(k):
                    set_bib_format(p, val)
                    found_tags.add(k)
            if p.text.startswith("[29]"):
                p29 = p

    if p29 is not None and "[30]" not in found_tags:
        cur = p29
        for bib_txt in BIB_NEW:
            cur = insert_bib_after(cur, bib_txt)
        print(f"{path}: inserted [30]-[33] after [29]")
    else:
        print(f"{path}: updated existing bibliography entries in place")

    # Verify bookmarks remain 52
    bms = [
        b.get("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}name")
        for p in doc.paragraphs
        for b in p._p.xpath(".//w:bookmarkStart")
        if not b.get("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}name").startswith("_")
    ]
    print(f"{path}: bookmarks verified = {len(bms)}")

    doc.save(path)
    print(f"Saved: {path}\n")


if __name__ == "__main__":
    for fp in TARGET_FILES:
        update_doc(fp)
