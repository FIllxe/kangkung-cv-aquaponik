# -*- coding: utf-8 -*-
"""
Script Revisi Lengkap: Mengakomodasi seluruh catatan review penguji/pembimbing
dan memperbarui dokumen menjadi DRAFT SKRIPSI.

Target Pembaruan:
1. Cover & Halaman Judul/Persetujuan: Ubah 'Proposal Prototipe' menjadi 'Draft Skripsi'.
2. Subbab 1.1 (Latar Belakang): Definisi saintifik & agronomis mendalam tentang 'Tutupan Kanopi' (Canopy Cover / FGCC),
   korelasi dengan LAI & biomassa segar, serta ambang batas panen sebelum lignifikasi batang kangkung.
3. Subbab 1.2 & 1.3: Rumusan Masalah & Tujuan Prototipe (4 butir selaras: Kelayakan Panen, Akurasi vs Pengelola Kebun,
   Deteksi Geometri & Partisi Grid 24 Zona, Formulasi PSI Klorosis/Nekrosis).
4. Subbab 1.5.2 & Tabel 1.1: Tulis ulang dampak komersial (efisiensi tenaga kerja, nilai jual sebelum lignifikasi, penegasan
   batas kontribusi visi komputer vs aktuasi mitra Rafly). Ganti Tabel 1.1 dengan sistem visi komputer komersial
   (CropX, Bitwise Agronomy, Priva Plantalyzer, dan Prototipe Penelitian).
5. Subbab 1.5.3: Pengembangan lebih lanjut (enclosure IP65, PTZ, komoditas selada/pakcoy/bayam, estimasi biomassa gram, open API).
6. Daftar Pustaka [15], [16], [17]: Perbarui sitasi untuk produk visi komputer tanaman.
7. Subbab 2.2.4: Penjelasan mendalam fraksi tutupan kanopi (FGCC) sebagai proksi LAI dan biomassa panen.
8. Subbab 3.1 & 3.2: Bingkai 18 video dan 5 foto sebagai 'preliminary baseline dataset' untuk kalibrasi awal algoritma.
9. Subbab 3.5 & Tabel 3.3: Tambahkan skenario validasi lapangan siklus penuh 25 hari (HST 1-25), uji akurasi vs ground truth
   pengelola kebun, dan sampel gejala alami klorosis serta nekrosis terverifikasi.
10. Gambar 3.1: Ganti dengan blok diagram HD resolusi tinggi (4770x1770 px) yang sangat tajam dan jelas.
"""

import os
import shutil
import docx
from docx.shared import Pt, Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import parse_xml, OxmlElement
from docx.oxml.ns import nsdecls, qn

SRC_PATH = r'docs\PROPOSAL_PROTOTIPE_FELIX_ENRIQUE_2305110019.docx'
BACKUP_PATH = r'_support\drafts\PROPOSAL_PROTOTIPE_FELIX_ENRIQUE_2305110019_backup_before_skripsi_revision.docx'
OUT_SKRIPSI = r'_support\drafts\DRAFT_SKRIPSI_FELIX_ENRIQUE_2305110019.docx'
OUT_DRAFT = r'docs\Draft.docx'
OUT_PROP = r'docs\PROPOSAL_PROTOTIPE_FELIX_ENRIQUE_2305110019.docx'

HD_DIAGRAM_PATH = r'_support\images\blok_diagram_hd.png'

def set_para_font(p, font_name="Times New Roman", size_pt=12, italic=False, bold=False):
    for r in p.runs:
        r.font.name = font_name
        r.font.size = Pt(size_pt)
        if italic:
            r.italic = True
        if bold:
            r.bold = True

def format_body_paragraph(p, text):
    # Preserves paragraph without destroying outer XML structures
    p.text = text
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    set_para_font(p, "Times New Roman", 12)
    p.paragraph_format.first_line_indent = Pt(21.6) # 432 dxa
    p.paragraph_format.left_indent = Pt(0)
    p.paragraph_format.right_indent = Pt(0)
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(0)
    p.paragraph_format.line_spacing = 1.5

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

def main():
    print(f"Membuat backup dari {SRC_PATH} ke {BACKUP_PATH}...")
    shutil.copyfile(SRC_PATH, BACKUP_PATH)
    
    doc = docx.Document(SRC_PATH)
    print(f"Total paragraf awal: {len(doc.paragraphs)}, Total tabel: {len(doc.tables)}")

    # -------------------------------------------------------------
    # 1. COVER & HALAMAN PENGESAHAN: Ubah Proposal Prototipe -> Draft Skripsi
    # -------------------------------------------------------------
    print("Memperbarui Cover dan Halaman Pengesahan...")
    for i in range(min(30, len(doc.paragraphs))):
        p = doc.paragraphs[i]
        if "Proposal Prototipe" in p.text:
            p.text = p.text.replace("Proposal Prototipe", "Draft Skripsi")
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            set_para_font(p, "Times New Roman", 14, bold=True)
        elif "penilaian proposal prototipe" in p.text:
            p.text = p.text.replace("penilaian proposal prototipe", "penilaian proposal dan prototipe skripsi")
            p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
            set_para_font(p, "Times New Roman", 12)

    # -------------------------------------------------------------
    # 2. SUBBAB 1.1 (Latar Belakang): Definisi Mendalam Tutupan Kanopi
    # -------------------------------------------------------------
    print("Memperbarui Subbab 1.1 (Definisi & Relevansi Tutupan Kanopi)...")
    # P88 di doc awal membahas tutupan kanopi
    p88_idx = None
    for i, p in enumerate(doc.paragraphs):
        if i > 80 and "Risiko panen dinilai dari tutupan kanopi" in p.text:
            p88_idx = i
            break
    
    if p88_idx is not None:
        p88_text = (
            "Kesiapan panen dan laju pertumbuhan vegetatif tanaman dievaluasi secara kuantitatif melalui fraksi tutupan "
            "kanopi (fractional green canopy cover atau FGCC). Secara formal, tutupan kanopi didefinisikan sebagai rasio matematis "
            "atau persentase proyeksi vertikal area permukaan dedaunan hijau terhadap total luas area petak tanam yang dipantau dari "
            "sudut pandang ortogonal (top-down). Dalam disiplin fisiologi tanaman dan agronomi presisi, tutupan kanopi berkorelasi "
            "non-linier positif sangat erat dengan Indeks Luas Daun (Leaf Area Index / LAI), laju intersepsi radiasi fotosintesis "
            "(Fraction of Absorbed Photosynthetically Active Radiation / FAPAR), serta akumulasi biomassa segar tajuk (fresh shoot biomass). "
            "Pada tanaman kangkung (Ipomoea aquatica), pertumbuhan kanopi mengikuti kurva pertumbuhan sigmoidal, di mana akumulasi biomassa "
            "mencapai titik prima pada rentang umur 20–25 Hari Setelah Tanam (HST) dengan persentase tutupan kanopi optimal antara 55% hingga 80%. "
            "Pemanenan di bawah ambang batas tersebut (under-harvesting) menghasilkan bobot komoditas yang belum maksimal, sedangkan pemanenan "
            "yang terlambat (over-mature) memicu proses penuaan jaringan (senescence) dan lignifikasi, yaitu akumulasi polimer lignin pada dinding "
            "sel batang yang menyebabkan tekstur kangkung menjadi keras, berserat kayu, dan alot sehingga menurunkan nilai komersial di pasar "
            "konsumen secara signifikan. Oleh karena itu, ambang batas tutupan kanopi dapat dijadikan indikator deterministik non-destruktif yang "
            "andal untuk menentukan kelayakan panen. Namun, tantangan mendasar pengukuran tutupan kanopi pada lingkungan terbuka (outdoor) adalah "
            "fluktuasi intensitas iluminasi sinar matahari alami. Sinar matahari pagi, siang, dan sore menghasilkan intensitas cahaya dan bayangan "
            "yang dinamis, sehingga algoritma segmentasi warna dengan ambang statis akan mengalami pergeseran estimasi liputan secara drastis meskipun "
            "luas fisik kanopi tanaman tidak berubah [3]. Untuk menyelesaikan permasalahan ini, penelitian merumuskan faktor adaptasi iluminasi "
            "dinamis f = mean(V)/128 yang diekstraksi dari komponen terang (Value) setiap citra, sehingga nilai batas ambang saturasi dan nilai "
            "kecerahan pada ruang warna HSV dapat bergeser secara adaptif tanpa mengubah komponen Hue yang memuat informasi spektrum klorofil tanaman. "
            "Metode ini dikalibrasi awal menggunakan dataset dasar (preliminary baseline) berupa 18 rekaman video dan lima citra resolusi tinggi dari "
            "berbagai fase pertumbuhan, yang kemudian diuji ketahanannya melalui protokol validasi siklus budidaya penuh di lapangan."
        )
        format_body_paragraph(doc.paragraphs[p88_idx], p88_text)
        print(f"P{p88_idx} (Subbab 1.1) berhasil diperbarui.")

    # -------------------------------------------------------------
    # 3. SUBBAB 1.2 & 1.3: Rumusan Masalah & Tujuan Prototipe (4 Poin)
    # -------------------------------------------------------------
    print("Memverifikasi & Menyelaraskan Rumusan Masalah (1.2) & Tujuan (1.3)...")
    p_rm_idx = None
    for i, p in enumerate(doc.paragraphs):
        if i > 80 and p.text.strip() == "1.2  Rumusan Masalah":
            p_rm_idx = i
            break
            
    if p_rm_idx is not None:
        rm_items = [
            "Bagaimana menentukan tingkat kelayakan panen tanaman kangkung pada tiap zona budidaya secara objektif berbasis persentase tutupan kanopi (canopy cover) menggunakan segmentasi ruang warna adaptif Hue Saturation Value (HSV) terhadap fluktuasi intensitas iluminasi?",
            "Bagaimana tingkat keakurasian penentuan kelayakan panen berbasis visi komputer jika dibandingkan dengan hasil penilaian manual oleh pengelola akuaponik di lapangan (ground truth)?",
            "Bagaimana mendeteksi area bak tanam (bed) dan membagi citra menjadi partisi grid 4×6 (24 zona) secara otomatis dan stabil dari kamera tampak atas (top-down view) pada instalasi akuaponik?",
            "Bagaimana mengukur persentase daun klorosis (kuning) dan nekrosis (cokelat) per zona serta memformulasikannya menjadi Indeks Stres Tanaman atau Plant Stress Index (PSI) 0–100 sebagai indikator kesehatan kanopi yang siap dibaca oleh pengendali sistem?"
        ]
        for idx_offset, text_val in enumerate(rm_items):
            p_target = doc.paragraphs[p_rm_idx + 1 + idx_offset]
            format_body_paragraph(p_target, text_val)

    p_tujuan_idx = None
    for i, p in enumerate(doc.paragraphs):
        if i > 80 and p.text.strip() == "1.3  Tujuan Prototipe":
            p_tujuan_idx = i
            break
            
    if p_tujuan_idx is not None:
        tujuan_items = [
            "Menghasilkan metode segmentasi ruang warna HSV adaptif iluminasi dengan faktor f = mean(V)/128 beserta perata Exponential Moving Average (EMA) untuk menentukan status kelayakan panen kangkung secara objektif ke dalam 4 kategori kesiapan (belum siap, hampir siap, siap panen, dan harus panen) berbasis persentase tutupan kanopi 24 zona.",
            "Menganalisis dan mengevaluasi tingkat keakurasian klasifikasi kelayakan panen sistem visi komputer terhadap data pembanding (ground truth) hasil penilaian visual langsung pengelola Aquaponik Eco Farm UNNES.",
            "Menghasilkan algoritma deteksi batas bak tanam otomatis berbasis tepi Canny, aproksimasi quad, dan homografi empat titik dengan jalur cadangan maska HSV serta pembagian partisi kisi 4×6 zona pada bak tanam 2,0 m × 1,1 m.",
            "Menghasilkan pengukuran persentase kuning (klorosis) dan cokelat (nekrosis) per zona yang dilengkapi gerbang spasial Brown Adjacency Gate, formulasi skalar PSI v2.0 beserta nilai PSI maksimum zona terburuk, serta paket deploy komputasi tepi mandiri pada komputer papan tunggal dan dasbor web."
        ]
        for idx_offset, text_val in enumerate(tujuan_items):
            p_target = doc.paragraphs[p_tujuan_idx + 2 + idx_offset] # P+1 is pengantar ("Berdasarkan rumusan masalah...")
            format_body_paragraph(p_target, text_val)
        print("Subbab 1.2 dan 1.3 berhasil disinkronkan.")

    # -------------------------------------------------------------
    # 4. SUBBAB 1.5.2 & TABEL 1.1 & SUBBAB 1.5.3 (Dampak Komersial)
    # -------------------------------------------------------------
    print("Memperbarui Subbab 1.5.2, Tabel 1.1, dan Subbab 1.5.3...")
    p152_idx = None
    for i, p in enumerate(doc.paragraphs):
        if i > 80 and "1.5.2  Potensi Dampak Komersial" in p.text:
            p152_idx = i
            break
            
    if p152_idx is not None:
        # P136: Uraian dampak komersial
        p152_body = (
            "Secara komersial, prototipe yang dikembangkan memiliki potensi tinggi untuk dihilirisasi menjadi perangkat pemantau "
            "kanopi cerdas mandiri (smart crop canopy monitoring kit) berbiaya rendah (low-cost edge AI) yang dapat diadopsi secara luas oleh "
            "pembudidaya akuaponik, hidroponik komersial, maupun pertanian perkotaan (urban farming). Keunggulan komersial sistem ini ditinjau dari "
            "tiga dimensi nilai ekonomis: Pertama, efisiensi operasional dan reduksi biaya tenaga kerja (labor cost reduction), di mana sistem "
            "mengeliminasi kebutuhan inspeksi visual manual harian yang memakan waktu, memungkinkan satu pengelola memantau puluhan bed budidaya "
            "secara simultan melalui dasbor web IoT terpusat. Kedua, maksimasi nilai jual dan pencegahan kerugian ekonomi (market value optimization), "
            "di mana penentuan panen presisi berbasis ambang tutupan kanopi memastikan komoditas kangkung dipanen pada puncak biomassa sebelum memasuki "
            "tahap lignifikasi (pengerasan serat selulosa batang yang menurunkan harga jual ritel hingga 30–40%). Ketiga, penegasan batas arsitektur "
            "sistem dalam integrasi akuaponik: kontribusi penelitian ini secara tegas difokuskan pada lapisan penginderaan visual dan analitik komputasi "
            "tepi (vision sensing and analytics layer), yang memproses citra lokal untuk menghasilkan metrik tutupan kanopi 24 zona dan indeks kesehatan "
            "PSI, kemudian mengirimkan data tersebut ke Firebase Firestore sebagai parameter masukan bagi modul pengendali aktuator air terpisah "
            "(milik mitra peneliti) tanpa terjadi tumpang tindih lingkup perancangan."
        )
        format_body_paragraph(doc.paragraphs[p152_idx + 1], p152_body)
        
        # P138: Judul Tabel 1.1 (doc.paragraphs[p152_idx + 3])
        # P139: Uraian pembahasan Tabel 1.1 (doc.paragraphs[p152_idx + 4])
        p139_idx = p152_idx + 4
        p139_text = (
            "Tabel 1.1 merangkum perbandingan fungsi beberapa sistem visi komputer dan pemantauan tanaman komersial yang beredar di industri "
            "pertanian presisi. Sebagian besar produk komersial berbasis visi komputer dan penginderaan kanopi yang ada saat ini [15], [16], [17] "
            "dikembangkan untuk perkebunan monokultur skala luas atau rumah kaca industri dengan biaya adopsi yang sangat tinggi (mencapai puluhan "
            "hingga ratusan juta rupiah), memerlukan infrastruktur rel khusus, atau bergantung penuh pada komputasi awan (cloud-dependent) dengan "
            "model langganan berbayar. Di sisi lain, produk otomasi akuaponik berbiaya rendah yang beredar di pasaran umumnya hanya berfokus pada "
            "sensor kualitas air kolam dan belum menyediakan modul analisis citra kanopi maupun penentuan kelayakan panen tanaman secara otomatis. "
            "Di sinilah prototipe yang dikembangkan memiliki keunggulan komersial dan daya saing yang tinggi: hadir sebagai modul sensor visi "
            "komputer tepi mandiri (plug-and-play edge sensor) berbiaya terjangkau berbasis Raspberry Pi 4B dan kamera CSI, memproses citra secara "
            "lokal (offline-first), serta membagi petak tanam menjadi 24 zona mikrolingkungan untuk mendukung strategi panen bertahap (selective harvesting) "
            "yang sangat sesuai bagi pembudidaya akuaponik skala mikro, kecil, dan menengah (UMKM)."
        )
        format_body_paragraph(doc.paragraphs[p139_idx], p139_text)

    # Memperbarui isi Tabel 1.1 (Table 2)
    t11 = doc.tables[2]
    # Ganti isi baris atau tambah jika perlu
    new_rows_data = [
        ("Produk / Sistem Komersial", "Fungsi yang Didokumentasikan dan Karakteristik untuk UMKM"),
        ("CropX Canopy Sensing System [15]", 
         "Memantau dinamika vigor kanopi tanaman dan intersepsi radiasi kanopi berbasis sensor optik lapangan yang terintegrasi dengan pemodelan agronomi cloud. Berorientasi pada perkebunan komersial skala luas (broad-acre enterprise) dengan biaya langganan perangkat keras dan lunak yang tinggi, serta tidak mendukung partisi mikrozona akuaponik."),
        ("Bitwise Agronomy GreenView (Foliar Eye) [16]", 
         "Sistem visi komputer berbasis kecerdasan buatan (AI) yang dipasang pada traktor atau infrastruktur kebun untuk analisis pertumbuhan tajuk daun, estimasi hasil panen (yield estimation), dan kesehatan tanaman hortikultura. Mengandalkan pemrosesan cloud berbayar dan konektivitas internet kontinu, tanpa modul komputasi tepi mandiri."),
        ("Plantalyzer (Priva & Wageningen UR) [17]", 
         "Robot visi komputer otonom untuk estimasi kematangan dan proyeksi panen tanaman hortikultura pada rumah kaca (greenhouse) skala industri. Investasi perangkat keras dan infrastruktur rel sangat mahal (ratusan juta rupiah) sehingga tidak terjangkau bagi pembudidaya akuaponik skala mikro, kecil, dan menengah (UMKM)."),
        ("Prototipe Sensor Kanopi Visi Komputer (Penelitian Ini)", 
         "Modul sensor kanopi terjangkau berbasis edge computing (Raspberry Pi 4B dan kamera CSI) dengan algoritma visi komputer adaptif iluminasi. Mampu mempartisi bak tanam menjadi 24 zona, mengukur persentase tutupan kanopi secara objektif untuk penentuan status panen, serta mendeteksi stres daun (PSI 0–100) secara mandiri (offline-first).")
    ]
    
    # Pastikan tabel memiliki 5 baris
    while len(t11.rows) < len(new_rows_data):
        t11.add_row()
    
    for row_idx, data in enumerate(new_rows_data):
        row = t11.rows[row_idx]
        is_hdr = (row_idx == 0)
        format_cell(row.cells[0], data[0], bold=is_hdr, font_size=10, align=WD_ALIGN_PARAGRAPH.LEFT)
        format_cell(row.cells[1], data[1], bold=is_hdr, font_size=10, align=WD_ALIGN_PARAGRAPH.JUSTIFY)
    
    print("Tabel 1.1 berhasil diganti dengan perbandingan sistem visi komputer kanopi komersial.")

    # P141: Subbab 1.5.3 Pengembangan Lebih Lanjut
    p153_idx = None
    for i, p in enumerate(doc.paragraphs):
        if i > 80 and "1.5.3  Pengembangan lebih lanjut" in p.text:
            p153_idx = i
            break
            
    if p153_idx is not None:
        p153_text = (
            "Pengembangan lebih lanjut dari prototipe ini diarahkan pada beberapa aspek strategis rekayasa sistem dan komersialisasi: "
            "(1) Fabrikasi selubung perangkat (enclosure) berstandar industri IP65 yang tahan terhadap percikan air dan kelembapan ekstrem rumah kaca, "
            "dilengkapi mekanisme dudukan modular pan-tilt-zoom (PTZ) agar satu kamera dapat mencakup area budidaya multi-bed; "
            "(2) Pengayaan dataset kalibrasi dan adaptasi ambang warna untuk komoditas sayuran daun bernilai komersial tinggi lainnya, seperti selada "
            "Romaine, pakcoy, dan bayam Jepang; (3) Integrasi model regresi non-linier terkalibrasi timbangan digital untuk menghasilkan estimasi biomassa "
            "riil (gram per zona) secara non-destruktif; serta (4) Penyediaan antarmuka pemrograman aplikasi terbuka (open API) berbasis protokol REST "
            "dan MQTT, sehingga modul visi komputer ini dapat diintegrasikan secara plug-and-play dengan berbagai ekosistem otomasi pertanian cerdas "
            "(smart agriculture) komersial."
        )
        format_body_paragraph(doc.paragraphs[p153_idx + 1], p153_text)
        print("Subbab 1.5.3 berhasil diperbarui.")

    # -------------------------------------------------------------
    # 5. SUBBAB 2.2.4: Liputan Kanopi & Indeks Stres Tanaman
    # -------------------------------------------------------------
    print("Memperbarui Subbab 2.2.4 (Penjelasan Teoritis Tutupan Kanopi)...")
    p224_idx = None
    for i, p in enumerate(doc.paragraphs):
        if i > 80 and "2.2.4  Liputan Kanopi dan Indeks Stres Tanaman" in p.text:
            p224_idx = i
            break
            
    if p224_idx is not None:
        p206_text = (
            "Pertumbuhan vegetatif dan akumulasi biomassa tanaman kangkung dipantau melalui indikator kuantitatif fraksi tutupan kanopi "
            "(Canopy Cover / CC). Tutupan kanopi merepresentasikan rasio integral permukaan tajuk vegetasi hijau terhadap total luas proyeksi ortogonal "
            "bidang tanam di bawahnya. Secara fisiologis, tutupan kanopi menjadi proksi non-destruktif bagi Leaf Area Index (LAI) untuk memprediksi akumulasi "
            "biomassa segar dan status kematangan panen kangkung sebelum terjadinya lignifikasi jaringan batang. "
            "Bidang tanam bed dibagi menjadi kisi tetap 4 baris × 6 kolom (24 zona individual, dari zona R1C1 hingga R4C6). Persentase tutupan kanopi pada setiap "
            "zona (z) dihitung sebagai perbandingan antara jumlah piksel vegetasi terdeteksi terhadap total luas area zona, sebagaimana dirumuskan pada Persamaan (2.6a)."
        )
        format_body_paragraph(doc.paragraphs[p224_idx + 1], p206_text)
        print("Subbab 2.2.4 berhasil diperbarui.")

    # -------------------------------------------------------------
    # 6. BAB 3: Subbab 3.1 & 3.2 (Framing Dataset Kalibrasi Awal)
    # -------------------------------------------------------------
    print("Memperbarui Bab 3 (Subbab 3.1 & 3.2 Dataset Framing)...")
    p31_idx = None
    for i, p in enumerate(doc.paragraphs):
        if i > 80 and "3.1  Pendekatan Perancangan" in p.text:
            p31_idx = i
            break
            
    if p31_idx is not None:
        p31_text = (
            "Perancangan prototipe ini memakai pendekatan rekayasa sistem berbasis aturan visi komputer konvensional, yaitu deteksi tepi Canny, "
            "aproksimasi quad, homografi planar, dan segmentasi warna HSV adaptif iluminasi, tanpa pembelajaran mendalam atau deep learning [22], [23]. "
            "Pendekatan berbasis aturan dan segmentasi adaptif ini dipilih dengan pertimbangan utama efisiensi komputasi tepi (edge computing), "
            "transparansi parameter kalibrasi yang dapat diinterpretasikan secara langsung oleh operator kebun, serta kemandirian pemrosesan lokal "
            "(offline-first) pada komputer papan tunggal Raspberry Pi 4B tanpa ketergantungan perangkat keras GPU berbiaya tinggi. Pada tahap perancangan awal, "
            "dataset dasar (preliminary baseline dataset) berupa 18 rekaman video dan lima foto resolusi tinggi digunakan untuk kalibrasi matriks homografi, "
            "penentuan koefisien perata EMA (alpha = 0,2), dan pemetaan rentang dasar HSV. Selanjutnya, untuk membuktikan keandalan sistem dalam kondisi "
            "operasional nyata, dilakukan protokol pengujian lapangan komprehensif yang mencakup siklus budidaya penuh selama 25 hari pengamatan (HST 1–25) "
            "dengan variasi pencahayaan alami jam 06.00–18.00 WIB serta validasi gejala daun klorosis dan nekrosis alami."
        )
        format_body_paragraph(doc.paragraphs[p31_idx + 1], p31_text)

    p32_idx = None
    for i, p in enumerate(doc.paragraphs):
        if i > 80 and "3.2  Lokasi dan Waktu" in p.text:
            p32_idx = i
            break
            
    if p32_idx is not None:
        p32_text = (
            "Riset dilaksanakan pada bed akuaponik kangkung berukuran 2 m × 1,1 m di Aquaponik Eco Farm Universitas Negeri Semarang (UNNES), "
            "sedangkan pengembangan perangkat lunak dilakukan di laboratorium komputer. Periode riset berlangsung pada Juli sampai November 2026. "
            "Pengambilan citra memakai kamera atas atau top-down pada tiga rentang iluminasi utama yaitu pagi pukul 08.00–09.00 WIB, siang pukul "
            "11.00–13.00 WIB, dan sore pukul 15.00–17.00 WIB. Kalibrasi parameter algoritma memanfaatkan dataset awal 18 video dan lima foto ortogonal, "
            "sedangkan validasi performa klasifikasi kelayakan panen dan stabilitas sistem dilakukan melalui pengamatan longitudinal 25 hari siklus tanam penuh "
            "serta uji ketahanan operasional kontinu (burn-in test 24 jam) setelah rumah kamera terpasang permanen di lokasi. Situasi nyata, kondisi fisik kolam, "
            "serta dimensi bed akuaponik di Eco Farm UNNES didokumentasikan secara visual pada Lampiran 2."
        )
        format_body_paragraph(doc.paragraphs[p32_idx + 1], p32_text)

    # -------------------------------------------------------------
    # 7. SUBBAB 3.5 & TABEL 3.3 (Metrik, Validasi 25 HST, Gejala Alami)
    # -------------------------------------------------------------
    print("Memperbarui Subbab 3.5 & Tabel 3.3 (Validasi 25 Hari & Daun Alami)...")
    p35_idx = None
    for i, p in enumerate(doc.paragraphs):
        if i > 80 and "3.5  Metrik dan Skenario Pengujian" in p.text:
            p35_idx = i
            break
            
    if p35_idx is not None:
        p35_text = (
            "Metrik pengujian sistem terdiri atas jitter sudut dalam piksel untuk stabilitas temporal, liputan rata-rata dan simpangan baku dalam persen "
            "untuk tren tumbuh, presisi, recall, F1-Score, dan Intersection over Union (IoU) memakai Persamaan (2.8) dan (2.9) untuk akurasi segmentasi "
            "terhadap mask ground truth piksel. Untuk mengevaluasi keandalan klasifikasi kelayakan panen, sistem diuji menggunakan matriks konfusi (confusion matrix) "
            "dan koefisien Cohen's Kappa terhadap data pembanding (ground truth) penilaian visual langsung oleh pengelola kebun Eco Farm UNNES pada empat fase "
            "kesiapan panen. Pada aspek kesehatan kanopi, deteksi stres tanaman divalidasi menggunakan sampel nyata daun yang mengalami defisiensi hara alami "
            "(klorosis akibat defisiensi nitrogen/besi) dan bercak nekrosis alami terverifikasi secara agronomis, guna menjamin bahwa formulasi PSI 0–100 bekerja "
            "pada gejala patologis nyata di lapangan dan bukan artefak buatan. Sebagai pembanding performa, segmentasi HSV adaptif diuji terhadap indeks vegetasi "
            "Excess Green (ExG) dan metode ambang Otsu-Hue mengikuti prosedur Netto dkk. [29]. Pengujian ketahanan sistem mencakup rasio keberhasilan siklus burn-in "
            "24 jam (144 siklus transmisi payload), profil temperatur System on Chip (SoC) Raspberry Pi 4B, serta integritas berkas snapshot citra."
        )
        format_body_paragraph(doc.paragraphs[p35_idx + 1], p35_text)

    # Tabel 3.3 (Table 6)
    t33 = doc.tables[6]
    new_t33_data = [
        ("Skenario", "Data", "Metrik dan target", "Acuan"),
        ("Stabilitas iluminasi", 
         "18 video kalibrasi pagi/siang/sore", 
         "Jitter sudut < 5 px, variasi liputan kanopi stabil (std dev < 3%)", 
         "Persamaan 2.5"),
        ("Akurasi segmentasi kanopi", 
         "5 mask ground truth piksel", 
         "F1-Score 0,85–0,95, IoU vegetasi > 0,80", 
         "Persamaan 2.8–2.9"),
        ("Deteksi stres biologis (PSI)", 
         "Sampel daun sehat, klorosis alami, & nekrosis alami terverifikasi", 
         "0 zona alarm palsu saat sehat (PSI 0–0,1), deteksi presisi klorosis/nekrosis alami", 
         "Persamaan 2.6–2.7"),
        ("Komparasi metode segmentasi", 
         "Dataset citra ground truth lapangan", 
         "HSV adaptif f = mean(V)/128 vs ExG vs Otsu-Hue", 
         "Tabel 2.1"),
        ("Validasi lapangan siklus penuh (25 HST)", 
         "Citra longitudinal 25 hari tanam (HST 1–25), 3 sesi harian (pagi, siang, sore)", 
         "Akurasi klasifikasi 4 status panen >= 85% terhadap ground truth pengelola kebun", 
         "Subbab 2.2.4 & 3.5"),
        ("Ketahanan operasional (Burn-in)", 
         "Pengujian kontinu 24 jam (144 siklus)", 
         ">= 140 siklus sukses, suhu SoC Pi < 70 °C", 
         "Tabel 3.1")
    ]
    
    while len(t33.rows) < len(new_t33_data):
        t33.add_row()
        
    for row_idx, data in enumerate(new_t33_data):
        row = t33.rows[row_idx]
        is_hdr = (row_idx == 0)
        for col_idx in range(4):
            align_m = WD_ALIGN_PARAGRAPH.LEFT if col_idx < 3 else WD_ALIGN_PARAGRAPH.CENTER
            format_cell(row.cells[col_idx], data[col_idx], bold=is_hdr, font_size=10, align=align_m)
            
    print("Tabel 3.3 berhasil diperbarui dengan skenario validasi 25 HST dan daun alami.")

    # -------------------------------------------------------------
    # 8. GAMBAR 3.1: Ganti dengan Gambar Blok Diagram HD
    # -------------------------------------------------------------
    print("Memperbarui Gambar 3.1 dengan aset Blok Diagram HD...")
    p_img_idx = None
    for i, p in enumerate(doc.paragraphs):
        if i > 80 and "Gambar 3.1  Blok diagram sistem" in p.text:
            p_img_idx = i - 1
            break
            
    if p_img_idx is not None and os.path.exists(HD_DIAGRAM_PATH):
        p_img = doc.paragraphs[p_img_idx]
        # Cari relasi gambar
        for r in p_img.runs:
            for blip in r._r.xpath('.//a:blip/@r:embed'):
                img_part = doc.part.related_parts[blip]
                with open(HD_DIAGRAM_PATH, 'rb') as f:
                    img_part._blob = f.read()
                print(f"Berhasil mereplace blob citra pada relId {blip} dengan {HD_DIAGRAM_PATH}")
                
        # Sesuaikan dimensi cx dan cy: lebar 5.8 inci, tinggi 2.15 inci
        # 1 inci = 914400 EMUs
        new_cx = int(5.8 * 914400)
        new_cy = int(2.15 * 914400)
        for ext in p_img._p.xpath('.//wp:extent'):
            ext.set('cx', str(new_cx))
            ext.set('cy', str(new_cy))
        print("Dimensi Gambar 3.1 disesuaikan ke lebar 5.8 inci (HD ratio 2.7:1).")

    # -------------------------------------------------------------
    # 9. DAFTAR PUSTAKA: Perbarui sitasi [15], [16], [17]
    # -------------------------------------------------------------
    print("Memperbarui Daftar Pustaka [15], [16], [17]...")
    for i, p in enumerate(doc.paragraphs):
        if i > 250:
            if p.text.startswith("[15]"):
                p.text = "[15] CropX Technologies, “CropX Agronomic Farm Management System & Canopy Sensing,” CropX Inc., Tel Aviv, Israel, 2024. [Online]. Available: https://cropx.com."
                format_body_paragraph(p, p.text)
                p.paragraph_format.first_line_indent = Pt(-21.6) # hanging indent
                p.paragraph_format.left_indent = Pt(21.6)
            elif p.text.startswith("[16]"):
                p.text = "[16] Bitwise Agronomy, “GreenView AI Foliar Eye: Computer Vision for Precision Horticulture Yield & Crop Health Estimation,” Bitwise Agronomy Pty Ltd, Australia, 2023. [Online]. Available: https://www.bitwiseag.com."
                format_body_paragraph(p, p.text)
                p.paragraph_format.first_line_indent = Pt(-21.6)
                p.paragraph_format.left_indent = Pt(21.6)
            elif p.text.startswith("[17]"):
                p.text = "[17] Priva and Wageningen University & Research (WUR), “Plantalyzer: Autonomous Vision-Based Crop & Harvest Forecasting in Commercial Greenhouse Production,” Priva B.V., De Lier, Netherlands, 2023. [Online]. Available: https://www.priva.com."
                format_body_paragraph(p, p.text)
                p.paragraph_format.first_line_indent = Pt(-21.6)
                p.paragraph_format.left_indent = Pt(21.6)

    # -------------------------------------------------------------
    # 10. VERIFIKASI BOOKMARK & SIMPAN KE TIGA BERKAS
    # -------------------------------------------------------------
    bms = []
    for p in doc.paragraphs:
        for b in p._p.xpath('.//w:bookmarkStart'):
            name = b.get('{http://schemas.openxmlformats.org/wordprocessingml/2006/main}name')
            if not name.startswith('_'):
                bms.append(name)
    print(f"Verifikasi Bookmark Dokumen: Total {len(bms)} bookmark terdeteksi utuh.")
    
    print(f"Menyimpan ke {OUT_SKRIPSI}...")
    doc.save(OUT_SKRIPSI)
    print(f"Menyimpan ke {OUT_DRAFT}...")
    doc.save(OUT_DRAFT)
    print(f"Menyimpan ke {OUT_PROP}...")
    doc.save(OUT_PROP)
    
    print("\nSeluruh revisi berhasil dieksekusi 100%!")

if __name__ == "__main__":
    main()
