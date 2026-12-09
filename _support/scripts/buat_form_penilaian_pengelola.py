"""
Membuat lembar penilaian visual kelayakan panen oleh pengelola Eco Farm UNNES
(data acuan uji Cohen's Kappa, Bab 4) -> docs/FORM_PENILAIAN_PANEN_PENGELOLA.docx

Satu halaman per hari pengamatan, kisi 4 x 6 (R1C1-R4C6) diisi kode 1-4.
Penilaian dilakukan TANPA melihat dasbor/nilai CC agar label independen.

    python _support/scripts/buat_form_penilaian_pengelola.py --hari 26
"""
import argparse
from pathlib import Path

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Pt, Cm

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "docs" / "FORM_PENILAIAN_PANEN_PENGELOLA.docx"

STATUS = [
    ("1", "Belum siap",
     "Tanaman pendek/jarang, permukaan rakit/air masih banyak terlihat."),
    ("2", "Hampir siap",
     "Daun mulai menutup sebagian zona, tinggi belum cukup untuk dipanen."),
    ("3", "Siap panen",
     "Tajuk rapat dan hijau, tinggi ±20–30 cm, batang masih lunak/renyah."),
    ("4", "Harus segera dipanen",
     "Sangat rapat menutup zona, batang mulai keras/berkayu atau mulai "
     "berbunga."),
]


def _shade(cell, hex_fill):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), hex_fill)
    tcPr.append(shd)


def _p(doc_or_cell, text="", bold=False, size=11, align=None, after=2):
    p = doc_or_cell.add_paragraph()
    if text:
        r = p.add_run(text)
        r.bold = bold
        r.font.size = Pt(size)
    p.paragraph_format.space_after = Pt(after)
    p.paragraph_format.space_before = Pt(0)
    if align:
        p.alignment = align
    return p


def _isi_cell(cell, text, bold=False, size=10, align=WD_ALIGN_PARAGRAPH.CENTER):
    cell.text = ""
    p = cell.paragraphs[0]
    r = p.add_run(text)
    r.bold = bold
    r.font.size = Pt(size)
    p.alignment = align
    cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER


def halaman(doc, hari_ke):
    _p(doc, "LEMBAR PENILAIAN VISUAL KELAYAKAN PANEN KANGKUNG", True, 13,
       WD_ALIGN_PARAGRAPH.CENTER, 0)
    _p(doc, "Bed Akuaponik pi-bed-01 — Aquaponik Eco Farm UNNES", False, 11,
       WD_ALIGN_PARAGRAPH.CENTER, 8)

    # Identitas pengamatan
    t = doc.add_table(rows=3, cols=4)
    t.style = "Table Grid"
    isi = [("Hari pengamatan ke-", str(hari_ke), "HST (hari setelah tanam)", ""),
           ("Tanggal", "", "Jam penilaian", "      :        WIB"),
           ("Nama penilai", "", "Cuaca (cerah/berawan/hujan)", "")]
    for i, row in enumerate(isi):
        for j, v in enumerate(row):
            _isi_cell(t.cell(i, j), v, bold=(j % 2 == 0), size=10,
                      align=WD_ALIGN_PARAGRAPH.LEFT)
            if j % 2 == 0:
                _shade(t.cell(i, j), "EDEDED")
    _p(doc, "", after=4)

    _p(doc, "Tulis KODE STATUS (1–4) pada setiap kotak zona:", True, 11)
    # Kisi 4 x 6 (+ header)
    g = doc.add_table(rows=5, cols=7)
    g.style = "Table Grid"
    g.alignment = WD_TABLE_ALIGNMENT.CENTER
    _isi_cell(g.cell(0, 0), "", size=9)
    for c in range(6):
        _isi_cell(g.cell(0, c + 1), f"C{c+1}", True)
        _shade(g.cell(0, c + 1), "EDEDED")
    for r in range(4):
        _isi_cell(g.cell(r + 1, 0), f"R{r+1}", True)
        _shade(g.cell(r + 1, 0), "EDEDED")
        for c in range(6):
            _isi_cell(g.cell(r + 1, c + 1), f"R{r+1}C{c+1}", size=7)
            g.cell(r + 1, c + 1).paragraphs[0].runs[0].font.color.rgb = None
    for row in g.rows:
        row.height = Cm(1.6)
    for r in range(5):
        g.cell(r, 0).width = Cm(1.2)
        for c in range(1, 7):
            g.cell(r, c).width = Cm(2.4)
    _p(doc, "Posisi R1C1 = sudut bed yang diberi penanda (sama dengan pojok "
            "kiri-atas pada tampilan dasbor).", False, 9, after=8)

    # Kriteria
    k = doc.add_table(rows=5, cols=3)
    k.style = "Table Grid"
    for j, h in enumerate(["Kode", "Status", "Ciri visual"]):
        _isi_cell(k.cell(0, j), h, True)
        _shade(k.cell(0, j), "EDEDED")
    for i, (kode, nama, ciri) in enumerate(STATUS, start=1):
        _isi_cell(k.cell(i, 0), kode, True)
        _isi_cell(k.cell(i, 1), nama, size=10, align=WD_ALIGN_PARAGRAPH.LEFT)
        _isi_cell(k.cell(i, 2), ciri, size=9, align=WD_ALIGN_PARAGRAPH.LEFT)
    for i in range(5):
        k.cell(i, 0).width = Cm(1.3)
        k.cell(i, 1).width = Cm(3.8)
        k.cell(i, 2).width = Cm(10.9)
    _p(doc, "", after=4)

    _p(doc, "Petunjuk: nilai langsung di bed tanpa melihat dasbor atau nilai "
            "tutupan kanopi sistem. Penilaian dilakukan pada jam yang sama "
            "setiap hari (disarankan 09.00–10.00 WIB). Jika ragu antara dua "
            "status, tulis kode yang paling sesuai dan beri tanda (?).",
       False, 9, after=6)
    _p(doc, "Catatan (gejala daun kuning/cokelat, hama, panen sebagian, dll.):",
       True, 10)
    for _ in range(3):
        _p(doc, "." * 120, False, 9, after=2)
    _p(doc, "", after=6)
    _p(doc, "Paraf penilai: ____________________", False, 10,
       WD_ALIGN_PARAGRAPH.RIGHT)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--hari", type=int, default=26)
    args = ap.parse_args()

    doc = Document()
    sec = doc.sections[0]
    sec.page_height, sec.page_width = Cm(29.7), Cm(21.0)
    sec.top_margin = sec.bottom_margin = Cm(1.6)
    sec.left_margin = sec.right_margin = Cm(2.0)
    st = doc.styles["Normal"]
    st.font.name = "Times New Roman"
    st.element.rPr.rFonts.set(qn("w:eastAsia"), "Times New Roman")
    st.font.size = Pt(11)

    for h in range(1, args.hari + 1):
        halaman(doc, h)
        if h < args.hari:
            doc.add_paragraph().add_run().add_break(WD_BREAK.PAGE)

    # Paragraf kosong pertama bawaan template dihapus
    first = doc.paragraphs[0]
    if not first.text and not first.runs:
        first._element.getparent().remove(first._element)
    doc.save(OUT)
    print(f"[OK] {OUT} ({args.hari} halaman)")


if __name__ == "__main__":
    main()
