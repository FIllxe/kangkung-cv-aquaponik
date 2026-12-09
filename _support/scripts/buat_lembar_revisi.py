"""Membuat docs/LEMBAR_REVISI_PROPOSAL.docx — daftar perbaikan atas komentar pembimbing.

Jalankan dari root repo:  python _support/scripts/buat_lembar_revisi.py
Tambahkan baris baru ke REVISI bila ada putaran revisi berikutnya.
"""
from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt

OUT = "docs/LEMBAR_REVISI_PROPOSAL.docx"
FONT = "Times New Roman"

# (komentar pembimbing, lokasi di proposal, perbaikan yang dilakukan)
REVISI = [
    ("Rumusan masalah belum menanyakan akurasi penentuan status panen, "
     "padahal judul menekankan monitoring kelayakan panen.",
     "Subbab 1.2",
     "Rumusan masalah disusun ulang menjadi empat butir. Butir 1 menanyakan penentuan "
     "kelayakan panen per zona berbasis tutupan kanopi dengan segmentasi HSV adaptif. "
     "Butir 2 menanyakan akurasi penentuan kelayakan panen dibandingkan penilaian manual "
     "pengelola, yang diuji dengan confusion matrix dan Cohen's Kappa (Subbab 3.5)."),
    ("Jelaskan lebih detail apa yang dimaksud tutupan kanopi.",
     "Subbab 1.1 dan 2.2.4",
     "Ditambahkan definisi tutupan kanopi (fractional green canopy cover/FGCC) sebagai "
     "persentase proyeksi vertikal daun hijau terhadap luas petak dari sudut pandang atas, "
     "hubungannya dengan indeks luas daun dan biomassa, rentang optimal 55–80% pada umur "
     "20–25 HST, serta rumus per zona (Persamaan 2.6a) dan empat kategori status panen."),
    ("Judul: penekanan pada \"Monitoring Kelayakan Panen\".",
     "Sampul, halaman judul, lembar persetujuan",
     "Judul diseragamkan di seluruh halaman menjadi \"Pengembangan Prototipe Monitoring "
     "Kelayakan Panen Budidaya Akuaponik dengan Teknik Segmentasi Adaptif Ruang Warna HSV\"."),
    ("Kalimat \"Lima foto lapangan yang tersedia seluruhnya sehat…\".",
     "Subbab 1.1",
     "Kalimat diganti: sampel gejala klorosis dan nekrosis dikumpulkan dari kondisi alami "
     "sepanjang siklus tanam dan diverifikasi oleh pengelola Eco Farm UNNES, bukan dibuat "
     "melalui perubahan warna buatan."),
    ("Tulis ulang Subbab 1.5.2 agar membahas potensi komersial sistem monitoring "
     "pertumbuhan dan kelayakan panen.",
     "Subbab 1.5.2",
     "Subbab 1.5.2 ditulis ulang dengan tiga nilai ekonomis: efisiensi tenaga kerja "
     "pemantauan, panen tepat waktu sebelum lignifikasi batang, dan biaya adopsi rendah "
     "karena satu unit sensor dapat direplikasi ke bed lain dengan kalibrasi ulang."),
    ("Ganti Tabel 1.1 dengan produk atau sistem yang relevan dengan pengolahan citra tanaman.",
     "Tabel 1.1",
     "Tabel 1.1 kini membandingkan CropX, Bitwise Agronomy GreenView, dan Plantalyzer "
     "dengan prototipe ini, beserta karakteristiknya bagi pembudidaya skala UMKM."),
    ("Periksa kembali seluruh proposal agar tidak ada bagian yang tertukar atau tersalin "
     "dari dokumen proyek lain.",
     "Subbab 1.5.2",
     "Paragraf rekomendasi pergantian air berbasis pH, kekeruhan, dan logika fuzzy Sugeno "
     "dihapus. Istilah fuzzy yang tersisa hanya nama kontrak data fuzzy_input yang "
     "dikirim ke modul mitra (Subbab 3.3.1)."),
    ("Tegaskan batas kontribusi masing-masing dalam sistem terintegrasi.",
     "Subbab 1.6 butir 10 (baru)",
     "Ditambahkan batasan bahwa kontribusi penelitian ini adalah lapisan penginderaan "
     "visual: akuisisi citra, deteksi bed, segmentasi, tutupan kanopi dan status panen "
     "24 zona, PSI, Firebase, dan dasbor web. Kualitas air dan aktuator pompa adalah "
     "lingkup mitra peneliti; penelitian ini hanya menyediakan data keluaran fuzzy_input."),
    ("Subbab 1.5.3 tidak sesuai dengan fokus utama proposal.",
     "Subbab 1.5.3",
     "Butir peningkatan selubung menjadi enclosure industri hasil injection molding dihapus. "
     "Arah pengembangan yang tersisa berkaitan dengan modul visi komputer: dudukan PTZ untuk "
     "multi-bed, adaptasi ambang warna untuk sayuran daun lain, estimasi biomassa per zona, "
     "dan open API."),
    ("Gambar 3.1 tidak terlihat.",
     "Subbab 3.3.1, Gambar 3.1",
     "Gambar 3.1 diganti dengan blok diagram hitam-putih beresolusi tinggi berisi lima "
     "tahap: akuisisi citra, visi komputer, basis data cloud, dasbor web, dan pengendali "
     "aktuator mitra."),
    ("Dataset 18 video dan lima foto masih sangat terbatas untuk membuktikan ketahanan "
     "sistem terhadap variasi pencahayaan, kondisi pertumbuhan, dan warna daun.",
     "Subbab 1.1, 1.6 butir 7, 3.2, 3.4",
     "Dataset dibagi menjadi (a) dataset kalibrasi awal 18 video dan 5 foto untuk "
     "menetapkan parameter, dan (b) dataset pengujian berupa citra webcam yang direkam "
     "otomatis delapan kali per hari selama satu siklus budidaya (25 HST), dipilih per hari "
     "pengamatan, fase pertumbuhan, dan sesi pagi/siang/sore."),
    ("Tambahkan citra dari beberapa hari pengamatan, fase pertumbuhan, dan kondisi "
     "pencahayaan; sertakan contoh daun menguning dan cokelat yang benar-benar terverifikasi.",
     "Tabel 3.3, Subbab 3.5",
     "Data uji akurasi segmentasi pada Tabel 3.3 ditingkatkan dari 5 menjadi minimal 18 mask "
     "ground truth (6 citra ponsel dan minimal 12 citra webcam lapangan dari beberapa hari, "
     "fase tumbuh, dan sesi pencahayaan). Pengujian PSI memakai sampel klorosis dan nekrosis "
     "alami yang diverifikasi pengelola."),
]

LAINNYA = [
    "Perangkat akuisisi diubah dari kamera CSI OV5647 menjadi webcam USB 1080p "
    "(1920 × 1080) yang terhubung ke Raspberry Pi 4B, menyesuaikan perangkat yang "
    "terpasang di lapangan (Batasan 1.6, Subbab 3.3.1, Tabel 3.1, Tabel 3.2, Gambar 3.1).",
    "Jadwal akuisisi disesuaikan dengan kondisi lapangan yang panas: sesi pagi "
    "07.00–09.00 WIB dan sore 15.00–18.00 WIB dengan interval 60 menit, ditambah satu "
    "akuisisi siang pukul 12.00 WIB (delapan siklus per hari); di luar sesi kamera berada "
    "pada mode siaga. Kriteria uji burn-in 24 jam menjadi minimal 7 dari 8 siklus "
    "terjadwal sukses dengan layanan aktif 100% (Subbab 1.1, 1.4, 1.5.1, Batasan 1.6 "
    "butir 6–7, Subbab 3.2, 3.3, 3.3.1, 3.4, 3.5, Tabel 3.1, Tabel 3.3).",
    "Target IoU segmentasi diseragamkan menjadi lebih dari 0,80 pada Subbab 2.2.5 dan Tabel 3.3.",
    "Ditambahkan Persamaan (2.10) jitter sudut dan Persamaan (2.11a)–(2.11c) Cohen's "
    "Kappa pada Subbab 2.2.5 agar metrik pengujian pada Subbab 3.5 dan Tabel 3.3 "
    "mengacu formulasi Landasan Teori.",
]


def set_cell_shading(cell, hex_fill):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), hex_fill)
    tc_pr.append(shd)


def para(doc_or_cell, text="", bold=False, size=12, align=None, after=6):
    p = doc_or_cell.add_paragraph()
    if text:
        r = p.add_run(text)
        r.bold = bold
        r.font.size = Pt(size)
        r.font.name = FONT
    if align is not None:
        p.alignment = align
    p.paragraph_format.space_after = Pt(after)
    return p


def main():
    doc = Document()
    sec = doc.sections[0]
    sec.page_width, sec.page_height = Cm(21), Cm(29.7)
    sec.left_margin, sec.right_margin = Cm(3), Cm(2.5)
    sec.top_margin, sec.bottom_margin = Cm(2.5), Cm(2.5)

    st = doc.styles["Normal"]
    st.font.name = FONT
    st.font.size = Pt(12)
    st.element.rPr.rFonts.set(qn("w:eastAsia"), FONT)

    para(doc, "LEMBAR PERBAIKAN PROPOSAL PROTOTIPE", bold=True, size=14,
         align=WD_ALIGN_PARAGRAPH.CENTER, after=12)

    info = doc.add_table(rows=0, cols=3)
    for label, val in [
        ("Nama", "Felix Enrique"),
        ("NIM", "2305110019"),
        ("Program Studi", "Teknik Komputer, Fakultas Teknik UNNES"),
        ("Judul", "Pengembangan Prototipe Monitoring Kelayakan Panen Budidaya Akuaponik "
                  "dengan Teknik Segmentasi Adaptif Ruang Warna HSV"),
        ("Pembimbing", "Dr. Anan Nugroho, S.T., M.Eng."),
    ]:
        cells = info.add_row().cells
        for c, t in zip(cells, (label, ":", val)):
            c.paragraphs[0].add_run(t).font.size = Pt(12)
    for row in info.rows:
        row.cells[0].width, row.cells[1].width, row.cells[2].width = Cm(3.5), Cm(0.5), Cm(11.5)

    para(doc, "", after=6)
    para(doc, "A. Perbaikan atas Komentar Pembimbing", bold=True, after=6)

    widths = (Cm(1.0), Cm(5.0), Cm(3.0), Cm(6.5))
    tbl = doc.add_table(rows=1, cols=4)
    tbl.style = "Table Grid"
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    for c, t, w in zip(tbl.rows[0].cells,
                       ("No", "Komentar Pembimbing", "Lokasi", "Perbaikan yang Dilakukan"),
                       widths):
        c.width = w
        set_cell_shading(c, "D9D9D9")
        r = c.paragraphs[0].add_run(t)
        r.bold = True
        r.font.size = Pt(11)
        c.paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.CENTER
    # Header diulang di tiap halaman
    trpr = tbl.rows[0]._tr.get_or_add_trPr()
    hdr = OxmlElement("w:tblHeader")
    hdr.set(qn("w:val"), "true")
    trpr.append(hdr)

    for i, (kom, lok, perb) in enumerate(REVISI, 1):
        row = tbl.add_row()
        row._tr.get_or_add_trPr().append(OxmlElement("w:cantSplit"))
        cells = row.cells
        for c, t, w in zip(cells, (str(i), kom, lok, perb), widths):
            c.width = w
            r = c.paragraphs[0].add_run(t)
            r.font.size = Pt(11)
        cells[0].paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.CENTER

    para(doc, "", after=6)
    para(doc, "B. Penyesuaian Lain terhadap Kondisi Prototipe di Lapangan", bold=True, after=6)
    for i, t in enumerate(LAINNYA, 1):
        p = para(doc, f"{i}. {t}", after=4)
        p.paragraph_format.left_indent = Cm(0.6)
        p.paragraph_format.first_line_indent = Cm(-0.6)
        p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY

    para(doc, "", after=18)
    sig = doc.add_table(rows=1, cols=2)
    left, right = sig.rows[0].cells
    for c, lines in ((left, ["Mengetahui,", "Pembimbing", "", "", "",
                             "Dr. Anan Nugroho, S.T., M.Eng.", "NIP. 198409052019031006"]),
                     (right, ["Semarang, ......... Desember 2026", "Mahasiswa", "", "", "",
                              "Felix Enrique", "NIM. 2305110019"])):
        c.paragraphs[0].add_run(lines[0])
        for t in lines[1:]:
            p = c.add_paragraph(t)
            p.paragraph_format.space_after = Pt(0)
        c.paragraphs[0].paragraph_format.space_after = Pt(0)
        for p in c.paragraphs:
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER

    doc.save(OUT)
    print("Disimpan:", OUT)


if __name__ == "__main__":
    main()
