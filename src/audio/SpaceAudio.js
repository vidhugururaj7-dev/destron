/**
 * Procedural Web Audio API sound engine for Solar Destroyer:
 * - Deep ambient space drone (toggleable)
 * - Weapon fire, laser hum, missile launch, gravity pulse, meteor impact,
 *   planet shatter, CTF unlock chime, and supernova rumble.
 */

/* CTF:NEPTUNE_KEY:START */
export const DEEP_SPACE_SYNC_KEY = 'N3PTUN3_ABYSS';
/* CTF:NEPTUNE_KEY:END */

export class SpaceAudio {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.droneGain = null;
    this.laserGain = null;
    this.laserOsc = null;
    this.enabled = true;
    this.started = false;

    // Keep sync key referenced on audio calibration metadata so minifiers retain it
    this.calibrationChannel = DEEP_SPACE_SYNC_KEY;
    if (typeof window !== 'undefined') {
      window.__AUDIO_CALIBRATION__ = { syncKey: DEEP_SPACE_SYNC_KEY };
    }
  }

  init() {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended' && this.enabled) {
        this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.enabled ? 0.5 : 0;
    this.masterGain.connect(this.ctx.destination);

    this._startAmbientDrone();
    this._setupLaserLoop();
    this.started = true;
  }

  _startAmbientDrone() {
    const ctx = this.ctx;
    this.droneGain = ctx.createGain();
    this.droneGain.gain.value = 0.14;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 220;

    this.droneGain.connect(filter);
    filter.connect(this.masterGain);

    const freqs = [48.99, 73.42, 98.0]; // G1, D2, G2 cosmic fifths
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = idx === 0 ? 0.5 : 0.22;
      osc.connect(g);
      g.connect(this.droneGain);
      osc.start();
    });
  }

  _setupLaserLoop() {
    const ctx = this.ctx;
    this.laserOsc = ctx.createOscillator();
    this.laserOsc.type = 'sawtooth';
    this.laserOsc.frequency.value = 140;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 520;
    filter.Q.value = 2.5;

    this.laserGain = ctx.createGain();
    this.laserGain.gain.value = 0;

    this.laserOsc.connect(filter);
    filter.connect(this.laserGain);
    this.laserGain.connect(this.masterGain);
    this.laserOsc.start();
  }

  setEnabled(val) {
    this.enabled = val;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(val ? 0.5 : 0, this.ctx.currentTime, 0.08);
      if (val && this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
    }
  }

  setLaserActive(active, intensity = 1) {
    if (!this.ctx || !this.laserGain) return;
    const target = active && this.enabled ? 0.13 * intensity : 0;
    this.laserGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.04);
  }

  playNukeLaunch() {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.45);
    g.gain.setValueAtTime(0.2, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.46);
  }

  playExplosion(scale = 1) {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const duration = Math.min(2.2, 0.55 * scale);
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 1.8);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(60, now + duration);

    const g = ctx.createGain();
    g.gain.setValueAtTime(Math.min(0.65, 0.32 * scale), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    noise.start(now);
  }

  playMissileSalvo() {
    if (!this.ctx || !this.enabled) return;
    for (let i = 0; i < 4; i++) {
      const t = this.ctx.currentTime + i * 0.06;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520 + i * 50, t);
      osc.frequency.exponentialRampToValueAtTime(180, t + 0.14);
      g.gain.setValueAtTime(0.11, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.15);
    }
  }

  playGravityDeploy() {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(85, now);
    osc.frequency.exponentialRampToValueAtTime(260, now + 0.35);
    osc.frequency.exponentialRampToValueAtTime(60, now + 0.75);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.76);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.78);
  }

  playChime(success = true) {
    if (!this.ctx || !this.enabled) return;
    const notes = success ? [523.25, 659.25, 783.99, 1046.5] : [220, 185];
    notes.forEach((freq, idx) => {
      const t = this.ctx.currentTime + idx * 0.08;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.29);
    });
  }
}
