// Picking the front door lock: a pick sweeps round the cylinder, Space sets the pin when it is over the
// sweet spot. Each pin is quicker and tighter than the last. The host counts pins and mistakes (5 = alarm).
import { h } from './dom.js';
import { t } from '../i18n.js';
import { HEIST } from '../config.js';

const TAU = Math.PI * 2;
const wrap = (a) => ((a % TAU) + TAU) % TAU;
const gap = (a, b) => { const d = Math.abs(wrap(a) - wrap(b)); return Math.min(d, TAU - d); };

export class LockpickUI {
  constructor(client) {
    this.c = client;
    this.open = false;
    this.suppressUntil = 0;
    this.canvas = h('canvas.lp-canvas', { width: 520, height: 520 });
    this.pinsEl = h('div.lp-pins');
    this.errEl = h('div.lp-errors');
    this.hint = h('div.lp-hint');
    this.title = h('div.lp-title');
    this.el = h('div.lockpick.hidden', h('div.lp-card', this.title, this.canvas, h('div.lp-row', this.pinsEl, this.errEl), this.hint,
      h('button.lp-quit', { on: { click: () => this.quit() } }, t('lock.quit'))));
    this.canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); this.press(); });
    client.ui.append(this.el);
    this.g = this.canvas.getContext('2d');
  }

  /** The host started a pick (me.pick): reset the lock. */
  show(pick) {
    this.open = true;
    this.need = pick?.need || HEIST.pins;
    this.pins = pick?.pins || 0;
    this.errors = pick?.errors || 0;
    this.angle = Math.random() * TAU;
    this.dir = 1;
    this.flash = null;
    this.shake = 0;
    this.cool = 0;
    // the thief's lockpick service (a buff for the day) makes the sweet spot wider
    this.easy = (this.c.mine?.buffs?.lockpick || 0) >= (this.c.state?.day || 1);
    this.newZone();
    this.title.textContent = t('lock.title');
    this.hint.textContent = t('lock.hint');
    this.el.classList.remove('hidden');
    this.c.input.unlock();
    this.renderStatus();
  }

  close(suppress = 0) {
    if (!this.open) return;
    this.open = false;
    this.el.classList.add('hidden');
    if (suppress) this.suppressUntil = performance.now() + suppress;
    this.c.relock?.();
  }

  quit() {
    if (!this.open) return;
    this.c.action('pickStop');
    this.close(1200);
  }

  newZone() {
    const k = this.pins;
    this.width = Math.max(0.34, 0.66 - k * 0.09) * (this.easy ? 1.35 : 1);
    this.speed = 2.3 * (1 + k * 0.24);
    // the next pin is never right under the pick
    let z;
    do z = Math.random() * TAU; while (gap(z, this.angle) < 1.2);
    this.zone = z;
    if (k > 0) this.dir = -this.dir;
  }

  press() {
    if (!this.open || this.cool > 0) return;
    this.cool = 0.22;
    const ok = gap(this.angle, this.zone) <= this.width / 2;
    this.c.action('pickPin', { ok });
    if (ok) {
      this.pins++;
      this.flash = { ok: true, t: 0.35 };
      this.c.audio.play('pin');
      if (this.pins >= this.need) {
        this.c.audio.play('unlock');
        this.close(2000);
        return;
      }
      this.newZone();
    } else {
      this.errors++;
      this.flash = { ok: false, t: 0.35 };
      this.shake = 0.3;
      this.c.audio.play('pinFail');
      if (this.errors >= HEIST.maxErrors) { this.close(2000); return; }
    }
    this.renderStatus();
  }

  /** The host's counts win if they are ahead of ours (a dropped message). */
  sync(pick) {
    if (!this.open || !pick) return;
    if (pick.pins > this.pins) { this.pins = pick.pins; this.newZone(); }
    if (pick.errors > this.errors) this.errors = pick.errors;
    this.renderStatus();
  }

  renderStatus() {
    const st = `${this.pins}|${this.errors}`;
    if (st === this.lastStatus) return;
    this.lastStatus = st;
    this.pinsEl.replaceChildren(...Array.from({ length: this.need }, (_, i) => h(`i${i < this.pins ? '.on' : ''}`)));
    this.errEl.replaceChildren(h('span', t('lock.errors')), ...Array.from({ length: HEIST.maxErrors }, (_, i) => h(`b${i < this.errors ? '.on' : ''}`)));
  }

  update(dt) {
    if (!this.open) return;
    this.cool = Math.max(0, this.cool - dt);
    this.angle = wrap(this.angle + this.dir * this.speed * dt);
    if (this.flash) { this.flash.t -= dt; if (this.flash.t <= 0) this.flash = null; }
    this.shake = Math.max(0, this.shake - dt);
    this.draw();
  }

  draw() {
    const g = this.g, W = this.canvas.width, cx = W / 2, cy = W / 2;
    g.clearRect(0, 0, W, W);
    g.save();
    if (this.shake > 0) g.translate(Math.sin(this.shake * 80) * 7 * (this.shake / 0.3), 0);
    // the door's escutcheon: brushed steel ring
    const R = 210;
    let grd = g.createRadialGradient(cx - 60, cy - 70, 20, cx, cy, R);
    grd.addColorStop(0, '#d9dcdf'); grd.addColorStop(0.55, '#a4a9ae'); grd.addColorStop(1, '#5f656b');
    g.fillStyle = grd;
    g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 3; g.stroke();
    // the track the pick runs on, and the sweet spot
    const r1 = 176;
    g.lineWidth = 22;
    g.strokeStyle = 'rgba(20,22,26,0.55)';
    g.beginPath(); g.arc(cx, cy, r1, 0, TAU); g.stroke();
    const zoneCol = this.flash ? (this.flash.ok ? '#7dff9e' : '#ff5a4f') : '#58c27d';
    g.strokeStyle = zoneCol;
    g.shadowColor = zoneCol; g.shadowBlur = 16;
    g.beginPath(); g.arc(cx, cy, r1, this.zone - this.width / 2 - Math.PI / 2, this.zone + this.width / 2 - Math.PI / 2); g.stroke();
    g.shadowBlur = 0;
    // the brass cylinder with its keyway
    grd = g.createRadialGradient(cx - 30, cy - 40, 10, cx, cy, 120);
    grd.addColorStop(0, '#f3d98b'); grd.addColorStop(0.6, '#c9a14a'); grd.addColorStop(1, '#8a6a26');
    g.fillStyle = grd;
    g.beginPath(); g.arc(cx, cy, 118, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(60,40,10,0.6)'; g.lineWidth = 4; g.stroke();
    g.fillStyle = '#d8b766';
    g.beginPath(); g.arc(cx, cy, 86, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(80,55,15,0.5)'; g.lineWidth = 2; g.stroke();
    // keyway (rotates a little with every pin set)
    g.save();
    g.translate(cx, cy);
    g.rotate((this.pins / this.need) * 0.5);
    g.fillStyle = '#17120a';
    g.beginPath();
    g.moveTo(-9, -58); g.lineTo(9, -58); g.lineTo(9, -10); g.lineTo(18, 4); g.lineTo(6, 14); g.lineTo(6, 52);
    g.arc(0, 52, 6, 0, Math.PI); g.lineTo(-6, 10); g.lineTo(-14, -2); g.lineTo(-9, -12); g.closePath();
    g.fill();
    g.restore();
    // pins: little brass dots round the plug, lit when set
    for (let i = 0; i < this.need; i++) {
      const a = -Math.PI / 2 + (i - (this.need - 1) / 2) * 0.32;
      const x = cx + Math.cos(a) * 102, y = cy + Math.sin(a) * 102;
      g.fillStyle = i < this.pins ? '#7dff9e' : '#3a2c12';
      g.beginPath(); g.arc(x, y, 7, 0, TAU); g.fill();
    }
    // the pick: a thin steel needle from the centre to the track
    const a = this.angle - Math.PI / 2;
    g.save();
    g.translate(cx, cy);
    g.rotate(a);
    g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 6; g.shadowOffsetY = 3;
    grd = g.createLinearGradient(0, -5, 0, 5);
    grd.addColorStop(0, '#f4f6f8'); grd.addColorStop(1, '#8d949b');
    g.fillStyle = grd;
    g.beginPath(); g.moveTo(30, -4); g.lineTo(r1 + 8, -2); g.lineTo(r1 + 16, 0); g.lineTo(r1 + 8, 2); g.lineTo(30, 4); g.closePath(); g.fill();
    g.fillStyle = '#2b2f35';
    g.beginPath(); g.roundRect(-46, -9, 80, 18, 6); g.fill();
    g.restore();
    g.restore();
  }
}
