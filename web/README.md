# Web Dashboard — Capstone Aquaponik Eco Farm UNNES

> **Folder ini adalah SATU-SATUNYA sumber web.** Edit di sini, jalankan dari
> sini (`start_server.bat`), lalu kirim ke Pi dari sini. Proyek lama
> `Project capstone/web aquaponik/` (Vite + `dist/`) sudah tidak dipakai — jangan
> diedit atau dijalankan lagi agar tidak ada tiga versi berbeda.

Folder ini adalah salinan web yang berjalan di Raspberry Pi
(`~/web_aquaponik/dist`, layanan `aquaponik-web.service`, port 8080).

| Halaman | Isi |
|---|---|
| `index.html` | Beranda (3D kolam akuaponik, Three.js) |
| `dashboard.html` | Dashboard Pengelola: status panen 24 zona, PSI, kamera live, riwayat Firestore |
| `simulasi.html` | Simulasi 3D |
| `server.py` | Server statis + proxy kamera (`/cam`, `/vision.jpg` → port 8787) + clean URL (`/monitoring` → `dashboard.html`) |

Skrip utama: `src/*.js` (modul ES), `monitoring.js` (panel visi komputer),
`monitoring.css`. Model 3D: `aquaponik.glb.gz` (diunggah gzip; `server.py`
menyajikannya sebagai `aquaponik.glb`), `koi*.glb`, `barramundi.glb`.

## Menjalankan di laptop

```bash
cd web
npm install three@0.186.1          # sekali saja, untuk halaman 3D (importmap → /node_modules/three)
cp firebase-config.example.js firebase-config.js   # isi config Firebase (minta ke pemilik repo)
cp local-config.example.js    local-config.js      # isi token kamera & kata sandi dashboard
python server.py                   # lalu buka http://localhost:8080/dashboard.html
```

Tanpa `firebase-config.js` dashboard berjalan dalam **mode demo** (status
OFFLINE, data contoh). Kamera live hanya tampil bila Pi bisa dijangkau.

## Berkas rahasia (tidak di-commit)

| Berkas | Isi | Didapat dari |
|---|---|---|
| `firebase-config.js` | config Web App Firebase | pemilik repo / Firebase Console |
| `local-config.js` | `CAMERA_CONFIG.token`, `DASHBOARD_CONFIG.password` | pemilik repo (kirim lewat jalur pribadi) |
| `*firebase-adminsdk*.json` | kunci service account | **jangan pernah dibagikan** |

## Mengirim perubahan ke Pi

```bash
scp -r web/<berkas-yang-diubah> aquaponic@<ip-pi>:~/web_aquaponik/dist/
ssh aquaponic@<ip-pi> 'systemctl --user restart aquaponik-web'
```

Naikkan parameter versi `?v=` pada tag `<script>` di `dashboard.html`
setelah mengubah JS agar cache browser diperbarui.
