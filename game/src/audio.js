// Emberwind Courier — synthesized sound. No audio files: the engine
// is a pair of oscillators and filtered noise, rings chime, arrivals
// thud, and the stall warning mutters. Everything starts on the
// pilot's first key or click, as browsers require.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
  }

  wake() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(ctx.destination);

    // Engine: low sawtooth through a soft low-pass, pitch follows RPM.
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 62;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(engineFilter).connect(this.engineGain).connect(this.master);
    this.engineOsc.start();

    // Wind: looped noise buffer, loudness follows airspeed.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.72 + white * 0.28; // brown-ish
      data[i] = last * 1.6;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    noise.connect(windFilter).connect(this.windGain).connect(this.master);
    noise.start();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  }

  // Called every frame while flying.
  fly(throttle, speedKt, running) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = running ? 52 + throttle * 78 : 0;
    this.engineOsc.frequency.setTargetAtTime(Math.max(30, rpm), t, 0.08);
    this.engineGain.gain.setTargetAtTime(running ? 0.028 + throttle * 0.05 : 0, t, 0.1);
    this.windGain.gain.setTargetAtTime(
      running ? Math.min(0.09, Math.max(0, speedKt - 60) * 0.00075) : 0, t, 0.15);
  }

  tone(freq, dur, type, gain, when = 0, slideTo = null) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const t0 = ctx.currentTime + when;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  ring() { this.tone(880, 0.35, 'sine', 0.16); this.tone(1318, 0.5, 'sine', 0.12, 0.07); }
  bounce() { this.tone(96, 0.28, 'triangle', 0.3, 0, 52); }
  stall() { this.tone(220, 0.16, 'square', 0.05); this.tone(220, 0.16, 'square', 0.05, 0.2); }
  landed() {
    this.tone(523, 0.4, 'sine', 0.14);
    this.tone(659, 0.4, 'sine', 0.14, 0.13);
    this.tone(784, 0.7, 'sine', 0.16, 0.26);
  }
  lost() { this.tone(330, 0.9, 'triangle', 0.18, 0, 110); }
  click() { this.tone(660, 0.08, 'sine', 0.08); }
}
