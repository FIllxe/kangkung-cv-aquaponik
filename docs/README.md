# 📚 Indeks Dokumentasi — Kangkung CV Aquaponik

Peta dokumen proyek Computer Vision Kangkung Aquaponik.

---

## 📌 Dokumen Utama Proyek (Production & Rujukan)

| Dokumen | Jenis | Isi Ringkas |
|---|---|---|
| [`PROPOSAL_PROTOTIPE_FELIX_ENRIQUE_2305110019.docx`](PROPOSAL_PROTOTIPE_FELIX_ENRIQUE_2305110019.docx) | **Proposal Utama** | Naskah proposal prototipe hasil revisi terbaru ([`Draft.docx`](Draft.docx) sebagai salinan sinkron) |
| [`MANUAL_KALKULASI_FORMULATIF.md`](MANUAL_KALKULASI_FORMULATIF.md) | **Rujukan Matematis** | Penurunan matematis lengkap 8 pilar (Homografi, Shoelace, WB, ExG, Adaptive HSV, Morfologi, Skor Panen, PSI, Fuzzy) + tautan kode sumber & verifikasi numerik ($\Delta = 0$) |
| [`PRESENTASI_FORMULATIF_KALKULATIF_MINIMALIS.pptx`](PRESENTASI_FORMULATIF_KALKULATIF_MINIMALIS.pptx) | **Slide Resmi** | Slide presentasi 32 slide paritas perhitungan manual vs kode |
| [`SKEMA_FIREBASE_BED_READINGS.md`](SKEMA_FIREBASE_BED_READINGS.md) | Kontrak Data | Skema `bed_readings` v1.0: field, tipe, ID dokumen, batas ukuran, dan contoh payload untuk dashboard |
| [`DASHBOARD_SPEC.md`](DASHBOARD_SPEC.md) | Spesifikasi UI | Spesifikasi tampilan dan interaksi dashboard web |
| [`PANDUAN_PRESENTASI_CV.md`](PANDUAN_PRESENTASI_CV.md) | Panduan Presentasi | Panduan alur penyampaian materi computer vision |
| [`PANDUAN_GT.md`](PANDUAN_GT.md) | Prosedur Evaluasi | Prosedur anotasi ground truth, evaluasi metrik (P/R/F1/IoU), dan checklist Raspberry Pi |
| [`RENCANA_KONEKSI_ESP32_RASPI.md`](RENCANA_KONEKSI_ESP32_RASPI.md) | Integrasi Hardware | Protokol komunikasi serial/BLE antara ESP32 dan Raspberry Pi 4B |
| [`../raspi/README.md`](../raspi/README.md) | Panduan Operasional | Setup runtime Raspberry Pi 4B, kamera CSI/IR, service systemd, dan troubleshooting |
| [`../web/README.md`](../web/README.md) | Panduan Dashboard | Panduan penggunaan dan deployment web dashboard monitoring |

---

## 📂 Berkas Pendukung & Aset Gambar (`_support/`)

Seluruh aset gambar/diagram, draf lama, berkas cadangan, materi bimbingan, dan skrip otomasi penunjang berada di folder [`../_support/`](../_support/):

- **[`../_support/images/`](../_support/images/)**: Gambar diagram blok, flowchart, skema kamera, render 3D CAD, QR code, dan foto situasi lapangan.
- **[`../_support/drafts/`](../_support/drafts/)**: Draf awal/cadangan proposal, draf presentasi awal, surat keputusan pembimbing, dan berkas bimbingan dosen.
- **[`../_support/scripts/`](../_support/scripts/)**: Skrip pembantu pembuat/revisi draf proposal, utilitas rendering visual 3D, dan skrip formatting laporan.
