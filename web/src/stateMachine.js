/**
 * STATE MACHINE & SISTEM PENGAMAN (SAFETY INTERLOCK)
 * Berdasarkan Bab 3.4.4, Tabel 3.5, Tabel 3.6, dan Gambar 3.5 Proposal
 */

import { evaluateSugeno, calculatePSI } from './fuzzy.js';

export const SYSTEM_STATES = {
  STANDBY: 'STANDBY',
  RECOMMENDATION_PENDING: 'MENUNGGU_KONFIRMASI',
  DRAINING: 'PENGURASAN_RUTIN',
  REFILLING: 'PENGISIAN_RUTIN',
  CYCLE_COMPLETE: 'SIKLUS_SELESAI',
  RAIN_INTERRUPTED: 'TERINTERUPSI_HUJAN',
  EMERGENCY_OVERFLOW: 'PENGURASAN_PENGAMAN_LUAPAN',
  SENSOR_ERROR: 'SENSOR_TIDAK_VALID',
  MAINTENANCE_DRAIN: 'KURAS_PENUH_MAINTENANCE',
  MAINTENANCE_HOLD: 'KOLAM_KOSONG_MAINTENANCE'
};

export class AquaponicsSimulation {
  constructor(listeners = {}) {
    this.listeners = listeners;

    // Dimensi Fisik Instalasi (Persamaan 16)
    this.diameterMeter = 2.0; // D = 2.0 meter
    this.crossSectionArea = Math.PI * Math.pow(this.diameterMeter / 2, 2); // 3.1416 m^2
    this.hWall = 110;   // 110 cm (bibir fisik kolam)
    this.hLuap = 95;    // 95 cm (batas pemicu pengurasan pengaman luapan)
    this.hTarget = 70;  // 70 cm (ketinggian target normal kolam)
    this.hMin = 40;     // 40 cm (batas kritis ikan tidak boleh di bawah ini)

    // Kondisi Air Saat Ini
    this.waterLevel = 70.0; // cm
    this.initialWaterLevel = 70.0;
    this.pH = 6.80;
    this.turbidity = 6.5; // NTU
    this.temperature = 27.5; // Celsius (DS18B20)
    
    // Kondisi Tanaman (Raspberry Pi Citra)
    this.greenPixels = 850;
    this.yellowPixels = 100;
    this.brownPixels = 50;
    this.psiData = calculatePSI(this.greenPixels, this.yellowPixels, this.brownPixels);

    // Aktuator & Keadaan
    this.valveIn = false;   // normally closed
    this.valveOut = false;  // normally closed
    this.pumpCirculation = true; // Pompa sirkulasi kolam -> bak tanaman

    // Lingkungan
    this.isRaining = false;
    this.rainDetected = false; // Sensor hujan ESP32

    // Status Sistem
    this.currentState = SYSTEM_STATES.STANDBY;
    this.currentRecommendation = null;
    this.activeCycleTargetHeight = null;
    this.timeScale = 1.0; // Kecepatan simulasi: 1x, 2x, 5x, 0 = pause
    this.statusMessage = 'Sistem beroperasi normal (Standby). Pompa sirkulasi aktif.';
    this.systemLogs = [];

    // Laju Aliran (L/detik pada skala normal)
    this.drainRateLiterSec = 25.0; // L/detik saat Valve OUT buka
    this.fillRateLiterSec = 22.0;  // L/detik saat Valve IN buka
    this.rainInflowLiterSec = 8.0; // Saat hujan deras masuk ke kolam terbuka

    // Evaluasi awal Sugeno
    this.evaluateCurrentSugeno();
    this.addLog('SYSTEM_BOOT', 'ESP32 & Raspberry Pi siap. Inferensi Sugeno dimuat.');
  }

  addLog(type, message) {
    const time = new Date().toLocaleTimeString();
    const entry = { time, type, message };
    this.systemLogs.unshift(entry);
    if (this.systemLogs.length > 50) this.systemLogs.pop();
    if (this.listeners.onLog) this.listeners.onLog(entry);
  }

  getVolume(levelCm = this.waterLevel) {
    // V = 1000 * (pi * D^2 / 4) * (h / 100)
    return Number((this.crossSectionArea * (levelCm / 100) * 1000).toFixed(1));
  }

  evaluateCurrentSugeno() {
    this.psiData = calculatePSI(this.greenPixels, this.yellowPixels, this.brownPixels);
    this.currentRecommendation = evaluateSugeno(this.pH, this.turbidity, this.psiData.psi);

    // Cek apakah ada perubahan status rekomendasi
    if (this.currentState === SYSTEM_STATES.STANDBY || this.currentState === SYSTEM_STATES.RECOMMENDATION_PENDING) {
      if (this.currentRecommendation.z > 0 && !this.isRaining) {
        this.currentState = SYSTEM_STATES.RECOMMENDATION_PENDING;
        const volGanti = Number((this.getVolume() * (this.currentRecommendation.z / 100)).toFixed(0));
        this.statusMessage = `Rekomendasi SPK: Pergantian air ${this.currentRecommendation.z}% (~${volGanti} L). Menunggu konfirmasi pengelola.`;
      } else {
        this.currentState = SYSTEM_STATES.STANDBY;
        this.statusMessage = 'Kualitas air optimal. Tidak diperlukan pergantian air rutin.';
      }
    }
  }

  // Operator klik "SETUJUI REKOMENDASI"
  confirmRecommendation() {
    if (this.currentState !== SYSTEM_STATES.RECOMMENDATION_PENDING) {
      this.addLog('WARN', 'Tidak ada rekomendasi aktif yang dapat disetujui.');
      return false;
    }

    if (this.isRaining) {
      this.addLog('REJECT', 'Konfirmasi ditolak: Hujan sedang berlangsung. Pengamanan aktif.');
      this.currentState = SYSTEM_STATES.RAIN_INTERRUPTED;
      return false;
    }

    const z = this.currentRecommendation.z;
    if (z <= 0) {
      this.addLog('INFO', 'Rekomendasi 0%, tidak ada aksi yang dieksekusi.');
      return false;
    }

    // Persamaan 18: Target tinggi pengurasan hd = h0 * (1 - z / 100)
    this.initialWaterLevel = this.waterLevel;
    this.initialTurbidity = this.turbidity;
    this.initialPH = this.pH;
    this.activeCycleTargetHeight = Number((this.initialWaterLevel * (1 - z / 100)).toFixed(1));

    // Pengaman batas minimum
    if (this.activeCycleTargetHeight < this.hMin) {
      this.activeCycleTargetHeight = this.hMin;
      this.addLog('GUARD', `Target pengurasan disesuaikan ke batas aman minimum ${this.hMin} cm.`);
    }

    this.currentState = SYSTEM_STATES.DRAINING;
    this.valveOut = true;
    this.valveIn = false; // Interlock: tidak boleh terbuka bersamaan!

    this.addLog('ACTUATOR', `Konfirmasi diterima. Katup OUT dibuka. Menguras hingga ${this.activeCycleTargetHeight} cm.`);
    this.notifyUpdate();
    return true;
  }

  // Operator tolak rekomendasi
  rejectRecommendation() {
    if (this.currentState === SYSTEM_STATES.RECOMMENDATION_PENDING) {
      this.currentState = SYSTEM_STATES.STANDBY;
      this.addLog('USER', 'Rekomendasi ditolak oleh pengelola.');
      this.statusMessage = 'Rekomendasi ditolak pengelola. Sistem kembali ke mode Standby.';
      this.notifyUpdate();
    }
  }

  // Kuras Penuh Kolam untuk Perawatan / Pembersihan Fisik (Maintenance)
  startMaintenanceDrain() {
    // Jika sedang dalam proses maintenance atau kolam sudah kosong, klik tombol = mulai isi ulang
    if (this.currentState === SYSTEM_STATES.MAINTENANCE_DRAIN || this.currentState === SYSTEM_STATES.MAINTENANCE_HOLD) {
      this.finishMaintenanceAndRefill();
      return;
    }

    if (this.isRaining) {
      this.addLog('GUARD', 'Kuras penuh ditolak: Hujan sedang berlangsung. Pengamanan aktif.');
      return;
    }

    this.initialWaterLevel = this.waterLevel;
    this.initialTurbidity = this.turbidity;
    this.initialPH = this.pH;
    this.activeCycleTargetHeight = 5.0; // 5 cm (hampir kosong untuk pengurasan total dasar kolam)
    this.currentState = SYSTEM_STATES.MAINTENANCE_DRAIN;
    this.valveOut = true;
    this.valveIn = false;
    this.pumpCirculation = false; // Matikan pompa kolam agar tidak rusak/dry-run saat air kosong

    this.addLog('MAINTENANCE', 'Mode Kuras Penuh (Maintenance) aktif. Katup OUT dibuka penuh, pompa sirkulasi dipadamkan.');
    this.statusMessage = 'Mode Maintenance: Sedang menguras total air kolam hingga dasar (5 cm).';
    this.notifyUpdate();
  }

  // Pengisian Ulang Air Bersih Pasca Maintenance
  finishMaintenanceAndRefill() {
    this.valveOut = false;
    this.valveIn = true;
    this.currentState = SYSTEM_STATES.REFILLING;
    this.initialWaterLevel = this.hTarget; // Target isi kembali ke 70 cm
    this.activeCycleTargetHeight = 5.0;
    this.addLog('MAINTENANCE', 'Pembersihan kolam selesai. Pengisian air bersih baru dimulai via Katup IN.');
    this.statusMessage = 'Sedang mengisi kembali air bersih baru pasca-maintenance.';
    this.notifyUpdate();
  }

  // Toggle cuaca hujan
  setRain(isRaining) {
    this.isRaining = isRaining;
    this.rainDetected = isRaining;

    if (this.isRaining) {
      this.addLog('WEATHER', 'Sensor hujan mendeteksi air hujan basah.');

      // Jika sedang ada siklus rutin berjalan, hentikan/tunda segera (Bab 3.4.4 & Gambar 3.5)
      if (this.currentState === SYSTEM_STATES.DRAINING || this.currentState === SYSTEM_STATES.REFILLING) {
        this.currentState = SYSTEM_STATES.RAIN_INTERRUPTED;
        this.valveOut = false;
        this.valveIn = false;
        this.statusMessage = 'Siklus rutin diinterupsi oleh sensor hujan! Pengamanan aktif.';
        this.addLog('GUARD', 'Siklus rutin dihentikan: Terdeteksi hujan. Katup ditutup.');
      } else if (this.currentState === SYSTEM_STATES.RECOMMENDATION_PENDING) {
        this.currentState = SYSTEM_STATES.RAIN_INTERRUPTED;
        this.statusMessage = 'Rekomendasi ditunda: Hujan terdeteksi.';
      }
    } else {
      this.addLog('WEATHER', 'Hujan reda. Sensor hujan kering (Interlock nonaktif).');
      if (this.currentState === SYSTEM_STATES.RAIN_INTERRUPTED || this.currentState === SYSTEM_STATES.STANDBY) {
        this.currentState = SYSTEM_STATES.STANDBY;
        this.statusMessage = 'Hujan nonaktif. Sistem evaluasi rekomendasi aktif kembali.';
      }
      this.evaluateCurrentSugeno();
    }
    this.notifyUpdate();
  }

  // Update loop simulasi per detik / per frame
  update(deltaTimeSeconds) {
    if (this.timeScale === 0) return; // Paused
    const dt = deltaTimeSeconds * this.timeScale;

    // 1. Efek air hujan jika aktif
    if (this.isRaining) {
      const addedLiters = this.rainInflowLiterSec * dt;
      // Konversi Liter ke kenaikan cm: deltaH = addedLiters / (1000 * Area) * 100
      const deltaH = (addedLiters / (this.crossSectionArea * 1000)) * 100;
      this.waterLevel = Math.min(this.hWall, this.waterLevel + deltaH);

      // Hujan sedikit mengencerkan kekeruhan dan menurunkan pH menuju sedikit asam (hujan tipikal ~6.2)
      this.pH = Math.max(5.5, this.pH - 0.005 * dt);
      this.turbidity = Math.max(2.0, this.turbidity - 0.02 * dt);
    }

    // 2. Pengaman Luapan Darurat (Batas Luap hLuap = 95 cm)
    if (this.waterLevel >= this.hLuap && this.currentState !== SYSTEM_STATES.EMERGENCY_OVERFLOW) {
      this.currentState = SYSTEM_STATES.EMERGENCY_OVERFLOW;
      this.valveIn = false;
      this.valveOut = true; // Buka katup buang darurat
      this.addLog('EMERGENCY', `PERINGATAN LUAPAN! Level ${this.waterLevel.toFixed(1)} cm melampaui ${this.hLuap} cm. Katup OUT dibuka darurat.`);
      this.statusMessage = 'PENGURASAN PENGAMAN AKTIF! Menguras luapan air hujan hingga level aman.';
    }

    // Eksekusi State Machine
    switch (this.currentState) {
      case SYSTEM_STATES.EMERGENCY_OVERFLOW: {
        const drainedLiters = this.drainRateLiterSec * 1.5 * dt;
        const deltaH = (drainedLiters / (this.crossSectionArea * 1000)) * 100;
        this.waterLevel = Math.max(this.hTarget, this.waterLevel - deltaH);

        // Jika sudah kembali ke batas pemulihan (target + 2 cm)
        if (this.waterLevel <= this.hTarget + 2.0) {
          this.valveOut = false;
          this.currentState = this.isRaining ? SYSTEM_STATES.RAIN_INTERRUPTED : SYSTEM_STATES.STANDBY;
          this.addLog('GUARD', `Pengurasan darurat selesai. Level air kembali aman (${this.waterLevel.toFixed(1)} cm).`);
          this.statusMessage = 'Level aman tercapai. Katup darurat ditutup kembali.';
        }
        break;
      }

      case SYSTEM_STATES.MAINTENANCE_DRAIN: {
        const drainedLiters = this.drainRateLiterSec * 1.6 * dt;
        const deltaH = (drainedLiters / (this.crossSectionArea * 1000)) * 100;
        this.waterLevel = Math.max(5.0, this.waterLevel - deltaH);

        this.statusMessage = `Sedang kuras penuh (Maintenance): Level ${this.waterLevel.toFixed(1)} cm -> Target dasar 5.0 cm`;

        // Capai dasar kolam (5.0 cm)
        if (this.waterLevel <= 5.1) {
          this.valveOut = false;
          this.currentState = SYSTEM_STATES.MAINTENANCE_HOLD;
          this.addLog('MAINTENANCE', 'Kolam berhasil dikuras penuh (5.0 cm). Kolam siap untuk pembersihan lumpur / perawatan.');
          this.statusMessage = 'Kolam kosong (Maintenance). Klik tombol lagi untuk mengisi ulang air bersih.';
        }
        break;
      }

      case SYSTEM_STATES.MAINTENANCE_HOLD: {
        // Kolam kosong menunggu instruksi isi ulang setelah pembersihan
        break;
      }

      case SYSTEM_STATES.DRAINING: {
        const drainedLiters = this.drainRateLiterSec * dt;
        const deltaH = (drainedLiters / (this.crossSectionArea * 1000)) * 100;
        this.waterLevel = Math.max(this.hMin, this.waterLevel - deltaH);

        this.statusMessage = `Sedang menguras: Level ${this.waterLevel.toFixed(1)} cm -> Target ${this.activeCycleTargetHeight} cm`;

        // Capai target pengurasan
        if (this.waterLevel <= this.activeCycleTargetHeight + 0.1) {
          this.valveOut = false;
          this.valveIn = true; // Mulai pengisian air bersih
          this.currentState = SYSTEM_STATES.REFILLING;
          this.addLog('ACTUATOR', `Target pengurasan tercapai (${this.waterLevel.toFixed(1)} cm). Katup OUT tutup, Katup IN buka air bersih.`);
        }
        break;
      }

      case SYSTEM_STATES.REFILLING: {
        const filledLiters = this.fillRateLiterSec * dt;
        const deltaH = (filledLiters / (this.crossSectionArea * 1000)) * 100;
        const targetFill = this.initialWaterLevel && this.initialWaterLevel > 20 ? this.initialWaterLevel : this.hTarget;
        this.waterLevel = Math.min(targetFill, this.waterLevel + deltaH);

        // Progres pengisian air bersih dari target kuras ke level target normal (0.0 sampai 1.0)
        const baseLevel = this.activeCycleTargetHeight || 5.0;
        const totalRefillDist = Math.max(1.0, targetFill - baseLevel);
        const currentRefillDone = Math.max(0.0, this.waterLevel - baseLevel);
        const progress = Math.min(1.0, Math.max(0.0, currentRefillDone / totalRefillDist));

        // Air bersih baru mengencerkan kekeruhan dan menstabilkan pH secara dinamis
        const initTurb = this.initialTurbidity !== undefined ? this.initialTurbidity : 40.0;
        const initPH = this.initialPH !== undefined ? this.initialPH : 6.0;

        // Kekeruhan turun dinamis ke kondisi jernih (5.0 NTU)
        this.turbidity = Number((initTurb + (5.0 - initTurb) * progress).toFixed(1));
        // pH kembali dinamis ke netral optimal (6.90)
        this.pH = Number((initPH + (6.90 - initPH) * progress).toFixed(2));

        this.statusMessage = `Sedang mengisi air bersih: Level ${this.waterLevel.toFixed(1)} cm | Kekeruhan: ${this.turbidity.toFixed(1)} NTU | pH: ${this.pH.toFixed(2)}`;

        // Capai target pengisian kembali
        if (this.waterLevel >= targetFill - 0.1) {
          this.valveIn = false;
          this.pumpCirculation = true; // Pompa sirkulasi aktif kembali
          this.turbidity = 5.0; // Stabilkan ke jernih ideal
          this.pH = 6.90;      // Stabilkan ke netral ideal
          this.currentState = SYSTEM_STATES.CYCLE_COMPLETE;
          this.addLog('SUCCESS', `Siklus pengisian air selesai! Ketinggian ${this.waterLevel.toFixed(1)} cm, Kekeruhan pulih ke ${this.turbidity} NTU, pH ${this.pH}. Pompa aktif.`);
          this.statusMessage = 'Pengisian selesai. Kualitas air kolam optimal dan pompa sirkulasi aktif kembali.';

          // Kembali ke standby setelah 3 detik dan evaluasi ulang Sugeno
          setTimeout(() => {
            if (this.currentState === SYSTEM_STATES.CYCLE_COMPLETE) {
              this.currentState = SYSTEM_STATES.STANDBY;
              this.evaluateCurrentSugeno();
              this.notifyUpdate();
            }
          }, 3000);
        }
        break;
      }

      case SYSTEM_STATES.STANDBY:
      default: {
        // Natural biological drift kecil jika sistem dibiarkan (gameplay realism)
        // Ikan nila mengeluarkan kotoran -> kekeruhan sedikit naik sangat lambat
        this.turbidity = Math.min(80, this.turbidity + 0.005 * dt);
        break;
      }
    }

    this.notifyUpdate();
  }

  // Set Manual Parameter dari Slider
  setWaterParameters(pH, turbidity) {
    if (pH !== undefined) this.pH = Math.max(0, Math.min(14, Number(pH)));
    if (turbidity !== undefined) this.turbidity = Math.max(0, Math.min(100, Number(turbidity)));
    this.evaluateCurrentSugeno();
    this.notifyUpdate();
  }

  setWaterLevel(levelCm) {
    if (levelCm !== undefined) {
      this.waterLevel = Math.max(this.hMin, Math.min(this.hWall, Number(levelCm)));
      this.initialWaterLevel = this.waterLevel;
      this.evaluateCurrentSugeno();
      this.notifyUpdate();
    }
  }

  setPlantPixels(green, yellow, brown) {
    this.greenPixels = Math.max(0, Number(green));
    this.yellowPixels = Math.max(0, Number(yellow));
    this.brownPixels = Math.max(0, Number(brown));
    this.evaluateCurrentSugeno();
    this.notifyUpdate();
  }

  notifyUpdate() {
    if (this.listeners.onUpdate) {
      this.listeners.onUpdate(this);
    }
  }

  // Reset ke Kondisi Ideal Awal
  resetToDefault() {
    this.waterLevel = 70.0;
    this.initialWaterLevel = 70.0;
    this.pH = 6.80;
    this.turbidity = 5.0;
    this.temperature = 27.5;
    this.greenPixels = 880;
    this.yellowPixels = 90;
    this.brownPixels = 30;
    this.isRaining = false;
    this.rainDetected = false;
    this.valveIn = false;
    this.valveOut = false;
    this.pumpCirculation = true;
    this.currentState = SYSTEM_STATES.STANDBY;
    this.evaluateCurrentSugeno();
    this.addLog('RESET', 'Semua parameter dikembalikan ke kondisi acuan Eco Farm UNNES.');
    this.notifyUpdate();
  }
}
