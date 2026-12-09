/**
 * MAIN CONTROLLER & APPLICATION LOGIC
 * Mengintegrasikan 3D Three.js, Sugeno Fuzzy Engine, Simulasi Kamera Citra,
 * State Machine Pengaman, dan UI Dasbor Pengelola.
 */

import { AquaponicsSimulation, SYSTEM_STATES } from './stateMachine.js';
import { Aquaponics3DScene } from './scene3d.js';
import { TopDownCameraSimulation } from './cameraSimulation.js';
import { sound } from './audio.js';
import { SUGENO_RULES } from './fuzzy.js';

// DOM Elements
const viewportContainer = document.getElementById('viewport-container');
const cameraCanvas = document.getElementById('camera-canvas');
const logConsole = document.getElementById('log-console');

// Loading Overlay
const modelLoadingOverlay = document.getElementById('model-loading-overlay');
const loadingText = document.getElementById('loading-text');
const loadingSubtext = document.getElementById('loading-subtext');
const loadingBarProgress = document.getElementById('loading-bar-progress');

// View Mode Buttons
const btnModeHybrid = document.getElementById('btn-mode-hybrid');
const btnModeCad = document.getElementById('btn-mode-cad');
const btnModeProcedural = document.getElementById('btn-mode-procedural');

// Sliders & Values
const sliderPH = document.getElementById('slider-ph');
const sliderTurb = document.getElementById('slider-turb');
const sliderPSI = document.getElementById('slider-psi');
const sliderLevel = document.getElementById('slider-level');
const valPHText = document.getElementById('val-ph-text');
const valTurbText = document.getElementById('val-turb-text');
const valPSIText = document.getElementById('val-psi-text');
const valLevelText = document.getElementById('val-level-text');
const valVolumeText = document.getElementById('val-volume-text');

// Badges
const badgePH = document.getElementById('badge-ph');
const badgeTurb = document.getElementById('badge-turb');
const badgePSI = document.getElementById('badge-psi');
const badgeLevel = document.getElementById('badge-level');
const rainIndicatorDot = document.getElementById('rain-indicator-dot');
const statusRainText = document.getElementById('status-rain-text');

// SPK Decision Elements
const spkStatusPill = document.getElementById('spk-status-pill');
const spkZOutput = document.getElementById('spk-z-output');
const spkHdText = document.getElementById('spk-hd-text');
const spkVgantiText = document.getElementById('spk-vganti-text');
const spkActiveRulesText = document.getElementById('spk-active-rules-text');
const btnConfirmAction = document.getElementById('btn-confirm-action');
const btnRejectAction = document.getElementById('btn-reject-action');

// Actuator States
const stateValveOut = document.getElementById('state-valve-out');
const stateValveIn = document.getElementById('state-valve-in');
const statePump = document.getElementById('state-pump');
const stateInterlock = document.getElementById('state-interlock');

// Header & Controls
const btnAudioToggle = document.getElementById('btn-audio-toggle');
const audioIcon = document.getElementById('audio-icon');
const btnResetSim = document.getElementById('btn-reset-sim');
const btnCamMode = document.getElementById('btn-cam-mode');
const speedButtons = document.querySelectorAll('.speed-btn');

// File Upload Model 3D
const btnLoadModel = document.getElementById('btn-load-model');
const fileModelInput = document.getElementById('file-model-input');

// Camera PiP Elements & Pop-up Toggle
const pipWidget = document.getElementById('pip-widget');
const btnClosePip = document.getElementById('btn-close-pip');
const btnTogglePip = document.getElementById('btn-toggle-pip');
const camPSIBadge = document.getElementById('cam-psi-badge');
const meterGreen = document.getElementById('meter-green');
const meterYellow = document.getElementById('meter-yellow');
const meterBrown = document.getElementById('meter-brown');
const lblGVal = document.getElementById('lbl-g-val');
const lblYVal = document.getElementById('lbl-y-val');
const lblBVal = document.getElementById('lbl-b-val');

// Modals
const modalRules = document.getElementById('modal-rules');
const btnOpenRules = document.getElementById('btn-open-rules');
const btnCloseRules = document.getElementById('btn-close-rules');
const rulesContainer = document.getElementById('rules-container');
const calcSumAlphaK = document.getElementById('calc-sum-alphak');
const calcSumAlpha = document.getElementById('calc-sum-alpha');
const calcZRes = document.getElementById('calc-z-res');

const modalHotspot = document.getElementById('modal-hotspot');
const btnCloseHotspot = document.getElementById('btn-close-hotspot');
const btnOkHotspot = document.getElementById('btn-ok-hotspot');
const hotspotTitle = document.getElementById('hotspot-title');
const hotspotDesc = document.getElementById('hotspot-desc');

// Pop-up Drawer Sidebar Elements
const btnToggleSidebar = document.getElementById('btn-toggle-sidebar');
const btnCloseSidebar = document.getElementById('btn-close-sidebar');
const controlSidebar = document.getElementById('control-sidebar');
const sidebarToggleArrow = document.getElementById('sidebar-toggle-arrow');

// Presets
const presetNormal = document.getElementById('preset-normal');
const presetTurbid = document.getElementById('preset-turbid');
const presetChlorosis = document.getElementById('preset-chlorosis');
const presetRain = document.getElementById('preset-rain');
const presetOverflow = document.getElementById('preset-overflow');
const presetMaintenance = document.getElementById('preset-maintenance');
const labelMaintenanceBtn = document.getElementById('label-maintenance-btn');
const btnSidebarMaintenance = document.getElementById('btn-sidebar-maintenance');
const labelSidebarMaintenance = document.getElementById('label-sidebar-maintenance');

// 1. Inisialisasi Simulasi State Machine
let sim = new AquaponicsSimulation({
  onLog: (entry) => addLogEntryToConsole(entry),
  onUpdate: (simState) => renderUI(simState)
});

let overlayDismissed = false;

const dismissLoadingOverlay = () => {
  if (overlayDismissed) return;
  overlayDismissed = true;
  if (modelLoadingOverlay) {
    modelLoadingOverlay.classList.add('hidden');
    modelLoadingOverlay.style.display = 'none';
  }
};

// 2. Inisialisasi 3D Digital Twin Three.js TERLEBIH DAHULU (mencegah undefined reference)
let scene3D = null;
try {
  scene3D = new Aquaponics3DScene(
    viewportContainer,
    (title, desc) => {
      hotspotTitle.textContent = title;
      hotspotDesc.textContent = desc;
      modalHotspot.classList.add('open');
    },
    (progressPercent, message) => {
      if (loadingBarProgress) loadingBarProgress.style.width = `${progressPercent}%`;
      if (loadingText) loadingText.textContent = progressPercent >= 100 ? 'Model 3D Siap!' : 'Memuat Model 3D...';
      if (loadingSubtext) loadingSubtext.textContent = message;

      if (progressPercent >= 100) {
        setTimeout(() => {
          dismissLoadingOverlay();
        }, 400);
      } else if (!overlayDismissed) {
        if (modelLoadingOverlay) modelLoadingOverlay.classList.remove('hidden');
      }
    }
  );
} catch (err) {
  console.warn('Gagal inisialisasi 3D Digital Twin:', err);
  dismissLoadingOverlay();
}

// Akselerasi tampilan: Setelah 800ms, otomatis buka simulasi
// karena 3D scene prosedural, kolam, ikan nila, tanaman, & kontrol sudah 100% siap!
// Model CAD Fusion 360 akan tampil halus di latar belakang saat pengunduhan selesai.
setTimeout(() => {
  dismissLoadingOverlay();
}, 800);

// Tombol Lewati & Klik overlay untuk langsung menutupnya
const btnSkipLoading = document.getElementById('btn-skip-loading');
if (btnSkipLoading) {
  btnSkipLoading.addEventListener('click', (e) => {
    e.stopPropagation();
    dismissLoadingOverlay();
  });
}

if (modelLoadingOverlay) {
  modelLoadingOverlay.addEventListener('click', () => {
    dismissLoadingOverlay();
  });
}

// 3. Inisialisasi Sub-sistem Kamera RPi 4
let cameraSim = new TopDownCameraSimulation(cameraCanvas, (psiResult, g, y, b) => {
  sim.setPlantPixels(g, y, b);
  updateCameraPiPUI(psiResult);
});

// Sound state tracker
let prevValveIn = false;
let prevValveOut = false;

// 4. Update Loop Simulasi
let lastTimestamp = performance.now();
function simulationLoop(timestamp) {
  const deltaSec = (timestamp - lastTimestamp) / 1000;
  lastTimestamp = timestamp;

  // Update fisika & state machine
  sim.update(deltaSec);

  // Sinkronisasi objek 3D
  if (scene3D) {
    scene3D.updateWater3D(sim.waterLevel, sim.turbidity);
    scene3D.setActuators(sim.valveIn, sim.valveOut);
    scene3D.setWeather(sim.isRaining);
  }

  // Audio effects synchronization
  if (sim.valveIn !== prevValveIn || sim.valveOut !== prevValveOut) {
    sound.playRelayClick();
    prevValveIn = sim.valveIn;
    prevValveOut = sim.valveOut;
  }
  sound.setRainActive(sim.isRaining);
  sound.setFlowActive(sim.valveIn || sim.valveOut);

  requestAnimationFrame(simulationLoop);
}
requestAnimationFrame(simulationLoop);

// 5. Render UI Berdasarkan State
function renderUI(s) {
  valPHText.textContent = s.pH.toFixed(2);
  valTurbText.textContent = s.turbidity.toFixed(1);
  valPSIText.textContent = s.psiData.psi.toFixed(1);
  valLevelText.innerHTML = `${s.waterLevel.toFixed(1)} <span style="font-size:0.9rem; font-weight:normal;">cm</span>`;
  valVolumeText.textContent = `Volume: ${s.getVolume().toLocaleString()} L`;

  // Sinkronisasi slider UI jika user tidak sedang menggesernya secara manual
  if (document.activeElement !== sliderPH) {
    sliderPH.value = s.pH;
  }
  if (document.activeElement !== sliderTurb) {
    sliderTurb.value = s.turbidity;
  }

  // Update Badges Kategori
  if (s.pH < 6.0) {
    badgePH.className = 'param-badge badge-danger';
    badgePH.textContent = 'ASAM';
  } else if (s.pH <= 7.5) {
    badgePH.className = 'param-badge badge-optimal';
    badgePH.textContent = 'OPTIMAL';
  } else {
    badgePH.className = 'param-badge badge-warning';
    badgePH.textContent = 'TINGGI (BASA)';
  }

  if (s.turbidity <= 10) {
    badgeTurb.className = 'param-badge badge-optimal';
    badgeTurb.textContent = 'JERNIH';
  } else if (s.turbidity <= 25) {
    badgeTurb.className = 'param-badge badge-warning';
    badgeTurb.textContent = 'SEDANG';
  } else {
    badgeTurb.className = 'param-badge badge-danger';
    badgeTurb.textContent = 'KERUH';
  }

  if (s.psiData.psi < 25) {
    badgePSI.className = 'param-badge badge-optimal';
    badgePSI.textContent = 'RENDAH';
  } else if (s.psiData.psi <= 75) {
    badgePSI.className = 'param-badge badge-warning';
    badgePSI.textContent = 'SEDANG';
  } else {
    badgePSI.className = 'param-badge badge-danger';
    badgePSI.textContent = 'TINGGI';
  }

  // Hujan Status & Button Sync
  updateRainToggleUI(s.isRaining);

  if (rainIndicatorDot && statusRainText) {
    if (s.isRaining) {
      rainIndicatorDot.style.backgroundColor = '#60a5fa';
      rainIndicatorDot.style.boxShadow = '0 0 8px #60a5fa';
      statusRainText.textContent = 'BASAH (AKTIF)';
      statusRainText.style.color = '#60a5fa';
    } else {
      rainIndicatorDot.style.backgroundColor = '#64748b';
      rainIndicatorDot.style.boxShadow = 'none';
      statusRainText.textContent = 'KERING';
      statusRainText.style.color = '#94a3b8';
    }
  }

  // SPK Rekomendasi
  const z = s.currentRecommendation ? s.currentRecommendation.z : 0;
  spkZOutput.textContent = `${z}%`;

  if (z > 0) {
    const volGanti = Math.round(s.getVolume() * (z / 100));
    const hd = (s.waterLevel * (1 - z / 100)).toFixed(1);
    spkHdText.textContent = `${hd} cm`;
    spkVgantiText.textContent = `~${volGanti} Liter`;
  } else {
    spkHdText.textContent = '-- cm';
    spkVgantiText.textContent = '0 Liter';
  }

  spkActiveRulesText.textContent = `${s.currentRecommendation?.activeRules?.length || 0} aturan`;

  // Status Pill SPK & Tombol
  switch (s.currentState) {
    case SYSTEM_STATES.RECOMMENDATION_PENDING:
      spkStatusPill.className = 'param-badge badge-warning';
      spkStatusPill.textContent = 'MENUNGGU KONFIRMASI';
      btnConfirmAction.disabled = false;
      btnRejectAction.disabled = false;
      break;

    case SYSTEM_STATES.DRAINING:
      spkStatusPill.className = 'param-badge badge-danger';
      spkStatusPill.textContent = 'SEDANG MENGURAS';
      btnConfirmAction.disabled = true;
      btnRejectAction.disabled = true;
      break;

    case SYSTEM_STATES.MAINTENANCE_DRAIN:
      spkStatusPill.className = 'param-badge badge-danger';
      spkStatusPill.textContent = 'KURAS MAINTENANCE';
      btnConfirmAction.disabled = true;
      btnRejectAction.disabled = true;
      break;

    case SYSTEM_STATES.MAINTENANCE_HOLD:
      spkStatusPill.className = 'param-badge badge-warning';
      spkStatusPill.textContent = 'KOLAM KOSONG (MAINTENANCE)';
      btnConfirmAction.disabled = true;
      btnRejectAction.disabled = true;
      break;

    case SYSTEM_STATES.REFILLING:
      spkStatusPill.className = 'param-badge badge-optimal';
      spkStatusPill.textContent = 'MENGISI AIR BERSIH';
      btnConfirmAction.disabled = true;
      btnRejectAction.disabled = true;
      break;

    case SYSTEM_STATES.RAIN_INTERRUPTED:
      spkStatusPill.className = 'param-badge badge-danger';
      spkStatusPill.textContent = 'TERTUNDA (HUJAN)';
      btnConfirmAction.disabled = true;
      btnRejectAction.disabled = true;
      break;

    case SYSTEM_STATES.EMERGENCY_OVERFLOW:
      spkStatusPill.className = 'param-badge badge-danger';
      spkStatusPill.textContent = 'PENGAMAN LUAPAN';
      btnConfirmAction.disabled = true;
      btnRejectAction.disabled = true;
      break;

    default:
      spkStatusPill.className = 'param-badge badge-optimal';
      spkStatusPill.textContent = 'STANDBY';
      btnConfirmAction.disabled = true;
      btnRejectAction.disabled = true;
      break;
  }

  // Sinkronisasi Tombol Kuras Penuh (Maintenance)
  const isMaintDrain = s.currentState === SYSTEM_STATES.MAINTENANCE_DRAIN;
  const isMaintHold = s.currentState === SYSTEM_STATES.MAINTENANCE_HOLD;

  if (presetMaintenance && labelMaintenanceBtn) {
    if (isMaintDrain) {
      presetMaintenance.classList.add('active-maintenance');
      labelMaintenanceBtn.textContent = 'Menguras Kolam...';
    } else if (isMaintHold) {
      presetMaintenance.classList.add('active-maintenance');
      labelMaintenanceBtn.textContent = 'Isi Ulang (Selesai Maintenance)';
    } else {
      presetMaintenance.classList.remove('active-maintenance');
      labelMaintenanceBtn.textContent = 'Kuras Penuh (Maintenance)';
    }
  }

  if (btnSidebarMaintenance && labelSidebarMaintenance) {
    if (isMaintDrain) {
      btnSidebarMaintenance.classList.add('active');
      labelSidebarMaintenance.textContent = 'Sedang Menguras Kolam (Klik untuk Batal)';
    } else if (isMaintHold) {
      btnSidebarMaintenance.classList.add('active');
      labelSidebarMaintenance.textContent = 'Isi Ulang Kolam (Selesai Maintenance)';
    } else {
      btnSidebarMaintenance.classList.remove('active');
      labelSidebarMaintenance.textContent = 'Kuras Penuh (Maintenance)';
    }
  }

  stateValveOut.textContent = s.valveOut ? 'TERBUKA (ON)' : 'TERTUTUP (NC)';
  stateValveOut.className = s.valveOut ? 'actuator-state active' : 'actuator-state inactive';

  stateValveIn.textContent = s.valveIn ? 'TERBUKA (ON)' : 'TERTUTUP (NC)';
  stateValveIn.className = s.valveIn ? 'actuator-state active' : 'actuator-state inactive';

  statePump.textContent = s.pumpCirculation ? 'BERPUTAR (ON)' : 'PADAM (SAFETY DRY-RUN)';
  statePump.className = s.pumpCirculation ? 'actuator-state active' : 'actuator-state inactive';

  if (s.valveIn && s.valveOut) {
    stateInterlock.textContent = 'BAHAYA: KEDUANYA AKTIF';
    stateInterlock.className = 'actuator-state inactive';
  } else if (isMaintDrain || isMaintHold) {
    stateInterlock.textContent = 'ISOLASI MAINTENANCE AKTIF';
    stateInterlock.className = 'actuator-state active';
  } else {
    stateInterlock.textContent = 'AMAN (TERISOLASI)';
    stateInterlock.className = 'actuator-state active';
  }

  if (sliderLevel && document.activeElement !== sliderLevel) sliderLevel.value = s.waterLevel;
}

// 6. Camera PiP UI Updates
function updateCameraPiPUI(psiResult) {
  camPSIBadge.textContent = `PSI: ${psiResult.psi.toFixed(1)}`;
  meterGreen.style.width = `${psiResult.greenPercent}%`;
  meterYellow.style.width = `${psiResult.yellowPercent}%`;
  meterBrown.style.width = `${psiResult.brownPercent}%`;
  lblGVal.textContent = `${psiResult.greenPercent.toFixed(0)}%`;
  lblYVal.textContent = `${psiResult.yellowPercent.toFixed(0)}%`;
  lblBVal.textContent = `${psiResult.brownPercent.toFixed(0)}%`;

  if (scene3D && typeof scene3D.updatePlantVisuals === 'function') {
    scene3D.updatePlantVisuals(
      psiResult.greenPercent / 100,
      psiResult.yellowPercent / 100,
      psiResult.brownPercent / 100
    );
  }
}

// 7. Log Console Helper
function addLogEntryToConsole(entry) {
  const row = document.createElement('div');
  row.className = 'log-entry';
  row.innerHTML = `<span class="log-time">[${entry.time}]</span> <span class="log-type ${entry.type}">${entry.type}:</span> <span>${entry.message}</span>`;
  logConsole.prepend(row);
  if (logConsole.children.length > 40) {
    logConsole.removeChild(logConsole.lastChild);
  }
}

// 8. Event Listeners Sliders
sliderPH.addEventListener('input', (e) => {
  sim.setWaterParameters(parseFloat(e.target.value), undefined);
});

sliderTurb.addEventListener('input', (e) => {
  sim.setWaterParameters(undefined, parseFloat(e.target.value));
});

sliderPSI.addEventListener('input', (e) => {
  const psiVal = parseFloat(e.target.value);
  const yellowRatio = Math.min(0.6, (psiVal / 100) * 0.7);
  const brownRatio = Math.max(0, (psiVal / 100) - yellowRatio * 0.5);
  const greenRatio = Math.max(0.05, 1.0 - yellowRatio - brownRatio);
  cameraSim.setHealth(greenRatio, yellowRatio, brownRatio);
});

if (sliderLevel) {
  sliderLevel.addEventListener('input', (e) => {
    sim.setWaterLevel(parseFloat(e.target.value));
  });
}

btnCamMode.addEventListener('click', () => {
  const mode = cameraSim.toggleViewMode();
  btnCamMode.textContent = `MODE: ${mode.toUpperCase()}`;
});

// Pop-up Buka / Tutup Citra Tanaman Widget
if (btnClosePip && pipWidget && btnTogglePip) {
  btnClosePip.addEventListener('click', () => {
    pipWidget.classList.add('minimized');
    btnTogglePip.classList.remove('hidden');
  });

  btnTogglePip.addEventListener('click', () => {
    pipWidget.classList.remove('minimized');
    btnTogglePip.classList.add('hidden');
  });
}

btnConfirmAction.addEventListener('click', () => {
  sound.playRelayClick();
  sim.confirmRecommendation();
});

btnRejectAction.addEventListener('click', () => {
  sim.rejectRecommendation();
});

// Helper Sync UI Tombol Toggle Hujan
function updateRainToggleUI(isRaining) {
  const rainLabel = document.getElementById('label-rain-toggle');
  if (presetRain) {
    presetRain.classList.toggle('active-rain', isRaining);
  }
  if (rainLabel) {
    rainLabel.textContent = isRaining ? 'Hujan: Aktif (Interlock ON)' : 'Hujan: Nonaktif';
  }
}

btnAudioToggle.addEventListener('click', () => {
  const isPlaying = sound.toggleMute();
  audioIcon.textContent = isPlaying ? 'Suara: Aktif' : 'Suara: Mute';
  btnAudioToggle.style.borderColor = isPlaying ? '#10b981' : 'rgba(255,255,255,0.2)';
});

btnResetSim.addEventListener('click', () => {
  sim.resetToDefault();
  sliderPH.value = 6.8;
  sliderTurb.value = 5.0;
  sliderPSI.value = 12;
  cameraSim.setHealth(0.85, 0.10, 0.05);
  if (scene3D && scene3D.setWeather) scene3D.setWeather(false);
  updateRainToggleUI(false);
});

speedButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    speedButtons.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    sim.timeScale = parseFloat(btn.dataset.speed);
  });
});

// View Mode Buttons (Fusion 360 vs Procedural)
function updateViewModeButtons(activeBtn) {
  [btnModeHybrid, btnModeCad, btnModeProcedural].forEach((b) => b.classList.remove('active'));
  activeBtn.classList.add('active');
}

btnModeHybrid.addEventListener('click', () => {
  updateViewModeButtons(btnModeHybrid);
  scene3D.setViewMode('hybrid');
});

btnModeCad.addEventListener('click', () => {
  updateViewModeButtons(btnModeCad);
  scene3D.setViewMode('cad');
});

btnModeProcedural.addEventListener('click', () => {
  updateViewModeButtons(btnModeProcedural);
  scene3D.setViewMode('procedural');
});

// File Loader untuk Model 3D dari Fusion 360
btnLoadModel.addEventListener('click', () => {
  fileModelInput.click();
});

fileModelInput.addEventListener('change', (e) => {
  if (e.target.files && e.target.files.length > 0) {
    scene3D.loadLocalFile(e.target.files[0]);
  }
});

// PRESET SKENARIO GAME / SIDANG
presetNormal.addEventListener('click', () => {
  sim.resetToDefault();
  sliderPH.value = 6.8;
  sliderTurb.value = 5.0;
  sliderPSI.value = 10;
  cameraSim.setHealth(0.88, 0.08, 0.04);
  sim.setRain(false);
  if (scene3D && scene3D.setWeather) scene3D.setWeather(false);
  updateRainToggleUI(false);
});

presetTurbid.addEventListener('click', () => {
  sim.setWaterParameters(6.2, 45.0);
  sliderPH.value = 6.2;
  sliderTurb.value = 45.0;
  sim.addLog('SCENARIO', 'Skenario Pakan Berlebih: Kolam keruh (45 NTU) dan pH menurun (6.2).');
});

presetChlorosis.addEventListener('click', () => {
  sliderPSI.value = 75;
  cameraSim.setHealth(0.2, 0.6, 0.2);
  sim.setWaterParameters(6.75, 15.0);
  sliderPH.value = 6.75;
  sliderTurb.value = 15.0;
  sim.addLog('SCENARIO', 'Skenario Stres Klorosis: PSI melonjak ke 75. Sesuai contoh Bab 3.4.3 proposal!');
});

// DINAMIS: MENU ON/OFF HUJAN & INTERLOCK OTOMATIS
presetRain.addEventListener('click', () => {
  const nextRain = !sim.isRaining;
  sim.setRain(nextRain);
  if (scene3D && scene3D.setWeather) {
    scene3D.setWeather(nextRain);
  }
  updateRainToggleUI(nextRain);
  if (nextRain) {
    sim.addLog('SCENARIO', 'Simulasi Hujan Aktif: Interlock otomatis menghentikan pengurasan/penambahan air.');
  } else {
    sim.addLog('SCENARIO', 'Simulasi Hujan Nonaktif: Interlock dicabut, level kolam dipertahankan, rekomendasi SPK siap dieksekusi.');
  }
});

presetOverflow.addEventListener('click', () => {
  sim.waterLevel = 96.5;
  sim.setRain(true);
  if (scene3D && scene3D.setWeather) {
    scene3D.setWeather(true);
  }
  updateRainToggleUI(true);
  sim.addLog('SCENARIO', 'Skenario Bahaya Luapan: Air kolam mencapai 96.5 cm, menguji katup darurat.');
});

// PRESET & AKSI: KURAS PENUH UNTUK MAINTENANCE
function triggerMaintenanceMode() {
  sound.playRelayClick();
  sim.startMaintenanceDrain();
}

if (presetMaintenance) {
  presetMaintenance.addEventListener('click', triggerMaintenanceMode);
}

if (btnSidebarMaintenance) {
  btnSidebarMaintenance.addEventListener('click', triggerMaintenanceMode);
}

// MODAL 27 ATURAN FUZZY SUGENO
function populateRulesModal() {
  rulesContainer.innerHTML = '';
  SUGENO_RULES.forEach((rule) => {
    const chip = document.createElement('div');
    chip.className = 'rule-chip';
    chip.id = `rule-chip-${rule.id}`;
    chip.innerHTML = `
      <div style="font-weight:700; color:#38bdf8;">R${rule.id}:</div>
      <div>IF pH: <strong>${rule.pH}</strong></div>
      <div>AND Turb: <strong>${rule.kekeruhan}</strong></div>
      <div>AND PSI: <strong>${rule.psi}</strong></div>
      <div style="margin-top:4px; color:#f59e0b;">THEN z = <strong>${rule.consequent}%</strong></div>
      <div class="rule-alpha" style="font-size:0.65rem; color:#94a3b8; margin-top:2px;">&alpha; = 0.00</div>
    `;
    rulesContainer.appendChild(chip);
  });
}
populateRulesModal();

function updateRulesModalLive() {
  const rec = sim.currentRecommendation;
  if (!rec) return;

  calcSumAlphaK.textContent = rec.sumAlphaK;
  calcSumAlpha.textContent = rec.sumAlpha;
  calcZRes.textContent = `${rec.z}%`;

  rec.ruleEvaluations.forEach((evalRule) => {
    const chip = document.getElementById(`rule-chip-${evalRule.id}`);
    if (chip) {
      const alphaEl = chip.querySelector('.rule-alpha');
      if (evalRule.alpha > 0.001) {
        chip.classList.add('firing');
        alphaEl.innerHTML = `<strong style="color:#10b981;">&alpha; = ${evalRule.alpha.toFixed(2)} (Aktif!)</strong>`;
      } else {
        chip.classList.remove('firing');
        alphaEl.textContent = `\u03B1 = 0.00`;
      }
    }
  });
}

btnOpenRules.addEventListener('click', () => {
  updateRulesModalLive();
  modalRules.classList.add('open');
});

btnCloseRules.addEventListener('click', () => {
  modalRules.classList.remove('open');
});

btnCloseHotspot.addEventListener('click', () => {
  modalHotspot.classList.remove('open');
});

if (btnOkHotspot) {
  btnOkHotspot.addEventListener('click', () => {
    modalHotspot.classList.remove('open');
  });
}

// Pop-up Drawer Sidebar (Tarik Panah Buka / Tutup Telemetri & SPK)
function toggleSidebar(forceOpen) {
  if (!controlSidebar) return;
  const isCurrentlyOpen = controlSidebar.classList.contains('open');
  const shouldOpen = forceOpen !== undefined ? forceOpen : !isCurrentlyOpen;
  controlSidebar.classList.toggle('open', shouldOpen);
  if (sidebarToggleArrow) {
    sidebarToggleArrow.textContent = shouldOpen ? '>' : '<';
  }
  // Memicu penyesuaian aspek rasio render 3D
  if (scene3D && scene3D.onWindowResize) {
    scene3D.onWindowResize();
  }
}

if (btnToggleSidebar) {
  btnToggleSidebar.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleSidebar();
  });
}
if (btnCloseSidebar) {
  btnCloseSidebar.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleSidebar(false);
  });
}

// Tutup modal atau sidebar dengan tombol keyboard Escape
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (controlSidebar && controlSidebar.classList.contains('open')) {
      toggleSidebar(false);
    }
    if (modalRules) modalRules.classList.remove('open');
    if (modalHotspot) modalHotspot.classList.remove('open');
  }
});

window.addEventListener('click', (e) => {
  if (e.target === modalRules) modalRules.classList.remove('open');
  if (e.target === modalHotspot) modalHotspot.classList.remove('open');
});
