/**
 * ====================================================================
 * DASHBOARD PENGELOLA AKUAPONIK ECO FARM UNNES
 * CONTROLLER & INTEGRATION LOGIC
 * ====================================================================
 */

import { evaluateSugeno, calculatePSI } from './fuzzy.js';

// Configuration & State
const DEFAULT_PASSWORD = (window.DASHBOARD_CONFIG && window.DASHBOARD_CONFIG.password) || '';
const AUTH_STORAGE_KEY = 'ecofarm_manager_auth_v1';
const POND_MAX_VOLUME_LITERS = 2500; // Kapasitas kolam D=2.0m, H=0.8m

const DEFAULT_API_ENDPOINT = (typeof window !== 'undefined' && window.location.protocol.startsWith('http'))
  ? `${window.location.origin}/api/aquaponik/data`
  : 'http://localhost:8080/api/aquaponik/data';

// App State
const state = {
  isAuthenticated: false,
  dataSourceMode: 'rest_esp32', // Default: murni data live hardware
  apiEndpoint: DEFAULT_API_ENDPOINT,
  pollIntervalMs: 1200,
  pollTimer: null,

  // Sensor Telemetry
  pH: 6.80,
  turbidity: 6.5,
  waterLevelCm: 68.0,
  temperatureC: 27.4,
  isRaining: false,

  // Actuators
  valveIn: false,
  valveOut: false,
  pumpActive: true,

  // Camera & Plant Vision
  viewMode: 'rgb', // 'rgb' | 'hsv'
  streamUrl: '',
  greenPct: 82.4,
  yellowPct: 11.6,
  brownPct: 6.0,
  psi: 11.8,

  // Exchange Action
  isExchanging: false,
  exchangeProgress: 0,
  exchangeTimer: null
};

// ====================================================================
// 1. AUTHENTICATION & ACCESS CONTROL
// ====================================================================
const authModal = document.getElementById('auth-modal');
const authForm = document.getElementById('auth-form');
const adminPassInput = document.getElementById('admin-pass');
const btnTogglePass = document.getElementById('btn-toggle-pass');
const authErrorMsg = document.getElementById('auth-error-msg');
const dashboardApp = document.getElementById('dashboard-app');
const btnLogout = document.getElementById('btn-logout');

function checkInitialAuth() {
  const savedAuth = sessionStorage.getItem(AUTH_STORAGE_KEY);
  if (savedAuth === 'true') {
    unlockDashboard();
  } else {
    lockDashboard();
  }
}

function unlockDashboard() {
  state.isAuthenticated = true;
  sessionStorage.setItem(AUTH_STORAGE_KEY, 'true');
  document.documentElement.classList.add('is-authenticated');
  authModal.classList.remove('active');
  dashboardApp.classList.remove('hidden');
  initDashboard();
}

function lockDashboard() {
  state.isAuthenticated = false;
  sessionStorage.removeItem(AUTH_STORAGE_KEY);
  document.documentElement.classList.remove('is-authenticated');
  authModal.classList.add('active');
  dashboardApp.classList.add('hidden');
  if (adminPassInput) {
    adminPassInput.value = '';
    adminPassInput.setAttribute('readonly', 'readonly');
  }
  if (authErrorMsg) authErrorMsg.classList.add('hidden');
}

function handleAuthSubmit() {
  const entered = adminPassInput.value.trim();
  if (DEFAULT_PASSWORD && entered === DEFAULT_PASSWORD) {
    unlockDashboard();
  } else {
    if (authErrorMsg) authErrorMsg.classList.remove('hidden');
    adminPassInput.removeAttribute('readonly');
    adminPassInput.select();
  }
}

if (authForm) {
  authForm.addEventListener('submit', (e) => {
    e.preventDefault();
    handleAuthSubmit();
  });
}

if (adminPassInput) {
  adminPassInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAuthSubmit();
    }
  });
}

if (btnTogglePass) {
  btnTogglePass.addEventListener('click', () => {
    if (adminPassInput.type === 'password') {
      adminPassInput.type = 'text';
      btnTogglePass.textContent = 'Tutup';
    } else {
      adminPassInput.type = 'password';
      btnTogglePass.textContent = 'Lihat';
    }
  });
}

if (btnLogout) {
  btnLogout.addEventListener('click', () => {
    if (confirm('Kunci kembali Dashboard Pengelola?')) {
      lockDashboard();
    }
  });
}

// ====================================================================
// 2. LIVE CLOCK
// ====================================================================
function updateClock() {
  const clockEl = document.getElementById('live-clock');
  if (!clockEl) return;
  const now = new Date();
  const timeStr = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  clockEl.textContent = `${timeStr} WIB`;
}
setInterval(updateClock, 1000);
updateClock();

// ====================================================================
// 3. TOP-DOWN CAMERA SIMULATOR (RASPBERRY PI 4)
// ====================================================================
const cameraCanvas = document.getElementById('camera-canvas');
const cameraLiveStream = document.getElementById('camera-live-stream');
const btnViewModeRgb = document.getElementById('btn-view-mode-rgb');
const btnViewModeHsv = document.getElementById('btn-view-mode-hsv');
const hudModeText = document.getElementById('hud-mode-text');
const btnToggleStreamInput = document.getElementById('btn-toggle-stream-input');
const panelStreamInput = document.getElementById('panel-stream-input');
const inputStreamUrl = document.getElementById('input-stream-url');
const btnApplyStream = document.getElementById('btn-apply-stream');
const btnResetStream = document.getElementById('btn-reset-stream');

let plantClusters = [];

function initPlantClusters() {
  if (!cameraCanvas) return;
  plantClusters = [];
  const w = cameraCanvas.width;
  const h = cameraCanvas.height;
  const cols = 8;
  const rows = 5;
  const cellW = w / cols;
  const cellH = h / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = (c + 0.5) * cellW + (Math.random() - 0.5) * (cellW * 0.4);
      const cy = (r + 0.5) * cellH + (Math.random() - 0.5) * (cellH * 0.4);
      const leafCount = 5 + Math.floor(Math.random() * 4);
      const leaves = [];

      for (let i = 0; i < leafCount; i++) {
        const angle = (Math.PI * 2 / leafCount) * i + (Math.random() - 0.5) * 0.5;
        const length = 24 + Math.random() * 16;
        const width = 11 + Math.random() * 7;
        leaves.push({ angle, length, width });
      }

      plantClusters.push({
        x: cx,
        y: cy,
        leaves,
        seed: Math.random()
      });
    }
  }
}

function drawLeaf(ctx, cx, cy, angle, length, width, color) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(width, length * 0.5, 0, length);
  ctx.quadraticCurveTo(-width, length * 0.5, 0, 0);
  ctx.fill();

  // Tulang daun tengah
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.2)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, length);
  ctx.stroke();

  ctx.restore();
}

function renderTopDownCamera() {
  if (!cameraCanvas) return;
  const ctx = cameraCanvas.getContext('2d');
  const w = cameraCanvas.width;
  const h = cameraCanvas.height;

  // Background talang & air mengalir
  if (state.viewMode === 'rgb') {
    ctx.fillStyle = '#141d18';
    ctx.fillRect(0, 0, w, h);

    // Saluran pipa hidroponik tanaman
    ctx.strokeStyle = '#223329';
    ctx.lineWidth = 4;
    for (let y = 35; y < h; y += 75) {
      ctx.beginPath();
      ctx.moveTo(10, y);
      ctx.lineTo(w - 10, y);
      ctx.stroke();
    }
  } else {
    // Mode Masking HSV: Background hitam kontras
    ctx.fillStyle = '#050706';
    ctx.fillRect(0, 0, w, h);
  }

  // Draw clusters
  plantClusters.forEach((cluster) => {
    // Netpot holder
    if (state.viewMode === 'rgb') {
      ctx.fillStyle = '#1c1b18';
      ctx.beginPath();
      ctx.arc(cluster.x, cluster.y, 14, 0, Math.PI * 2);
      ctx.fill();
    }

    cluster.leaves.forEach((leaf) => {
      let leafColor = '#22c55e'; // Green
      const rnd = (cluster.seed + leaf.angle / 10) % 1;

      if (rnd < state.brownPct / 100) {
        leafColor = state.viewMode === 'rgb' ? '#78350f' : '#dc2626'; // Brown / Necrosis mask
      } else if (rnd < (state.brownPct + state.yellowPct) / 100) {
        leafColor = state.viewMode === 'rgb' ? '#eab308' : '#fbbf24'; // Yellow / Chlorosis mask
      } else {
        leafColor = state.viewMode === 'rgb' ? '#22c55e' : '#10b981'; // Green / Healthy mask
      }

      drawLeaf(ctx, cluster.x, cluster.y, leaf.angle, leaf.length, leaf.width, leafColor);
    });
  });
}

function updateVisionUI() {
  const gEl = document.getElementById('val-green-pct');
  const yEl = document.getElementById('val-yellow-pct');
  const bEl = document.getElementById('val-brown-pct');
  const psiEl = document.getElementById('val-psi-score');
  const badgePsi = document.getElementById('badge-psi-status');

  const barG = document.getElementById('bar-green');
  const barY = document.getElementById('bar-yellow');
  const barB = document.getElementById('bar-brown');

  if (gEl) gEl.textContent = `${state.greenPct.toFixed(1)}%`;
  if (yEl) yEl.textContent = `${state.yellowPct.toFixed(1)}%`;
  if (bEl) bEl.textContent = `${state.brownPct.toFixed(1)}%`;
  if (psiEl) psiEl.textContent = `${state.psi.toFixed(1)}%`;

  if (barG) barG.style.width = `${state.greenPct}%`;
  if (barY) barY.style.width = `${state.yellowPct}%`;
  if (barB) barB.style.width = `${state.brownPct}%`;

  if (badgePsi) {
    if (state.psi < 25) {
      badgePsi.className = 'status-badge badge-optimal';
      badgePsi.textContent = 'Prima';
    } else if (state.psi <= 50) {
      badgePsi.className = 'status-badge badge-warning';
      badgePsi.textContent = 'Ringan';
    } else {
      badgePsi.className = 'status-badge badge-danger';
      badgePsi.textContent = 'Tinggi';
    }
  }

  const dashNote = document.getElementById('dashSnapshotNote');
  if (dashNote) {
    dashNote.textContent = `Foto Monitoring AI Real-time · 1920×1080 · PSI ${state.psi.toFixed(1)}% · Hijau ${state.greenPct.toFixed(1)}%`;
  }

  renderTopDownCamera();
  recalculateSugenoSPK();
}

// Vision Control Button Listeners
if (btnViewModeRgb) {
  btnViewModeRgb.addEventListener('click', () => {
    state.viewMode = 'rgb';
    btnViewModeRgb.classList.add('active');
    btnViewModeHsv.classList.remove('active');
    if (hudModeText) hudModeText.textContent = 'Mode: Citra RGB Normal';
    renderTopDownCamera();
  });
}

if (btnViewModeHsv) {
  btnViewModeHsv.addEventListener('click', () => {
    state.viewMode = 'hsv';
    btnViewModeHsv.classList.add('active');
    btnViewModeRgb.classList.remove('active');
    if (hudModeText) hudModeText.textContent = 'Mode: Masking HSV (Klorofil)';
    renderTopDownCamera();
  });
}

const btnLeafHealthy = document.getElementById('btn-leaf-healthy');
const btnLeafChlorosis = document.getElementById('btn-leaf-chlorosis');
const btnLeafStress = document.getElementById('btn-leaf-stress');

if (btnLeafHealthy) {
  btnLeafHealthy.addEventListener('click', () => {
    state.greenPct = 88.0;
    state.yellowPct = 8.0;
    state.brownPct = 4.0;
    const res = calculatePSI(state.greenPct, state.yellowPct, state.brownPct);
    state.psi = res.psi;
    updateVisionUI();
  });
}

if (btnLeafChlorosis) {
  btnLeafChlorosis.addEventListener('click', () => {
    state.greenPct = 55.0;
    state.yellowPct = 35.0;
    state.brownPct = 10.0;
    const res = calculatePSI(state.greenPct, state.yellowPct, state.brownPct);
    state.psi = res.psi;
    updateVisionUI();
  });
}

if (btnLeafStress) {
  btnLeafStress.addEventListener('click', () => {
    state.greenPct = 25.0;
    state.yellowPct = 45.0;
    state.brownPct = 30.0;
    const res = calculatePSI(state.greenPct, state.yellowPct, state.brownPct);
    state.psi = res.psi;
    updateVisionUI();
  });
}

// IP Stream Toggle
if (btnToggleStreamInput) {
  btnToggleStreamInput.addEventListener('click', () => {
    if (panelStreamInput) panelStreamInput.classList.toggle('hidden');
  });
}

if (btnApplyStream) {
  btnApplyStream.addEventListener('click', () => {
    const url = inputStreamUrl.value.trim();
    if (!url) {
      alert('Masukkan URL stream mjpeg yang valid!');
      return;
    }
    state.streamUrl = url;
    cameraCanvas.classList.add('hidden');
    cameraLiveStream.classList.remove('hidden');
    cameraLiveStream.src = url;
    const hudSource = document.getElementById('hud-source-text');
    if (hudSource) hudSource.textContent = `Stream: ${url}`;
  });
}

if (btnResetStream) {
  btnResetStream.addEventListener('click', () => {
    state.streamUrl = '';
    cameraCanvas.classList.remove('hidden');
    cameraLiveStream.classList.add('hidden');
    cameraLiveStream.src = '';
    const hudSource = document.getElementById('hud-source-text');
    if (hudSource) hudSource.textContent = 'Sumber: Pi Cam v2 (Simulasi)';
    renderTopDownCamera();
  });
}

// ====================================================================
// 4. TELEMETRY SENSORS & ACTUATORS UI
// ====================================================================
const valPhDisplay = document.getElementById('val-ph-display');
const badgePhVal = document.getElementById('badge-ph-val');
const barPh = document.getElementById('bar-ph');

const valTurbDisplay = document.getElementById('val-turb-display');
const badgeTurbVal = document.getElementById('badge-turb-val');
const barTurb = document.getElementById('bar-turb');

const valLevelDisplay = document.getElementById('val-level-display');
const barLevel = document.getElementById('bar-level');

const valTempDisplay = document.getElementById('val-temp-display');
const valRainDisplay = document.getElementById('val-rain-display');
const btnToggleRainSim = document.getElementById('btn-toggle-rain-sim');

const chipValveIn = document.getElementById('chip-valve-in');
const chipValveOut = document.getElementById('chip-valve-out');
const chipPump = document.getElementById('chip-pump');
const stateValIn = document.getElementById('state-val-in');
const stateValOut = document.getElementById('state-val-out');
const statePump = document.getElementById('state-pump');
const btnManualValveIn = document.getElementById('btn-manual-valve-in');
const btnManualValveOut = document.getElementById('btn-manual-valve-out');

let manualValveLockUntil = 0;

function updateTelemetryUI() {
  // pH
  if (valPhDisplay) valPhDisplay.textContent = state.pH.toFixed(2);
  if (badgePhVal) {
    if (state.pH < 6.0) {
      badgePhVal.className = 's-badge badge-danger';
      badgePhVal.textContent = 'ASAM';
    } else if (state.pH <= 7.5) {
      badgePhVal.className = 's-badge badge-optimal';
      badgePhVal.textContent = 'OPTIMAL';
    } else {
      badgePhVal.className = 's-badge badge-warning';
      badgePhVal.textContent = 'BASA';
    }
  }
  if (barPh) {
    const pct = Math.max(0, Math.min(100, (state.pH / 14) * 100));
    barPh.style.left = `${pct}%`;
  }

  // Turbidity
  if (valTurbDisplay) valTurbDisplay.textContent = state.turbidity.toFixed(1);
  if (badgeTurbVal) {
    if (state.turbidity <= 10) {
      badgeTurbVal.className = 's-badge badge-optimal';
      badgeTurbVal.textContent = 'JERNIH';
    } else if (state.turbidity <= 25) {
      badgeTurbVal.className = 's-badge badge-warning';
      badgeTurbVal.textContent = 'SEDANG';
    } else {
      badgeTurbVal.className = 's-badge badge-danger';
      badgeTurbVal.textContent = 'KERUH';
    }
  }
  if (barTurb) {
    const pct = Math.max(0, Math.min(100, (state.turbidity / 100) * 100));
    barTurb.style.width = `${pct}%`;
  }

  // Water Level
  if (valLevelDisplay) valLevelDisplay.textContent = state.waterLevelCm.toFixed(1);
  if (barLevel) {
    const pct = Math.max(0, Math.min(100, (state.waterLevelCm / 80) * 100));
    barLevel.style.width = `${pct}%`;
  }

  // Temperature & Rain
  if (valTempDisplay) valTempDisplay.textContent = state.temperatureC.toFixed(1);
  if (valRainDisplay) {
    if (state.isRaining) {
      valRainDisplay.className = 'text-warning';
      valRainDisplay.textContent = 'Hujan';
    } else {
      valRainDisplay.className = 'text-optimal';
      valRainDisplay.textContent = 'Cerah';
    }
  }

  // Actuators
  if (chipValveIn) chipValveIn.classList.toggle('active', state.valveIn);
  if (stateValIn) stateValIn.textContent = state.valveIn ? 'Terbuka' : 'Tertutup';
  if (btnManualValveIn) {
    btnManualValveIn.textContent = state.valveIn ? 'Tutup' : 'Buka';
    btnManualValveIn.classList.toggle('is-open', state.valveIn);
  }

  if (chipValveOut) chipValveOut.classList.toggle('active', state.valveOut);
  if (stateValOut) stateValOut.textContent = state.valveOut ? 'Terbuka' : 'Tertutup';
  if (btnManualValveOut) {
    btnManualValveOut.textContent = state.valveOut ? 'Tutup' : 'Buka';
    btnManualValveOut.classList.toggle('is-open', state.valveOut);
  }

  if (chipPump) chipPump.classList.toggle('active', state.pumpActive);
  if (statePump) statePump.textContent = state.pumpActive ? 'Aktif' : 'Mati';

  recalculateSugenoSPK();
}

async function kirimKontrolKatupManual(targetValve, buka) {
  if (targetValve === 'out' && buka && state.isRaining) {
    alert('Interlock Hujan aktif: Katup OUT tidak dapat dibuka saat hujan.');
    return;
  }

  if (state.isExchanging) {
    clearInterval(state.exchangeTimer);
    state.isExchanging = false;
    if (exchangeProgressBox) exchangeProgressBox.classList.add('hidden');
  }

  manualValveLockUntil = Date.now() + 2400;
  if (targetValve === 'in') {
    state.valveIn = buka;
    if (buka) state.valveOut = false;
  } else {
    state.valveOut = buka;
    if (buka) state.valveIn = false;
  }
  updateTelemetryUI();

  const payload = targetValve === 'in'
    ? {
        cmd_in: buka ? 1 : 0,
        cmd_drain: 0,
        acc: buka ? 1 : 0,
        dur_sec: buka ? 120 : 0,
        source: 'manual_dashboard'
      }
    : {
        cmd_drain: buka ? 1 : 0,
        cmd_in: 0,
        acc: buka ? 1 : 0,
        dur_sec: buka ? 120 : 0,
        source: 'manual_dashboard'
      };

  try {
    await fetch(state.apiEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  } catch (err) {
    // Abaikan error jaringan sementara; status sinkron ulang via polling berikutnya
  }

  const label = targetValve === 'in' ? 'MANUAL VALVE IN' : 'MANUAL VALVE OUT';
  appendAuditLogEntry(0, 0, `${label}: ${buka ? 'BUKA' : 'TUTUP'}`);
}

if (btnManualValveIn) {
  btnManualValveIn.addEventListener('click', () => {
    kirimKontrolKatupManual('in', !state.valveIn);
  });
}

if (btnManualValveOut) {
  btnManualValveOut.addEventListener('click', () => {
    kirimKontrolKatupManual('out', !state.valveOut);
  });
}

// Sliders Event Handlers
const simSliderPh = document.getElementById('sim-slider-ph');
const simSliderTurb = document.getElementById('sim-slider-turb');
const simSliderLevel = document.getElementById('sim-slider-level');

if (simSliderPh) {
  simSliderPh.addEventListener('input', (e) => {
    state.pH = parseFloat(e.target.value);
    updateTelemetryUI();
  });
}

if (simSliderTurb) {
  simSliderTurb.addEventListener('input', (e) => {
    state.turbidity = parseFloat(e.target.value);
    updateTelemetryUI();
  });
}

if (simSliderLevel) {
  simSliderLevel.addEventListener('input', (e) => {
    state.waterLevelCm = parseFloat(e.target.value);
    updateTelemetryUI();
  });
}

if (btnToggleRainSim) {
  btnToggleRainSim.addEventListener('click', () => {
    state.isRaining = !state.isRaining;
    updateTelemetryUI();
  });
}

// ====================================================================
// 5. SISTEM PENDUKUNG KEPUTUSAN SUGENO & TOMBOL KONFIRMASI PERGANTIAN AIR
// ====================================================================
const spkZVal = document.getElementById('spk-z-val');
const spkVolumeVal = document.getElementById('spk-volume-val');
const spkUrgencyText = document.getElementById('spk-urgency-text');
const spkFiringRulesCount = document.getElementById('spk-firing-rules-count');
const btnConfirmExchange = document.getElementById('btn-confirm-exchange');
const btnDismissExchange = document.getElementById('btn-dismiss-exchange');
const exchangeProgressBox = document.getElementById('exchange-progress-box');
const exchangeStepText = document.getElementById('exchange-step-text');
const exchangePctText = document.getElementById('exchange-pct-text');
const exchangeProgressBar = document.getElementById('exchange-progress-bar');
const btnAbortExchange = document.getElementById('btn-abort-exchange');
const logTableBody = document.getElementById('log-table-body');

let lastSugenoOutput = null;

function recalculateSugenoSPK() {
  const result = evaluateSugeno(state.pH, state.turbidity, state.psi);
  lastSugenoOutput = result;

  const z = result.z;
  const targetLiters = Math.round((z / 100) * POND_MAX_VOLUME_LITERS);

  if (spkZVal) spkZVal.textContent = `${z.toFixed(2)}%`;
  if (spkVolumeVal) spkVolumeVal.textContent = `~ ${targetLiters.toLocaleString()} Liter`;

  if (spkFiringRulesCount) {
    const activeCount = Array.isArray(result.activeRules)
      ? result.activeRules.length
      : (result.activeRulesCount ?? 0);
    spkFiringRulesCount.textContent = `${activeCount} aktif`;
  }

  if (spkUrgencyText) {
    if (z === 0) {
      spkUrgencyText.className = 'text-optimal';
      spkUrgencyText.textContent = 'Aman';
    } else if (z <= 15) {
      spkUrgencyText.className = 'text-warning';
      spkUrgencyText.textContent = 'Rutin Ringan';
    } else if (z <= 25) {
      spkUrgencyText.className = 'text-warning';
      spkUrgencyText.textContent = 'Ganti Parsial';
    } else {
      spkUrgencyText.className = 'text-danger';
      spkUrgencyText.textContent = 'URGENT: Kuras 30%';
    }
  }

  // Update button visual urgency
  if (btnConfirmExchange) {
    if (z === 0) {
      btnConfirmExchange.style.opacity = '0.6';
    } else {
      btnConfirmExchange.style.opacity = '1';
    }
  }
}

// Handler Konfirmasi Pergantian Air
if (btnConfirmExchange) {
  btnConfirmExchange.addEventListener('click', () => {
    if (state.isExchanging) {
      alert('Proses pergantian air sedang berlangsung!');
      return;
    }

    const z = lastSugenoOutput ? lastSugenoOutput.z : 20;
    const targetLiters = Math.round((z / 100) * POND_MAX_VOLUME_LITERS);

    if (z === 0) {
      const proceed = confirm('Hasil SPK Sugeno menyatakan kondisi air kolam saat ini OPTIMAL (z = 0%). Apakah Anda yakin tetap ingin melakukan flush/pengurasan manual?');
      if (!proceed) return;
    }

    startWaterExchangeCycle(z, targetLiters);
  });
}

function startWaterExchangeCycle(zPercent, targetLiters) {
  state.isExchanging = true;
  state.exchangeProgress = 0;

  if (exchangeProgressBox) exchangeProgressBox.classList.remove('hidden');

  // Step 1: Buka Valve OUT (Kuras air lama)
  state.valveOut = true;
  state.valveIn = false;
  updateTelemetryUI();

  // Kirim perintah aktuasi nyata ke ESP32 via REST API (2-step lock + durasi pengaman)
  const durSec = Math.max(10, Math.min(180, Math.round(targetLiters / 8)));
  fetch(state.apiEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      cmd_drain: 1,
      cmd_in: 0,
      acc: 1,
      volume_l: targetLiters,
      z_rec: Number(zPercent.toFixed(2)),
      dur_sec: durSec,
      source: 'dashboard'
    })
  }).catch(() => {});

  if (exchangeStepText) exchangeStepText.textContent = `Tahap 1: Membuka Katup OUT untuk menguras ${targetLiters} Liter air kolam...`;

  // Simulasikan progress pengurasan dan pengisian
  const totalDurationMs = 8000; // 8 detik untuk demonstrasi
  const intervalStepMs = 200;
  const increment = (intervalStepMs / totalDurationMs) * 100;
  let phase2CommandSent = false;

  clearInterval(state.exchangeTimer);
  state.exchangeTimer = setInterval(() => {
    state.exchangeProgress += increment;

    if (state.exchangeProgress < 50) {
      // Menguras
      state.valveOut = true;
      state.valveIn = false;
      state.waterLevelCm = Math.max(45, state.waterLevelCm - 0.5);
      if (exchangeStepText) exchangeStepText.textContent = `Tahap 1: Menguras air kolam ke selokan (${Math.round(state.exchangeProgress * 2)}%)...`;
    } else if (state.exchangeProgress < 95) {
      // Mengisi air baru (kirim perintah buka Valve IN ke ESP32 sekali saat transisi tahap 2)
      state.valveOut = false;
      state.valveIn = true;
      if (!phase2CommandSent) {
        phase2CommandSent = true;
        fetch(state.apiEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            cmd_drain: 0,
            cmd_in: 1,
            acc: 1,
            dur_sec: 15,
            source: 'dashboard_phase2'
          })
        }).catch(() => {});
      }
      state.waterLevelCm = Math.min(68, state.waterLevelCm + 0.5);
      // Kekeruhan membaik
      state.turbidity = Math.max(5.0, state.turbidity - 0.8);
      // pH kembali ke netral
      if (state.pH < 6.8) state.pH = Math.min(6.8, state.pH + 0.05);
      if (state.pH > 7.0) state.pH = Math.max(7.0, state.pH - 0.05);

      if (exchangeStepText) exchangeStepText.textContent = `Tahap 2: Membuka Katup IN mengisi air bersih (${Math.round((state.exchangeProgress - 50) * 2)}%)...`;
    } else if (state.exchangeProgress >= 100) {
      // Selesai
      clearInterval(state.exchangeTimer);
      finishWaterExchangeCycle(zPercent, targetLiters);
    }

    if (exchangeProgressBar) exchangeProgressBar.style.width = `${Math.min(100, state.exchangeProgress)}%`;
    if (exchangePctText) exchangePctText.textContent = `${Math.round(Math.min(100, state.exchangeProgress))}%`;
    updateTelemetryUI();
  }, intervalStepMs);
}

function finishWaterExchangeCycle(zPercent, targetLiters) {
  state.isExchanging = false;
  state.valveIn = false;
  state.valveOut = false;
  state.waterLevelCm = 68.0; // Stabil kembali
  updateTelemetryUI();

  // Kirim perintah tutup semua katup ke ESP32
  fetch(state.apiEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cmd_drain: 0, cmd_in: 0, acc: 0, volume_l: 0 })
  }).catch(() => {});

  if (exchangeStepText) exchangeStepText.textContent = 'Pergantian air kolam berhasil diselesaikan!';
  setTimeout(() => {
    if (exchangeProgressBox) exchangeProgressBox.classList.add('hidden');
  }, 2500);

  // Catat ke Audit Trail Log
  appendAuditLogEntry(zPercent, targetLiters, 'BERHASIL DIKIRIM (ESP32)');
  alert(`Siklus pergantian air kolam sebanyak ${targetLiters} Liter (${zPercent}%) telah berhasil dikonfirmasi dan dieksekusi!`);
}

// Abort / Emergency stop
if (btnAbortExchange) {
  btnAbortExchange.addEventListener('click', () => {
    clearInterval(state.exchangeTimer);
    state.isExchanging = false;
    state.valveIn = false;
    state.valveOut = false;
    if (exchangeProgressBox) exchangeProgressBox.classList.add('hidden');
    updateTelemetryUI();

    // Kirim sinyal pengaman darurat ke ESP32
    fetch(state.apiEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cmd_drain: 0, cmd_in: 0, acc: 0, emergency: true })
    }).catch(() => {});

    appendAuditLogEntry(0, 0, 'DIHENTIKAN DARURAT');
    alert('Siklus pergantian air dibatalkan secara manual.');
  });
}

// Dismiss Action
if (btnDismissExchange) {
  btnDismissExchange.addEventListener('click', () => {
    appendAuditLogEntry(0, 0, 'DITUNDA / DIABAIKAN OLEH PENGELOLA');
    alert('Rekomendasi pergantian air ditunda. Sistem akan terus memonitor.');
  });
}

function appendAuditLogEntry(zPercent, liters, statusText) {
  if (!logTableBody) return;
  const now = new Date();
  const timeStr = now.toISOString().replace('T', ' ').substring(0, 19);

  const row = document.createElement('tr');
  row.innerHTML = `
    <td>${timeStr}</td>
    <td><span class="${state.pH < 6 || state.pH > 7.5 ? 'tag-warn' : 'tag-opt'}">${state.pH.toFixed(2)} pH</span></td>
    <td><span class="${state.turbidity > 25 ? 'tag-warn' : 'tag-opt'}">${state.turbidity.toFixed(1)} NTU</span></td>
    <td><span class="${state.psi > 25 ? 'tag-warn' : 'tag-opt'}">${state.psi.toFixed(1)}%</span></td>
    <td><strong>${zPercent.toFixed(2)}%</strong></td>
    <td>${liters.toLocaleString()} Liter</td>
    <td><span class="badge-executed">${statusText}</span></td>
    <td>Pengelola Terverifikasi</td>
  `;
  logTableBody.insertBefore(row, logTableBody.firstChild);
}

// Clear Audit Log
const btnClearLog = document.getElementById('btn-clear-log');
if (btnClearLog) {
  btnClearLog.addEventListener('click', () => {
    if (confirm('Kosongkan riwayat log pergantian air?')) {
      if (logTableBody) logTableBody.innerHTML = '';
    }
  });
}

// ====================================================================
// 6. DATABASE & HARDWARE API INTEGRATION (ESP32 / RASPBERRY PI)
// ====================================================================
const dbModeSelect = document.getElementById('db-mode-select');
const dbIntervalInput = document.getElementById('db-interval-input');
const inputApiEndpoint = document.getElementById('input-api-endpoint');
const btnTestConnection = document.getElementById('btn-test-connection');
const statusDb = document.getElementById('status-db');
const dataSourceLabel = document.getElementById('data-source-label');
const btnOpenDbConfig = document.getElementById('btn-open-db-config');

if (btnOpenDbConfig) {
  btnOpenDbConfig.addEventListener('click', () => {
    const el = document.getElementById('section-db-setup');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  });
}

if (dbModeSelect) {
  dbModeSelect.addEventListener('change', (e) => {
    state.dataSourceMode = e.target.value;
    if (dataSourceLabel) {
      if (state.dataSourceMode === 'simulasi') {
        dataSourceLabel.textContent = 'Data Simulasi Interaktif';
      } else {
        dataSourceLabel.textContent = `Mode Live: ${state.dataSourceMode.toUpperCase()}`;
      }
    }
    setupHardwarePolling();
  });
}

if (dbIntervalInput) {
  dbIntervalInput.addEventListener('change', (e) => {
    state.pollIntervalMs = parseInt(e.target.value, 10);
    setupHardwarePolling();
  });
}

if (btnTestConnection) {
  btnTestConnection.addEventListener('click', async () => {
    const url = inputApiEndpoint.value.trim();
    if (!url) {
      alert('Masukkan URL Endpoint REST API ESP32 atau Raspberry Pi!');
      return;
    }

    btnTestConnection.textContent = 'Menghubungkan...';
    try {
      const resp = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(3500) });
      if (resp.ok) {
        const data = await resp.json();
        alert('Berhasil terhubung ke endpoint hardware!\n' + JSON.stringify(data, null, 2));
        if (statusDb) {
          statusDb.className = 'status-pill status-online';
          statusDb.innerHTML = '<span class="status-dot"></span> Database: <strong>Live ESP32</strong>';
        }
      } else {
        throw new Error(`HTTP Error ${resp.status}`);
      }
    } catch (err) {
      alert(`Tidak dapat menjangkau endpoint (${url}).\nAlasan: ${err.message}\n\nPastikan ESP32/Raspberry Pi menyala dalam satu jaringan WiFi.`);
    } finally {
      btnTestConnection.textContent = 'Uji Koneksi';
    }
  });
}

function setupHardwarePolling() {
  clearInterval(state.pollTimer);
  if (state.dataSourceMode === 'simulasi') return;

  state.pollTimer = setInterval(async () => {
    const url = inputApiEndpoint ? inputApiEndpoint.value.trim() : state.apiEndpoint;
    if (!url) return;

    try {
      const resp = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (resp.ok) {
        const payload = await resp.json();
        applyHardwarePayload(payload);
      }
    } catch (err) {
      // Fallback silently if offline
    }
  }, state.pollIntervalMs);
}

function applyHardwarePayload(payload) {
  if (!payload || !payload.sensors) return;
  if (typeof payload.sensors.pH === 'number') state.pH = payload.sensors.pH;
  if (typeof payload.sensors.turbidity === 'number') state.turbidity = payload.sensors.turbidity;
  if (typeof payload.sensors.water_level_cm === 'number') state.waterLevelCm = payload.sensors.water_level_cm;
  if (typeof payload.sensors.temperature_c === 'number') state.temperatureC = payload.sensors.temperature_c;
  if (typeof payload.sensors.rain_detected === 'boolean') state.isRaining = payload.sensors.rain_detected;

  if (payload.actuators && !state.isExchanging && Date.now() >= manualValveLockUntil) {
    if (typeof payload.actuators.valve_in === 'boolean') state.valveIn = payload.actuators.valve_in;
    if (typeof payload.actuators.valve_out === 'boolean') state.valveOut = payload.actuators.valve_out;
    if (typeof payload.actuators.pump === 'boolean') state.pumpActive = payload.actuators.pump;
  }

  if (payload.vision) {
    if (typeof payload.vision.green_pct === 'number') state.greenPct = payload.vision.green_pct;
    else if (typeof payload.vision.coverage === 'number') state.greenPct = payload.vision.coverage;
    if (typeof payload.vision.yellow_pct === 'number') state.yellowPct = payload.vision.yellow_pct;
    if (typeof payload.vision.brown_pct === 'number') state.brownPct = payload.vision.brown_pct;
    if (typeof payload.vision.psi === 'number') state.psi = payload.vision.psi;
    if (typeof window.terapkanVisiLiveDashboard === 'function') {
      window.terapkanVisiLiveDashboard(payload.vision);
    }
  }

  // Sinkronkan kartu KPI Suhu Raspberry Pi secara real-time
  const piTemp = typeof payload.suhu_pi_c === 'number'
    ? payload.suhu_pi_c
    : (payload.vision && typeof payload.vision.suhu_pi_c === 'number' ? payload.vision.suhu_pi_c : null);
  const elSuhu = document.getElementById('dashSuhu');
  const elSuhuNote = document.getElementById('dashSuhuNote');
  if (piTemp !== null && elSuhu) {
    elSuhu.textContent = piTemp.toFixed(1);
    if (elSuhuNote) {
      if (piTemp >= 75) {
        elSuhuNote.textContent = 'panas — risiko thermal guard';
        elSuhuNote.style.color = '#ef4444';
      } else if (piTemp >= 68) {
        elSuhuNote.textContent = 'perlu perhatian (ventilasi)';
        elSuhuNote.style.color = '#f59e0b';
      } else {
        elSuhuNote.textContent = 'aman (ambang 75 °C)';
        elSuhuNote.style.color = '';
      }
    }
  }

  const espPill = document.getElementById('status-esp32');
  if (espPill && payload.esp32_link) {
    const connected = Boolean(payload.esp32_link.connected);
    const stale = Boolean(payload.esp32_link.stale_guard);
    espPill.className = `status-pill ${connected && !stale ? 'status-online' : 'status-sync'}`;
    espPill.innerHTML = `<span class="status-dot"></span><span>ESP32 <strong>${connected ? (stale ? 'Stale' : 'Live') : 'Standby'}</strong></span>`;
  }

  updateVisionUI();
  updateTelemetryUI();
  recalculateSugenoSPK();
}

// ====================================================================
// 7. INITIALIZATION
// ====================================================================
function initDashboard() {
  if (inputApiEndpoint && inputApiEndpoint.value.trim() === 'http://localhost:8080/api/aquaponik/data') {
    inputApiEndpoint.value = DEFAULT_API_ENDPOINT;
  }
  initPlantClusters();
  updateVisionUI();
  updateTelemetryUI();
  recalculateSugenoSPK();
  setupHardwarePolling();
}

// Start
checkInitialAuth();

