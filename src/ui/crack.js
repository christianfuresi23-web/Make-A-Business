// The vault's keypad being cracked: the password finder on your phone (slow, free) or the supercomputer
// from the Dark Web (a terminal that tears through the codes). Shown in a corner, it doesn't stop you moving.
import { h } from './dom.js';
import { t } from '../i18n.js';

const HEX = '0123456789ABCDEF';
const code = (n) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join('');
const hex = (n) => Array.from({ length: n }, () => HEX[Math.floor(Math.random() * 16)]).join('');

export class CrackUI {
  constructor(client) {
    this.c = client;
    this.open = false;
    this.mode = null;
    this.lines = h('div.ck-lines');
    this.head = h('div.ck-head');
    this.count = h('div.ck-count');
    this.bar = h('i');
    this.foot = h('div.ck-foot');
    this.el = h('div.crack.hidden', this.head, this.lines, h('div.ck-bar', this.bar), this.count, this.foot);
    client.ui.append(this.el);
    this.tries = 0;
    this.lineT = 0;
    this.doneT = 0;
  }

  show(mode) {
    this.open = true;
    this.mode = mode;
    this.tries = 0;
    this.doneT = 0;
    this.el.classList.toggle('ck-pc', mode === 'pc');
    this.el.classList.toggle('ck-phone', mode !== 'pc');
    this.el.classList.remove('done', 'hidden');
    this.lines.replaceChildren();
    this.head.textContent = mode === 'pc' ? t('crack.pcTitle') : t('crack.phoneTitle');
    this.foot.textContent = t('crack.stay');
    if (mode === 'pc') for (const l of ['crack.pc1', 'crack.pc2']) this.addLine(`> ${t(l)}`);
    else this.addLine(t('crack.phone1'));
  }

  /** The vault is open: a moment of green, then the panel goes away. */
  finish() {
    if (!this.open) return;
    this.doneT = 1.8;
    this.doneAt = performance.now() + 1800; // wall clock: a slow frame rate must not keep it on screen
    this.el.classList.add('done');
    this.addLine(this.mode === 'pc' ? `> ${t('crack.pcDone')}` : t('crack.phoneDone'));
    this.foot.textContent = t('crack.open');
    this.bar.style.width = '100%';
  }

  hide() {
    this.open = false;
    this.el.classList.add('hidden');
  }

  addLine(text) {
    this.lines.append(h('div', text));
    while (this.lines.childElementCount > 7) this.lines.firstChild.remove();
  }

  /** progress 0..1 from the host's channel (null when there is no crack going on). */
  update(dt, progress) {
    if (!this.open) return;
    if (this.doneT > 0) {
      if (performance.now() >= this.doneAt) { this.doneT = 0; this.hide(); }
      return;
    }
    if (progress == null) { this.hide(); return; }
    const pc = this.mode === 'pc';
    this.bar.style.width = `${Math.round(progress * 100)}%`;
    this.tries += dt * (pc ? 920000 : 140) * (0.6 + Math.random() * 0.8);
    this.count.textContent = t('crack.tries', { n: Math.floor(this.tries).toLocaleString() });
    this.lineT -= dt;
    if (this.lineT <= 0) {
      this.lineT = pc ? 0.07 : 0.16;
      if (pc) this.addLine(`[${String(Math.floor(progress * 100)).padStart(3, ' ')}%] 0x${hex(8)} ${hex(4)}-${hex(4)}  ${t('crack.miss')}`);
      else this.addLine(`${code(6)}   ${t('crack.wrong')}`);
      if (Math.random() < 0.25) this.c.audio.play('tick');
    }
  }
}
