/**
 * SUBSISTEM KAMERA RASPBERRY PI 4 & PENGOLAHAN CITRA TANAMAN
 * Simulasi Pengolahan Citra Berbasis Warna HSV (Green, Yellow, Brown)
 * Sesuai Bab 2.2.2 & 3.4.2 Proposal
 */

import { calculatePSI } from './fuzzy.js';

export class TopDownCameraSimulation {
  constructor(canvasElement, onPSIChanged) {
    this.canvas = canvasElement;
    this.ctx = canvasElement.getContext('2d');
    this.onPSIChanged = onPSIChanged;

    this.viewMode = 'rgb'; // 'rgb' atau 'mask'
    this.leafClusterCount = 48; // Jumlah kluster daun tanaman di bak tanam
    this.clusters = [];

    // Rasio kesehatan daun default
    this.healthState = {
      greenRatio: 0.85,
      yellowRatio: 0.10,
      brownRatio: 0.05
    };

    this.initClusters();
    this.render();
  }

  initClusters() {
    this.clusters = [];
    const w = this.canvas.width;
    const h = this.canvas.height;

    // Grid distribusi acak teratur untuk mensimulasikan tanaman di rockwool / bak
    const cols = 8;
    const rows = 6;
    const cellW = w / cols;
    const cellH = h / rows;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = (c + 0.5) * cellW + (Math.random() - 0.5) * (cellW * 0.4);
        const cy = (r + 0.5) * cellH + (Math.random() - 0.5) * (cellH * 0.4);
        const leafCount = 4 + Math.floor(Math.random() * 4);
        const leaves = [];

        for (let i = 0; i < leafCount; i++) {
          const angle = (Math.PI * 2 / leafCount) * i + (Math.random() - 0.5) * 0.4;
          const length = 22 + Math.random() * 14;
          const width = 10 + Math.random() * 6;
          leaves.push({ angle, length, width });
        }

        this.clusters.push({
          x: cx,
          y: cy,
          leaves,
          clusterHealth: Math.random() // Nilai unik per tanaman
        });
      }
    }
  }

  setHealth(greenRatio, yellowRatio, brownRatio) {
    const total = greenRatio + yellowRatio + brownRatio;
    this.healthState = {
      greenRatio: greenRatio / total,
      yellowRatio: yellowRatio / total,
      brownRatio: brownRatio / total
    };
    this.render();
  }

  toggleViewMode() {
    this.viewMode = this.viewMode === 'rgb' ? 'mask' : 'rgb';
    this.render();
    return this.viewMode;
  }

  render() {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;

    // Bersihkan canvas / background bak tanam
    if (this.viewMode === 'rgb') {
      // Background air bernutrisi & media tanam netpot
      ctx.fillStyle = '#1c241e';
      ctx.fillRect(0, 0, w, h);

      // Gambar garis-garis pipa hidroponik / talang air
      ctx.strokeStyle = '#2b362e';
      ctx.lineWidth = 4;
      for (let y = 30; y < h; y += 45) {
        ctx.beginPath();
        ctx.moveTo(10, y);
        ctx.lineTo(w - 10, y);
        ctx.stroke();
      }
    } else {
      // Mode Masking HSV: Background hitam total
      ctx.fillStyle = '#0a0a0c';
      ctx.fillRect(0, 0, w, h);
    }

    let greenCount = 0;
    let yellowCount = 0;
    let brownCount = 0;

    // Render setiap kluster tanaman
    this.clusters.forEach((cluster) => {
      // Tentukan kondisi warna tiap kluster
      const rand = cluster.clusterHealth;
      let leafColorRGB = '#2ecc71';
      let leafColorMask = '#00ff44'; // Green mask
      let category = 'green';

      if (rand < this.healthState.brownRatio) {
        // Daun Nekrosis (Cokelat)
        leafColorRGB = '#8B4513';
        leafColorMask = '#ff0055'; // Pinkish-Red Mask
        category = 'brown';
      } else if (rand < this.healthState.brownRatio + this.healthState.yellowRatio) {
        // Daun Klorosis (Kuning)
        leafColorRGB = '#f1c40f';
        leafColorMask = '#ffee00'; // Yellow Mask
        category = 'yellow';
      } else {
        // Daun Sehat (Hijau)
        leafColorRGB = '#27ae60';
        leafColorMask = '#00ff44'; // Green Mask
        category = 'green';
      }

      // Gambar helai daun lonjong khas tanaman
      cluster.leaves.forEach((leaf) => {
        ctx.save();
        ctx.translate(cluster.x, cluster.y);
        ctx.rotate(leaf.angle);

        ctx.beginPath();
        // Bentuk daun tanaman (tapered ellipse)
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(leaf.width, leaf.length * 0.4, 0, leaf.length);
        ctx.quadraticCurveTo(-leaf.width, leaf.length * 0.4, 0, 0);

        if (this.viewMode === 'rgb') {
          // Gradient natural daun
          const grad = ctx.createLinearGradient(0, 0, 0, leaf.length);
          grad.addColorStop(0, leafColorRGB);
          grad.addColorStop(1, category === 'brown' ? '#5a2d0c' : (category === 'yellow' ? '#d4ac0d' : '#1e8449'));
          ctx.fillStyle = grad;
          ctx.fill();

          // Tulang daun
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(0, leaf.length * 0.9);
          ctx.stroke();
        } else {
          // Solid mask untuk Computer Vision
          ctx.fillStyle = leafColorMask;
          ctx.fill();
        }

        ctx.restore();

        // Akumulasi piksel aproksimasi
        const approxPixels = Math.round(leaf.length * leaf.width * 0.8);
        if (category === 'green') greenCount += approxPixels;
        else if (category === 'yellow') yellowCount += approxPixels;
        else brownCount += approxPixels;
      });
    });

    // Hitung PSI aktual berdasarkan piksel
    const psiResult = calculatePSI(greenCount, yellowCount, brownCount);

    // Overlay OSD Kamera (CCTV / Computer Vision Metadata)
    this.drawCameraOSD(ctx, w, h, psiResult);

    if (this.onPSIChanged) {
      this.onPSIChanged(psiResult, greenCount, yellowCount, brownCount);
    }
  }

  drawCameraOSD(ctx, w, h, psiResult) {
    ctx.save();
    // Border HUD
    ctx.strokeStyle = this.viewMode === 'rgb' ? 'rgba(0, 255, 200, 0.3)' : 'rgba(255, 230, 0, 0.5)';
    ctx.lineWidth = 1;
    ctx.strokeRect(6, 6, w - 12, h - 12);

    // Corner crosshairs
    const len = 12;
    ctx.beginPath();
    // Top-left
    ctx.moveTo(6, 6 + len); ctx.lineTo(6, 6); ctx.lineTo(6 + len, 6);
    // Top-right
    ctx.moveTo(w - 6 - len, 6); ctx.lineTo(w - 6, 6); ctx.lineTo(w - 6, 6 + len);
    // Bottom-left
    ctx.moveTo(6, h - 6 - len); ctx.lineTo(6, h - 6); ctx.lineTo(6 + len, h - 6);
    // Bottom-right
    ctx.moveTo(w - 6 - len, h - 6); ctx.lineTo(w - 6, h - 6); ctx.lineTo(w - 6, h - 6 - len);
    ctx.stroke();

    // Text OSD
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.fillStyle = '#00ffcc';
    ctx.fillText(`CAM-01: RPi 4 TOP-DOWN [${this.viewMode.toUpperCase()}]`, 14, 20);

    ctx.fillStyle = '#ffffff';
    const now = new Date();
    const timeStr = now.toLocaleTimeString() + `.${Math.floor(now.getMilliseconds() / 100)}`;
    ctx.fillText(`FPS: 30 | ${timeStr}`, w - 150, 20);

    // Badge status PSI
    let psiBadgeColor = '#2ecc71';
    let label = 'RENDAH (SEHAT)';
    if (psiResult.psi >= 50) {
      psiBadgeColor = '#e74c3c';
      label = 'TINGGI (STRES KRITIS)';
    } else if (psiResult.psi > 20) {
      psiBadgeColor = '#f39c12';
      label = 'SEDANG (KLOROSIS)';
    }

    ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.fillRect(10, h - 34, w - 20, 24);

    ctx.fillStyle = psiBadgeColor;
    ctx.fillText(`PSI: ${psiResult.psi.toFixed(1)} (${label})`, 16, h - 18);

    ctx.fillStyle = '#aaaaaa';
    ctx.fillText(`G:${psiResult.greenPercent.toFixed(0)}% Y:${psiResult.yellowPercent.toFixed(0)}% B:${psiResult.brownPercent.toFixed(0)}%`, w - 155, h - 18);

    ctx.restore();
  }
}
