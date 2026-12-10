// A synthesized engine for the car you drive: the firing frequency follows the rpm, every model has
// its own voice (cylinders, bite, low end) and the exhaust makes it louder (+50% / +150%).
import { ENGINE, EXHAUST } from '../config.js';

function curve(k) {
  const n = 1024, c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = ((1 + k) * x) / (1 + k * Math.abs(x)); }
  return c;
}

export class EngineSound {
  constructor(audio) { this.a = audio; this.on = false; }

  start(model, exhaust) {
    const a = this.a;
    a.ensure?.();
    if (!a.ctx) return;
    if (this.on && this.model === model && this.exhaust === exhaust) return;
    this.stop(true);
    const ctx = a.ctx, v = ENGINE[model] || ENGINE.city;
    this.v = v; this.model = model; this.exhaust = exhaust;
    this.out = ctx.createGain(); this.out.gain.value = 0;
    this.filter = ctx.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.Q.value = 3;
    this.shaper = ctx.createWaveShaper(); this.shaper.curve = curve(v.drive + exhaust * 4);
    const mix = ctx.createGain(); mix.gain.value = 0.6;
    const osc = (type, gain) => { const o = ctx.createOscillator(); o.type = type; const g = ctx.createGain(); g.gain.value = gain; o.connect(g); g.connect(mix); o.start(); return o; };
    this.o1 = osc('sawtooth', 0.55);
    this.o2 = osc('square', 0.25);
    this.o3 = osc('triangle', v.sub);
    // rumble: noise around the firing frequency
    const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = ctx.createBufferSource(); this.noise.buffer = buf; this.noise.loop = true;
    this.nf = ctx.createBiquadFilter(); this.nf.type = 'bandpass'; this.nf.Q.value = 1.2;
    const ng = ctx.createGain(); ng.gain.value = 0.35 + exhaust * 0.15;
    this.noise.connect(this.nf); this.nf.connect(ng); ng.connect(mix); this.noise.start();
    mix.connect(this.shaper); this.shaper.connect(this.filter); this.filter.connect(this.out); this.out.connect(a.sfxGain);
    this.on = true;
  }

  update(rpm, throttle, limiter) {
    if (!this.on) return;
    const v = this.v, t = this.a.ctx.currentTime;
    const fire = (rpm / 60) * (v.cyl / 2);
    this.o1.frequency.setTargetAtTime(fire, t, 0.03);
    this.o2.frequency.setTargetAtTime(fire * 0.5, t, 0.03);
    this.o3.frequency.setTargetAtTime(fire * 0.25, t, 0.03);
    this.nf.frequency.setTargetAtTime(fire * 1.5, t, 0.04);
    const load = (0.55 + 0.45 * throttle) * (0.65 + 0.35 * (rpm / v.redline));
    const vol = v.vol * EXHAUST.loud[this.exhaust || 0] * load * (limiter ? 1.1 : 1);
    this.out.gain.setTargetAtTime(Math.min(0.42, vol), t, 0.05);
    this.filter.frequency.setTargetAtTime(v.cut * (0.55 + rpm / v.redline) * (1 + 0.3 * (this.exhaust || 0)), t, 0.05);
  }

  /** A backfire: crack and thump (louder with a better exhaust). */
  pop() {
    const a = this.a;
    if (!this.on || !a.ctx) return;
    const t = a.ctx.currentTime, k = EXHAUST.loud[this.exhaust || 0] / 2.5;
    a.noise(t, 0.06, { vol: 0.25 * k, freq: 2200, q: 0.8 });
    a.tone(70 + Math.random() * 30, t, 0.08, { type: 'square', vol: 0.18 * k, slide: -30 });
  }

  stop(now = false) {
    if (!this.on) return;
    this.on = false;
    const t = this.a.ctx.currentTime, nodes = [this.o1, this.o2, this.o3, this.noise], out = this.out;
    out.gain.setTargetAtTime(0, t, now ? 0.01 : 0.15);
    setTimeout(() => { for (const n of nodes) { try { n.stop(); } catch { /* already stopped */ } } out.disconnect(); }, now ? 60 : 700);
  }
}
