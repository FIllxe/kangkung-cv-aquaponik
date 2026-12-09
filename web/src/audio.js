/**
 * AUDIO ENGINE BERBASIS WEB AUDIO API
 * Efek suara simulasi mandiri (Noise synthesis untuk air, pompa, hujan, & relay click)
 */

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.isMuted = true; // Muted by default agar tidak mengagetkan user
    this.rainGain = null;
    this.pumpGain = null;
    this.waterFlowGain = null;
  }

  init() {
    if (this.ctx) return;
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AudioContext();

    // 1. Noise Generator untuk Hujan
    this.createRainSound();

    // 2. Hum Pompa Sirkulasi
    this.createPumpSound();

    // 3. Suara Aliran Air Katup
    this.createWaterFlowSound();
  }

  toggleMute() {
    if (!this.ctx) this.init();
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    this.isMuted = !this.isMuted;
    if (this.isMuted) {
      if (this.rainGain) this.rainGain.gain.setValueAtTime(0, this.ctx.currentTime);
      if (this.pumpGain) this.pumpGain.gain.setValueAtTime(0, this.ctx.currentTime);
      if (this.waterFlowGain) this.waterFlowGain.gain.setValueAtTime(0, this.ctx.currentTime);
    } else {
      if (this.pumpGain) this.pumpGain.gain.setValueAtTime(0.08, this.ctx.currentTime);
    }
    return !this.isMuted;
  }

  createRainSound() {
    if (!this.ctx) return;
    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1; // White noise
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    // Filter agar mirip suara gemericik air hujan
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, this.ctx.currentTime);

    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.setValueAtTime(0, this.ctx.currentTime);

    noise.connect(filter);
    filter.connect(this.rainGain);
    this.rainGain.connect(this.ctx.destination);
    noise.start();
  }

  createPumpSound() {
    if (!this.ctx) return;
    // Low frequency drone 60Hz hum untuk motor pompa
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(65, this.ctx.currentTime);

    this.pumpGain = this.ctx.createGain();
    this.pumpGain.gain.setValueAtTime(0, this.ctx.currentTime);

    osc.connect(this.pumpGain);
    this.pumpGain.connect(this.ctx.destination);
    osc.start();
  }

  createWaterFlowSound() {
    if (!this.ctx) return;
    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1200, this.ctx.currentTime);
    filter.Q.setValueAtTime(1.5, this.ctx.currentTime);

    this.waterFlowGain = this.ctx.createGain();
    this.waterFlowGain.gain.setValueAtTime(0, this.ctx.currentTime);

    noise.connect(filter);
    filter.connect(this.waterFlowGain);
    this.waterFlowGain.connect(this.ctx.destination);
    noise.start();
  }

  setRainActive(active) {
    if (!this.ctx || this.isMuted || !this.rainGain) return;
    const target = active ? 0.22 : 0;
    this.rainGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.4);
  }

  setFlowActive(active) {
    if (!this.ctx || this.isMuted || !this.waterFlowGain) return;
    const target = active ? 0.18 : 0;
    this.waterFlowGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.2);
  }

  playRelayClick() {
    if (!this.ctx || this.isMuted) return;
    // Click transient
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(2200, this.ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(100, this.ctx.currentTime + 0.03);

    gain.gain.setValueAtTime(0.3, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.03);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + 0.035);
  }
}

export const sound = new SoundEngine();
