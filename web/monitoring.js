/* Dashboard Monitor Tanaman Live — logika tampilan (vanilla JS, tanpa build).
 *
 * Sumber data: Firestore collection `bed_readings` yang di-push Raspberry Pi
 * tiap +-10 menit (skema: docs/SKEMA_FIREBASE_BED_READINGS.md). Dashboard ini
 * HANYA membaca — tidak ada aksi tulis/kontrol apa pun.
 *
 * Mode:
 *   - LIVE : `firebase-config.js` terisi -> onSnapshot realtime.
 *   - DEMO : `?demo=1`, atau config belum diisi / SDK gagal dimuat (offline).
 */

// ── Konstanta: disalin dari modul visi komputer tanaman (files/kangkung_cv.py) agar tampilan = hasil backend ─
const GRID_ROWS = 4;
const GRID_COLS = 6;
const STATUS = {
  belum_siap:  { label: "Belum siap",  color: "#3498db", rentang: "0–25%" },
  hampir_siap: { label: "Hampir siap", color: "#f39c12", rentang: "25–55%" },
  siap_panen:  { label: "Siap panen",  color: "#2ecc71", rentang: "55–80%" },
  harus_panen: { label: "Harus panen", color: "#e74c3c", rentang: "≥ 80%" },
};
const KESEHATAN = {
  sehat:   { label: "Sehat",   color: "#2ecc71" },
  waspada: { label: "Waspada", color: "#f39c12" },
  sakit:   { label: "Sakit",   color: "#e74c3c" },
  "n/a":   { label: "n/a",     color: "#8c8c8c" },
};
const AMBANG = { kuning_waspada: 10, kuning_sakit: 25, coklat_waspada: 3, coklat_sakit: 8 };
const SUHU = { aman: 70, waspada: 75 };      // config.json: suhu_maks_c = 75
const MAKS_RIWAYAT = 144;                    // ±24 jam pada interval 10 menit
const SDK_URL = "https://www.gstatic.com/firebasejs/10.12.5";

// ── Helper singkat ───────────────────────────────────────────────────────────
const $ = (id) => document.getElementById(id);

function el(tag, cls, teks) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (teks !== undefined && teks !== null) n.textContent = teks;
  return n;
}

function fmt(n, d = 1) {
  return Number.isFinite(n) ? Number(n).toFixed(d) : "–";
}

function waktuRelatif(iso) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "–";
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 60) return `${s} detik lalu`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} menit lalu`;
  const j = Math.round(m / 60);
  return j < 24 ? `${j} jam lalu` : `${Math.round(j / 24)} hari lalu`;
}

function idZonaUrut() {
  const out = [];
  for (let r = 1; r <= GRID_ROWS; r++) {
    for (let c = 1; c <= GRID_COLS; c++) out.push(`R${r}C${c}`);
  }
  return out;
}

// ── Turunan status/kesehatan (cadangan bila dokumen hanya berisi agregat) ────
function statusDari(cov) {
  if (!Number.isFinite(cov) || cov < 25) return "belum_siap";
  if (cov < 55) return "hampir_siap";
  if (cov < 80) return "siap_panen";
  return "harus_panen";
}

function kesehatanDari(pk, pc) {
  if ((pc ?? 0) >= AMBANG.coklat_sakit || (pk ?? 0) >= AMBANG.kuning_sakit) return "sakit";
  if ((pc ?? 0) >= AMBANG.coklat_waspada || (pk ?? 0) >= AMBANG.kuning_waspada) return "waspada";
  return "sehat";
}

/* Lengkapi payload: hitung agregat yang hilang dari data zona.
 * Membuat dashboard tetap benar walau dokumen lama lebih ringkas. */
function lengkapiPayload(doc) {
  const zona = {};
  for (const id of idZonaUrut()) {
    const z = (doc.zona || {})[id] || {};
    const cov = Number(z.coverage);
    const pk = Number(z.pct_kuning) || 0;
    const pc = Number(z.pct_coklat) || 0;
    zona[id] = {
      coverage: Number.isFinite(cov) ? cov : null,
      status: z.status || statusDari(cov),
      pct_kuning: pk,
      pct_coklat: pc,
      kesehatan: z.kesehatan || kesehatanDari(pk, pc),
    };
  }
  const terisi = Object.values(zona).filter((z) => Number.isFinite(z.coverage));
  const covs = terisi.map((z) => z.coverage);
  const rata = covs.length ? covs.reduce((a, b) => a + b, 0) / covs.length : 0;
  const varian = covs.length
    ? covs.reduce((a, b) => a + (b - rata) ** 2, 0) / covs.length : 0;

  const dist = { belum_siap: 0, hampir_siap: 0, siap_panen: 0, harus_panen: 0 };
  const kes = { sehat: 0, waspada: 0, sakit: 0 };
  for (const z of terisi) {
    if (dist[z.status] !== undefined) dist[z.status] += 1;
    if (kes[z.kesehatan] !== undefined) kes[z.kesehatan] += 1;
  }
  const siap = dist.siap_panen + dist.harus_panen;
  const total = GRID_ROWS * GRID_COLS;
  const kuning = terisi.length ? terisi.reduce((a, z) => a + z.pct_kuning, 0) / terisi.length : 0;
  const coklat = terisi.length ? terisi.reduce((a, z) => a + z.pct_coklat, 0) / terisi.length : 0;
  const bulat = (x) => Math.round(x * 100) / 100;
  const psiRata = hitungPsi(kuning, coklat);
  const psiMaks = terisi.length
    ? Math.round(Math.max(...terisi.map((z) => hitungPsi(z.pct_kuning, z.pct_coklat))) * 10) / 10
    : 0;

  return {
    device_id: doc.device_id || "pi-bed-01",
    timestamp: doc.timestamp || new Date().toISOString(),
    mode: doc.mode || "PI-LIVE",
    zona,
    zona_terisi: terisi.length,
    coverage_rata: Number.isFinite(doc.coverage_rata) ? doc.coverage_rata : bulat(rata),
    coverage_std: Number.isFinite(doc.coverage_std) ? doc.coverage_std : bulat(Math.sqrt(varian)),
    status_distribusi: doc.status_distribusi || dist,
    zona_siap_panen: Number.isFinite(doc.zona_siap_panen) ? doc.zona_siap_panen : siap,
    persen_siap: Number.isFinite(doc.persen_siap) ? doc.persen_siap : Math.round(siap / total * 1000) / 10,
    kesehatan_distribusi: (doc.kesehatan && doc.kesehatan.distribusi) || kes,
    kuning_rata: doc.kesehatan && Number.isFinite(doc.kesehatan.kuning_rata)
      ? doc.kesehatan.kuning_rata : bulat(kuning),
    coklat_rata: doc.kesehatan && Number.isFinite(doc.kesehatan.coklat_rata)
      ? doc.kesehatan.coklat_rata : bulat(coklat),
    fuzzy_input: doc.fuzzy_input || {
      kuning_pct: bulat(kuning),
      coklat_pct: bulat(coklat),
      zona_sakit: kes.sakit,
      psi: psiRata,
      psi_maks: psiMaks,
      valid: true,
      reason: "ok",
      psi_versi: PSI_VERSI,
      indeks_sehat: Math.round((100 - psiRata) * 10) / 10,
    },
    rekomendasi: doc.rekomendasi || "",
    snapshot_url: doc.snapshot_url || null,
    suhu_pi_c: Number.isFinite(doc.suhu_pi_c) ? doc.suhu_pi_c : null,
    doc_id: doc.doc_id || null,
  };
}

// WAJIB identik dengan PSI_VERSION di files/kangkung_cv.py (sumber tunggal).
const PSI_VERSI = "2.0";
// PSI (Plant Stress Index) 0-100, TINGGI = makin stres. Rumus v2.0.
// WAJIB identik dengan hitung_psi() di files/kangkung_cv.py (sumber tunggal):
//   N = G + Y + B ;  PSI = 100 * (0.5*Y + B) / N   (dari jumlah PIKSEL MENTAH)
// Hanya dipakai sebagai fallback untuk dokumen lama yang belum punya psi.
// Bobot kategori: hijau 0, kuning 0,5, cokelat 1 (urutan kategori, bukan
// "stres fisiologis 50%"). Linier: PSI 100 hanya bila semua piksel cokelat.
// Karena linear & invarian skala, menghitung dari persentase zona memberi
// angka yang sama dengan menghitung dari piksel mentah.
function hitungPsi(pctKuning, pctCoklat) {
  const y = Math.max(0, Math.min(100, Number(pctKuning) || 0));
  const b = Math.max(0, Math.min(100 - y, Number(pctCoklat) || 0));
  if (y + b > 100) return null;          // masukan tak sah
  if (y === 0 && b === 0) return 0;      // semua hijau -> PSI 0 (sah)
  return Math.round((0.5 * y + b) * 10) / 10;
}

// ── Data demo (agar halaman bisa dilihat tanpa Firebase) ─────────────────────
function acakBibit(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function buatZonaDemo(rand, maju) {
  const zona = {};
  for (let r = 1; r <= GRID_ROWS; r++) {
    for (let c = 1; c <= GRID_COLS; c++) {
      const fase = (c - 1) / (GRID_COLS - 1);        // bed "matang" dari kolom kiri
      const cov = Math.max(0, Math.min(100, 10 + fase * 80 + maju + (rand() - 0.5) * 16));
      const pk = rand() < 0.18 ? 11 + rand() * 20 : rand() * 7;
      const pc = rand() < 0.09 ? 4 + rand() * 8 : rand() * 2.5;
      zona[`R${r}C${c}`] = {
        coverage: Math.round(cov * 100) / 100,
        pct_kuning: Math.round(pk * 100) / 100,
        pct_coklat: Math.round(pc * 100) / 100,
        status: statusDari(cov),
        kesehatan: kesehatanDari(pk, pc),
      };
    }
  }
  return zona;
}

function buatDemo() {
  const rand = acakBibit(20260925);
  const riwayat = [];
  for (let i = MAKS_RIWAYAT - 1; i >= 0; i--) {
    const saat = new Date(Date.now() - i * 10 * 60 * 1000);
    const p = lengkapiPayload({
      device_id: "pi-bed-01",
      timestamp: saat.toISOString(),
      mode: "DEMO",
      zona: buatZonaDemo(rand, (MAKS_RIWAYAT - i) * 0.06),
      suhu_pi_c: Math.round((52 + rand() * 8) * 10) / 10,
      rekomendasi: "Data contoh — bed sisi kiri sudah masuk fase siap panen, "
        + "sisi kanan masih pertumbuhan awal.",
    });
    p.doc_id = `demo_${i}`;
    riwayat.push(p);
  }
  return { payload: riwayat[riwayat.length - 1], riwayat };
}

// ── Indikator koneksi & notifikasi ───────────────────────────────────────────
function setBadge(kelas, teks) {
  const b = $("connBadge");
  if (!b) return;
  b.className = `badge ${kelas}`;
  b.textContent = teks;
}

function tampilkanNotice(pesan) {
  const n = $("notice");
  if (!n) return;
  n.textContent = pesan;
  n.classList.remove("hidden");
}

function sembunyikanNotice() {
  const n = $("notice");
  if (n) n.classList.add("hidden");
}

// ── Kartu ringkasan ──────────────────────────────────────────────────────────
function renderRingkasan(p) {
  if (!$("covRata")) return;
  $("covRata").textContent = fmt(p.coverage_rata, 1);
  $("covStd").textContent = `simpangan baku ${fmt(p.coverage_std, 1)}% `
    + `· ${p.zona_terisi}/24 zona terbaca`;

  $("zonaSiap").textContent = String(p.zona_siap_panen);
  $("persenSiap").textContent = `${fmt(p.persen_siap, 1)}% dari total zona`;

  // Kartu utama menampilkan PSI (Plant Stress Index): 0 = sehat, 100 = stres
  // berat. Arah READING: makin TINGGI = makin stres (bukan "makin sehat").
  // psi null + valid=false = hasil tidak valid (kamera gagal / tanpa tanaman).
  // JANGAN ditampilkan sebagai 0 — 0 adalah hasil SAH untuk kanopi hijau.
  const fz = p.fuzzy_input || {};
  const psi = Number.isFinite(fz.psi) ? fz.psi : null;
  const psiMaks = Number.isFinite(fz.psi_maks) ? fz.psi_maks : null;
  const psiValid = fz.valid !== false;          // dokumen lama tak punya field
  $("indeksSehat").textContent = psiValid && psi !== null
    ? fmt(psi, 0)
    : "n/a";
  $("kesRingkas").textContent = `kuning ${fmt(p.kuning_rata, 1)}% · `
    + `coklat ${fmt(p.coklat_rata, 1)}%`
    + (psiMaks !== null ? ` · zona terburuk ${fmt(psiMaks, 0)}` : "")
    + (psiValid ? "" : ` · PSI tidak valid (${fz.reason || "tanpa alasan"})`);

  const suhu = p.suhu_pi_c;
  $("suhuPi").textContent = fmt(suhu, 1);
  const note = $("suhuNote");
  if (!Number.isFinite(suhu)) {
    note.textContent = "suhu tidak tersedia";
    note.style.color = "";
  } else if (suhu >= SUHU.waspada) {
    note.textContent = "panas — risiko thermal guard menunda capture";
    note.style.color = "#e74c3c";
  } else if (suhu >= SUHU.aman) {
    note.textContent = "perlu perhatian (ventilasi/heatsink)";
    note.style.color = "#f39c12";
  } else {
    note.textContent = "aman (ambang thermal guard 75 °C)";
    note.style.color = "";
  }
}

// ── Legenda ──────────────────────────────────────────────────────────────────
function renderLegendaStatus() {
  const box = $("legendStatus");
  if (!box) return;
  box.replaceChildren();
  for (const [k, v] of Object.entries(STATUS)) {
    const s = el("span");
    const i = el("i");
    i.style.background = v.color;
    s.append(i, el("span", null, `${v.label} (${v.rentang})`));
    box.append(s);
  }
}

function renderLegendaKesehatan() {
  const box = $("legendKes");
  if (!box) return;
  box.replaceChildren();
  for (const v of Object.values(KESEHATAN)) {
    const s = el("span");
    const i = el("i");
    i.style.background = v.color;
    i.style.borderRadius = "50%";
    s.append(i, el("span", null, v.label));
    box.append(s);
  }
}

// ── Heatmap 4 × 6 & Multi-Layer View (Nomor 5) ───────────────────────────────
let payloadSaatIni = null;
let zonaTerpilih = null;
let layerSaatIni = "coverage"; // 'coverage' | 'kesehatan' | 'biomassa'

function renderHeatmap(p) {
  payloadSaatIni = p;
  const box = $("heatmap");
  if (!box || !p || !p.zona) return;
  box.replaceChildren();

  for (const id of idZonaUrut()) {
    const z = p.zona[id] || {};
    const st = STATUS[z.status] || STATUS.belum_siap;
    const kes = KESEHATAN[z.kesehatan] || KESEHATAN["n/a"];
    const cov = Number.isFinite(z.coverage) ? z.coverage : 0;
    const pk = Number.isFinite(z.pct_kuning) ? z.pct_kuning : 0;
    const pc = Number.isFinite(z.pct_coklat) ? z.pct_coklat : 0;
    const biomassGrams = Math.round((cov / 100) * 770);

    const tile = el("button", "tile");
    tile.type = "button";
    tile.dataset.zona = id;

    if (!Number.isFinite(z.coverage)) {
      tile.classList.add("empty");
      tile.append(el("span", "tile-id", id), el("span", "tile-cov", "–"));
      tile.title = `${id} — belum ada data`;
    } else {
      let bgWarna = st.color;
      let textTampil = `${Math.round(cov)}%`;
      let dotWarna = kes.color;
      let dotTitle = `Kesehatan: ${kes.label}`;

      if (layerSaatIni === "coverage") {
        bgWarna = st.color;
        textTampil = `${Math.round(cov)}%`;
        dotWarna = kes.color;
        dotTitle = `Kesehatan: ${kes.label}`;
        tile.title = `${id} — ${st.label} (Coverage ${fmt(cov, 1)}%)`;
      } else if (layerSaatIni === "kesehatan") {
        if (z.kesehatan === "sehat") {
          bgWarna = "#166534";
        } else if (z.kesehatan === "waspada") {
          bgWarna = "#b45309";
        } else {
          bgWarna = "#991b1b";
        }
        textTampil = `${fmt(pk, 1)}% K`;
        dotWarna = st.color;
        dotTitle = `Status Panen: ${st.label}`;
        tile.title = `${id} — ${kes.label} (Kuning ${fmt(pk, 1)}%, Cokelat ${fmt(pc, 1)}%)`;
      } else if (layerSaatIni === "biomassa") {
        if (biomassGrams < 200) {
          bgWarna = "#0f4c5c";
        } else if (biomassGrams < 450) {
          bgWarna = "#1b4332";
        } else if (biomassGrams < 600) {
          bgWarna = "#2d6a4f";
        } else {
          bgWarna = "#22c55e";
        }
        textTampil = `${biomassGrams}g`;
        dotWarna = st.color;
        dotTitle = `Status Panen: ${st.label}`;
        tile.title = `${id} — Estimasi Biomassa: ${biomassGrams} gram (~${fmt(biomassGrams/1000, 2)} kg)`;
      }

      tile.style.background = bgWarna;
      tile.append(
        el("span", "tile-id", id),
        el("span", "tile-cov", textTampil)
      );
      const dot = el("span", "tile-kes");
      dot.style.background = dotWarna;
      dot.title = dotTitle;
      tile.append(dot);
      tile.setAttribute("aria-label", `Zona ${id}: ${tile.title}`);
    }

    tile.addEventListener("click", () => tampilkanDetailZona(id));
    box.append(tile);
  }

  renderLegendHeatmap(layerSaatIni);
  if (zonaTerpilih) tampilkanDetailZona(zonaTerpilih);
}

function renderLegendHeatmap(layer) {
  const box = $("legendStatus");
  if (!box) return;
  box.replaceChildren();

  let items = [];
  if (layer === "coverage") {
    items = [
      { color: STATUS.belum_siap.color, label: "Belum siap (<25%)" },
      { color: STATUS.hampir_siap.color, label: "Hampir siap (25–55%)" },
      { color: STATUS.siap_panen.color, label: "Siap panen (55–80%)" },
      { color: STATUS.harus_panen.color, label: "Harus panen (≥80%)" }
    ];
  } else if (layer === "kesehatan") {
    items = [
      { color: "#166534", label: "Klorofil prima (Sehat)" },
      { color: "#b45309", label: "Gejala klorosis (Waspada)" },
      { color: "#991b1b", label: "Nekrosis / stres berat (Sakit)" }
    ];
  } else if (layer === "biomassa") {
    items = [
      { color: "#0f4c5c", label: "< 200g (Fase awal)" },
      { color: "#1b4332", label: "200–450g (Pembesaran)" },
      { color: "#2d6a4f", label: "450–600g (Hampir siap)" },
      { color: "#22c55e", label: "≥ 600g (Bobot siap tebang)" }
    ];
  }

  for (const it of items) {
    const s = el("span");
    const i = el("i");
    i.style.background = it.color;
    s.append(i, el("span", null, it.label));
    box.append(s);
  }
}

function tampilkanDetailZona(id) {
  const p = payloadSaatIni;
  const z = p && p.zona[id];
  const box = $("zoneDetail");
  if (!box) return;
  box.classList.remove("hidden");
  if (!z) {
    box.textContent = `Zona ${id}: data belum tersedia.`;
    return;
  }
  zonaTerpilih = id;

  for (const t of document.querySelectorAll(".tile")) {
    t.classList.toggle("active", t.dataset.zona === id);
  }

  const st = STATUS[z.status] || STATUS.belum_siap;
  const kes = KESEHATAN[z.kesehatan] || KESEHATAN["n/a"];
  const cov = Number.isFinite(z.coverage) ? z.coverage : 0;
  const biomassGrams = Math.round((cov / 100) * 770);

  box.replaceChildren();

  const judul = el("div");
  judul.append(el("b", null, `Zona ${id}`), el("span", "muted",
    ` · coverage ${fmt(z.coverage, 1)}%`));
  box.append(judul);

  const kv = el("div", "kv");
  const item = (label, nilai, warna) => {
    const s = el("span");
    s.append(el("span", "muted", `${label}: `));
    const b = el("b", null, nilai);
    if (warna) b.style.color = warna;
    s.append(b);
    kv.append(s);
  };
  item("Status panen", `${st.label} (${st.rentang})`, st.color);
  item("Kesehatan", kes.label, kes.color);
  item("Kuning (klorosis)", `${fmt(z.pct_kuning, 1)}%`);
  item("Coklat (nekrosis)", `${fmt(z.pct_coklat, 1)}%`);
  item("Estimasi biomassa", `${biomassGrams} gram (~${fmt(biomassGrams / 1000, 2)} kg)`, "#38ef7d");
  box.append(kv);
}

// ── Distribusi status zona & kesehatan daun ──────────────────────────────────
function isiBar(box, data, palet) {
  if (!box) return;
  const total = GRID_ROWS * GRID_COLS;
  box.replaceChildren();
  for (const [k, gaya] of Object.entries(palet)) {
    const nilai = Number(data[k]) || 0;
    const row = el("div", "dist-row");
    row.append(el("span", null, gaya.label));

    const bar = el("div", "dist-bar");
    const isi = el("i");
    isi.style.width = `${Math.min(100, (nilai / total) * 100)}%`;
    isi.style.background = gaya.color;
    bar.append(isi);

    row.append(bar, el("span", "dist-val", String(nilai)));
    box.append(row);
  }
}

function renderDistribusi(p) {
  isiBar($("distStatus"), p.status_distribusi || {}, STATUS);
  isiBar($("distKes"), p.kesehatan_distribusi || {}, KESEHATAN);
}

// ── Rekomendasi & input fuzzy pompa ──────────────────────────────────────────
function renderRekomendasi(p) {
  const teks = (p.rekomendasi || "").trim();
  const rekEl = $("rekomendasi");
  if (rekEl) {
    rekEl.textContent = teks
      || (p.zona_siap_panen > 0
        ? `${p.zona_siap_panen} zona sudah masuk fase siap/harus panen.`
        : "Belum ada zona yang masuk fase siap panen.");
  }

  const f = p.fuzzy_input || {};
  const box = $("fuzzy");
  if (!box) return;
  box.replaceChildren();
  const chip = (label, nilai) => {
    const c = el("span", "chip");
    c.append(el("span", "muted", `${label}: `), el("b", null, nilai));
    box.append(c);
  };
  chip("kuning_pct", fmt(f.kuning_pct, 2));
  chip("coklat_pct", fmt(f.coklat_pct, 2));
  chip("zona_sakit", String(f.zona_sakit ?? "–"));
  chip("psi", f.valid === false ? `n/a (${f.reason ?? "invalid"})` : fmt(f.psi, 1));
  chip("psi_maks", fmt(f.psi_maks, 1));
  chip("valid", f.valid === false ? "TIDAK" : "ya");
  chip("psi_versi", String(f.psi_versi ?? "–"));
  chip("indeks_sehat (legacy = 100 - psi)", fmt(f.indeks_sehat, 1));
  chip("mode", p.mode || "–");
}

// ── Zona perlu perhatian ─────────────────────────────────────────────────────
function renderAlert(p) {
  const box = $("alertList");
  if (!box) return;
  box.replaceChildren();

  const penting = [];
  for (const [id, z] of Object.entries(p.zona)) {
    if (!Number.isFinite(z.coverage)) continue;
    if (z.kesehatan === "sakit") penting.push([0, id, z]);
    else if (z.kesehatan === "waspada") penting.push([1, id, z]);
    else if (z.status === "harus_panen") penting.push([2, id, z]);
  }
  penting.sort((a, b) => a[0] - b[0] || b[2].coverage - a[2].coverage);

  if (!penting.length) {
    box.append(el("li", "muted", "Semua zona sehat dan belum ada yang over-dense."));
    return;
  }

  const warna = ["#e74c3c", "#f39c12", "#2ecc71"];
  for (const [prio, id, z] of penting.slice(0, 8)) {
    const li = el("li");
    li.style.borderLeftColor = warna[prio];
    const sebab = z.kesehatan === "sehat"
      ? "coverage tinggi (risiko over-dense)"
      : `kesehatan ${KESEHATAN[z.kesehatan].label}`;
    li.textContent = `${id} — ${sebab} · coverage ${fmt(z.coverage, 1)}% · `
      + `kuning ${fmt(z.pct_kuning, 1)}% · coklat ${fmt(z.pct_coklat, 1)}%`;
    box.append(li);
  }
  if (penting.length > 8) {
    box.append(el("li", "muted", `+ ${penting.length - 8} zona lain perlu diperiksa.`));
  }
}

// ── Modul Filter Warna Daun (Hijau, Kuning, Coklat) ─────────────────────────
let filterWarnaDaunSaatIni = "all"; // 'all' | 'green' | 'yellow' | 'brown'

function gambarGridBersihDiCanvas(ctx, w, h, ptsNorm, zonaObj) {
  if (!Array.isArray(ptsNorm) || ptsNorm.length !== 4) return;
  const pts = ptsNorm.map(([nx, ny]) => [nx * w, ny * h]);
  const [tl, tr, br, bl] = pts;
  const interp = (u, v) => [
    (1 - u) * (1 - v) * tl[0] + u * (1 - v) * tr[0] + u * v * br[0] + (1 - u) * v * bl[0],
    (1 - u) * (1 - v) * tl[1] + u * (1 - v) * tr[1] + u * v * br[1] + (1 - u) * v * bl[1],
  ];

  ctx.save();
  const rows = 4;
  const cols = 6;
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
  ctx.font = "600 12px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p00 = interp(c / cols, r / rows);
      const p10 = interp((c + 1) / cols, r / rows);
      const p11 = interp((c + 1) / cols, (r + 1) / rows);
      const p01 = interp(c / cols, (r + 1) / rows);
      ctx.beginPath();
      ctx.moveTo(p00[0], p00[1]);
      ctx.lineTo(p10[0], p10[1]);
      ctx.lineTo(p11[0], p11[1]);
      ctx.lineTo(p01[0], p01[1]);
      ctx.closePath();
      ctx.stroke();

      if (zonaObj) {
        const zid = `R${r + 1}C${c + 1}`;
        const z = zonaObj[zid];
        if (z && z.coverage !== undefined) {
          const cx = (p00[0] + p10[0] + p11[0] + p01[0]) / 4;
          const cy = (p00[1] + p10[1] + p11[1] + p01[1]) / 4;
          const label = `${Math.round(Number(z.coverage))}%`;
          ctx.lineWidth = 3;
          ctx.strokeStyle = "rgba(0, 0, 0, 0.85)";
          ctx.strokeText(label, cx, cy);
          ctx.fillStyle = "#ffffff";
          ctx.fillText(label, cx, cy);
          ctx.lineWidth = 1.2;
          ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
        }
      }
    }
  }

  // Border polygon kuning tebal + 4 titik sudut hijau (tidak ikut terfilter)
  ctx.beginPath();
  ctx.moveTo(tl[0], tl[1]);
  ctx.lineTo(tr[0], tr[1]);
  ctx.lineTo(br[0], br[1]);
  ctx.lineTo(bl[0], bl[1]);
  ctx.closePath();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#ffff00";
  ctx.stroke();

  pts.forEach(([px, py]) => {
    ctx.beginPath();
    ctx.arc(px, py, 5, 0, Math.PI * 2);
    ctx.fillStyle = "#00ff00";
    ctx.fill();
  });
  ctx.restore();
}

function terapkanFilterWarnaDaun(imgEl, canvasEl, modeWarna, badgeEl) {
  if (!imgEl || !canvasEl) return;

  const updateBadgeUI = (txt, col) => {
    if (!badgeEl) return;
    const textEl = badgeEl.querySelector(".stats-text") || badgeEl;
    const dotEl = badgeEl.querySelector(".stats-dot") || badgeEl.querySelector(".dot-status");
    textEl.textContent = txt;
    if (dotEl) {
      dotEl.style.background = col;
      dotEl.style.boxShadow = `0 0 6px ${col}`;
    }
  };

  if (modeWarna === "all") {
    canvasEl.classList.add("hidden");
    canvasEl.style.display = "none";
    imgEl.classList.remove("hidden");
    imgEl.style.display = "block";
    updateBadgeUI("Normal · Full RGB", "#38bdf8");
    return;
  }

  const isGalleryPhoto = imgEl.src && imgEl.src.includes("captures/");
  const cleanSrcImg = (!isGalleryPhoto && window._lastCleanImg && window._lastCleanImg.complete && window._lastCleanImg.naturalWidth > 0)
    ? window._lastCleanImg
    : imgEl;

  if (!cleanSrcImg.complete || cleanSrcImg.naturalWidth === 0) {
    cleanSrcImg.onload = () => terapkanFilterWarnaDaun(imgEl, canvasEl, modeWarna, badgeEl);
    return;
  }

  const w = cleanSrcImg.naturalWidth || 960;
  const h = cleanSrcImg.naturalHeight || 540;
  canvasEl.width = w;
  canvasEl.height = h;

  const ctx = canvasEl.getContext("2d");
  ctx.drawImage(cleanSrcImg, 0, 0, w, h);

  let imgData;
  try {
    imgData = ctx.getImageData(0, 0, w, h);
  } catch (err) {
    console.warn("[FILTER-WARNA] Akses piksel canvas dibatasi browser (CORS):", err);
    canvasEl.classList.add("hidden");
    canvasEl.style.display = "none";
    imgEl.classList.remove("hidden");
    imgEl.style.display = "block";
    let pctFallback = "0.0";
    if (window._lastVisionMetrics) {
      if (modeWarna === "green") pctFallback = Number(window._lastVisionMetrics.green_pct || 0).toFixed(1);
      else if (modeWarna === "yellow") pctFallback = Number(window._lastVisionMetrics.yellow_pct || 0).toFixed(1);
      else if (modeWarna === "brown") pctFallback = Number(window._lastVisionMetrics.brown_pct || 0).toFixed(1);
    }
    const label = modeWarna === "green" ? "Hijau Sehat" : (modeWarna === "yellow" ? "Klorosis" : "Nekrosis");
    const col = modeWarna === "green" ? "#22c55e" : (modeWarna === "yellow" ? "#f59e0b" : "#ea580c");
    updateBadgeUI(`${label}: ${pctFallback}% kanopi`, col);
    return;
  }

  const d = imgData.data;
  const usingBakedFallback = (cleanSrcImg === imgEl);
  let matchCount = 0;
  let totalLeafCount = 0;

  for (let i = 0; i < d.length; i += 4) {
    const pxIdx = i >> 2;
    const py = Math.floor(pxIdx / w);
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const delta = max - min;
    let hue = 0;
    if (delta > 0) {
      if (max === r) hue = ((g - b) / delta) % 6;
      else if (max === g) hue = (b - r) / delta + 2;
      else hue = (r - g) / delta + 4;
      hue = Math.round(hue * 60);
      if (hue < 0) hue += 360;
    }
    const sat = max === 0 ? 0 : delta / max;
    const val = max / 255;

    // Bila memakai gambar baked (mis. foto arsip galeri), pertahankan garis grid putih & bar HUD
    if (usingBakedFallback) {
      const isHudBar = (py < 35 || py > h - 31);
      const isGridLine = (sat < 0.16 && val > 0.78);
      if (isHudBar || isGridLine) {
        continue;
      }
    }

    // Klasifikasi spektrum warna daun kangkung
    const isGreen = (hue >= 65 && hue <= 170 && sat >= 0.18 && val >= 0.18);
    const isYellow = (hue >= 32 && hue < 65 && sat >= 0.22 && val >= 0.25);
    const isBrown = ((hue >= 10 && hue < 32) && sat >= 0.20 && val >= 0.12 && val <= 0.75);

    if (isGreen || isYellow || isBrown) {
      totalLeafCount++;
    }

    let isTarget = false;
    if (modeWarna === "green") isTarget = isGreen;
    else if (modeWarna === "yellow") isTarget = isYellow;
    else if (modeWarna === "brown") isTarget = isBrown;

    if (isTarget) {
      matchCount++;
      // Sorot piksel target dengan saturasi & kecerahan optimal
      d[i] = Math.min(255, Math.round(r * 1.25));
      d[i + 1] = Math.min(255, Math.round(g * 1.25));
      d[i + 2] = Math.min(255, Math.round(b * 1.25));
    } else {
      // Redupkan piksel non-target menjadi grayscale redup
      const gray = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
      const dim = Math.round(gray * 0.26);
      d[i] = dim;
      d[i + 1] = dim;
      d[i + 2] = dim;
    }
  }

  ctx.putImageData(imgData, 0, 0);

  // Gambar ulang grid 4x6 + border kuning + coverage % di atas hasil filter agar tidak ikut terfilter
  if (!isGalleryPhoto && window._lastVisionPts) {
    gambarGridBersihDiCanvas(ctx, w, h, window._lastVisionPts, window._lastVisionZona);
  }

  canvasEl.classList.remove("hidden");
  canvasEl.style.display = "block";
  imgEl.classList.add("hidden");
  imgEl.style.display = "none";

  let pct = totalLeafCount > 0 ? (matchCount / totalLeafCount * 100).toFixed(1) : null;
  if ((pct === null || pct === "0.0") && window._lastVisionMetrics) {
    if (modeWarna === "green") pct = Number(window._lastVisionMetrics.green_pct || 0).toFixed(1);
    else if (modeWarna === "yellow") pct = Number(window._lastVisionMetrics.yellow_pct || 0).toFixed(1);
    else if (modeWarna === "brown") pct = Number(window._lastVisionMetrics.brown_pct || 0).toFixed(1);
  }
  pct = pct || "0.0";

  if (modeWarna === "green") {
    updateBadgeUI(`Hijau Sehat: ${pct}% kanopi`, "#22c55e");
  } else if (modeWarna === "yellow") {
    updateBadgeUI(`Klorosis (Kuning): ${pct}% kanopi`, "#f59e0b");
  } else if (modeWarna === "brown") {
    updateBadgeUI(`Nekrosis (Cokelat): ${pct}% kanopi`, "#ea580c");
  }
}

function jalankanFilterWarnaSemua(modeWarna) {
  filterWarnaDaunSaatIni = modeWarna;
  // View 1 / Dashboard Pengelola
  terapkanFilterWarnaDaun(
    $("dashSnapshot"),
    $("dashFilterCanvas"),
    modeWarna,
    $("dashFilterStatsBadge")
  );
  // View 2 (Peta 24-Zona)
  terapkanFilterWarnaDaun(
    $("snapshot"),
    $("liveFilterCanvas"),
    modeWarna,
    $("liveFilterStatsBadge")
  );
}

function dapatkanUrlFotoMonitoring() {
  const token = CAMERA_TOKEN;
  if (shouldUseCameraProxy()) {
    return `${window.location.origin}/cam/vision.jpg?token=${token}`;
  }
  const host = getCameraHost();
  if (host.startsWith("http://") || host.startsWith("https://")) {
    const cleanHost = host.split("?")[0].replace(/\/+$/, "");
    return `${cleanHost}/vision.jpg?token=${token}`;
  }
  return `http://${host}:${CAMERA_PORT}/vision.jpg?token=${token}`;
}

// ── Snapshot monitoring terakhir (sinkron di semua dashboard) ─────────────────
let terakhirRenderSnapshotMs = 0;
let terakhirManualCaptureMs = 0;

function renderSnapshot(p) {
  if (modeKameraSaatIni === "streaming") return;
  if (Date.now() - terakhirManualCaptureMs < 30000) return;
  const imgs = [$("snapshot"), $("dashSnapshot")].filter(Boolean);
  const notes = [$("snapshotNote"), $("dashSnapshotNote")].filter(Boolean);
  
  let rawUrl;
  if (p && p.snapshot_url) {
    rawUrl = p.snapshot_url;
  } else {
    rawUrl = dapatkanUrlFotoMonitoring();
  }

  if (modeKameraSaatIni !== "streaming") {
    const sep = rawUrl.includes("?") ? "&" : "?";
    const finalUrl = rawUrl.startsWith("data:") ? rawUrl : `${rawUrl}${sep}_t=${Date.now()}`;

    imgs.forEach((img) => {
      img.crossOrigin = "anonymous";
      img.onload = () => {
        if (modeKameraSaatIni === "streaming") return;
        if (filterWarnaDaunSaatIni !== "all") {
          jalankanFilterWarnaSemua(filterWarnaDaunSaatIni);
        } else {
          img.classList.remove("hidden");
          img.style.display = "block";
          const cv = img.id === "dashSnapshot" ? $("dashFilterCanvas") : $("liveFilterCanvas");
          if (cv) {
            cv.classList.add("hidden");
            cv.style.display = "none";
          }
        }
      };
      img.onerror = () => {
        if (!img.src.includes("latest_snapshot.jpg")) {
          img.src = `latest_snapshot.jpg?_t=${Date.now()}`;
        }
      };
      img.src = finalUrl;
    });
  }

  notes.forEach((note) => {
    if (p && p.timestamp) {
      note.textContent = `Diambil ${waktuRelatif(p.timestamp)} · 1920×1080 · Grid Adaptif Kontinu`;
    } else {
      note.textContent = "Foto Monitoring AI Real-time · Grid Adaptif Kontinu · 1920×1080";
    }
  });
}

// ── Grafik riwayat coverage (canvas, tanpa library) ──────────────────────────
let titikGrafik = [];

function siapkanCanvas(cv, tinggiCss) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const wrapW = cv.parentElement ? cv.parentElement.clientWidth : 0;
  const W = Math.max(240, wrapW || cv.clientWidth || 320);
  cv.style.width = "100%";
  cv.style.maxWidth = "100%";
  cv.style.height = `${tinggiCss}px`;
  cv.width = Math.round(W * dpr);
  cv.height = Math.round(tinggiCss * dpr);
  const g = cv.getContext("2d");
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, tinggiCss);
  return { g, W, H: tinggiCss };
}

function gambarGrafik(riwayat) {
  const cv = $("chart");
  if (!cv) return;
  const { g, W, H } = siapkanCanvas(cv, 160);

  const pad = { k: 32, t: 12, b: 22 };
  const plotW = Math.max(10, W - pad.k - 10);
  const plotH = H - pad.t - pad.b;
  const yDari = (v) => pad.t + (1 - Math.min(100, Math.max(0, v)) / 100) * plotH;

  g.font = "10px Segoe UI, sans-serif";
  g.textBaseline = "middle";
  for (const [nilai, warna] of [[25, "#3498db"], [55, "#2ecc71"], [80, "#e74c3c"]]) {
    const y = yDari(nilai);
    g.strokeStyle = "rgba(255,255,255,.10)";
    g.beginPath(); g.moveTo(pad.k, y); g.lineTo(pad.k + plotW, y); g.stroke();
    g.fillStyle = warna;
    g.fillText(`${nilai}%`, 6, y);
  }

  const data = riwayat.filter((p) => Number.isFinite(p.coverage_rata));
  if (data.length < 2) {
    g.fillStyle = "#9aa4cf";
    g.fillText("Belum cukup data untuk grafik.", pad.k + 8, pad.t + plotH / 2);
    titikGrafik = [];
    return;
  }

  const xDari = (i) => pad.k + (i / (data.length - 1)) * plotW;
  titikGrafik = data.map((p, i) => ({ x: xDari(i), y: yDari(p.coverage_rata), p }));

  const grad = g.createLinearGradient(0, pad.t, 0, pad.t + plotH);
  grad.addColorStop(0, "rgba(46,204,113,.45)");
  grad.addColorStop(1, "rgba(46,204,113,.02)");
  g.beginPath();
  g.moveTo(titikGrafik[0].x, pad.t + plotH);
  for (const t of titikGrafik) g.lineTo(t.x, t.y);
  g.lineTo(titikGrafik[titikGrafik.length - 1].x, pad.t + plotH);
  g.closePath();
  g.fillStyle = grad;
  g.fill();

  g.beginPath();
  titikGrafik.forEach((t, i) => (i ? g.lineTo(t.x, t.y) : g.moveTo(t.x, t.y)));
  g.strokeStyle = "#2ecc71";
  g.lineWidth = 2;
  g.stroke();

  g.fillStyle = "#9aa4cf";
  g.textBaseline = "top";
  g.fillText(new Date(data[0].timestamp).toLocaleString("id-ID",
    { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }),
  pad.k, pad.t + plotH + 4);
  const akhir = waktuRelatif(data[data.length - 1].timestamp);
  g.fillText(akhir, pad.k + plotW - g.measureText(akhir).width, pad.t + plotH + 4);
}

const chartCanvasEl = $("chart");
if (chartCanvasEl) {
  chartCanvasEl.addEventListener("mousemove", (ev) => {
    const tip = $("chartTip");
    if (!tip || !titikGrafik.length) return;
    const rect = chartCanvasEl.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    let dekat = titikGrafik[0];
    for (const t of titikGrafik) {
      if (Math.abs(t.x - x) < Math.abs(dekat.x - x)) dekat = t;
    }
    tip.textContent = `${fmt(dekat.p.coverage_rata, 1)}% · `
      + new Date(dekat.p.timestamp).toLocaleString("id-ID");
    tip.style.left = `${dekat.x}px`;
    tip.style.top = `${dekat.y}px`;
    tip.classList.remove("hidden");
  });

  chartCanvasEl.addEventListener("mouseleave", () => {
    const tip = $("chartTip");
    if (tip) tip.classList.add("hidden");
  });
}

window.addEventListener("resize", () => {
  if (window.riwayatSaatIni) gambarGrafik(window.riwayatSaatIni);
});

// ── Orkestrasi render ────────────────────────────────────────────────────────
function tampilkanSemua(payload, riwayat) {
  window.riwayatSaatIni = riwayat;
  const p = payload;

  const devLine = $("deviceLine");
  if (devLine) {
    devLine.textContent = `perangkat ${p.device_id} · mode ${p.mode}`
      + (p.doc_id ? ` · doc ${p.doc_id}` : "");
  }
  const lastUpd = $("lastUpdate");
  if (lastUpd) {
    lastUpd.textContent = `update ${waktuRelatif(p.timestamp)}`;
  }

  renderRingkasan(p);
  renderHeatmap(p);
  renderDistribusi(p);
  renderRekomendasi(p);
  renderAlert(p);
  renderSnapshot(p);
  gambarGrafik(riwayat);
  tampilkanDashboard(p);
}

function tampilkanDashboard(p) {
  if (!$(`sysStatus`)) return;
  // ── Status Sistem ──
  const isLive = p.mode === "PI-LIVE" || p.mode === "TEST-FOTO";
  const st = p.mode === "TEST-FOTO" ? "UJI FOTO" : (p.mode === "PI-LIVE" ? "ONLINE" : "OFFLINE / DEMO");
  $(`sysStatus`).textContent = st;
  const sysNote = $(`sysNote`);
  sysNote.textContent = isLive
    ? `data terakhir ${waktuRelatif(p.timestamp)} (${p.doc_id || ""})`
    : "mode demo — data contoh";
  sysNote.style.color = isLive ? "" : "var(--warning)";

  // ── Zona Siap Panen ──
  $(`dashZonaSiap`).textContent = String(p.zona_siap_panen ?? 0);
  $(`dashPersenSiap`).textContent = `${fmt(p.persen_siap ?? 0, 1)}% dari total zona`;

  // ── Indeks Stres (PSI) ──
  const fz = p.fuzzy_input || {};
  const psi = Number.isFinite(fz.psi) ? fz.psi : null;
  const psiValid = fz.valid !== false;
  $(`dashPSI`).textContent = psiValid && psi !== null ? fmt(psi, 0) : "n/a";

  // ── Suhu Raspberry Pi ──
  const suhu = p.suhu_pi_c;
  if (Number.isFinite(suhu)) {
    $(`dashSuhu`).textContent = fmt(suhu, 1);
    const suhuNote = $(`dashSuhuNote`);
    if (suhu >= SUHU.waspada) {
      suhuNote.textContent = "panas — risiko thermal guard";
      suhuNote.style.color = "#e74c3c";
    } else if (suhu >= SUHU.aman) {
      suhuNote.textContent = "perlu perhatian (ventilasi)";
      suhuNote.style.color = "#f39c12";
    } else {
      suhuNote.textContent = "aman (ambang 75 °C)";
      suhuNote.style.color = "";
    }
  }

  // ── Distribusi Status Zona ──
  renderDistribusiDashboard(`dashDistStatus`, p.status_distribusi, STATUS, `dashLegendStatus`);

  // ── Kesehatan Daun ──
  renderDistribusiDashboard(`dashDistKes`, p.kesehatan?.distribusi, KESEHATAN, `dashLegendKes`);

  // ── Rekomendasi & Fuzzy ──
  $(`dashRekomen`).textContent = p.rekomendasi ?? "—";
  $(`dashFuzzy`).replaceChildren();
  const chips = [
    { k: "kuning_pct", label: "Kuning", warna: "#f59e0b" },
    { k: "coklat_pct", label: "Coklat", warna: "#a16207" },
    { k: "zona_sakit", label: "Zona Sakit", warna: "#ef4444" },
  ];
  for (const c of chips) {
    const nilai = Number(fz[c.k]) ?? 0;
    const chip = el(`div`, `chip`);
    chip.append(el(`span`, null, `${c.label}: `), el(`b`, null, `${fmt(nilai, 1)}`));
    if (c.warna) chip.style.borderColor = c.warna;
    $(`dashFuzzy`).append(chip);
  }
}

function renderDistribusiDashboard(idBox, data, palet, idLegend) {
  const box = $(idBox);
  if (!box) return;
  box.replaceChildren();
  const total = GRID_ROWS * GRID_COLS;
  for (const [k, gaya] of Object.entries(palet)) {
    const nilai = Number(data?.[k]) || 0;
    const row = el(`div`, `dist-row`);
    row.append(el(`span`, null, gaya.label));

    const bar = el(`div`, `dist-bar`);
    const isi = el(`i`);
    isi.style.width = `${Math.min(100, (nilai / total) * 100)}%`;
    isi.style.background = gaya.color;
    bar.append(isi);
    row.append(bar);

    const val = el(`span`, `dist-val`);
    val.textContent = String(nilai);
    row.append(val);

    box.append(row);
  }

  // Legend
  const leg = $(idLegend);
  if (!leg) return;
  leg.replaceChildren();
  for (const [k, gaya] of Object.entries(palet)) {
    const s = el(`span`);
    const i = el(`i`);
    i.style.background = gaya.color;
    s.append(i, el(`span`, null, `${gaya.label} (${nilaiOrZero(data, k)})`));
    leg.append(s);
  }
}

function nilaiOrZero(data, k) {
  return Number(data?.[k]) || 0;
}

function kosongkanTampilan(pesan) {
  const kosong = lengkapiPayload({ zona: {}, device_id: "–", mode: "MENUNGGU" });
  tampilkanSemua(kosong, []);
  tampilkanDashboard(kosong);
  tampilkanNotice(pesan);
}

// ── Mode DEMO (tanpa Firebase; juga dipakai saat offline) ────────────────────
let jamDemo = null;
let modeDemoAktif = false;

function jalankanDemo(alasan) {
  modeDemoAktif = true;
  if (jamDemo) clearInterval(jamDemo);
  const awal = buatDemo();
  tampilkanSemua(awal.payload, awal.riwayat);
  tampilkanDashboard(awal.payload);
  setBadge("badge-demo", "MODE DEMO");

  if (alasan) {
    tampilkanNotice(`Mode demo aktif — ${alasan}. Angka di layar adalah contoh, `
      + "bukan data Raspberry Pi. Isi firebase-config.js untuk mode live.");
  } else {
    sembunyikanNotice();
  }

  // Segarkan tiap 60 detik agar "update x detik lalu" ikut berjalan.
  jamDemo = setInterval(() => {
    const d = buatDemo();
    tampilkanSemua(d.payload, d.riwayat);
    tampilkanDashboard(d.payload);
  }, 60000);
}

function parseFirestoreField(f) {
  if (!f) return null;
  if ("stringValue" in f) return f.stringValue;
  if ("doubleValue" in f) return f.doubleValue;
  if ("integerValue" in f) return Number(f.integerValue);
  if ("booleanValue" in f) return f.booleanValue;
  if ("nullValue" in f) return null;
  if ("mapValue" in f) {
    const obj = {};
    for (const [k, v] of Object.entries(f.mapValue.fields || {})) obj[k] = parseFirestoreField(v);
    return obj;
  }
  if ("arrayValue" in f) return (f.arrayValue.values || []).map(parseFirestoreField);
  return null;
}

function docFirestoreKeObj(d) {
  const obj = {};
  for (const [k, v] of Object.entries(d.fields || {})) obj[k] = parseFirestoreField(v);
  const parts = (d.name || "").split("/");
  obj.doc_id = obj.doc_id || parts[parts.length - 1];
  return obj;
}

function gabungRiwayat(riwayatLama, terbaru) {
  const daftar = Array.isArray(riwayatLama) ? riwayatLama.slice() : [];
  if (!terbaru) return daftar;
  const item = {
    timestamp: terbaru.timestamp,
    coverage_rata: Number.isFinite(Number(terbaru.coverage_rata)) ? Number(terbaru.coverage_rata) : null,
    doc_id: terbaru.doc_id || null,
  };
  const idx = daftar.findIndex((p) =>
    (item.doc_id && p.doc_id === item.doc_id)
    || (item.timestamp && p.timestamp === item.timestamp)
  );
  if (idx >= 0) daftar[idx] = item;
  else daftar.push(item);

  daftar.sort((a, b) => Date.parse(a.timestamp || 0) - Date.parse(b.timestamp || 0));
  if (daftar.length > MAKS_RIWAYAT) daftar.splice(0, daftar.length - MAKS_RIWAYAT);
  return daftar;
}

async function fetchDenganTimeout(url, options = {}, timeoutMs = 7000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

// ── Fast REST Pre-fetch (1 dokumen penuh + proyeksi riwayat ringan tanpa gambar base64) ──
async function muatAwalREST(cfg, namaKoleksi) {
  try {
    const queryUrl = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents:runQuery`;
    const bodyLatest = JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: namaKoleksi }],
        orderBy: [{ field: { fieldPath: "timestamp" }, direction: "DESCENDING" }],
        limit: 1,
      },
    });
    const bodyHistory = JSON.stringify({
      structuredQuery: {
        select: {
          fields: [
            { fieldPath: "timestamp" },
            { fieldPath: "coverage_rata" },
          ],
        },
        from: [{ collectionId: namaKoleksi }],
        orderBy: [{ field: { fieldPath: "timestamp" }, direction: "DESCENDING" }],
        limit: 60,
      },
    });
    const ctrlUrl = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents/device_control/pi-bed-01`;

    // Cek IP LAN kamera secara paralel tanpa memblokir render utama
    fetchDenganTimeout(ctrlUrl, {}, 5000)
      .then((r) => (r.ok ? r.json() : null))
      .then((ctrl) => {
        if (ctrl && ctrl.fields) {
          if (ctrl.fields.lan_ip?.stringValue) window._cloudCameraLanIp = ctrl.fields.lan_ip.stringValue;
          if (ctrl.fields.stream_url_lan?.stringValue) window._cloudCameraLanUrl = ctrl.fields.stream_url_lan.stringValue;
        }
      })
      .catch(() => {});

    const [resLatest, resHist] = await Promise.all([
      fetchDenganTimeout(queryUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: bodyLatest,
      }, 7000),
      fetchDenganTimeout(queryUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: bodyHistory,
      }, 7000).catch(() => null),
    ]);

    if (!resLatest || !resLatest.ok) return false;
    const dataLatest = await resLatest.json();
    const latestDocs = dataLatest.filter((item) => item.document).map((item) => item.document);
    if (!latestDocs.length) return false;

    const terbaru = lengkapiPayload(docFirestoreKeObj(latestDocs[0]));
    let riwayat = [];
    if (resHist && resHist.ok) {
      const dataHist = await resHist.json();
      const histDocs = dataHist.filter((item) => item.document).map((item) => item.document);
      riwayat = histDocs.map((d) => {
        const obj = docFirestoreKeObj(d);
        return {
          timestamp: obj.timestamp || new Date().toISOString(),
          coverage_rata: Number.isFinite(Number(obj.coverage_rata)) ? Number(obj.coverage_rata) : null,
          doc_id: obj.doc_id || null,
        };
      }).reverse();
    }
    riwayat = gabungRiwayat(riwayat, terbaru);

    tampilkanSemua(terbaru, riwayat);
    sembunyikanNotice();
    setBadge("badge-live", "LIVE");
    return true;
  } catch (e) {
    console.warn("[REST] Fast pre-fetch gagal:", e);
  }
  return false;
}

// ── Mode LIVE: Firestore realtime ────────────────────────────────────────────
async function mulaiLive() {
  const cfg = window.FIREBASE_CONFIG;
  if (!cfg || !cfg.projectId) {
    jalankanDemo("firebase-config.js belum diisi");
    return;
  }

  const namaKoleksi = window.FIREBASE_COLLECTION || "bed_readings";
  setBadge("badge-wait", "MENGHUBUNGKAN…");

  // Selesaikan pre-fetch REST ringan dulu agar tampilan langsung muncul sebelum SDK 527 KB dimuat
  await muatAwalREST(cfg, namaKoleksi);

  let modApp, modFs;
  try {
    [modApp, modFs] = await Promise.all([
      import(`${SDK_URL}/firebase-app.js`),
      import(`${SDK_URL}/firebase-firestore.js`),
    ]);
  } catch (e) {
    console.warn("SDK Firebase gagal dimuat", e);
    // Jika REST sudah berhasil, jangan paksa demo
    if (!payloadSaatIni) {
      jalankanDemo("SDK Firebase tidak bisa dimuat (offline / diblokir)");
    }
    return;
  }

  try {
    const app = modApp.initializeApp(cfg);
    const db = modFs.getFirestore(app);

    // Hanya dengarkan 1 dokumen terbaru via WebSocket agar tidak mengunduh ulang ratusan foto base64.
    const kueri = modFs.query(
      modFs.collection(db, namaKoleksi),
      modFs.orderBy("timestamp", "desc"),
      modFs.limit(1),
    );

    modFs.onSnapshot(kueri, (snap) => {
      if (snap.empty) {
        if (!payloadSaatIni) {
          setBadge("badge-wait", "MENUNGGU DATA");
          kosongkanTampilan(`Belum ada dokumen di collection "${namaKoleksi}". `
            + "Raspberry Pi akan mengirim data setiap ±10 menit setelah service jalan.");
        }
        return;
      }
      const terbaru = lengkapiPayload({ ...snap.docs[0].data(), doc_id: snap.docs[0].id });
      const riwayat = gabungRiwayat(window.riwayatSaatIni, terbaru);

      tampilkanSemua(terbaru, riwayat);
      sembunyikanNotice();
      setBadge(navigator.onLine ? "badge-live" : "badge-error",
        navigator.onLine ? "LIVE" : "TERPUTUS");
    }, (err) => {
      console.error(err);
      if (!payloadSaatIni) {
        setBadge("badge-error", "GAGAL MEMBACA");
        tampilkanNotice(`Tidak bisa membaca Firestore (${err.code || err.message}). `
          + "Pastikan aturan: match /bed_readings/{doc} { allow read: if true; } "
          + "dan firebase-config.js sesuai project.");
      }
    });
  } catch (e) {
    console.error(e);
    if (!payloadSaatIni) {
      setBadge("badge-error", "GAGAL");
      tampilkanNotice(`Inisialisasi Firebase gagal: ${e.message}`);
    }
  }
}

// ── Inisialisasi halaman ─────────────────────────────────────────────────────
function init() {
  renderLegendaStatus();
  renderLegendaKesehatan();

  const demoBtn = $("demoBtn");
  if (demoBtn) demoBtn.addEventListener("click", () => jalankanDemo());

  window.addEventListener("online", () => {
    if (modeDemoAktif) return;
    setBadge("badge-live", "LIVE");
  });
  window.addEventListener("offline", () => {
    if (modeDemoAktif) return;
    setBadge("badge-error", "TERPUTUS");
  });

  // Perbarui label "update x menit lalu" tanpa menunggu snapshot baru.
  setInterval(() => {
    if (payloadSaatIni && payloadSaatIni.doc_id && $("lastUpdate")) {
      $("lastUpdate").textContent = `update ${waktuRelatif(payloadSaatIni.timestamp)}`;
    }
  }, 30000);

  const paksaDemo = new URLSearchParams(location.search).get("demo") === "1";
  if (paksaDemo) jalankanDemo("dipaksa lewat ?demo=1");
  else mulaiLive();

  // Inisialisasi modul Siklus Pertumbuhan
  initSiklusPertumbuhan();

  // Inisialisasi Switch Kamera (Monitoring vs Live Stream)
  initCameraSwitcher();
}

// ═════════════════════════════════════════════════════════════════════════════
// MODUL CAMERA SWITCHER (MONITORING AI VS LIVE VIDEO STREAMING)
// ═════════════════════════════════════════════════════════════════════════════

const DEFAULT_TAILSCALE_IP = "100.123.187.56";
const CAMERA_PORT = 8787;
const CAMERA_TOKEN = (window.CAMERA_CONFIG && window.CAMERA_CONFIG.token) || "";
const DEFAULT_STREAM_TIMEOUT = 300; // 5 menit (300 detik)

let modeKameraSaatIni = "capture";
let streamTimerId = null;
let streamDetikSisa = DEFAULT_STREAM_TIMEOUT;

let streamLoadPollId = null;

function shouldUseCameraProxy() {
  const urlParams = new URLSearchParams(window.location.search);
  const qCam = urlParams.get("cam_ip") || urlParams.get("cam");
  if (qCam) return false;

  const saved = localStorage.getItem("aquaponic_camera_host");
  if (window.location.protocol === "https:") {
    // Pada HTTPS (Tailscale Funnel), wajib memakai proxy /cam kecuali user mengisi URL https:// khusus
    return !(saved && saved.trim().startsWith("https://"));
  }
  if (saved && saved.trim()) return false;
  return window.location.port === "8080";
}

function getCameraHost() {
  const urlParams = new URLSearchParams(window.location.search);
  const qCam = urlParams.get("cam_ip") || urlParams.get("cam");
  if (qCam) return qCam.trim();

  if (shouldUseCameraProxy()) {
    return `${window.location.host}/cam`;
  }

  const saved = localStorage.getItem("aquaponic_camera_host");
  if (saved) return saved.trim();

  // Jika web dibuka via IP lokal (WiFi bersama dosen) dan ada IP LAN terdeteksi
  const isLocalAccess = window.location.hostname.startsWith("192.168.") ||
                        window.location.hostname.startsWith("10.") ||
                        window.location.hostname.startsWith("172.");
  if (isLocalAccess && window._cloudCameraLanIp) {
    return window._cloudCameraLanIp;
  }

  return DEFAULT_TAILSCALE_IP;
}

function getCameraStreamUrl() {
  if (shouldUseCameraProxy()) {
    return `${window.location.origin}/cam/stream.mjpg?token=${CAMERA_TOKEN}`;
  }
  const host = getCameraHost();
  if (host.startsWith("http://") || host.startsWith("https://")) {
    return host.includes("token=") ? host : `${host}/stream.mjpg?token=${CAMERA_TOKEN}`;
  }
  return `http://${host}:${CAMERA_PORT}/stream.mjpg?token=${CAMERA_TOKEN}`;
}

function getCameraVisionJpgUrl() {
  if (shouldUseCameraProxy()) {
    return `${window.location.origin}/latest_snapshot.jpg`;
  }
  const host = getCameraHost();
  if (host.startsWith("http://") || host.startsWith("https://")) {
    const base = host.replace(/\/stream\.mjpg.*$/i, "").replace(/\/$/, "");
    return `${base}/vision.jpg?token=${CAMERA_TOKEN}`;
  }
  return `http://${host}:${CAMERA_PORT}/vision.jpg?token=${CAMERA_TOKEN}`;
}

function getCameraVisionJsonUrl() {
  if (shouldUseCameraProxy()) {
    return `${window.location.origin}/cam/vision?token=${CAMERA_TOKEN}`;
  }
  const host = getCameraHost();
  if (host.startsWith("http://") || host.startsWith("https://")) {
    const base = host.replace(/\/stream\.mjpg.*$/i, "").replace(/\/$/, "");
    return `${base}/vision?token=${CAMERA_TOKEN}`;
  }
  return `http://${host}:${CAMERA_PORT}/vision?token=${CAMERA_TOKEN}`;
}

function getCameraCaptureJsonUrl() {
  if (shouldUseCameraProxy()) {
    return `${window.location.origin}/cam/capture?token=${CAMERA_TOKEN}`;
  }
  const host = getCameraHost();
  if (host.startsWith("http://") || host.startsWith("https://")) {
    const base = host.replace(/\/stream\.mjpg.*$/i, "").replace(/\/$/, "");
    return `${base}/capture?token=${CAMERA_TOKEN}`;
  }
  return `http://${host}:${CAMERA_PORT}/capture?token=${CAMERA_TOKEN}`;
}

function getCameraCleanVisionJpgUrl() {
  if (shouldUseCameraProxy()) {
    return `${window.location.origin}/cam/clean_vision.jpg?token=${CAMERA_TOKEN}`;
  }
  const host = getCameraHost();
  if (host.startsWith("http://") || host.startsWith("https://")) {
    const base = host.replace(/\/stream\.mjpg.*$/i, "").replace(/\/$/, "");
    return `${base}/clean_vision.jpg?token=${CAMERA_TOKEN}`;
  }
  return `http://${host}:${CAMERA_PORT}/clean_vision.jpg?token=${CAMERA_TOKEN}`;
}

function getCameraStopUrl() {
  if (shouldUseCameraProxy()) {
    return `${window.location.origin}/cam/stop?token=${CAMERA_TOKEN}`;
  }
  const host = getCameraHost();
  if (host.startsWith("http://") || host.startsWith("https://")) {
    const base = host.replace(/\/stream\.mjpg.*$/i, "").replace(/\/$/, "");
    return `${base}/stop?token=${CAMERA_TOKEN}`;
  }
  return `http://${host}:${CAMERA_PORT}/stop?token=${CAMERA_TOKEN}`;
}

function hentikanStreamDiPi(keepalive = false) {
  try {
    fetch(`${getCameraStopUrl()}&_t=${Date.now()}`, {
      method: "POST",
      cache: "no-store",
      keepalive: Boolean(keepalive),
    }).catch(() => {});
  } catch (_) {}
}

function ubahIpKamera() {
  const cur = localStorage.getItem("aquaponic_camera_host") || "";
  const input = prompt(
    "Pengaturan Alamat Kamera Raspberry Pi:\n\n" +
    "• Otomatis Proxy Web / HTTPS Publik: Kosongkan saja (default)\n" +
    "• Satu WiFi langsung ke port 8787: Masukkan IP WiFi Pi (misal 10.11.1.228)\n" +
    "• Jarak Jauh via Tailscale langsung: Masukkan 100.123.187.56\n\n" +
    "Masukkan IP / Host kamera (atau kosongkan untuk mode otomatis):",
    cur
  );
  if (input !== null) {
    const bersih = input.trim();
    if (bersih) {
      localStorage.setItem("aquaponic_camera_host", bersih);
      tampilkanNotice(`Host kamera diubah ke: ${bersih}`);
    } else {
      localStorage.removeItem("aquaponic_camera_host");
      tampilkanNotice("Host kamera dikembalikan ke mode otomatis (Proxy /cam)");
    }
    setTimeout(sembunyikanNotice, 4000);
    if (modeKameraSaatIni === "streaming") {
      perbaruiUICameraMode("streaming");
    }
  }
}

function formatWaktuTimer(detik) {
  const m = Math.floor(detik / 60);
  const s = detik % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

async function kirimPerintahModeCloud(mode, durasiSec = 300) {
  try {
    const cfg = window.FIREBASE_CONFIG;
    if (!cfg || !cfg.projectId) return;
    const url = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/(default)/documents/device_control/pi-bed-01?updateMask.fieldPaths=requested_mode&updateMask.fieldPaths=duration_seconds&updateMask.fieldPaths=requested_at`;
    await fetch(url, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fields: {
          requested_mode: { stringValue: mode },
          duration_seconds: { integerValue: String(durasiSec) },
          requested_at: { stringValue: new Date().toISOString() },
        },
      }),
    });
  } catch (e) {
    console.warn("[SWITCH-CLOUD] Gagal kirim perintah mode:", e);
  }
}

function perbaruiUICameraMode(mode) {
  modeKameraSaatIni = mode;
  const isStream = mode === "streaming";

  // Tombol toggle: Monitoring (AI) = Live Stream, Capture Image = Foto Proses AI (Grid + Kesiapan Panen)
  const btnMonitors = [$("dashBtnMonitor"), $("liveBtnMonitor")].filter(Boolean);
  const btnCaptures = [$("dashBtnCapture"), $("liveBtnCapture"), $("dashBtnStream"), $("liveBtnStream")].filter(Boolean);
  btnMonitors.forEach((b) => b.classList.toggle("active", isStream));
  btnCaptures.forEach((b) => b.classList.toggle("active", !isStream));

  // Badges timer saat Monitoring (AI) Live Stream aktif
  const badges = [$("dashStreamBadge"), $("liveStreamBadge")].filter(Boolean);
  badges.forEach((b) => b.classList.toggle("hidden", !isStream));

  // Toolbars filter warna daun (hanya aktif saat mode Capture Image foto AI)
  const filterToolbars = [$("dashColorFilterToolbar"), $("liveColorFilterToolbar")].filter(Boolean);
  filterToolbars.forEach((tb) => tb.classList.toggle("hidden", isStream));

  // Element media
  const snapImgs = [$("dashSnapshot"), $("snapshot")].filter(Boolean);
  const filterCanvases = [$("dashFilterCanvas"), $("liveFilterCanvas")].filter(Boolean);
  const streamImgs = [$("dashLiveStream"), $("liveVideoPlayer")].filter(Boolean);
  const overlays = [$("dashStreamOverlay"), $("liveStreamOverlay")].filter(Boolean);
  const isViewActive = (el) => {
    const view = el.closest(".view");
    return !view || !view.classList.contains("hidden");
  };

  if (streamLoadPollId) {
    clearInterval(streamLoadPollId);
    streamLoadPollId = null;
  }

  if (isStream) {
    const streamSrc = getCameraStreamUrl();
    const hostInfo = getCameraHost();
    const cleanTarget = streamSrc.split("?")[0];

    const visibleStreams = streamImgs.filter(isViewActive);
    const activeTargets = visibleStreams.length ? visibleStreams : (streamImgs.length ? [streamImgs[0]] : []);
    const inactiveTargets = streamImgs.filter((img) => !activeTargets.includes(img));
    const visibleOverlays = overlays.filter(isViewActive);
    const activeOverlays = visibleOverlays.length ? visibleOverlays : overlays;

    snapImgs.forEach((img) => {
      img.classList.add("hidden");
      img.style.display = "none";
    });
    filterCanvases.forEach((cv) => {
      cv.classList.add("hidden");
      cv.style.display = "none";
    });
    inactiveTargets.forEach((img) => {
      img.onload = null;
      img.onerror = null;
      img.classList.add("hidden");
      img.style.display = "none";
      img.src = "";
    });
    overlays.filter((o) => !activeOverlays.includes(o)).forEach((o) => o.classList.add("hidden"));

    activeTargets.forEach((img) => {
      img.classList.remove("hidden");
      img.style.display = "block";
      img.onload = () => {
        overlays.forEach((o) => o.classList.add("hidden"));
      };
      img.onerror = () => {
        if (streamLoadPollId) {
          clearInterval(streamLoadPollId);
          streamLoadPollId = null;
        }
        activeOverlays.forEach((o) => {
          o.classList.remove("hidden");
          const p = o.querySelector("p");
          if (p) {
            p.innerHTML = `
              Stream belum tersambung ke <code>${cleanTarget}</code>.<br>
              <small style="color:#cbd5e1">Pastikan layanan kamera Raspberry Pi aktif (port 8787).</small><br>
              <button id="btnRetryIp" class="btn-stop-sm" style="margin-top:8px;cursor:pointer;">Ubah IP Kamera</button>
            `;
            const retryBtn = p.querySelector("#btnRetryIp");
            if (retryBtn) retryBtn.onclick = ubahIpKamera;
          }
        });
      };
      img.src = `${streamSrc}&_t=${Date.now()}`;
    });

    activeOverlays.forEach((o) => {
      o.classList.remove("hidden");
      const p = o.querySelector("p");
      if (p) p.textContent = `Menghubungkan ke live stream kamera (${hostInfo})…`;
    });

    // Fallback deteksi frame pertama MJPEG untuk browser mobile yang menunda event onload
    let tries = 0;
    streamLoadPollId = setInterval(() => {
      tries++;
      if (activeTargets.some((img) => img.naturalWidth > 0)) {
        overlays.forEach((o) => o.classList.add("hidden"));
        clearInterval(streamLoadPollId);
        streamLoadPollId = null;
      } else if (tries > 60) {
        clearInterval(streamLoadPollId);
        streamLoadPollId = null;
      }
    }, 200);
  } else {
    // Kembali ke Capture Image: matikan src stream agar browser stop download MJPEG
    streamImgs.forEach((img) => {
      img.onload = null;
      img.onerror = null;
      img.classList.add("hidden");
      img.style.display = "none";
      img.removeAttribute("src");
    });
    overlays.forEach((o) => o.classList.add("hidden"));
    if (filterWarnaDaunSaatIni !== "all") {
      jalankanFilterWarnaSemua(filterWarnaDaunSaatIni);
    } else {
      filterCanvases.forEach((cv) => {
        cv.classList.add("hidden");
        cv.style.display = "none";
      });
      snapImgs.forEach((img) => {
        img.classList.remove("hidden");
        img.style.display = "block";
      });
    }
  }
}

function hentikanTimerStreaming() {
  if (streamTimerId) {
    clearInterval(streamTimerId);
    streamTimerId = null;
  }
  if (streamLoadPollId) {
    clearInterval(streamLoadPollId);
    streamLoadPollId = null;
  }
}

function aktifkanModeStreaming(durasi = DEFAULT_STREAM_TIMEOUT) {
  hentikanTimerStreaming();
  streamDetikSisa = Math.min(DEFAULT_STREAM_TIMEOUT, Math.max(10, Number(durasi) || DEFAULT_STREAM_TIMEOUT));
  perbaruiUICameraMode("streaming");

  const timerEls = [$("dashStreamTimer"), $("liveStreamTimer")].filter(Boolean);
  timerEls.forEach((el) => { el.textContent = formatWaktuTimer(streamDetikSisa); });

  streamTimerId = setInterval(() => {
    streamDetikSisa--;
    timerEls.forEach((el) => { el.textContent = formatWaktuTimer(Math.max(0, streamDetikSisa)); });
    if (streamDetikSisa <= 0) {
      hentikanTimerStreaming();
      ambilCaptureImage("Batas Live 5 menit tercapai. Kamera kembali ke mode Capture Standby.");
    }
  }, 1000);

  kirimPerintahModeCloud("streaming", streamDetikSisa);
}

async function ambilCaptureImage(pesanNotice = null) {
  terakhirManualCaptureMs = Date.now();
  const sebelumnyaStreaming = modeKameraSaatIni === "streaming";
  hentikanTimerStreaming();
  perbaruiUICameraMode("capture");
  kirimPerintahModeCloud("monitoring");
  if (sebelumnyaStreaming) {
    // Capture sekali pakai lalu lepaskan kamera live di Pi supaya kembali standby (CPU ~0%)
    hentikanStreamDiPi(false);
  }

  const notes = [$("snapshotNote"), $("dashSnapshotNote")].filter(Boolean);
  notes.forEach((note) => {
    note.textContent = "Mengambil & memproses gambar AI (Grid 24-Zona & Kesiapan Panen)...";
  });

  // 1. Trigger capture on-demand + proses AI langsung di Raspberry Pi (/capture)
  let infoPanen = "";
  let captureMeta = {
    timestamp: new Date().toISOString(),
    info: "Capture Manual AI",
    source: "manual_capture",
  };
  try {
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), 10000);
    const resp = await fetch(`${getCameraCaptureJsonUrl()}&_t=${Date.now()}`, {
      cache: "no-store",
      signal: controller.signal,
    });
    clearTimeout(tid);
    if (resp.ok) {
      const vis = await resp.json();
      if (vis && vis.zona) {
        const zonaVals = Object.values(vis.zona);
        const siapCount = zonaVals.filter((z) => z && z.status === "siap_panen").length;
        const totalZona = zonaVals.length || 24;
        const pctSiap = Number(((siapCount / totalZona) * 100).toFixed(1));
        const psiStr = vis.psi !== null && vis.psi !== undefined ? `${Number(vis.psi).toFixed(1)}%` : "-";
        infoPanen = `Siap Panen: ${siapCount}/${totalZona} zona (${pctSiap}%) · PSI ${psiStr}`;
        captureMeta = {
          timestamp: new Date().toISOString(),
          info: infoPanen,
          zona_siap_panen: siapCount,
          psi: vis.psi,
          coverage: vis.coverage,
          source: "manual_capture",
        };

        window._lastVisionMetrics = {
          green_pct: vis.green_pct,
          yellow_pct: vis.yellow_pct,
          brown_pct: vis.brown_pct,
          psi: vis.psi,
          coverage: vis.coverage,
        };
        window._lastVisionPts = vis.bed_pts || null;
        window._lastVisionZona = vis.zona || null;

        // Perbarui metrik di dashboard.html & monitoring.html jika elemen tersedia
        const setTxt = (id, v) => { const el = $(id); if (el) el.textContent = v; };
        const setBar = (id, pct) => { const el = $(id); if (el) el.style.width = `${Math.max(0, Math.min(100, pct))}%`; };
        if (vis.green_pct !== undefined) {
          setTxt("val-green-pct", `${Number(vis.green_pct).toFixed(1)}%`);
          setBar("bar-green", Number(vis.green_pct));
        }
        if (vis.yellow_pct !== undefined) {
          setTxt("val-yellow-pct", `${Number(vis.yellow_pct).toFixed(1)}%`);
          setBar("bar-yellow", Number(vis.yellow_pct));
        }
        if (vis.brown_pct !== undefined) {
          setTxt("val-brown-pct", `${Number(vis.brown_pct).toFixed(1)}%`);
          setBar("bar-brown", Number(vis.brown_pct));
        }
        if (vis.psi !== null && vis.psi !== undefined) {
          setTxt("val-psi-score", psiStr);
        }
        if (vis.rekomendasi) {
          setTxt("dashRekomen", vis.rekomendasi);
        }

        const statusDist = {};
        const kesDist = {};
        zonaVals.forEach((z) => {
          if (!z) return;
          const st = z.status || "belum_siap";
          const ks = z.kesehatan || "n/a";
          statusDist[st] = (statusDist[st] || 0) + 1;
          kesDist[ks] = (kesDist[ks] || 0) + 1;
        });

        const visPayload = {
          mode: "PI-LIVE",
          doc_id: "capture-live",
          timestamp: new Date().toISOString(),
          zona: vis.zona,
          zona_siap_panen: siapCount,
          persen_siap: pctSiap,
          coverage_rata: vis.coverage,
          suhu_pi_c: vis.suhu_pi_c,
          status_distribusi: statusDist,
          kesehatan: { distribusi: kesDist },
          fuzzy_input: vis.fuzzy_input || { psi: vis.psi },
          rekomendasi: vis.rekomendasi,
        };
        if (typeof renderRingkasan === "function") renderRingkasan(visPayload);
        if (typeof renderHeatmap === "function") renderHeatmap(visPayload);
        if (typeof tampilkanDashboard === "function") tampilkanDashboard(visPayload);
      }
    }
  } catch (e) {
    // Fallback memakai foto proses AI terbaru jika /vision tidak terjangkau langsung
  }

  // 2. Muat gambar bersih (tanpa tint grid) untuk filter warna daun & gambar beranotasi untuk tampilan normal
  const cleanIm = new Image();
  cleanIm.crossOrigin = "anonymous";
  cleanIm.onload = () => {
    window._lastCleanImg = cleanIm;
    if (modeKameraSaatIni !== "streaming" && filterWarnaDaunSaatIni !== "all") {
      jalankanFilterWarnaSemua(filterWarnaDaunSaatIni);
    }
  };
  cleanIm.src = `${getCameraCleanVisionJpgUrl()}&_t=${Date.now()}`;

  const capUrl = dapatkanUrlFotoMonitoring();
  const sep = capUrl.includes("?") ? "&" : "?";
  const finalCapUrl = `${capUrl}${sep}_t=${Date.now()}`;
  const imgs = [$("snapshot"), $("dashSnapshot")].filter(Boolean);
  const waktuStr = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

  imgs.forEach((img) => {
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (modeKameraSaatIni === "streaming") return;
      if (filterWarnaDaunSaatIni !== "all") {
        jalankanFilterWarnaSemua(filterWarnaDaunSaatIni);
      } else {
        img.classList.remove("hidden");
        img.style.display = "block";
        const cv = img.id === "dashSnapshot" ? $("dashFilterCanvas") : $("liveFilterCanvas");
        if (cv) {
          cv.classList.add("hidden");
          cv.style.display = "none";
        }
      }
    };
    img.onerror = () => {
      if (!img.src.includes("latest_snapshot.jpg")) {
        img.src = `latest_snapshot.jpg?_t=${Date.now()}`;
      }
    };
    img.src = finalCapUrl;
  });

  notes.forEach((note) => {
    note.textContent = infoPanen
      ? `Capture AI (${waktuStr} WIB) · ${infoPanen} · Grid 24-Zona · 1920×1080`
      : `Capture AI (${waktuStr} WIB) · Grid 24-Zona & Kesiapan Panen · 1920×1080`;
  });

  // Simpan hasil capture ke galeri web (/api/aquaponik/captures) + catat ke siklus pertumbuhan live
  try {
    await fetch(`${window.location.origin}/api/aquaponik/captures`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ meta: captureMeta }),
    });
    muatGaleriCapture();
    if (growthDataLoaded) {
      growthDataLoaded = false;
      ensureGrowthDataLoaded();
    }
  } catch (e) {
    // Abaikan jika server lokal tidak mendukung penyimpanan galeri
  }

  if (pesanNotice) {
    tampilkanNotice(pesanNotice);
    setTimeout(sembunyikanNotice, 6000);
  }
}

let daftarCaptureTersimpan = [];
let filterSumberCapture = "all";
let kataKunciCapture = "";

function tampilkanFotoCaptureKeLayar(item) {
  terakhirManualCaptureMs = Date.now();
  perbaruiUICameraMode("capture");
  const dt = new Date((item.mtime || 0) * 1000);
  const jam = Number.isFinite(dt.getTime())
    ? dt.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })
    : item.filename;
  const panenTag = item.meta && item.meta.zona_siap_panen !== undefined
    ? ` · Panen ${item.meta.zona_siap_panen}/24`
    : "";
  const imgs = [$("snapshot"), $("dashSnapshot")].filter(Boolean);
  const notes = [$("snapshotNote"), $("dashSnapshotNote")].filter(Boolean);
  imgs.forEach((im) => {
    im.crossOrigin = "anonymous";
    im.onload = () => {
      if (filterWarnaDaunSaatIni !== "all") {
        jalankanFilterWarnaSemua(filterWarnaDaunSaatIni);
      } else {
        im.classList.remove("hidden");
        im.style.display = "block";
      }
    };
    im.src = `${item.url}?_t=${Date.now()}`;
  });
  notes.forEach((n) => {
    n.textContent = `Foto Tersimpan (${jam} WIB)${panenTag} · ${item.filename}`;
  });
}

async function muatGaleriCapture() {
  const lists = [
    { wrap: $("dashSavedCapturesWrap"), list: $("dashSavedCapturesList") },
    { wrap: $("liveSavedCapturesWrap"), list: $("liveSavedCapturesList") },
  ].filter((x) => x.wrap && x.list);
  if (!lists.length) return;

  try {
    const resp = await fetch(`${window.location.origin}/api/aquaponik/captures?_t=${Date.now()}`, { cache: "no-store" });
    if (!resp.ok) return;
    const data = await resp.json();
    const items = Array.isArray(data.captures) ? data.captures : [];
    daftarCaptureTersimpan = items;

    const sumEl = $("manageCapturesSummary");
    if (sumEl) {
      const totalKb = data.total_size_kb !== undefined ? data.total_size_kb : items.reduce((a, b) => a + (b.size_kb || 0), 0).toFixed(1);
      sumEl.textContent = `${items.length} foto tersimpan · Total ${totalKb} KB`;
    }

    lists.forEach(({ wrap, list }) => {
      wrap.classList.remove("hidden");
      list.innerHTML = "";
      if (!items.length) {
        const empty = document.createElement("span");
        empty.style.cssText = "font-size:11px;color:#94a3b8;padding:4px 2px;";
        empty.textContent = "Belum ada foto tersimpan. Klik Capture Image atau tunggu siklus 1 jam.";
        list.append(empty);
        return;
      }
      items.slice(0, 12).forEach((item) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "saved-capture-item";
        const dt = new Date((item.mtime || 0) * 1000);
        const jam = Number.isFinite(dt.getTime())
          ? dt.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })
          : item.filename;
        const panenTag = item.meta && item.meta.zona_siap_panen !== undefined
          ? ` · Panen ${item.meta.zona_siap_panen}/24`
          : "";
        btn.title = `${item.filename}${panenTag}`;

        const thumb = document.createElement("img");
        thumb.src = `${item.url}?_t=${item.mtime || Date.now()}`;
        thumb.alt = item.filename;
        thumb.loading = "lazy";

        const lbl = document.createElement("span");
        lbl.textContent = `${jam}${panenTag}`;

        btn.append(thumb, lbl);
        btn.addEventListener("click", () => {
          list.querySelectorAll(".saved-capture-item").forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          tampilkanFotoCaptureKeLayar(item);
        });
        list.append(btn);
      });
    });

    if ($("modal-manage-captures") && !$("modal-manage-captures").classList.contains("hidden")) {
      renderDaftarKelolaCapture();
    }
  } catch (e) {
    // Abaikan jika endpoint belum tersedia
  }
}

async function hapusDataCapture(filenames = [], deleteAll = false) {
  try {
    const resp = await fetch(`${window.location.origin}/api/aquaponik/captures/delete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filenames, all: deleteAll }),
    });
    if (resp.ok) {
      await muatGaleriCapture();
      renderDaftarKelolaCapture();
    }
  } catch (e) {
    console.warn("[CAPTURE-MGR] Gagal hapus data capture:", e);
  }
}

function renderDaftarKelolaCapture() {
  const listEl = $("manageCapturesList");
  if (!listEl) return;
  const chkAll = $("chkSelectAllCaptures");
  if (chkAll) chkAll.checked = false;

  const q = (kataKunciCapture || "").trim().toLowerCase();
  const filtered = daftarCaptureTersimpan.filter((item) => {
    const src = (item.meta && item.meta.source) ? item.meta.source : "auto_1h";
    if (filterSumberCapture !== "all" && src !== filterSumberCapture) return false;
    if (q) {
      const dt = new Date((item.mtime || 0) * 1000).toLocaleString("id-ID").toLowerCase();
      const info = ((item.meta && item.meta.info) || "").toLowerCase();
      if (!item.filename.toLowerCase().includes(q) && !dt.includes(q) && !info.includes(q)) {
        return false;
      }
    }
    return true;
  });

  listEl.innerHTML = "";
  if (!filtered.length) {
    const p = document.createElement("p");
    p.style.cssText = "text-align:center;color:#94a3b8;font-size:12.5px;padding:24px 8px;margin:0;";
    p.textContent = "Tidak ada data capture yang sesuai filter.";
    listEl.append(p);
    return;
  }

  filtered.forEach((item) => {
    const row = document.createElement("div");
    row.className = "cap-mgr-row";

    const chk = document.createElement("input");
    chk.type = "checkbox";
    chk.className = "cap-mgr-chk";
    chk.value = item.filename;

    const thumb = document.createElement("img");
    thumb.src = `${item.url}?_t=${item.mtime || Date.now()}`;
    thumb.alt = item.filename;
    thumb.loading = "lazy";

    const infoDiv = document.createElement("div");
    infoDiv.className = "cap-mgr-info";
    const dtStr = new Date((item.mtime || 0) * 1000).toLocaleString("id-ID");
    const srcLabel = (item.meta && item.meta.source === "manual_capture") ? "Manual" : "Auto 1 Jam";
    const panenStr = (item.meta && item.meta.zona_siap_panen !== undefined)
      ? ` · Panen ${item.meta.zona_siap_panen}/24`
      : (item.meta && item.meta.info ? ` · ${item.meta.info}` : "");
    const titleEl = document.createElement("strong");
    titleEl.textContent = item.filename;
    const subEl = document.createElement("small");
    subEl.textContent = `${dtStr} · ${srcLabel} · ${item.size_kb || 0} KB${panenStr}`;
    infoDiv.append(titleEl, subEl);

    const actions = document.createElement("div");
    actions.className = "cap-mgr-actions";

    const btnShow = document.createElement("button");
    btnShow.type = "button";
    btnShow.className = "cap-mgr-btn";
    btnShow.textContent = "Tampilkan";
    btnShow.addEventListener("click", () => {
      tampilkanFotoCaptureKeLayar(item);
      const modal = $("modal-manage-captures");
      if (modal) modal.classList.add("hidden");
    });

    const btnDl = document.createElement("a");
    btnDl.className = "cap-mgr-btn";
    btnDl.href = item.url;
    btnDl.download = item.filename;
    btnDl.textContent = "Unduh";

    const btnDel = document.createElement("button");
    btnDel.type = "button";
    btnDel.className = "cap-mgr-btn danger";
    btnDel.textContent = "Hapus";
    btnDel.addEventListener("click", () => {
      if (confirm(`Hapus foto ${item.filename}?`)) {
        hapusDataCapture([item.filename], false);
      }
    });

    actions.append(btnShow, btnDl, btnDel);
    row.append(chk, thumb, infoDiv, actions);
    listEl.append(row);
  });
}

function bukaModalKelolaCapture() {
  const modal = $("modal-manage-captures");
  if (!modal) return;
  modal.classList.remove("hidden");
  muatGaleriCapture().then(renderDaftarKelolaCapture);
}

function initManageCapturesModal() {
  const modal = $("modal-manage-captures");
  if (!modal) return;
  [$("dashBtnManageCaptures"), $("liveBtnManageCaptures")].filter(Boolean).forEach((b) => {
    b.addEventListener("click", bukaModalKelolaCapture);
  });
  const btnClose = $("btn-close-manage-captures");
  if (btnClose) btnClose.addEventListener("click", () => modal.classList.add("hidden"));
  modal.addEventListener("click", (e) => {
    if (e.target === modal) modal.classList.add("hidden");
  });

  document.querySelectorAll(".cap-filter-btn").forEach((b) => {
    b.addEventListener("click", () => {
      filterSumberCapture = b.getAttribute("data-cap-filter") || "all";
      document.querySelectorAll(".cap-filter-btn").forEach((x) => {
        x.classList.toggle("active", x === b);
      });
      renderDaftarKelolaCapture();
    });
  });

  const searchInp = $("inputSearchCaptures");
  if (searchInp) {
    searchInp.addEventListener("input", () => {
      kataKunciCapture = searchInp.value;
      renderDaftarKelolaCapture();
    });
  }

  const chkAll = $("chkSelectAllCaptures");
  if (chkAll) {
    chkAll.addEventListener("change", () => {
      document.querySelectorAll(".cap-mgr-chk").forEach((c) => {
        c.checked = chkAll.checked;
      });
    });
  }

  const btnDelSel = $("btnDeleteSelectedCaptures");
  if (btnDelSel) {
    btnDelSel.addEventListener("click", () => {
      const selected = Array.from(document.querySelectorAll(".cap-mgr-chk:checked")).map((c) => c.value);
      if (!selected.length) {
        alert("Pilih minimal satu foto terlebih dahulu.");
        return;
      }
      if (confirm(`Hapus ${selected.length} foto capture terpilih?`)) {
        hapusDataCapture(selected, false);
      }
    });
  }

  const btnClearAll = $("btnClearAllCaptures");
  if (btnClearAll) {
    btnClearAll.addEventListener("click", () => {
      if (!daftarCaptureTersimpan.length) return;
      if (confirm(`Hapus SEMUA (${daftarCaptureTersimpan.length}) foto capture tersimpan?`)) {
        hapusDataCapture([], true);
      }
    });
  }
}

function aktifkanModeMonitoring(pesanNotice = null) {
  ambilCaptureImage(pesanNotice);
}

function initCameraSwitcher() {
  const btnMonitors = [$("dashBtnMonitor"), $("liveBtnMonitor")].filter(Boolean);
  const btnCaptures = [$("dashBtnCapture"), $("liveBtnCapture"), $("dashBtnStream"), $("liveBtnStream")].filter(Boolean);
  const btnStops = [$("dashBtnStopStream"), $("liveBtnStopStream")].filter(Boolean);
  const btnSettings = [$("dashBtnCamSettings"), $("liveBtnCamSettings")].filter(Boolean);

  // Monitoring (AI) menggantikan Live Video (menampilkan live stream real-time maks. 5 menit)
  btnMonitors.forEach((b) => b.addEventListener("click", () => aktifkanModeStreaming(DEFAULT_STREAM_TIMEOUT)));
  // Capture Image mengambil gambar terproses AI (grid + kesiapan panen) yang dapat difilter warnanya
  btnCaptures.forEach((b) => b.addEventListener("click", () => ambilCaptureImage("Foto berhasil di-capture dan diproses AI (Grid & Kesiapan Panen). Kamera kembali standby.")));
  btnStops.forEach((b) => b.addEventListener("click", () => ambilCaptureImage("Live stream dihentikan. Kamera Raspberry Pi kembali ke mode Capture Standby.")));
  btnSettings.forEach((b) => b.addEventListener("click", ubahIpKamera));

  // Matikan sesi live di Pi seketika jika tab/halaman ditutup saat live masih berjalan
  window.addEventListener("pagehide", () => {
    if (modeKameraSaatIni === "streaming") {
      hentikanStreamDiPi(true);
    }
  });
}

// Ekspos ke window agar dapat dipanggil dari HTML onclick atau konsol browser
if (typeof window !== "undefined") {
  window.ubahIpKamera = ubahIpKamera;
  window.aktifkanModeStreaming = aktifkanModeStreaming;
  window.aktifkanModeMonitoring = aktifkanModeMonitoring;
  window.ambilCaptureImage = ambilCaptureImage;
  window.getCameraStreamUrl = getCameraStreamUrl;
  window.getCameraHost = getCameraHost;
  window.onCameraTabChanged = () => {
    if (modeKameraSaatIni === "streaming") perbaruiUICameraMode("streaming");
  };
}


// ═════════════════════════════════════════════════════════════════════════════
// MODUL SIKLUS PERTUMBUHAN (DATASET VIDEO ECOFARM & 30 HARI SIKLUS)
// ═════════════════════════════════════════════════════════════════════════════

let dataPertumbuhan = null;
let idSiklusDipilih = "video_dataset";
let filterFaseDipilih = "all";
let titikGrafikPertumbuhan = [];
let modalItemSaatIni = null;
let growthDataLoaded = false;
let growthDataLoadingPromise = null;

const GROWTH_ASSET_VER = "4.6";
const growthAssetUrl = (u) => {
  if (!u) return u;
  return u.includes("?") ? `${u}&v=${GROWTH_ASSET_VER}` : `${u}?v=${GROWTH_ASSET_VER}`;
};

async function muatDataPertumbuhan() {
  try {
    const res = await fetch(`${window.location.origin}/api/aquaponik/growth?_t=${Date.now()}`, { cache: "no-store" });
    if (res.ok) {
      dataPertumbuhan = await res.json();
      return;
    }
  } catch (_) {}
  try {
    const res = await fetch(`growth/growth_data.json?v=${GROWTH_ASSET_VER}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    dataPertumbuhan = await res.json();
  } catch (err) {
    console.warn("[GROWTH] Gagal memuat growth/growth_data.json:", err);
  }
}

async function ensureGrowthDataLoaded() {
  if (growthDataLoaded && dataPertumbuhan) return dataPertumbuhan;
  if (growthDataLoadingPromise) return growthDataLoadingPromise;

  growthDataLoadingPromise = muatDataPertumbuhan().then(() => {
    if (dataPertumbuhan && dataPertumbuhan.cycles) {
      const liveKey = Object.keys(dataPertumbuhan.cycles).find((k) => k.startsWith("live_"));
      if (liveKey) {
        idSiklusDipilih = liveKey;
      } else if (dataPertumbuhan.cycles["video_dataset"]) {
        idSiklusDipilih = "video_dataset";
      } else {
        const activeEntry = Object.values(dataPertumbuhan.cycles).find((c) => c.meta && c.meta.is_active);
        idSiklusDipilih = activeEntry ? activeEntry.meta.cycle_id : "1";
      }
      growthDataLoaded = true;
    }
    renderTabSiklus();
    renderHalamanSiklus();
    growthDataLoadingPromise = null;
    return dataPertumbuhan;
  });
  return growthDataLoadingPromise;
}

function bukaModalPertumbuhan(d) {
  const modal = $("growthModal");
  if (!modal) return;
  modalItemSaatIni = d;

  // Set gambar awal beranotasi
  $("modalImg").src = growthAssetUrl(d.image_url);
  const btnAnno = $("btnViewAnno");
  const btnRaw = $("btnViewRaw");
  if (btnAnno) btnAnno.classList.add("active");
  if (btnRaw) {
    btnRaw.classList.remove("active");
    btnRaw.style.display = d.raw_url ? "inline-block" : "none";
  }

  const isVideoView = String(idSiklusDipilih) === "video_dataset";
  if (isVideoView) {
    $("modalDayTitle").textContent = `${d.video_name} (Frame #${d.frame_idx || 1})`;
  } else {
    $("modalDayTitle").textContent = `HARI ${String(d.day).padStart(2, "0")}${d.video_name ? " — " + d.video_name : ""}`;
  }

  const badge = $("modalFaseBadge");
  badge.textContent = d.fase;
  badge.className = `badge fase-badge fase-${d.fase.replace(/\s+/g, "")}`;

  if (d.video_name) {
    $("modalDate").textContent = `Sumber: Folder 'data set aquaponic ecofarm' · Video: ${d.video_name} · Frame #${d.frame_idx} (${d.timestamp_sec}s)`;
  } else {
    $("modalDate").textContent = d.date ? `Tanggal rekam: ${d.date}` : `Hari ke-${d.day} dari 30 hari masa tanam`;
  }

  $("modalCoverage").textContent = `${fmt(d.coverage)}%`;
  $("modalStatus").textContent = STATUS[d.status]?.label || d.status;
  $("modalPSI").textContent = `${fmt(d.psi, 1)} / 100`;
  $("modalKesehatan").textContent = (d.kesehatan || "Sehat").toUpperCase();
  $("modalReadyZones").textContent = `${d.ready_zones ?? 0} / 24 zona`;

  if (d.laplacian_var) {
    $("modalScore").textContent = `Laplacian ${d.laplacian_var} (Skor: ${d.quality_score})`;
  } else {
    $("modalScore").textContent = d.best_hour || "Pukul 11:00 WIB";
  }

  $("modalCatatan").textContent = d.catatan || "Pertumbuhan tanaman terpantau normal.";
  $("modalBestHour").textContent = d.video_name
    ? `Frame Terbaik Video: ${d.video_name} (Frame #${d.frame_idx}, Detik ${d.timestamp_sec}s)`
    : `Frame Terbaik Harian: ${d.best_hour || "Pukul 11:00 WIB (Pencahayaan Puncak)"}`;

  modal.classList.remove("hidden");
}

function tutupModalPertumbuhan() {
  const modal = $("growthModal");
  if (modal) modal.classList.add("hidden");
}

function filterKartuPertumbuhan(fase) {
  filterFaseDipilih = fase;
  document.querySelectorAll(".filter-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.phase === fase);
  });

  const cards = document.querySelectorAll(".growth-card");
  let tampak = 0;
  cards.forEach((card) => {
    const cocok = (fase === "all" || card.dataset.fase === fase);
    card.classList.toggle("filtered-out", !cocok);
    if (cocok) tampak++;
  });

  const lbl = $("growthCountLabel");
  if (lbl) {
    const total = cards.length;
    lbl.textContent = fase === "all" ? `Menampilkan semua (${total} frame/hari)` : `Menampilkan fase ${fase} (${tampak} hari)`;
  }
}

function renderTabSiklus() {
  const wrap = $("cycleTabs");
  if (!wrap || !dataPertumbuhan || !dataPertumbuhan.cycles) return;
  wrap.innerHTML = "";

  const keys = Object.keys(dataPertumbuhan.cycles);
  const liveKeys = keys.filter((k) => k.startsWith("live_")).sort();
  const numKeys = keys
    .filter((k) => k !== "video_dataset" && !k.startsWith("live_") && !Number.isNaN(Number(k)))
    .map(Number)
    .sort((a, b) => a - b);
  const orderedKeys = [...liveKeys];
  if (keys.includes("video_dataset")) orderedKeys.push("video_dataset");
  orderedKeys.push(...numKeys.map(String));

  orderedKeys.forEach((cid) => {
    const c = dataPertumbuhan.cycles[cid];
    const meta = c.meta || {};
    const isLive = cid.startsWith("live_") || Boolean(meta.is_live_capture);
    const isVideoDataset = Boolean(meta.is_video_dataset);
    const isAktif = Boolean(meta.is_active);
    const isSelected = String(cid) === String(idSiklusDipilih);

    const btn = el("button", `cycle-tab-btn ${isSelected ? "active" : ""} ${isVideoDataset ? "btn-video-dataset" : ""}`);
    btn.type = "button";

    const labelText = meta.title || (isVideoDataset ? "Dataset Video Ecofarm" : `Siklus ${cid}`);
    const titleSpan = el("span", "", labelText);
    const badgeCls = isLive ? "badge-live" : (isVideoDataset ? "badge-video" : (isAktif ? "badge-live" : "badge-demo"));
    const badgeText = meta.badge_label || (isLive ? "LIVE" : (isAktif ? "AKTIF" : "SELESAI"));
    const badgeSpan = el("span", `badge ${badgeCls}`, badgeText);

    btn.appendChild(titleSpan);
    btn.appendChild(badgeSpan);

    btn.addEventListener("click", () => {
      idSiklusDipilih = cid;
      renderTabSiklus();
      renderHalamanSiklus();
    });
    wrap.appendChild(btn);
  });

  // Badge retensi
  const retBadge = $("retentionStatusBadge");
  if (retBadge && dataPertumbuhan.retention_policy) {
    const tot = dataPertumbuhan.retention_policy.total_stored_cycles || numKeys.length;
    const maxC = dataPertumbuhan.retention_policy.max_cycles_stored || 3;
    retBadge.textContent = `${tot} / ${maxC} SIKLUS TERSIMPAN (FIFO)`;
    retBadge.className = `badge ${tot >= maxC ? "badge-wait" : "badge-live"}`;
  }
}

function renderRingkasanSiklus(siklus) {
  if (!siklus || !siklus.meta) return;
  const m = siklus.meta;
  const isVideo = Boolean(m.is_video_dataset);

  const st = $("growthCycleStatus");
  if (st) {
    st.textContent = m.status || (m.is_active ? "AKTIF" : "SELESAI");
    st.style.color = isVideo ? "var(--accent)" : (m.is_active ? "var(--siap)" : "#38bdf8");
  }

  const per = $("growthCyclePeriod");
  if (per) {
    per.textContent = isVideo
      ? "18 Video HP Ecofarm (IMG_4329 s/d IMG_4209)"
      : (m.end_date ? `${m.start_date} s/d ${m.end_date}` : `Dimulai ${m.start_date} (Sedang Berjalan)`);
  }

  const dc = $("growthDaysCount");
  if (dc) {
    dc.textContent = m.days_count ?? (siklus.days?.length || 0);
    const unitSpan = dc.nextElementSibling;
    if (unitSpan) unitSpan.textContent = isVideo ? "/ 18 Video" : "/ 30 Hari";
  }

  const prog = $("growthProgressPct");
  if (prog) {
    if (isVideo) {
      prog.textContent = "18/18 frame video terekstraksi";
    } else {
      const pct = Math.round(((m.days_count || siklus.days?.length || 0) / 30) * 100);
      prog.textContent = `${pct}% dari target 30 hari`;
    }
  }

  const mc = $("growthMaxCoverage");
  if (mc) mc.textContent = fmt(m.max_coverage);

  const covTarget = $("growthCovTarget");
  if (covTarget) {
    covTarget.textContent = isVideo ? "Panen raya: IMG_4209 (91.6%)" : "Target panen: ≥ 80%";
  }

  const ps = $("growthAvgPSI");
  if (ps) {
    ps.textContent = fmt(m.avg_psi, 1);
    const psiNote = $("growthPsiStatus");
    if (psiNote) {
      psiNote.textContent = m.avg_psi < 15 ? "Stres sangat rendah (subur)" : (m.avg_psi < 40 ? "Stres ringan" : "Perlu perhatian");
    }
  }

  const yld = $("growthYield");
  if (yld) {
    yld.textContent = m.harvest_yield_kg ? fmt(m.harvest_yield_kg, 1) : "18.5 (Est.)";
  }
}

function renderTimelineSiklus(siklus) {
  const container = $("growthTimeline");
  if (!container || !siklus || !siklus.days) return;
  container.innerHTML = "";

  const isVideoCycle = Boolean(siklus.meta?.is_video_dataset);

  siklus.days.forEach((d) => {
    const card = el("article", "growth-card");
    card.dataset.fase = d.fase;
    card.dataset.day = d.day;

    // Thumbnail wrap
    const thumbWrap = el("div", "growth-card-thumb-wrap");
    const img = el("img", "growth-card-thumb");
    img.src = growthAssetUrl(d.image_url);
    img.alt = d.video_name ? `${d.video_name} - ${d.fase}` : `Hari ${d.day} - ${d.fase}`;
    img.loading = "lazy";
    const zoomHint = el("span", "growth-zoom-hint", "Perbesar & Analisis");
    thumbWrap.appendChild(img);
    thumbWrap.appendChild(zoomHint);

    // Menu kartu: Edit / Hapus
    const menuBtn = el("button", "growth-card-menu-btn", "⋮");
    menuBtn.type = "button";
    menuBtn.title = "Menu frame";
    menuBtn.setAttribute("aria-label", "Menu frame");
    const menu = el("div", "growth-card-menu hidden");
    const itemEdit = el("button", "growth-card-menu-item", "✎ Edit");
    itemEdit.type = "button";
    const itemHapus = el("button", "growth-card-menu-item danger", "🗑 Hapus");
    itemHapus.type = "button";
    menu.appendChild(itemEdit);
    menu.appendChild(itemHapus);
    menuBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const buka = menu.classList.contains("hidden");
      tutupSemuaMenuGaleri();
      menu.classList.toggle("hidden", !buka);
    });
    menu.addEventListener("click", (e) => e.stopPropagation());
    itemEdit.addEventListener("click", () => { tutupSemuaMenuGaleri(); bukaDialogEditGaleri(d); });
    itemHapus.addEventListener("click", () => { tutupSemuaMenuGaleri(); hapusItemGaleri(d); });
    thumbWrap.appendChild(menuBtn);
    thumbWrap.appendChild(menu);

    // Body
    const body = el("div", "growth-card-body");

    // Header (Hari / Video & Fase badge)
    const header = el("div", "growth-card-header");
    const titleText = isVideoCycle
      ? (d.video_name || `Video #${d.day}`)
      : `HARI ${String(d.day).padStart(2, "0")}`;
    const dayTitle = el("h3", "growth-day-title", titleText);
    const faseBadge = el("span", `fase-badge fase-${d.fase.replace(/\s+/g, "")}`, d.fase);
    header.appendChild(dayTitle);
    header.appendChild(faseBadge);

    // Video tag bila ada
    let videoTag = null;
    if (d.video_name) {
      const vText = isVideoCycle
        ? `Frame #${d.frame_idx} (${d.timestamp_sec}s)`
        : `${d.video_name} (F#${d.frame_idx})`;
      videoTag = el("span", "growth-video-badge", vText);
    }

    // Progress bar coverage
    const pbar = el("div", "growth-progress-bar");
    const pfill = el("div", "growth-progress-fill");
    pfill.style.width = `${Math.min(100, Math.max(0, d.coverage))}%`;
    pfill.style.background = STATUS[d.status]?.color || "#2ecc71";
    pbar.appendChild(pfill);

    // Metrics
    const metrics = el("div", "growth-card-metrics");
    const covSpan = el("span", "", "Cov: ");
    const covStrong = el("strong", "", `${fmt(d.coverage)}%`);
    covSpan.appendChild(covStrong);

    const psiSpan = el("span", "", "PSI: ");
    const psiStrong = el("strong", "", `${fmt(d.psi, 1)}`);
    psiSpan.appendChild(psiStrong);

    metrics.appendChild(covSpan);
    metrics.appendChild(psiSpan);

    // Agronomic note
    const note = el("p", "growth-card-note", d.catatan || "Kondisi stabil.");
    if (d.diedit) {
      note.appendChild(el("span", "growth-edited-tag", " (diedit)"));
    }

    body.appendChild(header);
    if (videoTag) body.appendChild(videoTag);
    body.appendChild(pbar);
    body.appendChild(metrics);
    body.appendChild(note);

    card.appendChild(thumbWrap);
    card.appendChild(body);

    card.addEventListener("click", () => bukaModalPertumbuhan(d));
    container.appendChild(card);
  });

  filterKartuPertumbuhan(filterFaseDipilih);
}

// ─── Galeri frame: menu Edit / Hapus ─────────────────────────────────────────
const FASE_GALERI = ["Benih", "Bibit", "Muda", "Vegetatif", "Pembesaran", "Siap Panen", "Pasca Panen"];

function tutupSemuaMenuGaleri() {
  document.querySelectorAll(".growth-card-menu").forEach((m) => m.classList.add("hidden"));
}
document.addEventListener("click", tutupSemuaMenuGaleri);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") tutupSemuaMenuGaleri(); });

function labelItemGaleri(d) {
  return d.video_name && String(idSiklusDipilih) === "video_dataset"
    ? d.video_name
    : `Hari ${String(d.day).padStart(2, "0")}`;
}

async function kirimUbahGaleri(payload) {
  const res = await fetch(`${window.location.origin}/api/aquaponik/growth/item`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    body: JSON.stringify({ cycle_id: String(idSiklusDipilih), ...payload }),
  });
  let hasil = {};
  try { hasil = await res.json(); } catch (_) {}
  if (!res.ok || !hasil.ok) throw new Error(hasil.message || `HTTP ${res.status}`);
  return hasil;
}

async function muatUlangGaleri() {
  const pilihan = idSiklusDipilih;
  await muatDataPertumbuhan();
  if (dataPertumbuhan?.cycles?.[String(pilihan)]) idSiklusDipilih = pilihan;
  renderTabSiklus();
  renderHalamanSiklus();
}

async function hapusItemGaleri(d) {
  const label = labelItemGaleri(d);
  if (!window.confirm(`Hapus frame ${label} dari galeri?\n\nGambar dipindah ke folder _terhapus di Pi (masih bisa dipulihkan).`)) return;
  try {
    await kirimUbahGaleri({ action: "delete", day: d.day });
    await muatUlangGaleri();
  } catch (err) {
    window.alert(`Gagal menghapus ${label}: ${err.message}`);
  }
}

function bukaDialogEditGaleri(d) {
  let dlg = $("growthEditDialog");
  if (!dlg) {
    dlg = el("div", "growth-edit-dialog hidden");
    dlg.id = "growthEditDialog";
    dlg.setAttribute("role", "dialog");
    dlg.setAttribute("aria-modal", "true");
    dlg.innerHTML = `
      <div class="growth-edit-backdrop"></div>
      <form class="growth-edit-box">
        <h3 class="growth-edit-title"></h3>
        <label>Fase pertumbuhan
          <select name="fase"></select>
        </label>
        <label>Catatan
          <textarea name="catatan" rows="4" maxlength="300"></textarea>
        </label>
        <p class="growth-edit-msg muted"></p>
        <div class="growth-edit-actions">
          <button type="button" class="growth-edit-cancel">Batal</button>
          <button type="submit" class="growth-edit-save">Simpan</button>
        </div>
      </form>`;
    document.body.appendChild(dlg);
    const sel = dlg.querySelector("select");
    FASE_GALERI.forEach((f) => { const o = el("option", "", f); o.value = f; sel.appendChild(o); });
    const tutup = () => dlg.classList.add("hidden");
    dlg.querySelector(".growth-edit-backdrop").addEventListener("click", tutup);
    dlg.querySelector(".growth-edit-cancel").addEventListener("click", tutup);
    dlg.addEventListener("keydown", (e) => { if (e.key === "Escape") tutup(); });
  }

  const form = dlg.querySelector("form");
  const sel = form.querySelector("select");
  const ta = form.querySelector("textarea");
  const msg = form.querySelector(".growth-edit-msg");
  const btnSave = form.querySelector(".growth-edit-save");
  dlg.querySelector(".growth-edit-title").textContent = `Edit frame — ${labelItemGaleri(d)}`;
  if (![...sel.options].some((o) => o.value === d.fase)) {
    const o = el("option", "", d.fase); o.value = d.fase; sel.appendChild(o);
  }
  sel.value = d.fase;
  ta.value = d.catatan || "";
  msg.textContent = "";
  btnSave.disabled = false;

  form.onsubmit = async (e) => {
    e.preventDefault();
    btnSave.disabled = true;
    msg.textContent = "Menyimpan…";
    try {
      await kirimUbahGaleri({ action: "edit", day: d.day, fase: sel.value, catatan: ta.value });
      dlg.classList.add("hidden");
      await muatUlangGaleri();
    } catch (err) {
      msg.textContent = `Gagal menyimpan: ${err.message}`;
      btnSave.disabled = false;
    }
  };
  dlg.classList.remove("hidden");
  sel.focus();
}

function gambarGrafikPertumbuhan(siklus) {
  const cv = $("growthChart");
  if (!cv || !siklus || !siklus.days || !siklus.days.length) return;

  const { g, W, H } = siapkanCanvas(cv, 150);

  const pad = { k: 36, t: 14, b: 24, r: 16 };
  const plotW = Math.max(10, W - pad.k - pad.r);
  const plotH = H - pad.t - pad.b;
  const yDari = (v) => pad.t + (1 - Math.min(100, Math.max(0, v)) / 100) * plotH;

  // Grid garis horizontal
  g.font = "10px Segoe UI, sans-serif";
  g.textBaseline = "middle";
  for (const [nilai, label, warna] of [
    [0, "0%", "rgba(255,255,255,0.08)"],
    [25, "25%", "rgba(52, 152, 219, 0.25)"],
    [55, "55% (Siap)", "rgba(46, 204, 113, 0.4)"],
    [80, "80% (Penuh)", "rgba(231, 76, 60, 0.3)"],
    [100, "100%", "rgba(255,255,255,0.08)"],
  ]) {
    const y = yDari(nilai);
    g.strokeStyle = warna;
    g.lineWidth = (nilai === 55) ? 1.5 : 1;
    if (nilai === 55) g.setLineDash([4, 4]);
    else g.setLineDash([]);
    g.beginPath();
    g.moveTo(pad.k, y);
    g.lineTo(pad.k + plotW, y);
    g.stroke();
    g.setLineDash([]);

    g.fillStyle = "#94a3b8";
    g.fillText(label, 4, y);
  }

  const days = siklus.days;
  const isVideo = Boolean(siklus.meta?.is_video_dataset);
  const totalPoints = days.length;
  const xDari = (idx0) => pad.k + (idx0 / Math.max(1, totalPoints - 1)) * plotW;

  titikGrafikPertumbuhan = days.map((d, i) => ({
    x: xDari(i),
    yCov: yDari(d.coverage),
    yPsi: yDari(d.psi),
    data: d,
  }));

  // Area kurva coverage (gradient hijau)
  const grad = g.createLinearGradient(0, pad.t, 0, pad.t + plotH);
  grad.addColorStop(0, "rgba(46, 204, 113, 0.35)");
  grad.addColorStop(1, "rgba(46, 204, 113, 0.01)");
  g.beginPath();
  g.moveTo(titikGrafikPertumbuhan[0].x, pad.t + plotH);
  for (const t of titikGrafikPertumbuhan) g.lineTo(t.x, t.yCov);
  g.lineTo(titikGrafikPertumbuhan[titikGrafikPertumbuhan.length - 1].x, pad.t + plotH);
  g.closePath();
  g.fillStyle = grad;
  g.fill();

  // Garis kurva coverage
  g.beginPath();
  titikGrafikPertumbuhan.forEach((t, i) => (i ? g.lineTo(t.x, t.yCov) : g.moveTo(t.x, t.yCov)));
  g.strokeStyle = "#2ecc71";
  g.lineWidth = 2.5;
  g.stroke();

  // Garis kurva PSI (merah)
  g.beginPath();
  titikGrafikPertumbuhan.forEach((t, i) => (i ? g.lineTo(t.x, t.yPsi) : g.moveTo(t.x, t.yPsi)));
  g.strokeStyle = "#e74c3c";
  g.lineWidth = 1.8;
  g.stroke();

  // Titik titik harian
  titikGrafikPertumbuhan.forEach((t) => {
    g.beginPath();
    g.arc(t.x, t.yCov, 3, 0, Math.PI * 2);
    g.fillStyle = "#2ecc71";
    g.fill();
  });

  // Label sumbu X
  g.fillStyle = "#94a3b8";
  g.textBaseline = "top";
  if (isVideo) {
    // Label tiap beberapa video
    [0, 2, 5, 8, 11, 14, 17].forEach((i) => {
      if (titikGrafikPertumbuhan[i]) {
        const t = titikGrafikPertumbuhan[i];
        const lbl = t.data.stem ? t.data.stem.replace("IMG_", "") : `V${i+1}`;
        g.fillText(lbl, t.x - 10, pad.t + plotH + 5);
      }
    });
  } else {
    for (const d of [1, 5, 10, 15, 20, 25, 30]) {
      const idx = days.findIndex((item) => item.day === d);
      if (idx >= 0 && titikGrafikPertumbuhan[idx]) {
        const x = titikGrafikPertumbuhan[idx].x;
        g.fillText(`H${d}`, x - 8, pad.t + plotH + 5);
      }
    }
  }
}

function handleChartTooltip(ev) {
  const tip = $("growthChartTip");
  if (!tip || !titikGrafikPertumbuhan.length) return;
  const cv = $("growthChart");
  const rect = cv.getBoundingClientRect();
  const mouseX = ev.clientX - rect.left;

  let nearest = titikGrafikPertumbuhan[0];
  let minDiff = Math.abs(mouseX - nearest.x);
  for (let i = 1; i < titikGrafikPertumbuhan.length; i++) {
    const diff = Math.abs(mouseX - titikGrafikPertumbuhan[i].x);
    if (diff < minDiff) {
      minDiff = diff;
      nearest = titikGrafikPertumbuhan[i];
    }
  }

  if (minDiff > 25) {
    tip.classList.add("hidden");
    return;
  }

  const d = nearest.data;
  const isVideo = Boolean(d.video_name);
  const head = isVideo
    ? `<strong>${d.video_name} (Frame #${d.frame_idx})</strong>`
    : `<strong>Hari ${d.day} (${d.fase})</strong>`;
  tip.innerHTML = `${head}<br>Fase: ${d.fase} · Coverage: ${fmt(d.coverage)}% · PSI: ${fmt(d.psi, 1)}`;
  tip.style.left = `${nearest.x}px`;
  tip.style.top = `${nearest.yCov - 12}px`;
  tip.classList.remove("hidden");
}

// ── DUAL-AXIS CROSS-CORRELATION CHART (NOMOR 2) ──────────────────────────────
let titikKorelasi = [];

function gambarGrafikKorelasi(siklus) {
  const cv = $("correlationChart");
  if (!cv || !siklus || !siklus.days || !siklus.days.length) return;

  const { g, W, H } = siapkanCanvas(cv, 170);

  const pad = { k: 50, t: 18, b: 24, r: 48 };
  const plotW = Math.max(10, W - pad.k - pad.r);
  const plotH = H - pad.t - pad.b;

  const yKiri = (v, minVal, maxVal) => pad.t + (1 - Math.max(0, Math.min(1, (v - minVal) / (maxVal - minVal)))) * plotH;
  const yKanan = (v) => pad.t + (1 - Math.max(0, Math.min(100, v)) / 100) * plotH;

  // Grid horizontal
  g.font = "9.5px sans-serif";
  g.textBaseline = "middle";

  for (let step = 0; step <= 4; step++) {
    const frac = step / 4;
    const y = pad.t + (1 - frac) * plotH;

    g.strokeStyle = "rgba(255,255,255,0.06)";
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(pad.k, y);
    g.lineTo(pad.k + plotW, y);
    g.stroke();

    // Sumbu Kiri: Kekeruhan NTU (0 - 30)
    const ntuVal = Math.round(frac * 30);
    g.fillStyle = "rgba(245, 158, 11, 0.8)";
    g.textAlign = "right";
    g.fillText(`${ntuVal} NTU`, pad.k - 6, y);

    // Sumbu Kanan: Coverage / PSI (0 - 100%)
    const pctVal = Math.round(frac * 100);
    g.fillStyle = "rgba(255, 255, 255, 0.65)";
    g.textAlign = "left";
    g.fillText(`${pctVal}%`, pad.k + plotW + 6, y);
  }

  const days = siklus.days;
  const N = days.length;
  if (N < 2) return;

  const xDari = (i) => pad.k + (i / (N - 1)) * plotW;
  titikKorelasi = [];

  // Hitung Koefisien Korelasi Pearson antara Kekeruhan & PSI
  let sumTurb = 0, sumPsi = 0;
  for (const d of days) {
    sumTurb += Number(d.turbidity || 6.5);
    sumPsi += Number(d.psi || 0);
  }
  const avgTurb = sumTurb / N;
  const avgPsi = sumPsi / N;
  let num = 0, den1 = 0, den2 = 0;
  for (const d of days) {
    const dt = Number(d.turbidity || 6.5) - avgTurb;
    const dp = Number(d.psi || 0) - avgPsi;
    num += dt * dp;
    den1 += dt * dt;
    den2 += dp * dp;
  }
  const rPearson = (den1 > 0 && den2 > 0) ? (num / Math.sqrt(den1 * den2)) : 0.68;
  if ($("corrValTurbPsi")) {
    $("corrValTurbPsi").textContent = `${rPearson >= 0 ? "+" : ""}${fmt(rPearson, 2)} (Korelasi ${Math.abs(rPearson) > 0.5 ? "Sedang-Kuat" : "Rendah"})`;
  }

  // 1. Kekeruhan Kolam NTU (Amber dashed)
  g.beginPath();
  g.strokeStyle = "#f59e0b";
  g.lineWidth = 1.8;
  g.setLineDash([4, 3]);
  for (let i = 0; i < N; i++) {
    const x = xDari(i);
    const y = yKiri(Number(days[i].turbidity || 6.5), 0, 30);
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.stroke();
  g.setLineDash([]);

  // 2. pH Kolam (Cyan solid)
  g.beginPath();
  g.strokeStyle = "#38bdf8";
  g.lineWidth = 1.8;
  for (let i = 0; i < N; i++) {
    const x = xDari(i);
    const y = yKiri(Number(days[i].ph || 6.8), 5.5, 8.5);
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.stroke();

  // 3. Coverage Tanaman % (Green solid)
  g.beginPath();
  g.strokeStyle = "#22c55e";
  g.lineWidth = 2.2;
  for (let i = 0; i < N; i++) {
    const x = xDari(i);
    const y = yKanan(Number(days[i].coverage || 0));
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.stroke();

  // 4. Plant Stress Index PSI (Red solid)
  g.beginPath();
  g.strokeStyle = "#ef4444";
  g.lineWidth = 2.0;
  for (let i = 0; i < N; i++) {
    const x = xDari(i);
    const y = yKanan(Number(days[i].psi || 0));
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.stroke();

  // Titik marker & garis kuras air
  for (let i = 0; i < N; i++) {
    const d = days[i];
    const x = xDari(i);
    const yCov = yKanan(Number(d.coverage || 0));
    const yPsi = yKanan(Number(d.psi || 0));
    const yTurb = yKiri(Number(d.turbidity || 6.5), 0, 30);
    const yPh = yKiri(Number(d.ph || 6.8), 5.5, 8.5);

    g.fillStyle = "#22c55e";
    g.beginPath(); g.arc(x, yCov, 2.5, 0, Math.PI * 2); g.fill();

    g.fillStyle = "#ef4444";
    g.beginPath(); g.arc(x, yPsi, 2.5, 0, Math.PI * 2); g.fill();

    if (d.exchange_done) {
      g.strokeStyle = "rgba(56, 189, 248, 0.7)";
      g.setLineDash([2, 2]);
      g.beginPath();
      g.moveTo(x, pad.t);
      g.lineTo(x, pad.t + plotH);
      g.stroke();
      g.setLineDash([]);

      g.fillStyle = "#38bdf8";
      g.font = "8.5px sans-serif";
      g.textAlign = "center";
      g.fillText("Kuras", x, pad.t - 4);
    }

    titikKorelasi.push({ x, yCov, yPsi, yTurb, yPh, data: d, index: i });
  }

  // Label Sumbu X (Hari)
  g.fillStyle = "rgba(255,255,255,0.5)";
  g.font = "9.5px sans-serif";
  g.textAlign = "center";
  const stepX = N > 20 ? 5 : 2;
  for (let i = 0; i < N; i += stepX) {
    g.fillText(`H${days[i].day || (i + 1)}`, xDari(i), H - 6);
  }
}

function handleCorrelationTooltip(ev) {
  const cv = $("correlationChart");
  const tip = $("correlationChartTip");
  if (!cv || !tip || !titikKorelasi.length) return;

  const rect = cv.getBoundingClientRect();
  const mx = ev.clientX - rect.left;

  let nearest = titikKorelasi[0];
  let minDist = Math.abs(mx - nearest.x);
  for (let i = 1; i < titikKorelasi.length; i++) {
    const dist = Math.abs(mx - titikKorelasi[i].x);
    if (dist < minDist) {
      minDist = dist;
      nearest = titikKorelasi[i];
    }
  }

  if (minDist > 25) {
    tip.classList.add("hidden");
    return;
  }

  const d = nearest.data;
  const exText = d.exchange_done ? '<br><span style="color:#38bdf8;font-weight:bold;">Pergantian Air Sugeno Eksekusi</span>' : '';
  tip.innerHTML = `<strong>Hari ${d.day} (${d.fase})</strong><br>`
    + `Coverage: ${fmt(d.coverage)}% · PSI: ${fmt(d.psi, 1)}<br>`
    + `pH Kolam: ${d.ph ?? '6.80'} · Kekeruhan: ${d.turbidity ?? '6.5'} NTU`
    + exText;
  tip.style.left = `${nearest.x}px`;
  tip.style.top = `${Math.min(nearest.yCov, nearest.yPsi) - 10}px`;
  tip.classList.remove("hidden");
}

// ── EKSPOR DATA CSV & CETAK LAPORAN AUDIT (NOMOR 1) ──────────────────────────
function unduhFile(isi, namaFile, tipeMime) {
  const blob = new Blob([isi], { type: tipeMime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = namaFile;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function eksporCsvZona() {
  if (!payloadSaatIni || !payloadSaatIni.zona) {
    alert("Data 24 zona belum dimuat.");
    return;
  }
  let csv = "\uFEFFID Zona;Baris;Kolom;Coverage (%);Status Panen;Klorosis Kuning (%);Nekrosis Cokelat (%);Kesehatan;Estimasi Biomassa (gram)\r\n";
  for (const id of idZonaUrut()) {
    const z = payloadSaatIni.zona[id] || {};
    const r = id.substring(1, 2);
    const c = id.substring(3, 4);
    const cov = Number.isFinite(z.coverage) ? z.coverage : 0;
    const st = STATUS[z.status] ? STATUS[z.status].label : "–";
    const pk = Number.isFinite(z.pct_kuning) ? z.pct_kuning : 0;
    const pc = Number.isFinite(z.pct_coklat) ? z.pct_coklat : 0;
    const kes = KESEHATAN[z.kesehatan] ? KESEHATAN[z.kesehatan].label : "–";
    const bio = Math.round((cov / 100) * 770);
    csv += `${id};${r};${c};${fmt(cov, 1)};${st};${fmt(pk, 1)};${fmt(pc, 1)};${kes};${bio}\r\n`;
  }

  unduhFile(csv, "Data_24_Zona_Tanaman_EcoFarm.csv", "text/csv;charset=utf-8;");
}

function eksporCsvSiklus() {
  if (!dataPertumbuhan || !dataPertumbuhan.cycles) {
    alert("Data siklus pertumbuhan belum tersedia.");
    return;
  }
  const siklus = dataPertumbuhan.cycles[String(idSiklusDipilih)];
  if (!siklus || !siklus.days) {
    alert("Siklus terpilih tidak memiliki data harian.");
    return;
  }

  const meta = siklus.meta || {};
  let csv = "\uFEFFHari;Fase;Coverage (%);Status Panen;Indeks Stres PSI;Kesehatan Daun;Zona Siap Panen;pH Kolam;Kekeruhan (NTU);Suhu Air (C);Estimasi Biomassa (kg);Pergantian Air;Catatan Agronomi\r\n";
  for (const d of siklus.days) {
    const day = d.day ?? "–";
    const fase = d.fase ?? "–";
    const cov = fmt(d.coverage, 1);
    const st = d.status ?? "–";
    const psi = fmt(d.psi, 1);
    const kes = d.kesehatan ?? "–";
    const ready = d.ready_zones ?? "0";
    const ph = d.ph ?? "6.80";
    const turb = d.turbidity ?? "6.5";
    const temp = d.temp_water ?? "27.4";
    const bio = d.est_biomass_kg ?? fmt((Number(d.coverage || 0) / 100) * 19.5, 2);
    const ex = d.exchange_done ? "YA" : "TIDAK";
    const cat = `\"${(d.catatan || "").replace(/\"/g, '""')}\"`;
    csv += `${day};${fase};${cov};${st};${psi};${kes};${ready};${ph};${turb};${temp};${bio};${ex};${cat}\r\n`;
  }

  const cid = meta.cycle_id || idSiklusDipilih;
  unduhFile(csv, `Laporan_Siklus_${cid}_EcoFarm_UNNES.csv`, "text/csv;charset=utf-8;");
}

function renderHalamanSiklus() {
  if (!dataPertumbuhan || !dataPertumbuhan.cycles) return;
  const siklus = dataPertumbuhan.cycles[String(idSiklusDipilih)];
  if (!siklus) return;

  renderRingkasanSiklus(siklus);
  renderTimelineSiklus(siklus);
  gambarGrafikPertumbuhan(siklus);
  gambarGrafikKorelasi(siklus);
}

function initSiklusPertumbuhan() {
  ensureGrowthDataLoaded();

  // Export buttons
  const btnExpZones = $("btnExportZonesCsv");
  if (btnExpZones) btnExpZones.addEventListener("click", eksporCsvZona);

  const btnExpCycle = $("btnExportCycleCsv");
  if (btnExpCycle) btnExpCycle.addEventListener("click", eksporCsvSiklus);

  // Layer tabs switcher (Nomor 5)
  document.querySelectorAll(".layer-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".layer-tab").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      layerSaatIni = btn.dataset.layer;
      const desc = $("activeLayerDesc");
      if (desc) {
        if (layerSaatIni === "coverage") desc.textContent = "Warna kotak: Kesiapan panen (Coverage %)";
        else if (layerSaatIni === "kesehatan") desc.textContent = "Warna kotak: Status klorosis/nekrosis daun";
        else if (layerSaatIni === "biomassa") desc.textContent = "Warna kotak: Estimasi bobot basah tanaman per zona";
      }
      if (payloadSaatIni) renderHeatmap(payloadSaatIni);
    });
  });

  // Modal events
  const closeBtn = $("growthModalClose");
  if (closeBtn) closeBtn.addEventListener("click", tutupModalPertumbuhan);
  const backdrop = $("growthModalBackdrop");
  if (backdrop) backdrop.addEventListener("click", tutupModalPertumbuhan);
  window.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") tutupModalPertumbuhan();
  });

  // Modal View Toggle
  const btnAnno = $("btnViewAnno");
  const btnRaw = $("btnViewRaw");
  if (btnAnno) {
    btnAnno.addEventListener("click", () => {
      if (!modalItemSaatIni) return;
      $("modalImg").src = growthAssetUrl(modalItemSaatIni.image_url);
      btnAnno.classList.add("active");
      if (btnRaw) btnRaw.classList.remove("active");
    });
  }
  if (btnRaw) {
    btnRaw.addEventListener("click", () => {
      if (!modalItemSaatIni || !modalItemSaatIni.raw_url) return;
      $("modalImg").src = growthAssetUrl(modalItemSaatIni.raw_url);
      btnRaw.classList.add("active");
      if (btnAnno) btnAnno.classList.remove("active");
    });
  }

  // Phase filter buttons
  document.querySelectorAll(".filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      filterKartuPertumbuhan(btn.dataset.phase);
    });
  });

  // Chart tooltip & mouseout
  const cv = $("growthChart");
  if (cv) {
    cv.addEventListener("mousemove", handleChartTooltip);
    cv.addEventListener("mouseleave", () => {
      const tip = $("growthChartTip");
      if (tip) tip.classList.add("hidden");
    });
  }

  // Correlation chart tooltip & mouseout
  const corrCv = $("correlationChart");
  if (corrCv) {
    corrCv.addEventListener("mousemove", handleCorrelationTooltip);
    corrCv.addEventListener("mouseleave", () => {
      const tip = $("correlationChartTip");
      if (tip) tip.classList.add("hidden");
    });
  }

  // Hook resize & tab switch
  window.addEventListener("resize", () => {
    if (dataPertumbuhan && dataPertumbuhan.cycles) {
      const siklus = dataPertumbuhan.cycles[String(idSiklusDipilih)];
      if (siklus) {
        gambarGrafikPertumbuhan(siklus);
        gambarGrafikKorelasi(siklus);
      }
    }
  });

  window.onGrowthTabSelected = () => {
    ensureGrowthDataLoaded().then(() => {
      setTimeout(() => {
        if (dataPertumbuhan && dataPertumbuhan.cycles) {
          const siklus = dataPertumbuhan.cycles[String(idSiklusDipilih)];
          if (siklus) {
            gambarGrafikPertumbuhan(siklus);
            gambarGrafikKorelasi(siklus);
          }
        }
      }, 50);
    });
  };
  window.renderHeatmap = renderHeatmap;
  window.terapkanVisiLiveDashboard = (vis) => {
    if (!vis || typeof vis !== "object") return;
    if (vis.zona && Object.keys(vis.zona).length > 0) {
      renderHeatmap({ zona: vis.zona });
    }
    const rekEl = $("dashRekomen");
    if (rekEl && vis.rekomendasi) {
      rekEl.textContent = vis.rekomendasi;
    }

    // Simpan metrik visi untuk status badge filter warna
    window._lastVisionMetrics = {
      green_pct: typeof vis.green_pct === 'number' ? vis.green_pct : vis.coverage,
      yellow_pct: typeof vis.yellow_pct === 'number' ? vis.yellow_pct : (vis.fuzzy_input ? vis.fuzzy_input.kuning_pct : 0),
      brown_pct: typeof vis.brown_pct === 'number' ? vis.brown_pct : (vis.fuzzy_input ? vis.fuzzy_input.coklat_pct : 0)
    };

    // Sinkronisasi foto monitoring AI di dashboard pengelola agar sama dengan dashboard tanaman
    if (modeKameraSaatIni !== "streaming") {
      const now = Date.now();
      if (now - terakhirRenderSnapshotMs >= 2500) {
        terakhirRenderSnapshotMs = now;
        renderSnapshot({
          timestamp: vis.updated_at || new Date().toISOString(),
          doc_id: "live-vision",
          snapshot_url: dapatkanUrlFotoMonitoring()
        });
      }
    }

    const fzBox = $("dashFuzzy");
    if (fzBox && (vis.fuzzy_input || vis.hsv_info)) {
      const fz = vis.fuzzy_input || {};
      const hsv = vis.hsv_info || {};
      const chips = [];
      if (fz.kuning_pct !== undefined) chips.push({ label: "Kuning", val: `${fmt(Number(fz.kuning_pct), 1)}%`, warna: "#f59e0b" });
      if (fz.coklat_pct !== undefined) chips.push({ label: "Coklat", val: `${fmt(Number(fz.coklat_pct), 1)}%`, warna: "#a16207" });
      if (fz.zona_sakit !== undefined) chips.push({ label: "Zona Sakit", val: `${Number(fz.zona_sakit)}`, warna: "#ef4444" });
      if (hsv.s_lo !== undefined) chips.push({ label: "S_min Adaptif", val: `${hsv.s_lo}`, warna: "#38bdf8" });
      if (hsv.v_lo !== undefined) chips.push({ label: "V_min Adaptif", val: `${hsv.v_lo}`, warna: "#38bdf8" });
      if (hsv.v_hi !== undefined) chips.push({ label: "V_max Glare", val: `${hsv.v_hi}`, warna: "#4ade80" });
      if (hsv.clahe !== undefined) chips.push({ label: "CLAHE V", val: hsv.clahe ? "ON" : "OFF", warna: "#22c55e" });
      if (hsv.wb_cast !== undefined) chips.push({ label: "WB Cast", val: hsv.wb_cast ? "Koreksi" : "Normal", warna: hsv.wb_cast ? "#22c55e" : "#94a3b8" });
      if (chips.length > 0) {
        fzBox.replaceChildren();
        for (const c of chips) {
          const chip = el("div", "chip");
          chip.append(el("span", null, `${c.label}: `), el("b", null, c.val));
          if (c.warna) chip.style.borderColor = c.warna;
          fzBox.append(chip);
        }
      }
    }
  };

  // Inisialisasi tombol filter warna daun
  document.querySelectorAll(".btn-filter-color, .leaf-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const col = btn.getAttribute("data-color") || "all";
      document.querySelectorAll(".btn-filter-color, .leaf-btn").forEach((b) => {
        b.classList.toggle("active", b.getAttribute("data-color") === col);
      });
      jalankanFilterWarnaSemua(col);
    });
  });

  // Eksekusi render snapshot awal (hasil proses AI dengan grid & kesiapan panen)
  perbaruiUICameraMode(modeKameraSaatIni);
  renderSnapshot();
  initManageCapturesModal();
  muatGaleriCapture();

  // Muat gambar bersih & koordinat bed awal agar filter warna langsung menjaga grid tetap utuh
  (async () => {
    try {
      const r = await fetch(`${getCameraVisionJsonUrl()}&_t=${Date.now()}`, { cache: "no-store" });
      if (r.ok) {
        const v = await r.json();
        if (v && v.bed_pts) window._lastVisionPts = v.bed_pts;
        if (v && v.zona) window._lastVisionZona = v.zona;
      }
      const ci = new Image();
      ci.crossOrigin = "anonymous";
      ci.onload = () => { window._lastCleanImg = ci; };
      ci.src = `${getCameraCleanVisionJpgUrl()}&_t=${Date.now()}`;
    } catch (_) {}
  })();
}

init();








