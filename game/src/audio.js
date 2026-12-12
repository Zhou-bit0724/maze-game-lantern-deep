// Every sound is synthesized with WebAudio — no audio files, no network.
// A soft stone-hall ambience under small, readable feedback tones.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.ambientNodes = null;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    return true;
  }

  tone(freq, { type = 'sine', dur = 0.18, gain = 0.16, slide = 0, delay = 0 } = {}) {
    if (this.muted || !this.ensure()) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  noise({ dur = 0.12, gain = 0.1, freq = 900, delay = 0 } = {}) {
    if (this.muted || !this.ensure()) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.value = freq; filter.Q.value = 0.8;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(g).connect(this.master);
    src.start(t0);
  }

  step() { this.noise({ dur: 0.05, gain: 0.035, freq: 420 + Math.random() * 160 }); }
  bump() { this.tone(95, { type: 'triangle', dur: 0.1, gain: 0.12, slide: -35 }); }
  firefly() { this.tone(1320, { dur: 0.22, gain: 0.1 }); this.tone(1980, { dur: 0.3, gain: 0.07, delay: 0.07 }); }
  keyPickup() { [880, 1174, 1568].forEach((f, i) => this.tone(f, { type: 'triangle', dur: 0.24, gain: 0.11, delay: i * 0.08 })); }
  doorOpen() {
    this.noise({ dur: 0.5, gain: 0.12, freq: 240 });
    this.tone(196, { type: 'triangle', dur: 0.55, gain: 0.13, slide: 60 });
    this.tone(784, { dur: 0.3, gain: 0.07, delay: 0.32 });
  }
  locked() { this.tone(220, { type: 'square', dur: 0.09, gain: 0.05 }); this.tone(185, { type: 'square', dur: 0.12, gain: 0.05, delay: 0.1 }); }
  trap() { this.noise({ dur: 0.22, gain: 0.16, freq: 1600 }); this.tone(140, { type: 'sawtooth', dur: 0.28, gain: 0.09, slide: -70 }); }
  wraith() { this.tone(740, { type: 'sine', dur: 0.65, gain: 0.13, slide: -480 }); this.noise({ dur: 0.5, gain: 0.07, freq: 1100 }); }
  compass() { this.tone(1046, { dur: 0.35, gain: 0.09 }); this.tone(1568, { dur: 0.45, gain: 0.06, delay: 0.1 }); }
  win() {
    [523, 659, 784, 1046, 1318].forEach((f, i) =>
      this.tone(f, { type: 'triangle', dur: 0.5, gain: 0.13, delay: i * 0.13 }));
    this.noise({ dur: 0.7, gain: 0.04, freq: 3200, delay: 0.2 });
  }
  click() { this.tone(660, { type: 'triangle', dur: 0.07, gain: 0.07 }); }

  startAmbient() {
    if (this.muted || !this.ensure() || this.ambientNodes) return;
    const ctx = this.ctx;
    const gain = ctx.createGain();
    gain.gain.value = 0.028;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 320;
    const oscA = ctx.createOscillator(); oscA.type = 'sine'; oscA.frequency.value = 110;
    const oscB = ctx.createOscillator(); oscB.type = 'sine'; oscB.frequency.value = 164.8;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.012;
    lfo.connect(lfoGain).connect(gain.gain);
    oscA.connect(filter); oscB.connect(filter);
    filter.connect(gain).connect(this.master);
    oscA.start(); oscB.start(); lfo.start();
    this.ambientNodes = { gain, oscA, oscB, lfo };
  }

  setMuted(muted) {
    this.muted = muted;
    if (muted && this.ambientNodes) {
      const n = this.ambientNodes;
      n.gain.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.15);
      setTimeout(() => { try { n.oscA.stop(); n.oscB.stop(); n.lfo.stop(); } catch { /* already stopped */ } }, 250);
      this.ambientNodes = null;
    } else if (!muted) {
      this.startAmbient();
    }
  }
}
