// Car dashboard while driving: a rev counter (with the red zone and the gear) and a speedometer
// (with a digital read-out and a rolling odometer), drawn like real gauges.
const C = 100, R = 82, A0 = 135, SWEEP = 270;
const rad = (d) => (d * Math.PI) / 180;
const pt = (deg, r) => [C + Math.cos(rad(deg)) * r, C + Math.sin(rad(deg)) * r];
const arc = (d0, d1, r) => {
  const [x0, y0] = pt(d0, r), [x1, y1] = pt(d1, r);
  return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 ${d1 - d0 > 180 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
};

function face(id) {
  return `<defs>
      <radialGradient id="face${id}" cx="50%" cy="42%" r="62%"><stop offset="0" stop-color="#2a2f3a"/><stop offset="1" stop-color="#07080b"/></radialGradient>
      <linearGradient id="bezel${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f6f8"/><stop offset="0.5" stop-color="#8d939c"/><stop offset="1" stop-color="#e3e7ea"/></linearGradient>
    </defs>
    <circle cx="${C}" cy="${C}" r="97" fill="url(#bezel${id})"/>
    <circle cx="${C}" cy="${C}" r="91" fill="url(#face${id})"/>
    <g class="marks"></g>
    <line class="needle" x1="${C - 14}" y1="${C}" x2="${C + R - 6}" y2="${C}"/>
    <circle cx="${C}" cy="${C}" r="9" fill="#d9dde2"/><circle cx="${C}" cy="${C}" r="4" fill="#1b1d22"/>`;
}

export class Dashboard {
  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'dash hidden';
    this.el.innerHTML = `<div class="gauge tach"><svg viewBox="0 0 200 200">${face('t')}</svg><div class="gear">N</div><div class="lbl">x1000 rpm</div></div>`
      + `<div class="gauge speed"><svg viewBox="0 0 200 200">${face('s')}</svg><div class="digi"><b>0</b> km/h</div><div class="odo"></div></div>`;
    const q = (s) => this.el.querySelector(s);
    this.tach = { marks: q('.tach .marks'), needle: q('.tach .needle') };
    this.spd = { marks: q('.speed .marks'), needle: q('.speed .needle') };
    this.gearEl = q('.gear'); this.digi = q('.digi b'); this.odo = q('.odo');
    this.key = '';
  }

  /** Scales: speedometer up to maxKmh, rev counter up to the redline (rounded up to 1000 rpm). */
  setScale(maxKmh, redline) {
    const key = `${maxKmh}|${redline}`;
    if (key === this.key) return;
    this.key = key;
    this.maxKmh = maxKmh;
    this.maxRpm = Math.ceil((redline + 500) / 1000) * 1000;
    this.redline = redline;
    // rev counter: numbers every 1000, red zone from the redline
    let m = `<path d="${arc(A0 + ((redline - 200) / this.maxRpm) * SWEEP, A0 + SWEEP, R - 4)}" class="red"/>`;
    for (let r = 0; r <= this.maxRpm; r += 500) {
      const d = A0 + (r / this.maxRpm) * SWEEP, major = r % 1000 === 0;
      const [x0, y0] = pt(d, R), [x1, y1] = pt(d, R - (major ? 13 : 7));
      m += `<line x1="${x0.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${y1.toFixed(1)}" class="${major ? 'maj' : 'min'}${r >= redline - 200 ? ' hot' : ''}"/>`;
      if (major) { const [tx, ty] = pt(d, R - 26); m += `<text x="${tx.toFixed(1)}" y="${(ty + 5).toFixed(1)}"${r >= redline - 200 ? ' class="hot"' : ''}>${r / 1000}</text>`; }
    }
    this.tach.marks.innerHTML = m;
    // speedometer: numbers every 20/40/50 km/h depending on the top of the scale
    const step = maxKmh > 300 ? 50 : maxKmh > 160 ? 40 : 20;
    let s = '';
    for (let k = 0; k <= maxKmh; k += step / 2) {
      const d = A0 + (k / maxKmh) * SWEEP, major = k % step === 0;
      const [x0, y0] = pt(d, R), [x1, y1] = pt(d, R - (major ? 13 : 7));
      s += `<line x1="${x0.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${y1.toFixed(1)}" class="${major ? 'maj' : 'min'}"/>`;
      if (major) { const [tx, ty] = pt(d, R - 27); s += `<text x="${tx.toFixed(1)}" y="${(ty + 5).toFixed(1)}">${k}</text>`; }
    }
    this.spd.marks.innerHTML = s;
  }

  update({ kmh, rpm, gear, km, nitro, limiter }) {
    const fs = Math.min(1.02, kmh / this.maxKmh), fr = Math.min(1.02, rpm / this.maxRpm);
    this.spd.needle.setAttribute('transform', `rotate(${(A0 + fs * SWEEP).toFixed(1)} ${C} ${C})`);
    this.tach.needle.setAttribute('transform', `rotate(${(A0 + fr * SWEEP).toFixed(1)} ${C} ${C})`);
    this.digi.textContent = kmh;
    const g = String(gear);
    if (g !== this.g) { this.g = g; this.gearEl.textContent = g; }
    const o = String(Math.floor(km * 10)).padStart(6, '0');
    if (o !== this.o) { this.o = o; this.odo.innerHTML = [...o].map((d, i) => `<i${i === 5 ? ' class="dec"' : ''}>${d}</i>`).join(''); }
    this.el.classList.toggle('nitro', !!nitro);
    this.el.classList.toggle('limiter', !!limiter);
  }

  show(v) { this.el.classList.toggle('hidden', !v); }
}
