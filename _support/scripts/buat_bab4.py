"""
Menyusun naskah BAB IV HASIL DAN PEMBAHASAN -> docs/BAB4_HASIL_DAN_PEMBAHASAN.docx

Gaya (style, margin, header/footer) diwarisi dari docs/PROPOSAL_...docx agar
dapat digabung langsung ke naskah skripsi. Angka diambil dari files/output/
(hasil skrip uji), grafik dari _support/images/bab4_*.png
(buat dengan buat_grafik_bab4.py terlebih dahulu).

Bagian yang datanya belum tersedia (uji lapangan) ditandai sorotan kuning.

    python _support/scripts/buat_grafik_bab4.py
    python _support/scripts/buat_bab4.py
"""
import csv
import json
import sys
from pathlib import Path

import qrcode
from docx import Document
from docx.oxml.ns import qn
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parent))
from docx_naskah import Penulis  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
TEMPLATE = ROOT / "docs" / "PROPOSAL_PROTOTIPE_FELIX_ENRIQUE_2305110019.docx"
OUT_DOC = ROOT / "docs" / "BAB4_HASIL_DAN_PEMBAHASAN.docx"
IMG = ROOT / "_support" / "images"
OUT = ROOT / "files" / "output"
REPO = "https://github.com/FIllxe/kangkung-cv-aquaponik"
QR_CM = 1.7          # lebar satu QR di naskah (konsisten seluruh bab)


def koma(x, nd=2):
    return f"{x:.{nd}f}".replace(".", ",")


def blob(path):
    return f"{REPO}/blob/main/{path}"


# ── QR code gabungan (berlabel) ──────────────────────────────────────────────
def buat_qr(nama, item):
    """item: [(label, url)] -> PNG gabungan berlabel; kembalikan (path, lebar_cm)."""
    font = ImageFont.truetype("C:/Windows/Fonts/times.ttf", 44)
    tiles = []
    for label, url in item:
        q = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M,
                          box_size=10, border=1)
        q.add_data(url)
        q.make(fit=True)
        im = q.make_image(fill_color="black", back_color="white").convert("RGB")
        im = im.resize((400, 400), Image.NEAREST)
        t = Image.new("RGB", (400, 460), "white")
        t.paste(im, (0, 0))
        d = ImageDraw.Draw(t)
        w = d.textlength(label, font=font)
        d.text(((400 - w) / 2, 405), label, fill="black", font=font)
        tiles.append(t)
    gap = 30
    W = len(tiles) * 400 + (len(tiles) - 1) * gap
    out = Image.new("RGB", (W, 460), "white")
    for i, t in enumerate(tiles):
        out.paste(t, (i * (400 + gap), 0))
    p = IMG / f"qr_bab4_{nama}.png"
    out.save(p)
    return p, QR_CM * W / 400


def dokumen_kosong():
    d = Document(TEMPLATE)
    body = d.element.body
    for el in list(body):
        if el.tag != qn("w:sectPr"):
            body.remove(el)
    return d


def main():
    seg = {r["Gambar"].replace(".jpg", ""): r
           for r in csv.DictReader(open(OUT / "evaluasi_segmentasi.csv",
                                        encoding="utf-8"))}
    jit = {r["sumber"]: r for r in csv.DictReader(
        open(OUT / "uji_jitter_video_ponsel.csv", encoding="utf-8"))}
    J = jit["RATA-RATA"]
    run = json.load(open(OUT / "uji_jitter_runtun.json"))
    st = json.load(open(OUT / "uji_status_cc_gt.json"))
    psi = json.load(open(OUT / "uji_psi_gt.json"))
    P = psi["ringkasan"]
    bi = json.load(open(OUT / "uji_burnin_pralapangan.json"))

    def rata(k):
        return sum(float(r[k]) for r in seg.values()) / len(seg)

    d = dokumen_kosong()
    w = Penulis(d)

    # ════════════════════════════════════════════════════════════════════
    w.judul_bab("BAB IV", "HASIL DAN PEMBAHASAN")
    w.paragraf(
        "Bab ini menyajikan hasil pengujian prototipe sesuai enam skenario pada "
        "Tabel 3.3, yaitu stabilitas geometri deteksi bed, akurasi segmentasi "
        "kanopi, komparasi metode segmentasi, klasifikasi kelayakan panen per "
        "zona, deteksi stres tanaman melalui PSI v2.0, dan ketahanan operasional "
        "perangkat. Sumber data dan status setiap pengujian dirangkum pada "
        "Tabel 4.1. Seluruh pengujian berbasis citra memakai {i:pipeline} yang "
        "sama dengan modul komputasi tepi pada Raspberry Pi 4B, sehingga hasil "
        "pengujian di laptop berlaku pula untuk perangkat di lapangan.")
    w.keterangan_tabel("Tabel 4.1  Sumber data dan status pengujian prototipe.")
    w.tabel(
        ["Skenario (Tabel 3.3)", "Data yang digunakan", "Status"],
        [["Stabilitas geometri", "18 video ponsel (4.950 {i:frame})", "Selesai"],
         ["", "{i:Frame} webcam terpasang statis di atas bed", "{h:Menunggu}"],
         ["Akurasi segmentasi", "6 citra ponsel + {i:mask ground truth}", "Selesai"],
         ["", "≥ 12 citra webcam lapangan + {i:mask ground truth}", "{h:Menunggu}"],
         ["Komparasi metode", "6 citra ponsel + {i:mask ground truth}", "Selesai"],
         ["Klasifikasi kelayakan panen", "144 zona terhadap CC {i:ground truth}",
          "Selesai"],
         ["", "Penilaian visual pengelola 25 HST", "{h:Menunggu}"],
         ["Deteksi stres (PSI)", "140 zona terhadap {i:mask} klorosis/nekrosis",
          "Selesai"],
         ["", "Sampel klorosis dan nekrosis alami", "{h:Menunggu}"],
         ["Ketahanan operasional", "{i:Burn-in} pra-lapangan 24,1 jam", "Selesai"],
         ["", "{i:Burn-in} 24 jam di lokasi bed", "{h:Menunggu}"]],
        [4.2, 7.6, 2.4], ukuran=10)
    w.paragraf(
        "Pengujian berstatus selesai pada Tabel 4.1 memakai dataset kalibrasi "
        "kamera ponsel dan perangkat Raspberry Pi yang dioperasikan di "
        "laboratorium. Pengujian berstatus menunggu memerlukan webcam yang "
        "telah terpasang permanen di atas bed Aquaponik Eco Farm UNNES selama "
        "satu siklus tanam 25 hari setelah tanam (HST). {h:[Bagian bertanda "
        "kuning dilengkapi setelah pengamatan lapangan selesai.]}")

    # ── 4.1 Stabilitas geometri ────────────────────────────────────────────
    h = w.subbab("4.1  Stabilitas Geometri Deteksi Bed")
    qp, ql = buat_qr("jitter", [("Data", blob("files/output/uji_jitter_video_ponsel.csv")),
                                ("Kode", blob("files/uji_jitter.py"))])
    w.qr_pojok(h, qp, ql)
    n_lolos = sum(1 for k, r in jit.items()
                  if k != "RATA-RATA" and float(r["jitter_f2f_ema"]) < 5)
    turun = 100 * (1 - float(J["jitter_f2f_ema"]) / float(J["jitter_f2f_raw"]))
    w.paragraf(
        "Stabilitas geometri diuji pada 18 video kalibrasi yang direkam dengan "
        "kamera ponsel dari sudut pandang tampak atas. Dari setiap video diambil "
        "maksimal 300 {i:frame} (setiap {i:frame} kedua dari rekaman 60 fps) "
        f"sehingga total {int(J['frame']):,} {{i:frame}} dianalisis. ".replace(",", ".") +
        "Keempat titik sudut bed dideteksi pada setiap {i:frame} dengan tepi "
        "Canny dan aproksimasi {i:quad} (Persamaan 2.1–2.3), kemudian {i:jitter} "
        "sudut dihitung dengan Persamaan (2.10) untuk koordinat mentah dan "
        "koordinat hasil perataan EMA α = 0,2 (Persamaan 2.5). Bed berhasil "
        f"terdeteksi pada {koma(float(J['deteksi_ok_pct']), 1)}% {{i:frame}}. "
        "Kegagalan deteksi terbesar terjadi pada video IMG_4209 "
        f"({koma(float(jit['IMG_4209.MOV']['deteksi_ok_pct']), 1)}% {{i:frame}} "
        "terdeteksi), yaitu video dengan kanopi sangat rapat yang menutupi "
        "sebagian tepi bed.")
    w.paragraf(
        "Gambar 4.1 membandingkan {i:jitter} sudut tanpa dan dengan perataan "
        "EMA pada setiap video. Perataan EMA menurunkan rerata {i:jitter} dari "
        f"{koma(float(J['jitter_f2f_raw']))} piksel menjadi "
        f"{koma(float(J['jitter_f2f_ema']))} piksel atau berkurang "
        f"{koma(turun, 1)}%. Persentil ke-95 pergeseran antar-{{i:frame}} turun "
        f"dari {koma(float(J['p95_f2f_raw']))} piksel menjadi "
        f"{koma(float(J['p95_f2f_ema']))} piksel, sehingga lonjakan posisi sudut "
        f"teredam dengan konsisten. Sebanyak {n_lolos} dari 18 video memenuhi "
        "target {i:jitter} < 5 piksel pada Tabel 3.3, yaitu IMG_4330 (1,81 "
        "piksel), IMG_4806 (3,66 piksel), IMG_4925 (4,30 piksel), IMG_4601 "
        "(4,51 piksel), dan IMG_5076 (4,79 piksel).")
    w.gambar(IMG / "bab4_jitter_per_video.png", 15.0,
             "Gambar 4.1  {i:Jitter} sudut bed tanpa dan dengan perataan EMA "
             "pada 18 video kalibrasi.")
    w.paragraf(
        "Pola pergeseran sudut terhadap waktu ditunjukkan Gambar 4.2 untuk "
        "video IMG_5159. Koordinat mentah berpindah hingga lebih dari 150 piksel "
        "antara dua {i:frame} berurutan karena kontur terbesar hasil deteksi "
        "Canny berganti di antara beberapa kandidat tepi, misalnya tepi rakit "
        "dan tepi bak. Perataan EMA menahan perpindahan tersebut sehingga rerata "
        f"pergeseran turun dari {koma(run['f2f_raw'])} piksel menjadi "
        f"{koma(run['f2f_ema'])} piksel. Video ponsel direkam dengan tangan, "
        "sehingga nilai {i:jitter} pada Gambar 4.1 dan Gambar 4.2 juga memuat "
        "gerak kamera yang sesungguhnya. Pada webcam yang terpasang statis, "
        "seluruh pergeseran sudut berasal dari derau deteksi, sehingga nilai "
        "{i:jitter} operasional diukur ulang dari {i:frame} webcam di lokasi "
        "bed. {h:[Hasil uji }{hi:jitter}{h: webcam di bed: … piksel (tanpa EMA) dan "
        "… piksel (dengan EMA) pada sesi pagi, siang, dan sore.]}")
    w.gambar(IMG / "bab4_jitter_runtun.png", 15.0,
             "Gambar 4.2  Pergeseran sudut bed antar-{i:frame} pada video "
             "IMG_5159 tanpa dan dengan perataan EMA.")

    # ── 4.2 Segmentasi ─────────────────────────────────────────────────────
    h = w.subbab("4.2  Kinerja Segmentasi Kanopi")
    qp, ql = buat_qr("segmentasi", [
        ("Dataset", f"{REPO}/tree/main/dataset_gt"),
        ("Data", blob("files/output/evaluasi_segmentasi.csv")),
        ("Kode", blob("files/evaluasi_segmentasi.py"))])
    w.qr_pojok(h, qp, ql)
    w.paragraf(
        "Akurasi segmentasi diuji pada enam citra bed yang diekstraksi dari "
        "video kalibrasi. Setiap citra telah direktifikasi dengan homografi "
        "empat titik (Persamaan 2.3) menjadi bidang 1200 × 660 piksel yang "
        "setara dengan bed 2,0 m × 1,1 m. {i:Mask} acuan atau {i:ground truth} "
        "(GT) dibuat secara manual per piksel dalam tiga kelas, yaitu tanaman "
        "total, daun kuning (klorosis), dan jaringan cokelat (nekrosis). Air, "
        "rakit {i:styrofoam}, pipa, dan bayangan tidak dianotasi sebagai "
        "tanaman. Metadata waktu pengambilan tidak tersimpan pada citra hasil "
        "ekstraksi video, sehingga kondisi pencahayaan dikelompokkan berdasarkan "
        "rerata kanal {i:Value} ({i:V}) seperti ditunjukkan Tabel 4.2.")
    w.keterangan_tabel("Tabel 4.2  Citra uji segmentasi dan kelompok pencahayaannya.")
    meanv = {"IMG_4209": 153.1, "IMG_4207": 139.8, "IMG_5388": 138.7,
             "IMG_4329": 132.3, "IMG_4643": 120.6, "IMG_4792": 117.7}
    kond = {"IMG_4209": ("Terang", "Rapat"), "IMG_4207": ("Terang", "Rapat"),
            "IMG_5388": ("Sedang", "Rapat–sedang"),
            "IMG_4329": ("Sedang", "Bibit jarang, air terlihat"),
            "IMG_4643": ("Redup", "Jarang, terdapat klorosis"),
            "IMG_4792": ("Redup", "Jarang, terdapat klorosis")}
    w.tabel(["Citra", "Rerata {i:V}", "Pencahayaan", "Kondisi kanopi",
             "CC GT (%)"],
            [[s, koma(meanv[s], 1), kond[s][0], kond[s][1],
              koma(float(seg[s]["GT_Coverage(%)"]))] for s in meanv],
            [2.3, 2.0, 2.4, 5.0, 2.2], ukuran=10)
    w.paragraf(
        "Kinerja {i:mask} tanaman total, yaitu {i:mask} yang dipakai untuk "
        "menghitung CC per zona (Persamaan 2.6a), diukur dengan presisi, "
        "{i:recall}, skor F1, dan IoU (Persamaan 2.8a–2.9). Gambar 4.3 "
        "menunjukkan bahwa {i:recall} tinggi dan stabil pada seluruh citra "
        f"(rerata {koma(rata('Recall'), 3)}), sehingga hampir seluruh piksel "
        "daun terdeteksi. Pada kanopi rapat (IMG_4209, IMG_4207, dan IMG_5388) "
        "skor F1 mencapai 0,867–0,942 dan memenuhi rentang target 0,85–0,95, "
        "sedangkan IoU pada kanopi rapat dengan pencahayaan terang (0,885–0,891) "
        "melampaui target 0,80. Pada bed dengan tanaman jarang dan permukaan air "
        "yang luas (IMG_4329, IMG_4643, dan IMG_4792), presisi turun menjadi "
        "0,452–0,494 sehingga skor F1 hanya 0,614–0,651. Rerata seluruh citra "
        f"adalah presisi {koma(rata('Precision'), 3)}, skor F1 "
        f"{koma(rata('F1'), 3)}, dan IoU {koma(rata('IoU'), 3)}, sehingga target "
        "Tabel 3.3 belum tercapai secara keseluruhan.")
    w.gambar(IMG / "bab4_segmentasi_per_citra.png", 15.0,
             "Gambar 4.3  Presisi, {i:recall}, skor F1, dan IoU segmentasi "
             "kanopi per citra uji.")
    w.paragraf(
        "Sumber positif palsu diidentifikasi dari peta galat pada Gambar 4.4. "
        "Pada kanopi rapat (baris atas), galat hanya muncul sebagai pita tipis "
        "di tepi bed. Pada bed bibit (baris bawah), positif palsu berasal dari "
        "tiga sumber. Sumber pertama adalah pantulan dan bayangan daun pada "
        "permukaan air yang memiliki {i:Hue} hijau yang sama dengan daun asli. "
        "Sumber kedua adalah air gelap berlumut di tepi bed yang ikut terangkat "
        "oleh peningkatan kontras CLAHE ({i:Contrast Limited Adaptive Histogram "
        "Equalization}) pada kanal {i:V}, sehingga melewati ambang {i:Value} "
        "bawah. Sumber ketiga adalah pelebaran tepi daun akibat operasi "
        "{i:closing} dengan kernel elips 7 × 7 piksel, yang relatif besar "
        "terhadap luas daun bibit yang sempit. Ketiga sumber galat sebanding "
        "dengan luas permukaan air yang tampak, sehingga pengaruhnya kecil pada "
        "kanopi rapat dan besar pada fase bibit. Pada dataset ini kelompok "
        "pencahayaan redup juga berisi bed yang jarang, sehingga penurunan "
        "kinerja pada kelompok redup tidak dapat dikaitkan dengan pencahayaan "
        "saja; kerapatan kanopi merupakan faktor pembaur.")
    w.gambar(IMG / "bab4_peta_galat_segmentasi.png", 15.0,
             "Gambar 4.4  Peta galat segmentasi pada IMG_4207 (atas) dan "
             "IMG_4329 (bawah): hijau = positif benar, merah = positif palsu, "
             "biru = negatif palsu.")
    w.paragraf(
        "Evaluasi per kelas gejala menghasilkan skor F1 yang rendah, yaitu "
        "0,03–0,41 untuk kelas kuning dan 0,00–0,21 untuk kelas cokelat. Luas "
        "kedua kelas pada {i:ground truth} hanya 0–2,0% luas citra, sehingga "
        "selisih beberapa ribu piksel menurunkan metrik secara tajam. Piksel "
        "klorosis dan nekrosis dengan demikian belum terlokalisasi secara "
        "presisi pada tingkat piksel; kemampuan PSI v2.0 sebagai indikator stres "
        "agregat per zona dibahas pada Subbab 4.5. {h:[Tambahkan hasil "
        "segmentasi ≥ 12 citra webcam lapangan.]}")

    # ── 4.3 Komparasi metode ───────────────────────────────────────────────
    h = w.subbab("4.3  Perbandingan dengan Metode ExG dan Otsu-Hue")
    qp, ql = buat_qr("metode", [("Data", blob("files/output/perbandingan_metode.csv")),
                                ("Kode", blob("files/bandingkan_metode.py"))])
    w.qr_pojok(h, qp, ql)
    w.paragraf(
        "Segmentasi HSV adaptif dibandingkan dengan indeks vegetasi ExG dan "
        "ambang Otsu pada kanal {i:Hue} mengikuti prosedur Netto dkk. [29] pada "
        "enam citra dan {i:mask ground truth} yang sama. Agar setara, ketiga "
        "metode dievaluasi pada {i:mask} hijau mentah tanpa penggabungan kelas "
        "kuning dan cokelat, sehingga angka HSV adaptif pada subbab ini sedikit "
        "berbeda dengan Subbab 4.2. Gambar 4.5 menyajikan rerata skor F1 dan IoU "
        "per kelompok pencahayaan serta waktu proses per citra.")
    w.gambar(IMG / "bab4_perbandingan_metode.png", 15.5,
             "Gambar 4.5  Perbandingan HSV adaptif, ExG, dan Otsu-Hue: (a) skor "
             "F1, (b) IoU, dan (c) waktu proses per citra.")
    w.paragraf(
        "HSV adaptif memperoleh rerata skor F1 (0,800) dan IoU (0,685) tertinggi "
        "di antara ketiga metode, masing-masing lebih tinggi 0,141 dan 0,129 "
        "dibanding Otsu-Hue (0,659 dan 0,556) serta 0,289 dan 0,321 dibanding "
        "ExG (0,511 dan 0,364). Waktu prosesnya juga paling singkat, yaitu "
        "3,4 ms per citra dibanding 8,0 ms untuk Otsu-Hue dan 24,4 ms untuk ExG "
        "pada laptop yang sama. Keunggulan HSV adaptif paling besar pada "
        "pencahayaan terang (skor F1 0,944). Pada kondisi tersebut {i:recall} "
        "ExG turun menjadi 0,208 pada IMG_4209 dan 0,113 pada IMG_5388 karena "
        "daun yang terpapar cahaya kuat memiliki selisih kanal hijau terhadap "
        "kanal merah dan biru yang kecil. Otsu-Hue tidak stabil karena ambangnya "
        "bergantung pada bentuk histogram; pada IMG_4329 yang didominasi air, "
        "ambang Otsu jatuh pada posisi yang keliru sehingga skor F1 hanya 0,002.")
    w.paragraf(
        "Pada kelompok redup ketiga metode menghasilkan skor F1 yang hampir "
        "sama (0,649–0,673) dengan presisi yang sama-sama rendah (0,52–0,55). "
        "Hasil ini menunjukkan bahwa kesulitan pada citra jarang tidak khas "
        "untuk HSV adaptif, melainkan berasal dari karakteristik adegan yang "
        "diuraikan pada Gambar 4.4, yaitu pantulan dan air gelap yang berwarna "
        "kehijauan.")

    # ── 4.4 Klasifikasi status ─────────────────────────────────────────────
    h = w.subbab("4.4  Klasifikasi Kelayakan Panen per Zona")
    qp, ql = buat_qr("status", [("Data", blob("files/output/uji_status_cc_gt_zona.csv")),
                                ("Kode", blob("files/uji_status_cc_gt.py"))])
    w.qr_pojok(h, qp, ql)
    w.subbab("4.4.1  Klasifikasi terhadap Tutupan Kanopi {i:Ground Truth}", 3)
    cm = st["matriks_konfusi_baris_gt_kolom_sistem"]
    w.paragraf(
        "Pengaruh galat segmentasi terhadap keputusan panen diuji dengan "
        "membandingkan status setiap zona yang dihitung dari CC {i:ground truth} "
        "dan dari CC sistem. Keenam citra uji dibagi menjadi kisi 4 × 6 sehingga "
        f"diperoleh {st['n_zona']} zona. CC setiap zona dihitung dengan "
        "Persamaan (2.6a), kemudian dipetakan ke empat status menurut ambang "
        "Subbab 2.2.4. Gambar 4.6 menunjukkan sebaran CC sistem terhadap CC "
        "{i:ground truth}. Hampir seluruh titik berada di atas garis ideal; "
        f"rerata selisih CC adalah +{koma(st['bias_cc'])} poin persen. Selisih "
        "terbesar terjadi pada zona dengan CC {i:ground truth} 10–50%, yaitu "
        "zona bibit dan zona dengan permukaan air yang luas, sesuai dengan "
        "sumber positif palsu pada Subbab 4.2.")
    w.gambar(IMG / "bab4_tutupan_zona_gt_vs_sistem.png", 11.0,
             "Gambar 4.6  CC sistem terhadap CC {i:ground truth} pada 144 zona; "
             "garis titik-titik menandai ambang status 25%, 55%, dan 80%.")
    w.paragraf(
        "Matriks konfusi status panen pada Gambar 4.7 memperlihatkan bahwa "
        f"{cm[0][0] + cm[1][1] + cm[2][2] + cm[3][3]} dari {st['n_zona']} zona "
        "diklasifikasikan sama dengan status acuan, sehingga akurasi "
        f"({{i:p}}{{isub:o}}, Persamaan 2.11a) sebesar {koma(st['akurasi_pct'], 1)}%. "
        f"Dengan kesepakatan kebetulan {{i:p}}{{isub:e}} = {koma(st['p_e'], 3)} "
        f"(Persamaan 2.11b), koefisien {{i:κ}} = {koma(st['kappa'], 3)} "
        "(Persamaan 2.11c). Seluruh kesalahan klasifikasi bergeser ke status "
        f"yang lebih tinggi ({koma(st['naik_status_pct'], 1)}% zona) dan tidak "
        "ada zona yang turun status. Kesalahan terbanyak adalah zona belum siap "
        f"yang terbaca hampir siap ({cm[0][1]} zona) dan zona siap panen yang "
        f"terbaca harus segera dipanen ({cm[2][3]} zona). Zona harus segera "
        f"dipanen terklasifikasi benar seluruhnya ({cm[3][3]} zona), karena CC "
        "sistem tidak dapat melebihi 100%.")
    w.gambar(IMG / "bab4_matriks_konfusi_status.png", 9.5,
             "Gambar 4.7  Matriks konfusi empat status kelayakan panen: status "
             "acuan dari CC {i:ground truth} terhadap status sistem (144 zona).")
    akp = st["akurasi_per_citra_pct"]
    w.paragraf(
        "Akurasi per citra berkisar antara "
        f"{koma(min(akp.values()), 1)}% (IMG_4792) dan "
        f"{koma(max(akp.values()), 1)}% (IMG_4207), sehingga target akurasi "
        "≥ 85% belum tercapai pada seluruh citra uji. Hasil ini menunjukkan "
        "bahwa estimasi CC berlebih pada fase bibit menjadi penyebab utama "
        "kesalahan status, bukan ambang klasifikasinya. Koreksi presisi "
        "segmentasi pada permukaan air, misalnya penapisan pantulan dan "
        "pengurangan ukuran kernel morfologi, berpengaruh langsung terhadap "
        "akurasi status panen.")
    w.subbab("4.4.2  Klasifikasi terhadap Penilaian Visual Pengelola", 3)
    w.paragraf(
        "Validasi utama klasifikasi kelayakan panen membandingkan status sistem "
        "dengan penilaian visual pengelola Aquaponik Eco Farm UNNES selama satu "
        "siklus tanam 25 HST. Pengelola mengisi kode status 1–4 untuk setiap "
        "zona R1C1–R4C6 pada lembar penilaian {h:(Lampiran …)} pukul "
        "09.00–10.00 WIB tanpa melihat dasbor, sehingga label acuan bersifat "
        "independen terhadap sistem. Status sistem diambil dari siklus akuisisi "
        "terdekat dengan waktu penilaian. Akurasi dan koefisien Kappa dihitung "
        "dengan Persamaan (2.11a)–(2.11c). {h:[Matriks konfusi, nilai akurasi, }"
        "{hi:κ}{h:, dan grafik CC rata-rata harian HST 1–25 disajikan setelah "
        "pengamatan selesai.]}")

    # ── 4.5 PSI ────────────────────────────────────────────────────────────
    h = w.subbab("4.5  Pengujian Indeks Stres Tanaman PSI v2.0")
    qp, ql = buat_qr("psi", [("Data", blob("files/output/uji_psi_gt_zona.csv")),
                             ("Kode", blob("files/uji_psi_gt.py"))])
    w.qr_pojok(h, qp, ql)
    w.paragraf(
        "PSI acuan dihitung dari {i:mask ground truth} kelas tanaman, kuning, dan "
        "cokelat, sedangkan PSI sistem dihitung dari {i:mask} hasil segmentasi. "
        "Keduanya memakai Persamaan (2.6b) dan (2.6c) dengan bobot 0 untuk "
        "piksel hijau ({i:G}), 0,5 untuk kuning ({i:Y}), dan 1 untuk cokelat "
        f"({{i:B}}). Dari 144 zona, {P['n_zona']} zona memiliki tanaman "
        "{i:ground truth} minimal 2% luas zona dan dianalisis; zona lainnya "
        "dilewati karena PSI tidak terdefinisi tanpa piksel tanaman. Sebanyak "
        f"{P['n_zona_sehat_gt']} zona tidak memiliki piksel klorosis maupun "
        "nekrosis pada {i:ground truth} dan diperlakukan sebagai zona sehat. "
        "Keenam citra uji tergolong sehat, dengan PSI {i:ground truth} tingkat "
        "bed 0–1,18.")
    w.paragraf(
        "Gambar 4.8(a) membandingkan PSI sistem dengan PSI {i:ground truth} per "
        "zona. Rerata selisih absolut adalah "
        f"{koma(P['mae_zona'], 3)} dengan bias +{koma(P['bias_zona'], 3)}, "
        "sehingga sistem cenderung menaksir stres sedikit lebih tinggi. Gambar "
        f"4.8(b) menunjukkan bahwa {round(P['sehat_lolos_0_1_pct'] * P['n_zona_sehat_gt'] / 100)} "
        f"dari {P['n_zona_sehat_gt']} zona sehat ({koma(P['sehat_lolos_0_1_pct'], 1)}%) "
        "memiliki PSI sistem 0–0,1 sesuai target Tabel 3.3, sedangkan zona "
        f"lainnya memiliki PSI hingga {koma(P['psi_sistem_sehat_maks'], 2)}. "
        "Nilai PSI pada zona sehat tersebut berasal dari piksel tepi daun dan "
        "pantulan berwarna kekuningan yang masuk rentang {i:Hue} klorosis. "
        "Pada tingkat status kesehatan, sistem menandai "
        f"{P['alarm_palsu_status']} dari {P['status_gt_hitung']['sehat']} zona "
        "berstatus sehat sebagai waspada dan tidak ada zona yang ditandai sakit, "
        f"sehingga kesesuaian status kesehatan mencapai "
        f"{koma(P['status_kesehatan_cocok_pct'], 1)}%. Target nol alarm palsu "
        "dengan demikian belum tercapai pada tingkat PSI per zona, tetapi alarm "
        "palsu tidak pernah mencapai status sakit yang memicu rekomendasi "
        "tindakan.")
    w.gambar(IMG / "bab4_psi_gt_vs_sistem.png", 15.5,
             "Gambar 4.8  Pengujian PSI v2.0: (a) PSI sistem terhadap PSI "
             "{i:ground truth} per zona dan (b) sebaran PSI sistem pada zona sehat.")
    w.paragraf(
        "Pada 53 zona yang memuat gejala menurut {i:ground truth}, rerata PSI "
        f"acuan hanya {koma(P['psi_gt_bergejala_rata'], 3)}, sedangkan rerata "
        f"PSI sistem {koma(P['psi_sistem_bergejala_rata'], 3)}. Gejala pada "
        "dataset ini terlalu ringan untuk menguji kemampuan PSI membedakan "
        "status waspada dan sakit, sehingga pengujian dilanjutkan dengan sampel "
        "klorosis dan nekrosis alami yang terverifikasi. {h:[Hasil PSI pada "
        "sampel klorosis alami: … ; nekrosis alami: … .]}")

    # ── 4.6 Ketahanan ──────────────────────────────────────────────────────
    h = w.subbab("4.6  Ketahanan Operasional Perangkat")
    qp, ql = buat_qr("burnin", [("Data", blob("files/output/uji_burnin_pralapangan.csv")),
                                ("Kode", blob("raspi/burnin/burnin_log.sh"))])
    w.qr_pojok(h, qp, ql)
    w.paragraf(
        "Uji {i:burn-in} pra-lapangan dilakukan pada Raspberry Pi 4B yang "
        "menjalankan layanan pemantauan dengan akuisisi setiap 60 menit selama "
        "24 jam di ruang laboratorium, sebelum perangkat dipasang di lokasi bed "
        "dan sebelum jadwal sesi pagi, siang, dan sore diterapkan. Setiap "
        "5 menit dicatat suhu {i:System on Chip} (SoC), status {i:throttling}, "
        "beban prosesor, memori tersedia, status layanan, dan jumlah citra "
        f"tersimpan. Pencatatan berlangsung dari 3 Desember 2026 pukul 21.38 "
        f"hingga 5 Desember 2026 pukul 18.05 WIB dengan {bi['n_baris']} baris "
        "data tanpa jeda. Segmen operasi kontinu terpanjang berlangsung "
        f"{koma(bi['segmen_jam'], 1)} jam (3 Desember pukul 21.38 hingga "
        "4 Desember pukul 21.45 WIB), dengan layanan pemantauan aktif pada "
        f"seluruh pencatatan dan jumlah citra bertambah dari {bi['foto_segmen_awal']} "
        f"menjadi {bi['foto_segmen_akhir']}, sehingga "
        f"{bi['foto_segmen_akhir'] - bi['foto_segmen_awal']} dari 24 siklus "
        "akuisisi menghasilkan citra.")
    w.paragraf(
        "Profil suhu SoC pada Gambar 4.9 berada pada rentang "
        f"{koma(bi['suhu_min'], 1)}–{koma(bi['suhu_maks'], 1)} °C dengan rerata "
        f"{koma(bi['suhu_rata'], 1)} °C, sehingga memenuhi batas < 70 °C. "
        "Register {i:throttling} mencatat kondisi tegangan kurang "
        f"({{i:under-voltage}}) yang aktif pada {bi['baris_uv_aktif']} dari "
        f"{bi['n_baris']} pencatatan ({koma(100 * bi['baris_uv_aktif'] / bi['n_baris'], 1)}%), "
        f"dan perangkat mengalami {['nol', 'satu', 'dua', 'tiga'][bi['jumlah_reboot']]} kali mulai ulang, yaitu "
        "pada 4 Desember pukul 21.48 dan 5 Desember pukul 16.10 WIB. Kedua "
        "kejadian tersebut menunjukkan catu daya yang belum stabil, sehingga "
        "adaptor 5,1 V/3 A sesuai spesifikasi Raspberry Pi 4B menjadi syarat "
        "sebelum uji {i:burn-in} di lapangan. Suhu pada Gambar 4.9 diukur di "
        "dalam ruangan; suhu di dalam rumah kamera di lokasi bed terpapar panas "
        "matahari dan diukur ulang pada uji lapangan dengan jadwal delapan "
        "siklus per hari (Subbab 3.5). {h:[Hasil }{hi:burn-in}{h: 24 jam di "
        "lokasi bed: … dari 8 siklus terjadwal berhasil, layanan aktif …%, suhu "
        "SoC maksimum … °C.]}")
    w.gambar(IMG / "bab4_burnin_suhu.png", 15.5,
             "Gambar 4.9  Profil suhu SoC Raspberry Pi 4B selama uji {i:burn-in} "
             "pra-lapangan beserta kejadian {i:under-voltage} dan mulai ulang.")

    # ── 4.7 Pembahasan ─────────────────────────────────────────────────────
    w.subbab("4.7  Pembahasan")
    w.paragraf(
        "Capaian setiap skenario terhadap target Tabel 3.3 dirangkum pada "
        "Tabel 4.3. Rumusan masalah pertama, yaitu penentuan kelayakan panen "
        "per zona berbasis CC dengan segmentasi HSV adaptif, terjawab sebagian. "
        "Segmentasi HSV adaptif unggul dibanding ExG dan Otsu-Hue pada akurasi "
        "maupun waktu proses (Gambar 4.5) dan memenuhi target pada kanopi rapat, "
        "tetapi presisi pada bed jarang menyebabkan CC terhitung berlebih dan "
        "status panen bergeser naik (Gambar 4.6 dan Gambar 4.7). Rumusan masalah "
        "ketiga, yaitu deteksi bed yang stabil, terjawab pada sisi peredaman: "
        "EMA menurunkan {i:jitter} sebesar "
        f"{koma(turun, 1)}% (Gambar 4.1), sedangkan pemenuhan target < 5 piksel "
        "pada kamera statis ditentukan oleh uji webcam di lokasi bed. Rumusan "
        "masalah keempat terjawab pada zona sehat: PSI v2.0 tidak menghasilkan "
        "status sakit palsu (Gambar 4.8), sedangkan sensitivitas terhadap "
        "gejala nyata memerlukan sampel klorosis dan nekrosis alami.")
    w.keterangan_tabel("Tabel 4.3  Capaian pengujian terhadap target Tabel 3.3.")
    w.tabel(
        ["Skenario", "Target", "Hasil", "Keterangan"],
        [["Stabilitas geometri", "{i:Jitter} < 5 piksel",
          f"{koma(float(J['jitter_f2f_ema']))} piksel (EMA)",
          f"{n_lolos}/18 video memenuhi; video genggam"],
         ["Akurasi segmentasi", "F1 0,85–0,95; IoU > 0,80",
          f"F1 {koma(rata('F1'), 3)}; IoU {koma(rata('IoU'), 3)}",
          "Memenuhi pada kanopi rapat"],
         ["Komparasi metode", "HSV adaptif vs ExG vs Otsu-Hue",
          "F1 0,800 / 0,511 / 0,659", "HSV adaptif tertinggi dan tercepat"],
         ["Klasifikasi panen", "Akurasi ≥ 85%",
          f"{koma(st['akurasi_pct'], 1)}%; {{i:κ}} = {koma(st['kappa'], 3)}",
          "Terhadap CC {i:ground truth}; {h:uji pengelola menunggu}"],
         ["Deteksi stres (PSI)", "0 alarm palsu pada zona sehat",
          f"{koma(P['sehat_lolos_0_1_pct'], 1)}% zona PSI ≤ 0,1",
          f"{P['alarm_palsu_status']} waspada palsu, 0 sakit palsu"],
         ["Ketahanan operasional", "≥ 7/8 siklus; layanan 100%; SoC < 70 °C",
          f"{bi['foto_segmen_akhir'] - bi['foto_segmen_awal']}/24 siklus (jadwal 24 jam); "
          f"maks {koma(bi['suhu_maks'], 1)} °C",
          "Pra-lapangan; {h:uji lapangan menunggu}"]],
        [3.4, 3.6, 3.6, 4.6], ukuran=9.5)
    w.paragraf(
        "Keterbatasan pengujian pada bab ini terletak pada jumlah dan sebaran "
        "data. Citra uji segmentasi berjumlah enam buah dari kamera ponsel, "
        "kelompok pencahayaan ditentukan dari rerata kanal {i:V} dan bukan dari "
        "jam pengambilan, serta kelompok redup sekaligus berisi bed yang jarang. "
        "Kinerja pada webcam USB yang terpasang di Raspberry Pi diukur terhadap "
        "{i:ground truth} citra webcam lapangan, dan validasi status panen "
        "terhadap pengelola dilakukan sepanjang siklus 25 HST sebagaimana "
        "Subbab 4.4.2.")

    d.save(OUT_DOC)
    print("[OK]", OUT_DOC)


if __name__ == "__main__":
    main()
