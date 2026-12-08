// Customer Q&A dialog, end-of-day summary, jail notice and pause menu.
import { h, clear, stars } from './dom.js';
import { t, tPool, poolSize } from '../i18n.js';
import { formatMoney } from '../util.js';
import { BUSINESS_TYPES } from '../config.js';
import { settingsPanel } from './settings.js';

function hash(s) { let x = 0; for (const ch of String(s)) x = (x * 31 + ch.charCodeAt(0)) | 0; return Math.abs(x); }

export class CustomerDialog {
  constructor(client) {
    this.c = client;
    this.el = h('div.dialog.hidden');
    client.ui.append(this.el);
    this.npc = null;
  }
  get open() { return !!this.npc; }

  show(front) {
    this.npc = front.npc;
    const hsh = hash(front.npc);
    const opts = [
      ['kind', tPool('a.kind', hsh % poolSize('a.kind'))],
      ['neutral', tPool('a.neutral', (hsh >> 3) % poolSize('a.neutral'))],
      ['rude', tPool('a.rude', (hsh >> 5) % poolSize('a.rude'))],
    ];
    // shuffle so the "right" answer isn't always first
    const order = [0, 1, 2].sort((a, b) => ((hsh >> (a + 7)) & 3) - ((hsh >> (b + 7)) & 3));
    this.opts = order.map((i) => opts[i]);
    this.bar = h('div');
    clear(this.el).append(
      h('div.bubble',
        h('div.who', front.boss ? `💼 ${t('dialog.businessman')}` : `🙂 ${t('dialog.customer')}`),
        tPool('q.generic', front.q),
        h('div.patience', this.bar)),
      h('div', { style: { color: '#fff', fontWeight: 900, textShadow: '0 2px 0 #1b1530', marginBottom: '6px' } }, t('dialog.pick')),
      h('div.answers', this.opts.map(([tone, text], i) => h('button.answer', { on: { click: () => this.pick(i) } }, h('kbd', String(i + 1)), text))),
    );
    this.el.classList.remove('hidden');
    this.front = front;
    this.wait0 = front.wait;
    this.t0 = performance.now();
  }

  pick(i) {
    const o = this.opts?.[i];
    if (!o || !this.npc) return;
    this.c.action('answer', { npc: this.npc, tone: o[0] });
    this.c.app.audio.play('click');
    this.close();
  }

  close() { this.npc = null; this.el.classList.add('hidden'); this.c.onDialogClosed?.(); }

  update() {
    if (!this.npc) return;
    const inp = this.c.input;
    for (let i = 0; i < 3; i++) if (inp.hit(`Digit${i + 1}`) || inp.hit(`Numpad${i + 1}`)) this.pick(i);
    if (inp.hit('Escape')) { this.close(); return; }
    const f = this.c.mine?.biz?.front;
    if (!f || f.npc !== this.npc) { this.close(); return; }
    if (f.wait !== this.front.wait) { this.front = f; this.wait0 = f.wait; this.t0 = performance.now(); }
    const left = Math.max(0, 1 - (this.wait0 + (performance.now() - this.t0) / 1000) / f.patience);
    this.bar.style.width = `${Math.round(left * 100)}%`;
    this.bar.style.background = left < 0.3 ? '#ef476f' : left < 0.6 ? '#ff9f1c' : '#2ec27e';
  }
}

export class SummaryUI {
  constructor(client) {
    this.c = client;
    this.el = h('div.overlay.hidden');
    client.ui.append(this.el);
    this.data = null;
  }
  get open() { return !this.el.classList.contains('hidden'); }

  show(s) {
    this.data = s;
    const c = this.c;
    const td = s.today || {};
    const T = s.type ? BUSINESS_TYPES[s.type] : null;
    const line = (k, v, neg = false) => h('div.line', h('span', t(k)), h('span', { style: { color: neg && v ? '#c1121f' : 'inherit' } }, `${neg && v ? '-' : ''}${formatMoney(v || 0)}`));
    const left = h('div.panel',
      h('h3', `💵 ${t('summary.income')}`),
      line('summary.sales', td.sales), line('summary.crime', td.crime),
      h('h3', `🧾 ${t('summary.expenses')}`),
      line('summary.upgrades', td.spent, true), line('summary.bills', td.bills, true), line('summary.guard', td.guard, true), line('summary.stolen', td.stolen, true),
      h('div.line.total', h('span', t('summary.balance')), h('span', { style: { fontFamily: 'var(--font-title)', fontSize: '24px' } }, formatMoney(s.balance))),
      !s.spectator && T?.kind === 'shop' ? h('div', { style: { marginTop: '8px', fontWeight: 800 } },
        `${t('summary.customers')}: ${td.served || 0} · ${t('summary.rating')}: `, h('span', { style: { color: '#f5a400' } }, stars(s.rating)), s.rating != null ? ` ${s.rating.toFixed(1)}` : '') : null,
      !s.spectator && !s.bankrupt && s.nextBills ? h('div.card', { style: { marginTop: '10px', fontWeight: 800 } }, t('summary.nextBills', { c: formatMoney(s.nextBills.total), n: s.nextBills.days })) : null,
    );
    const board = h('div.panel.board', h('h3', `🏆 ${t('summary.others')}`),
      (s.board || []).map((p, i) => h(`div.rowp${p.name === c.myName() ? '.me' : ''}`,
        h('span.pos', `${i + 1}.`), h('span', p.type ? BUSINESS_TYPES[p.type].icon : '💀'), h('span.grow', p.name, p.bot ? ' 🤖' : ''),
        h('span', p.eliminated ? `💀 ${t('lobby.eliminated')}` : formatMoney(p.worth)))));
    const btn = h('button.btn.big.green', {
      on: {
        click: () => {
          c.app.audio.play('click');
          if (s.bankrupt) { this.hide(); c.startElimination(); return; }
          c.action('continue');
          btn.disabled = true;
          btn.textContent = t('summary.waitOthers');
        },
      },
    }, s.bankrupt ? t('summary.bankruptNext') : t('summary.continue'));
    clear(this.el).append(h('div.summary',
      h('div.head', h('h2', { style: { fontFamily: 'var(--font-title)', fontSize: '40px', margin: 0, color: '#fff', textShadow: '0 4px 0 #1b1530' } }, `🌙 ${t('summary.title', { d: s.day })}`), btn),
      s.bankrupt ? h('div.bankrupt', `💀 ${t('summary.bankrupt')} — ${t('summary.bankruptText', { c: formatMoney(s.billsNeeded) })}`) : null,
      left, board));
    this.el.classList.remove('hidden');
  }

  hide() { this.el.classList.add('hidden'); this.data = null; }
}

export class PauseMenu {
  constructor(client) {
    this.c = client;
    this.el = h('div.overlay.hidden');
    client.ui.append(this.el);
  }
  get open() { return !this.el.classList.contains('hidden'); }

  show() {
    const c = this.c, app = c.app;
    clear(this.el).append(h('div.panel.menu-screen', { style: { width: 'min(720px, 94vw)' } },
      h('h2', `⏸ ${t('pause.title')}`),
      h('div', { style: { fontWeight: 800, marginBottom: '10px' } }, t('pause.note')),
      settingsPanel(app, { compact: true }),
      h('div.row', { style: { marginTop: '16px', flexWrap: 'wrap' } },
        h('button.btn.green', { on: { click: () => this.hide() } }, `▶ ${t('pause.resume')}`),
        h('div.grow'),
        c.isHost
          ? h('button.btn.red', { on: { click: () => c.quit({ save: true }) } }, `💾 ${t('pause.saveQuit')}`)
          : h('button.btn.red', { on: { click: () => c.quit({}) } }, `🚪 ${t('pause.leave')}`))));
    this.el.classList.remove('hidden');
    c.input.unlock();
  }

  hide() {
    this.el.classList.add('hidden');
    this.c.onPauseClosed?.();
  }
}
