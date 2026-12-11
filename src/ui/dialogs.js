// Customer Q&A dialog, end-of-day summary, jail notice and pause menu.
import { h, clear, put } from './dom.js';
import { icon } from './icons.js';
import { t, tPool, poolSize } from '../i18n.js';
import { formatMoney } from '../util.js';
import { BUSINESS_TYPES } from '../config.js';
import * as E from '../sim/economy.js';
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
        h('div.who', icon(front.boss ? 'businessman' : 'customer'), ' ', front.boss ? t('dialog.businessman') : t('dialog.customer')),
        tPool(front.qp || 'q.generic', front.q),
        h('div.patience', this.bar)),
      h('div', { style: { color: '#fff', fontWeight: 600, textShadow: '0 1px 3px rgba(0,0,0,0.85)', marginBottom: '6px' } }, t('dialog.pick')),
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
    this.bar.style.background = left < 0.3 ? 'var(--alarm)' : left < 0.6 ? 'var(--amber)' : 'var(--money)';
  }
}

/** End of the day, shown in the lobby: best of the day, best overall (from day 2), your day and the rankings. */
export class SummaryUI {
  constructor(client) {
    this.c = client;
    this.el = h('div.overlay.hidden');
    client.ui.append(this.el);
    this.data = null;
    this.tab = 'day';
  }
  get open() { return !this.el.classList.contains('hidden'); }

  show(s) {
    this.data = s;
    this.tab = 'day';
    this.render();
    this.el.classList.remove('hidden');
    this.c.input.unlock();
  }

  render() {
    const s = this.data, c = this.c;
    if (!s) return;
    const td = s.today || {};
    const T = s.type ? BUSINESS_TYPES[s.type] : null;
    const overall = s.day >= 2;
    const money = (v) => formatMoney(v || 0);
    const line = (k, v, neg = false) => (v ? h('div.line', h('span', t(k)), h('span', { style: { color: neg ? 'var(--alarm)' : 'inherit' } }, `${neg ? '-' : '+'}${money(v)}`)) : null);
    const pts = (r, all) => h('div.pts',
      h('span', icon('money'), all ? money(r.money) : money(r.earned)),
      h('span', icon('star'), all ? (r.rating == null ? '-' : r.rating.toFixed(1)) : (r.stars == null ? '-' : r.stars.toFixed(1))),
      h('span', icon('coin'), String(r.tokens || 0)));
    const best = (r, all) => (r ? h(`div.panel.best.${all ? 'all' : 'day'}${overall ? '' : '.wide'}`, icon(all ? 'crown' : 'trophy'),
      h('div', h('div.lab', t(all ? 'report.bestAll' : 'report.bestDay')),
        h('div.who', icon(BUSINESS_TYPES[r.type]?.icon || 'user'), ' ', r.name, r.bot ? ' ' : '', r.bot ? icon('bot') : null),
        h('div', { style: { fontWeight: 600 } }, t('report.points', { n: r.score })), pts(r, all))) : null);
    const dayBest = (s.dayBoard || [])[0];
    const allBest = overall ? (s.allBoard || [])[0] : null;
    // your day
    let mine = null;
    if (!s.spectator) {
      const qState = s.exempt ? 'free' : s.quotaMet ? 'ok' : 'miss';
      const qBox = h(`div.quota-box.${qState}`, icon(qState === 'ok' ? 'check' : qState === 'miss' ? 'cross' : 'lock'),
        h('div', h('div', t(qState === 'ok' ? 'report.quotaOk' : qState === 'miss' ? 'report.quotaMiss' : 'report.quotaFree')),
          qState === 'free' ? null : h('div', { style: { fontSize: '14px' } }, `${t('report.earned')}: ${money(s.earned)} / ${t('report.quota')}: ${money(s.quota)}`)));
      mine = h('div.mine',
        h('div.panel',
          h('h3', icon('money'), ' ', t('report.yourDay')),
          qBox,
          h('div', { style: { marginTop: '8px' } },
            line('summary.sales', td.sales), line('summary.crime', td.crime),
            line('summary.upgrades', td.spent, true), line('summary.bills', td.bills, true), line('summary.guard', td.guard, true),
            line('summary.stolen', td.stolen, true), line('report.fines', td.fines, true), line('report.debt', s.debtPaid, true)),
          h('div.line.total', h('span', t('summary.balance')), h('span', { style: { fontFamily: 'var(--font-title)', fontSize: '24px' } }, money(s.balance)))),
        h('div.panel',
          T?.kind === 'shop' ? h('div', { style: { fontWeight: 600, marginBottom: '6px' } }, `${t('summary.customers')}: ${td.served || 0}`) : null,
          T?.kind === 'shop' ? h('div', { style: { fontWeight: 600 } }, `${t('summary.rating')}: `, s.rating != null ? s.rating.toFixed(1) : '-') : null,
          !s.reason && s.nextBills ? h('div.card', { style: { marginTop: '10px', fontWeight: 600 } }, icon('calendar'), ' ', t('summary.nextBills', { c: money(s.nextBills.total), n: s.nextBills.days })) : null,
          !s.reason ? h('div.card', { style: { marginTop: '10px', fontWeight: 600 } }, icon('quota'), ' ', t('report.nextQuota', { v: money(E.quotaFor(s.day + 1)) })) : null,
          s.debt > 0 ? h('div.card', { style: { marginTop: '10px', fontWeight: 600, background: 'var(--alarm-soft)' } }, icon('warning'), ' ', t('hud.debt', { v: money(s.debt) })) : null));
    }
    // rankings
    const rows = this.tab === 'all' ? s.allBoard || [] : s.dayBoard || [];
    const me = c.myName();
    const table = h('table',
      h('thead', h('tr', h('th', '#'), h('th', ''), h('th', this.tab === 'all' ? t('report.colMoney') : t('report.colEarned')), h('th', t('report.colStars')), h('th', t('report.colTokens')), h('th', t('report.colPoints')))),
      h('tbody', rows.map((r, i) => h(`tr${r.name === me ? '.me' : ''}${r.out ? '.outr' : ''}`,
        h('td', `${i + 1}.`),
        h('td', icon(BUSINESS_TYPES[r.type]?.icon || 'user'), ' ', r.name, r.bot ? ' ' : '', r.bot ? icon('bot') : null, r.out ? ' ' : '', r.out ? icon('skull') : null),
        h('td', money(this.tab === 'all' ? r.money : r.earned)),
        h('td', icon('star'), ' ', this.tab === 'all' ? (r.rating == null ? '-' : r.rating.toFixed(1)) : (r.stars == null ? '-' : r.stars.toFixed(1))),
        h('td', icon('coin'), ' ', String(r.tokens || 0)),
        h('td', String(r.score))))));
    const tabs = h('div.tabs',
      h('button', { class: this.tab === 'day' ? 'on' : '', on: { click: () => { this.tab = 'day'; this.render(); } } }, t('report.tabDay')),
      overall ? h('button', { class: this.tab === 'all' ? 'on' : '', on: { click: () => { this.tab = 'all'; this.render(); } } }, t('report.tabAll')) : null);
    const btn = h('button.btn.big.green', { on: { click: () => { c.app.audio.play('click'); this.hide(); } } }, icon('play'), t('report.close'));
    clear(this.el).append(h('div.report',
      h('div.head', h('h2', icon('moon', 'lg'), t('report.title', { d: s.day })), btn),
      s.reason ? h('div.out', icon('skull', 'lg'), t(s.reason === 'quota' ? 'report.outQuota' : 'report.outBankrupt')) : null,
      best(dayBest, false), overall ? best(allBest, true) : null,
      mine,
      h('div.panel.boards', h('div.row', h('h3', { style: { margin: 0 } }, icon('trophy'), ' ', this.tab === 'all' ? t('report.tabAll') : t('report.tabDay')), h('div.grow'), tabs), table, h('div.help', t('report.help')))));
  }

  hide() {
    if (!this.open) return;
    this.el.classList.add('hidden');
    this.data = null;
    this.c.onSummaryClosed?.();
  }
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
      h('h2', t('pause.title')),
      h('div', { style: { fontWeight: 600, marginBottom: '10px' } }, t('pause.note')),
      settingsPanel(app, { compact: true }),
      h('div.row', { style: { marginTop: '16px', flexWrap: 'wrap' } },
        h('button.btn.green', { on: { click: () => this.hide() } }, icon('play'), t('pause.resume')),
        h('div.grow'),
        c.isHost
          ? h('button.btn.red', { on: { click: () => c.quit({ save: true }) } }, icon('save'), t('pause.saveQuit'))
          : h('button.btn.red', { on: { click: () => c.quit({}) } }, icon('door'), t('pause.leave')))));
    this.el.classList.remove('hidden');
    c.input.unlock();
  }

  hide() {
    this.el.classList.add('hidden');
    this.c.onPauseClosed?.();
  }
}
