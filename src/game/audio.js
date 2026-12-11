// Procedural sound effects and a light background tune (WebAudio, no audio files needed).
export class Audio {
  constructor(volume = 0.7) {
    this.volume = volume;
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.loops = {};
    this.musicOn = false;
    this.gesture = false; // browsers only allow sound after the first click or key press
    this.pendingMusic = null;
    const unlock = () => {
      this.gesture = true;
      this.ensure();
      if (this.ctx?.state === 'suspended') this.ctx.resume();
      if (this.pendingMusic) { const m = this.pendingMusic; this.pendingMusic = null; this.setMusic(m); }
    };
    addEventListener('pointerdown', unlock);
    addEventListener('keydown', unlock);
  }

  ensure() {
    if (this.ctx) return true;
    if (!this.gesture) return false;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(this.ctx.destination);
    this.sfxGain = this.ctx.createGain(); this.sfxGain.gain.value = 0.9; this.sfxGain.connect(this.master);
    this.musicGain = this.ctx.createGain(); this.musicGain.gain.value = 0.0; this.musicGain.connect(this.master);
    this.noiseBuf = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }

  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }

  tone(freq, t0, dur, { type = 'square', vol = 0.2, slide = 0, attack = 0.005, dest = null } = {}) {
    const c = this.ctx;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(dest || this.sfxGain);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }

  noise(t0, dur, { vol = 0.2, freq = 1200, q = 1, type = 'bandpass' } = {}) {
    const c = this.ctx;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f); f.connect(g); g.connect(this.sfxGain);
    s.start(t0); s.stop(t0 + dur + 0.02);
  }

  play(name) {
    if (!this.ensure()) return;
    const c = this.ctx, t = c.currentTime + 0.01;
    switch (name) {
      case 'click': this.tone(700, t, 0.06, { type: 'triangle', vol: 0.15 }); break;
      case 'hover': this.tone(900, t, 0.03, { type: 'triangle', vol: 0.05 }); break;
      case 'cash':
        this.noise(t, 0.08, { vol: 0.25, freq: 5000 });
        this.tone(1318, t + 0.02, 0.12, { type: 'square', vol: 0.12 });
        this.tone(1760, t + 0.1, 0.3, { type: 'square', vol: 0.12 });
        break;
      case 'bell': this.tone(1046, t, 0.5, { type: 'sine', vol: 0.3 }); this.tone(784, t + 0.25, 0.7, { type: 'sine', vol: 0.3 }); break;
      case 'error': this.tone(180, t, 0.25, { type: 'sawtooth', vol: 0.15 }); break;
      case 'upgrade': [523, 659, 784, 1046].forEach((f, i) => this.tone(f, t + i * 0.07, 0.18, { type: 'square', vol: 0.1 })); break;
      case 'gold': [1046, 1318, 1568, 2093, 2637].forEach((f, i) => this.tone(f, t + i * 0.06, 0.25, { type: 'triangle', vol: 0.16 })); break;
      case 'alarm': for (let i = 0; i < 6; i++) this.tone(i % 2 ? 700 : 950, t + i * 0.22, 0.2, { type: 'square', vol: 0.12 }); break;
      case 'siren': for (let i = 0; i < 2; i++) this.tone(650, t + i * 0.8, 0.8, { type: 'sawtooth', vol: 0.06, slide: 350 }); break;
      case 'steal': this.noise(t, 0.25, { vol: 0.3, freq: 2500, q: 0.7 }); this.tone(400, t, 0.2, { type: 'triangle', vol: 0.1, slide: 600 }); break;
      case 'arrest': this.tone(120, t, 0.4, { type: 'square', vol: 0.2, slide: -60 }); this.noise(t, 0.3, { vol: 0.3, freq: 300 }); break;
      case 'beep': this.tone(880, t, 0.12, { type: 'square', vol: 0.12 }); break;
      case 'go': this.tone(1320, t, 0.35, { type: 'square', vol: 0.14 }); break;
      case 'honk': this.tone(330, t, 0.35, { type: 'square', vol: 0.12 }); this.tone(415, t, 0.35, { type: 'square', vol: 0.1 }); break;
      case 'door': this.noise(t, 0.2, { vol: 0.25, freq: 600 }); break;
      case 'engine': for (let i = 0; i < 6; i++) this.noise(t + i * 0.3, 0.35, { vol: 0.18, freq: 120, q: 0.6, type: 'lowpass' }); break;
      case 'jump': this.tone(300, t, 0.15, { type: 'triangle', vol: 0.08, slide: 300 }); break;
      case 'thud': this.noise(t, 0.6, { vol: 0.6, freq: 90, type: 'lowpass' }); this.tone(60, t, 0.6, { type: 'sine', vol: 0.4, slide: -25 }); break;
      case 'zap': for (let i = 0; i < 5; i++) this.tone(1800 + Math.random() * 900, t + i * 0.04, 0.05, { type: 'sawtooth', vol: 0.1 }); this.noise(t, 0.25, { vol: 0.25, freq: 4000, q: 0.5 }); break;
      case 'hit': this.noise(t, 0.12, { vol: 0.5, freq: 900, q: 0.8 }); this.tone(180, t, 0.12, { type: 'square', vol: 0.18, slide: -80 }); break;
      case 'swing': this.noise(t, 0.16, { vol: 0.18, freq: 1800, q: 0.4 }); break;
      case 'nitro': this.noise(t, 0.7, { vol: 0.35, freq: 1800, q: 0.7 }); this.tone(220, t, 0.6, { type: 'sawtooth', vol: 0.08, slide: 380 }); break;
      case 'crash': this.noise(t, 0.4, { vol: 0.5, freq: 400, type: 'lowpass' }); this.tone(90, t, 0.3, { type: 'square', vol: 0.15, slide: -40 }); break;
      case 'chat': this.tone(1200, t, 0.05, { type: 'sine', vol: 0.08 }); break;
      // the heist: lock pins, a slipping pick, the door giving way, the vault's bolts, keypad ticks
      case 'pin': this.noise(t, 0.035, { vol: 0.4, freq: 4200, q: 3 }); this.tone(2600, t, 0.05, { type: 'triangle', vol: 0.07 }); break;
      case 'pinFail': this.noise(t, 0.2, { vol: 0.32, freq: 1500, q: 0.6 }); this.tone(240, t, 0.18, { type: 'sawtooth', vol: 0.07, slide: -110 }); break;
      case 'unlock': this.noise(t, 0.05, { vol: 0.45, freq: 2600, q: 2 }); this.noise(t + 0.1, 0.07, { vol: 0.45, freq: 1700, q: 2 }); this.noise(t + 0.22, 0.3, { vol: 0.22, freq: 500 }); break;
      case 'vault':
        for (let i = 0; i < 3; i++) this.noise(t + i * 0.17, 0.12, { vol: 0.5, freq: 240, type: 'lowpass' });
        this.tone(70, t + 0.55, 0.9, { type: 'sine', vol: 0.32, slide: -22 });
        this.noise(t + 0.55, 1.2, { vol: 0.14, freq: 3200, q: 0.4 });
        break;
      case 'tick': this.tone(1900 + Math.random() * 400, t, 0.02, { type: 'square', vol: 0.025 }); break;
      case 'crows': for (let i = 0; i < 5; i++) this.tone(900 + Math.random() * 300, t + i * 0.18 + Math.random() * 0.1, 0.14, { type: 'sawtooth', vol: 0.07, slide: -400 }); break;
      default: break;
    }
  }

  // ---- background music: a cheerful loop in the lobby/city, quieter at night
  setMusic(mode) {
    if (!this.ensure()) { this.pendingMusic = mode; return; }
    this.musicMode = mode;
    const target = mode === 'off' ? 0 : mode === 'night' ? 0.05 : 0.08;
    this.musicGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.6);
    if (mode !== 'off' && !this.musicOn) this.startMusic();
  }

  startMusic() {
    this.musicOn = true;
    const bpm = 112, beat = 60 / bpm;
    const prog = [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 55, 59]];
    const mel = [69, 72, 74, 72, 69, 67, 64, 67, 65, 69, 72, 69, 67, 71, 74, 71];
    const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
    let bar = 0;
    let next = this.ctx.currentTime + 0.2;
    const schedule = () => {
      if (!this.musicOn) return;
      while (next < this.ctx.currentTime + 1.5) {
        const chord = prog[bar % 4];
        for (let b = 0; b < 4; b++) {
          const t = next + b * beat;
          this.tone(midi(chord[0] - 12), t, beat * 0.9, { type: 'triangle', vol: 0.5, dest: this.musicGain });
          if (b % 2 === 1) for (const n of chord) this.tone(midi(n), t, beat * 0.45, { type: 'square', vol: 0.08, dest: this.musicGain });
          const m = mel[(bar % 4) * 4 + b];
          if ((bar + b) % 3 !== 2) this.tone(midi(m), t + beat * 0.5, beat * 0.4, { type: 'triangle', vol: 0.18, dest: this.musicGain });
        }
        next += beat * 4;
        bar++;
      }
      setTimeout(schedule, 500);
    };
    schedule();
  }

  /** The driver's line, read by the computer's voice if available (subtitles are always shown). */
  speak(text, { pitch = 0.55, rate = 0.85, lang = 'en-US' } = {}) {
    try {
      const s = window.speechSynthesis;
      if (!s) return;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = lang; u.pitch = pitch; u.rate = rate; u.volume = Math.min(1, this.volume + 0.2);
      const voices = s.getVoices();
      const v = voices.find((x) => /en[-_]US/i.test(x.lang) && /male|david|guy|mark|george/i.test(x.name)) || voices.find((x) => /^en/i.test(x.lang));
      if (v) u.voice = v;
      s.cancel();
      s.speak(u);
    } catch { /* ignore */ }
  }
}
