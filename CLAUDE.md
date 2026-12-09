# CLAUDE.md — Konteks Proyek Computer Vision Aquaponic

Dokumen ini menjadi konteks utama bagi Claude saat melanjutkan proyek **Sistem Monitoring Kelayakan Panen dan Kesehatan Tanaman Kangkung Akuaponik Berbasis Visi Komputer**.

---

## 1. Identitas & Batas Lingkup Proyek

* **Judul Proposal:** *Pengembangan Prototipe Monitoring Kelayakan Panen Budidaya Akuaponik dengan Teknik Segmentasi Adaptif Ruang Warna HSV*
* **Penulis:** Felix Enrique (`NIM. 2305110019`) — Prodi Teknik Komputer, FT UNNES (2026)
* **Lokasi & Objek Uji:** Bed akuaponik kangkung (*Ipomoea aquatica*) ukuran `2,0 m × 1,1 m`, partisi kisi `4 × 6` (`24 zona`: `R1C1`–`R4C6`) di **Aquaponik Eco Farm UNNES**.
* **Status Terakhir Repo:** Commit `17f4329` di branch `main` (`https://github.com/FIllxe/kangkung-cv-aquaponik.git`).
* **Batas Kontribusi Sistem Terintegrasi:**
  * **Lingkup Penelitian Ini (Felix):** Akuisisi citra *top-down* (kamera CSI OV5647 / HP), komputasi tepi pada **Raspberry Pi 4B**, deteksi bed & homografi, segmentasi HSV adaptif, perhitungan **Tutupan Kanopi (`CC` / `FGCC`)** 4 status panen, **Indeks Stres Tanaman (`PSI v2.0`)**, pengiriman payload ke **Firebase Firestore** (`bed_readings`), dan **Dasbor Web IoT** (`web/`).
  * **Lingkup Mitra Peneliti (Rafly — Di Luar Fokus Utama Proposal Ini):** Pemantauan kualitas air kolam (pH, suhu, DO, amonia) dan sistem kendali aktuator pompa sirkulasi air/nutrisi yang membaca `fuzzy_input` dari Firebase dengan batas persetujuan operator.

---

## 2. File Apa Saja yang Perlu Di-`@mention` ke Claude?

Cukup `@mention` **`CLAUDE.md`** sebagai konteks dasar, lalu tambahkan file di bawah ini sesuai pekerjaan yang sedang dilanjutkan:

### A. Jika Melanjutkan Penulisan **Bab 4 Skripsi / Laporan**
1. `docs/PROPOSAL_PROTOTIPE_FELIX_ENRIQUE_2305110019.docx` *(naskah Bab 1–3 terbaru + 33 daftar pustaka, gunakan script Python `python-docx` untuk membaca/mengedit)*
2. `docs/MANUAL_KALKULASI_FORMULATIF.md` *(penurunan rumus matematis 8 pilar & paritas numerik terhadap kode)*
3. `docs/PANDUAN_GT.md` *(prosedur anotasi ground truth, metrik P/R/F1/IoU, & checklist pengujian Pi)*
4. `_support/scripts/audit_proposal.py` *(skrip verifikasi konsistensi Bab 1–3, sitasi `[1]`–`[33]`, serta 52 bookmark & hyperlink)*
5. `web/growth/growth_data.json` & `files/output/laporan.json` *(contoh luaran data terstruktur)*

### B. Jika Mengembangkan / Memperbaiki **Kode Visi Komputer & Raspberry Pi**
1. `files/adaptive_bed.py` dan `files/kangkung_cv.py` *(referensi implementasi pipeline di laptop)*
2. `raspi/modules/adaptive_bed.py` dan `raspi/modules/kangkung_cv.py` *(modul runtime di Raspberry Pi)*
3. `raspi/kangkung_pi.py`, `raspi/camera_live.py`, `raspi/camera_pi.py`, `raspi/config.json` *(orkestrasi, kamera CSI Picamera2/libcamera, konfigurasi interval & rotasi)*
4. `raspi/firebase_uplink.py`, `raspi/fuzzy_export.py`, `raspi/thermal_guard.py` *(uplink Firestore/Storage, format `fuzzy_input`, penjaga suhu SoC)*
5. `docs/SKEMA_FIREBASE_BED_READINGS.md` *(kontrak skema JSON `bed_readings`)*

### C. Jika Menjalankan **Evaluasi Dataset, Segmentasi, & Uji Lapangan (Data Bab 4)**
1. `files/evaluasi_segmentasi.py` *(evaluasi Precision, Recall, F1, IoU terhadap ground truth)*
2. `files/bandingkan_metode.py` *(perbandingan HSV adaptif vs ExG vs Otsu-Hue)*
3. `files/cek_psi.py` *(verifikasi perhitungan klorosis, nekrosis, Brown Adjacency Gate, dan PSI)*
4. `files/setup_growth_cycles.py` dan `files/uji_foto_ke_website.py` *(pengolahan siklus tanam & uji unggah foto ke dashboard)*
5. `files/proses_video.py` *(ekstraksi frame, video beranotasi, dan CSV timeseries)*

### D. Jika Mengembangkan **Web Dashboard Monitoring**
1. `docs/DASHBOARD_SPEC.md`
2. `web/monitoring.html`, `web/monitoring.js`, `web/monitoring.css` *(`web/index.html` hanya pengalih; host/token kamera di `web/firebase-config.js` → `window.CAMERA_CONFIG`, jangan di kode)*

### E. Jika Mengubah **Hardware 3D Enclosure / Integrasi ESP32**
1. `hardware/params.scad`, `hardware/enclosure.scad`, `hardware/enclosure_tutup.scad`, `hardware/assembly.scad` *(material casing 3D printing: **ABS** IP65 + sun-shield + silika gel)*
2. `docs/RENCANA_KONEKSI_ESP32_RASPI.md` dan `esp32/test_esp32_pi_bridge.py`

### F. Jika Memperbarui **Slide Presentasi**
1. `build_white_presentation_math.py`
2. `docs/PANDUAN_PRESENTASI_CV.md`
3. `docs/PRESENTASI_FORMULATIF_KALKULATIF_MINIMALIS.pptx`

---

## 3. Spesifikasi Teknis & Parameter Kunci (Acuan Konsistensi)

* **Deteksi Bed & Stabilisasi:** Tepi Canny $\rightarrow$ aproksimasi *quad* $\rightarrow$ homografi 4 titik (*fallback* mask HSV) + filter temporal EMA $\alpha = 0{,}2$.
* **Segmentasi HSV Adaptif:** Faktor adaptasi $f = \mathrm{mean}(V)/128$ menggeser ambang *Saturation* dan *Value* tanpa menggeser *Hue*.
* **Klasifikasi Kelayakan Panen (`CC` = Persentase Tutupan Kanopi per Zona):**
  * **Belum siap:** `CC < 25%`
  * **Hampir siap:** `25% <= CC < 55%`
  * **Siap panen:** `55% <= CC <= 80%`
  * **Harus segera dipanen:** `CC > 80%` *(mencegah penuaan/lignifikasi batang > 25 HST)*
* **Indeks Stres Tanaman (`PSI v2.0`, skala `0–100`):**
  * Hijau sehat ($G$, bobot `0`), kuning klorosis ($Y$, `H 21–34`, bobot `0,5`), cokelat nekrosis ($B$, `H 8–20` dengan *Brown Adjacency Gate*, bobot `1`).
  * Rumus: $\mathrm{PSI} = 100 \cdot (0{,}5 \cdot Y + B) / (G + Y + B)$, dilengkapi `psi_maks = max(PSI_z)` dari 24 zona.
* **Checklist Pengujian Wajib di Bab 4 (Sesuai Rumusan Masalah 1.2 & Tabel 3.3 Proposal):**
  1. Klasifikasi 4 status kelayakan panen berbasis tutupan kanopi per zona.
  2. Uji akurasi (*confusion matrix* & *Cohen's Kappa*, target `>= 85%`) terhadap penilaian visual manual pengelola Eco Farm UNNES sepanjang pengamatan siklus **25 HST**.
  3. Stabilitas geometri & *jitter* sudut EMA (`< 5 px`) + kinerja segmentasi (`F1 0,85–0,95`, `IoU > 0,80`) dibanding `ExG` dan `Otsu-Hue` pada pencahayaan pagi, siang, dan sore.
  4. Pengujian `PSI v2.0` pada daun sehat (`0–0,1`) serta sampel klorosis dan nekrosis alami terverifikasi.
  5. Uji ketahanan operasional (*burn-in* 24 jam) dan suhu SoC Raspberry Pi 4B (`< 70 °C`).
* **Catatan Sinkronisasi Interval Akuisisi:** Pada kode terbaru `raspi/config.json`, `interval_menit` disetel ke `60` (1 jam / 24 siklus per hari, selaras dengan materi slide), sedangkan pada teks Proposal Bab 3 masih tercantum `10 menit` (`144` siklus/24 jam). Saat menulis Bab 4, jelaskan perubahan konfigurasi interval ini secara eksplisit agar tidak terjadi ketidaksesuaian antar-bab.

---

## 4. Aturan Kerja & Keamanan di Repo Ini

1. **Dokumen Proposal Aktif:** `docs/PROPOSAL_PROTOTIPE_FELIX_ENRIQUE_2305110019.docx` (selalu sinkronkan dengan `docs/Draft.docx`). Jika mengedit `.docx` secara terprogram, **jangan menimpa paragraf heading yang mengandung `w:bookmarkStart`** agar seluruh **52 bookmark & hyperlink Daftar Isi** tetap utuh. Jalankan `python _support/scripts/audit_proposal.py` setelah modifikasi `.docx`.
2. **Aset Gambar:** Disimpan di `_support/images/` (termasuk diagram blok 3.1 hitam-putih `blok_diagram_hd.png` hasil `generate_blok_diagram_bw.py`). Jangan mengembalikan gambar mentah ke `docs/`.
3. **Kredensial & Data Besar:** Jangan pernah membaca, menyalin, atau mem-push berkas kredensial (`*service-account*.json`, `*firebase-adminsdk*.json`, `web/firebase-config.js`, `*.key`) ataupun video/dataset mentah besar ke Git.
