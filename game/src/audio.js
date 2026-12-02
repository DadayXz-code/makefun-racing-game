// audio.js — all sound is synthesised with WebAudio: no audio files, no network.
// Engine hum, tyre skid, countdown beeps, lap chime and a finish fanfare.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.skidSrc = null;
    this.skidGain = null;
    this.muted = false;
    this.unlocked = false;
  }

  // Must be called from a user gesture (key or click) at least once.
  unlock() {
    if (this.unlocked) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.45;
      this.master.connect(this.ctx.destination);

      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc1.type = 'sawtooth';
      this.engineOsc1.frequency.value = 55;
      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'square';
      this.engineOsc2.frequency.value = 82;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 900;
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineOsc1.connect(lp);
      this.engineOsc2.connect(lp);
      lp.connect(this.engineGain);
      this.engineGain.connect(this.master);
      this.engineOsc1.start();
      this.engineOsc2.start();

      // Looping noise buffer for tyre skid.
      const len = this.ctx.sampleRate;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.skidSrc = this.ctx.createBufferSource();
      this.skidSrc.buffer = buf;
      this.skidSrc.loop = true;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1100;
      bp.Q.value = 0.8;
      this.skidGain = this.ctx.createGain();
      this.skidGain.gain.value = 0;
      this.skidSrc.connect(bp);
      bp.connect(this.skidGain);
      this.skidGain.connect(this.master);
      this.skidSrc.start();

      this.unlocked = true;
    } catch (e) {
      this.ctx = null;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.45, this.ctx.currentTime, 0.05);
    }
    return this.muted;
  }

  // Called every frame while racing: engine pitch follows speed, skid follows slip.
  update(speedRatio, throttle, slip) {
    if (!this.ctx || !this.unlocked) return;
    const t = this.ctx.currentTime;
    const f = 52 + speedRatio * 175;
    this.engineOsc1.frequency.setTargetAtTime(f, t, 0.06);
    this.engineOsc2.frequency.setTargetAtTime(f * 1.5 + 3, t, 0.06);
    const target = throttle > 0 ? 0.05 + speedRatio * 0.075 : 0.02;
    this.engineGain.gain.setTargetAtTime(target, t, 0.08);
    this.skidGain.gain.setTargetAtTime(Math.min(0.16, Math.max(0, slip) * 0.14), t, 0.05);
  }

  beep(freq, dur = 0.12, type = 'sine', vol = 0.3, when = 0) {
    if (!this.ctx || !this.unlocked) return;
    const t0 = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  countdownTick(final) {
    this.beep(final ? 880 : 440, final ? 0.45 : 0.14, 'square', 0.22);
  }

  lapChime() {
    this.beep(660, 0.14, 'sine', 0.3, 0);
    this.beep(880, 0.22, 'sine', 0.3, 0.12);
  }

  scrape() {
    this.beep(190, 0.09, 'sawtooth', 0.12);
  }

  fanfare() {
    const notes = [523, 659, 784, 1047, 784, 1047];
    notes.forEach((n, i) => this.beep(n, 0.22, 'triangle', 0.3, i * 0.13));
  }

  click() {
    this.beep(740, 0.06, 'sine', 0.18);
  }
}
