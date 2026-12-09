# Draf Bab 4 — Hasil Pengujian Akurasi Segmentasi Kanopi

> Draf subbab untuk naskah skripsi. Angka bersumber dari `files/output/evaluasi_segmentasi.csv`
> dan `files/output/perbandingan_metode.csv` (dijalankan 3 Desember 2026). Penomoran
> subbab, tabel, dan gambar menyesuaikan struktur akhir Bab 4.

---

## 4.x Pengujian Akurasi Segmentasi Kanopi

### 4.x.1 Data dan Prosedur Pengujian

Pengujian akurasi segmentasi mengikuti skenario "Akurasi segmentasi kanopi" dan
"Komparasi metode segmentasi" pada Tabel 3.3. Data uji berupa enam citra bed kangkung
yang diekstraksi dari video kamera ponsel pintar di Aquaponik Eco Farm UNNES. Setiap
citra telah melalui deteksi bed dan rektifikasi perspektif (homografi 4 titik) sehingga
hanya memuat area bed berukuran 1200 × 660 piksel (setara 2,0 m × 1,1 m). Penggunaan
citra hasil rektifikasi dipilih karena area inilah yang dihitung sebagai tutupan kanopi
(CC) oleh sistem.

Mask *ground truth* dibuat secara manual per piksel menggunakan alat anotasi
`buat_gt.py` dengan tiga kelas: tanaman total, daun kuning (klorosis), dan jaringan
cokelat (nekrosis). Air, styrofoam, pipa, dan bayangan tidak dianotasi sebagai tanaman.

Karena metadata waktu pengambilan tidak tersimpan pada berkas citra, kondisi
pencahayaan dikelompokkan berdasarkan rerata kanal *Value* (mean V) citra, seperti
ditunjukkan Tabel 4.1.

**Tabel 4.1** Citra uji segmentasi dan kelompok pencahayaannya.

| Citra | Mean V | Kelompok cahaya | Kondisi kanopi | Tutupan GT (%) |
|---|---|---|---|---|
| IMG_4209 | 153,1 | Terang | Rapat | 86,10 |
| IMG_4207 | 139,8 | Terang | Rapat | 81,86 |
| IMG_5388 | 138,7 | Sedang | Rapat–sedang | 62,56 |
| IMG_4329 | 132,3 | Sedang | Bibit jarang, air terlihat | 17,28 |
| IMG_4643 | 120,6 | Redup | Jarang, terdapat klorosis | 26,33 |
| IMG_4792 | 117,7 | Redup | Jarang, terdapat klorosis | 21,63 |

Metrik yang dihitung adalah *precision*, *recall*, F1-Score (Persamaan 2.8), dan IoU
(Persamaan 2.9) pada tingkat piksel. Target kinerja sesuai Tabel 3.3 adalah
F1-Score 0,85–0,95 dan IoU > 0,80.

### 4.x.2 Kinerja Pipeline Segmentasi Lengkap

Tabel 4.2 menyajikan kinerja keluaran akhir pipeline (mask tanaman total setelah
segmentasi HSV adaptif, pembersihan morfologi, serta penggabungan kelas kuning dan
cokelat), yaitu mask yang dipakai untuk menghitung CC per zona.

**Tabel 4.2** Kinerja segmentasi pipeline lengkap terhadap *ground truth*.

| Citra | Precision | Recall | F1-Score | IoU | Tutupan GT (%) | Tutupan prediksi (%) |
|---|---|---|---|---|---|---|
| IMG_4207 | 0,894 | 0,989 | 0,939 | 0,885 | 81,86 | 90,63 |
| IMG_4209 | 0,898 | 0,992 | 0,942 | 0,891 | 86,10 | 95,09 |
| IMG_5388 | 0,774 | 0,986 | 0,867 | 0,766 | 62,56 | 79,67 |
| IMG_4329 | 0,452 | 0,980 | 0,618 | 0,448 | 17,28 | 37,48 |
| IMG_4643 | 0,494 | 0,954 | 0,651 | 0,482 | 26,33 | 50,91 |
| IMG_4792 | 0,455 | 0,944 | 0,614 | 0,443 | 21,63 | 44,81 |
| **Rata-rata** | **0,661** | **0,974** | **0,772** | **0,652** | | |

Pipeline menghasilkan *recall* yang konsisten tinggi (0,944–0,992) pada seluruh citra,
yang berarti hampir semua piksel daun berhasil terdeteksi. Pada kanopi rapat
(IMG_4207, IMG_4209, IMG_5388) F1-Score mencapai 0,867–0,942 sehingga memenuhi rentang
target 0,85–0,95, dan IoU kanopi terang (0,885–0,891) melampaui target 0,80. Sebaliknya,
pada bed dengan tanaman jarang dan permukaan air yang luas (IMG_4329, IMG_4643,
IMG_4792) *precision* turun menjadi 0,452–0,494, sehingga F1-Score hanya 0,614–0,651.
Secara rata-rata F1-Score 0,772 dan IoU 0,652 **belum memenuhi** target Tabel 3.3.

Konsekuensi langsung pada tutupan kanopi adalah estimasi berlebih (*overestimation*).
Pada citra jarang, tutupan prediksi kurang lebih dua kali tutupan sebenarnya
(misalnya 37,48% terhadap 17,28% pada IMG_4329). Pada skema klasifikasi Subbab 2.2.4,
selisih ini dapat menggeser zona dari status "Belum siap" (CC < 25%) ke "Hampir siap"
(25% ≤ CC < 55%) pada fase awal pertumbuhan.

### 4.x.3 Perbandingan dengan Metode ExG dan Otsu-Hue

Untuk perbandingan yang setara, ketiga metode dievaluasi pada mask hijau mentahnya
(tanpa penggabungan kelas kuning dan cokelat), sehingga angka HSV pada Tabel 4.3 sedikit
berbeda dengan Tabel 4.2.

**Tabel 4.3** Rerata F1-Score dan IoU per metode dan kelompok pencahayaan.

| Metode | Terang (F1 / IoU) | Sedang (F1 / IoU) | Redup (F1 / IoU) | Seluruh citra (P / R / F1 / IoU) | Waktu rata-rata (ms) |
|---|---|---|---|---|---|
| **HSV adaptif** | **0,944 / 0,894** | **0,792 / 0,663** | 0,664 / 0,498 | 0,701 / 0,956 / **0,800** / **0,685** | **3,4** |
| ExG | 0,431 / 0,280 | 0,454 / 0,332 | 0,649 / 0,480 | 0,685 / 0,521 / 0,511 / 0,364 | 24,4 |
| Otsu-Hue | 0,865 / 0,770 | 0,440 / 0,392 | **0,673 / 0,507** | 0,627 / 0,734 / 0,659 / 0,556 | 8,0 |

Gambar 4.x — `_support/images/bab4_perbandingan_metode.png`: rerata F1-Score dan IoU per metode.

Segmentasi HSV adaptif memperoleh rerata F1-Score (0,800) dan IoU (0,685) tertinggi,
masing-masing lebih tinggi 0,141 dan 0,129 dibanding Otsu-Hue serta 0,289 dan 0,321
dibanding ExG. Waktu prosesnya juga paling singkat (±3,4 ms per citra, laptop), sekitar
7 kali lebih cepat dari ExG dan 2 kali lebih cepat dari Otsu-Hue, sehingga sesuai untuk
komputasi tepi pada Raspberry Pi 4B.

Keunggulan HSV adaptif paling nyata pada pencahayaan terang. ExG mengalami penurunan
*recall* yang tajam pada kanopi terang yang rapat (0,208 pada IMG_4209 dan 0,113 pada
IMG_5388) karena daun yang terpapar cahaya kuat memiliki selisih kanal hijau terhadap
merah dan biru yang kecil. Otsu-Hue tidak stabil karena ambangnya bergantung pada
bentuk histogram: pada IMG_4329 yang didominasi air, ambang Otsu jatuh di posisi yang
salah sehingga hampir seluruh tanaman terlewat (F1-Score 0,002).

Pada kelompok redup, ketiga metode menghasilkan kinerja yang hampir sama
(F1-Score 0,649–0,673) dan sama-sama dibatasi oleh *precision* rendah (0,52–0,55).
Hal ini menunjukkan bahwa kesulitan pada citra jarang bukan kelemahan khas HSV adaptif,
melainkan berasal dari karakteristik adegan yang dibahas pada Subbab 4.x.4.

### 4.x.4 Analisis Galat Segmentasi

Gambar 4.y — `_support/images/bab4_peta_galat_segmentasi.png`: peta galat segmentasi
pada IMG_4207 (atas) dan IMG_4329 (bawah). Hijau = benar terdeteksi (TP), merah =
positif palsu (FP), biru = negatif palsu (FN).

Peta galat menunjukkan bahwa positif palsu pada citra jarang berasal dari tiga sumber:

1. **Pantulan dan bayangan daun pada permukaan air.** Pantulan kanopi di air memiliki
   *Hue* hijau yang sama dengan daun asli tetapi lebih gelap, sehingga lolos ambang HSV.
2. **Air gelap berlumut di tepi bed.** Peningkatan kontras CLAHE pada kanal V, yang
   berguna mengangkat daun di area bayangan, juga mengangkat air gelap kehijauan
   sehingga melewati ambang *Value* bawah.
3. **Pelebaran tepi daun akibat morfologi.** Operasi *closing* dengan kernel elips
   7 × 7 menutup lubang kecil di dalam daun tetapi juga menebalkan tepi daun.
   Pada daun bibit yang sempit, pelebaran ini menambah piksel positif palsu yang
   relatif besar dibanding luas daunnya.

Ketiga sumber galat tersebut sebanding dengan luas permukaan air yang tampak, sehingga
pengaruhnya kecil pada kanopi rapat dan besar pada fase bibit. Perlu dicatat bahwa pada
dataset ini kelompok cahaya redup kebetulan juga berisi bed yang jarang, sehingga
penurunan kinerja pada kelompok redup tidak dapat dikaitkan semata-mata dengan
pencahayaan; kerapatan kanopi merupakan faktor pembaur (*confounding*).

### 4.x.5 Segmentasi Kelas Klorosis dan Nekrosis

Evaluasi per kelas terhadap mask kuning dan cokelat menghasilkan F1-Score yang rendah
(kuning 0,03–0,41; cokelat 0,00–0,21). Luas kedua kelas pada *ground truth* sangat kecil
(0–2,0% citra; IMG_4329 tidak memiliki piksel kuning maupun cokelat), sehingga selisih beberapa ribu piksel sudah menurunkan metrik secara
drastis. Hasil ini menunjukkan bahwa piksel klorosis dan nekrosis belum dapat dilokalisasi
secara presisi pada tingkat piksel; pembahasan kemampuan PSI v2.0 sebagai indikator
stres agregat per zona disajikan pada subbab pengujian PSI.

### 4.x.6 Ringkasan

1. Segmentasi HSV adaptif memenuhi target F1-Score 0,85–0,95 pada kanopi rapat
   (0,867–0,942) dan target IoU > 0,80 pada kanopi rapat dengan pencahayaan terang
   (0,885–0,891).
2. Secara rata-rata seluruh citra, target belum tercapai (F1-Score 0,772; IoU 0,652
   untuk pipeline lengkap) karena *precision* rendah pada bed jarang dengan permukaan
   air luas, yang menyebabkan estimasi tutupan kanopi berlebih pada fase bibit.
3. Dibandingkan ExG dan Otsu-Hue, HSV adaptif memiliki rerata F1-Score dan IoU
   tertinggi serta waktu proses tercepat, dan merupakan satu-satunya metode yang stabil
   pada seluruh kondisi pencahayaan terang hingga sedang.
4. Saran pengembangan: penapisan pantulan air (misalnya ambang *Value* bawah pada
   citra sebelum CLAHE), pengurangan ukuran kernel morfologi, serta penambahan citra
   uji dengan sebaran pencahayaan dan kerapatan yang lebih seimbang.

### Keterbatasan Pengujian

- Jumlah citra uji enam buah, di bawah 18 video kalibrasi yang direncanakan pada
  Tabel 3.3.
- Kelompok pencahayaan ditentukan dari mean V, bukan dari jam pengambilan.
- Citra uji berasal dari kamera ponsel; kinerja pada webcam USB yang terpasang di
  Raspberry Pi belum diuji terhadap *ground truth*.
- Anotasi kanopi rapat (IMG_4207) dilakukan per rumpun sehingga sebagian celah kecil
  antar-daun ikut terhitung sebagai tanaman.
