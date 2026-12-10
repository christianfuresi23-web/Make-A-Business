// In-game HUD: money, day and clock, business status, daily quota, wanted stars, minimap, prompts, toasts.
import { h, clear, put } from './dom.js';
import { icon, starIcons } from './icons.js';
import { t } from '../i18n.js';
import { formatMoney, formatClock } from '../util.js';
import { BUSINESS_TYPES } from '../config.js';
import * as E from '../sim/economy.js';
import { buildMarkers } from './maprender.js';
import { jobChip } from '../game/jobsclient.js';
import { kmh } from '../sim/carstats.js';

const ARC = 'M21.5 98 A56 56 0 1 1 118.5 98', ARC_LEN = 234.6;

const TOAST_ICON = { good: 'check', bad: 'warning', gold: 'coin', info: 'bell' };

export class Hud {
  constructor(client) {
    this.c = client;
    this.el = h('div.hud');
    this.tl = h('div.tl');
    this.money = h('div.chip.money');
    this.dayChip = h('div.chip.dark');
    this.bizChip = h('div.chip');
    this.quota = h('div.chip.quota.hidden');
    this.extra = h('div.col', { style: { gap: '8px' } });
    this.tl.append(this.money, this.dayChip, this.bizChip, this.quota, this.extra);
    this.tr = h('div.tr');
    this.mapCanvas = h('canvas', { width: 190, height: 190 });
    this.minimap = h('div.minimap', this.mapCanvas);
    this.wanted = h('div.wanted');
    this.police = h('div.police-alert.hidden', icon('police'), h('span', t('hud.police')));
    this.tr.append(this.minimap, this.wanted, this.police);
    this.bottom = h('div.bottom');
    this.prompts = h('div.col', { style: { alignItems: 'center', gap: '6px' } });
    this.progressBar = h('div');
    this.progress = h('div.progress.hidden', this.progressBar);
    this.nitroFill = h('i');
    this.nitro = h('div.nitro.hidden', h('kbd', 'Shift'), h('b', 'NITRO'), h('div.nbar', this.nitroFill));
    this.bottom.append(this.nitro, this.progress, this.prompts);
    // speedometer + odometer while driving
    this.speedo = h('div.speedo.hidden');
    this.speedo.innerHTML = `<svg viewBox="0 0 140 112"><path d="${ARC}" class="trk"/><path d="${ARC}" class="val" stroke-dasharray="0 ${ARC_LEN}"/>`
      + '<g class="ticks"></g><line x1="70" y1="70" x2="116" y2="70" class="needle"/><circle cx="70" cy="70" r="6" class="hub"/></svg>'
      + '<div class="num">0</div><div class="unit">km/h</div><div class="odo"></div>';
    this.spVal = this.speedo.querySelector('.val'); this.spNeedle = this.speedo.querySelector('.needle');
    this.spNum = this.speedo.querySelector('.num'); this.spOdo = this.speedo.querySelector('.odo'); this.spTicks = this.speedo.querySelector('.ticks');
    this.el.append(this.speedo);
    this.banner = h('div.banner.hidden');
    this.bl = h('div.bl');
    this.el.append(this.tl, this.tr, this.bottom, this.banner, this.bl);
    this.toasts = h('div.toasts');
    this.big = h('div.bigtext.hidden');
    client.ui.append(this.el, this.toasts, this.big);
    this.lastKey = '';
    this.mapT = 0;
  }

  setVisible(v) { this.el.classList.toggle('hidden', !v); }

  toast(text, kind = 'info', ms = 3600) {
    const el = h(`div.toast.${kind}`, icon(TOAST_ICON[kind] || 'bell'), h('span', text));
    this.toasts.append(el);
    while (this.toasts.children.length > 5) this.toasts.firstChild.remove();
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 320); }, ms);
  }

  /** Big centred title. main/sub can start with an icon: ['sun', 'Day 2']. */
  bigText(main, sub = '', ms = 2500) {
    const part = (x) => (Array.isArray(x) ? [x[0] ? icon(x[0]) : null, ' ', x[1]] : [x]);
    put(clear(this.big), ...part(main), sub ? h('small', ...part(sub)) : null);
    this.big.classList.remove('hidden');
    clearTimeout(this.bigT);
    if (ms) this.bigT = setTimeout(() => this.big.classList.add('hidden'), ms);
  }
  hideBig() { this.big.classList.add('hidden'); }

  /** prompts: [{ key: 'E', text, icon }] ; progress: 0..1 or null */
  setPrompts(prompts, progress) {
    const key = JSON.stringify(prompts);
    if (key !== this.lastKey) {
      this.lastKey = key;
      clear(this.prompts);
      for (const p of prompts) this.prompts.append(h('div.prompt', p.key ? h('kbd', p.key) : null, p.icon ? icon(p.icon) : null, p.text));
    }
    if (progress == null) this.progress.classList.add('hidden');
    else { this.progress.classList.remove('hidden'); this.progressBar.style.width = `${Math.round(progress * 100)}%`; }
  }

  update(dt) {
    const c = this.c, me = c.mine, st = c.state;
    if (!st) return;
    const day = st.day;
    const b = c.myBiz();
    // money, day and clock
    const money = me ? me.money : 0;
    const mk = `${money}`;
    if (mk !== this.mk) { this.mk = mk; put(clear(this.money), icon('money'), formatMoney(money)); }
    this.money.classList.toggle('neg', money < 0);
    const dk = `${day}|${formatClock(c.clock)}`;
    if (dk !== this.dk) { this.dk = dk; put(clear(this.dayChip), icon('calendar'), t('hud.day', { d: day }), icon('clock'), formatClock(c.clock)); }
    // business
    if (b && me?.biz) {
      const T = BUSINESS_TYPES[b.type];
      const paused = (b.pausedUntil || 0) >= day;
      const rating = me.biz.rating;
      const lvl = me.biz.xp?.level || 1;
      const bk = JSON.stringify([b.type, paused, b.pausedUntil, rating, t('hud.open'), lvl, b.luxury]);
      if (bk !== this.bk) {
        this.bk = bk;
        put(clear(this.bizChip),
          icon(T.icon), `${t(`biz.${b.type}`)} · `, h('span.lvl', b.luxury ? [icon('crown'), ` ${lvl}`] : t('xp.short', { n: lvl })), ' · ',
          h(`span.${paused ? 'status-paused' : 'status-open'}`, paused ? t('hud.paused', { d: b.pausedUntil }) : t('hud.open')),
          T.kind === 'shop' ? starIcons(rating) : null,
          T.kind === 'shop' ? h('span', rating == null ? t('hud.noRating') : rating.toFixed(1)) : null);
      }
      this.bizChip.classList.remove('hidden');
    } else this.bizChip.classList.add('hidden');
    this.updateQuota(b, me, st);
    // extra chips: register, stolen money at risk, package, unpaid fines
    const parts = [];
    if (me?.biz && b && BUSINESS_TYPES[b.type].kind === 'shop') parts.push(['', 'register', t('hud.register', { v: formatMoney(me.biz.register) })]);
    if (me?.loot > 0 && me?.wanted > 0) parts.push(['.loot', 'loot', t('hud.loot', { v: formatMoney(me.loot) })]);
    if (me?.hasPackage) parts.push(['.pkg', 'package', t('hud.package')]);
    if (me?.debt > 0) parts.push(['.debt', 'warning', t('hud.debt', { v: formatMoney(me.debt) })]);
    const job = c.myScene === 'city' ? jobChip(c) : null;
    if (job) parts.push(['.job', job[0], job[1]]);
    if ((me?.stun || 0) > 0) parts.push(['.loot', 'taser', t('hud.stunned')]);
    const ek = JSON.stringify(parts);
    if (ek !== this.extraKey) { this.extraKey = ek; clear(this.extra).append(...parts.map(([k, ic, s]) => h(`div.chip${k}`, icon(ic), s))); }
    // nitro and speedometer while driving
    const v = c.vehicle;
    this.speedo.classList.toggle('hidden', !v?.active);
    if (v?.active) {
      const max = Math.max(100, Math.ceil(kmh(v.stats.maxSpeed * v.stats.nitroBoost) / 50) * 50);
      if (max !== this.spMax) {
        this.spMax = max;
        let ticks = '';
        for (let k = 0; k <= max; k += 50) {
          const a = ((150 + (k / max) * 240) * Math.PI) / 180;
          const x1 = 70 + Math.cos(a) * 48, y1 = 70 + Math.sin(a) * 48, x2 = 70 + Math.cos(a) * 56, y2 = 70 + Math.sin(a) * 56;
          ticks += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`;
          if (k % 100 === 0) ticks += `<text x="${(70 + Math.cos(a) * 38).toFixed(1)}" y="${(70 + Math.sin(a) * 38 + 3).toFixed(1)}">${k}</text>`;
        }
        this.spTicks.innerHTML = ticks;
      }
      const sp = kmh(Math.hypot(v.v, v.lat));
      const f = Math.min(1, sp / max);
      this.spVal.setAttribute('stroke-dasharray', `${(f * ARC_LEN).toFixed(1)} ${ARC_LEN}`);
      this.spNeedle.setAttribute('transform', `rotate(${(150 + f * 240).toFixed(1)} 70 70)`);
      this.spNum.textContent = sp;
      this.speedo.classList.toggle('nitro', v.nitroOn);
      const odo = `${(me?.carKm || 0).toFixed(1)} km`;
      if (odo !== this.spOdoText) { this.spOdoText = odo; this.spOdo.textContent = odo; }
    }
    this.nitro.classList.toggle('hidden', !v?.active);
    if (v?.active) {
      this.nitroFill.style.width = `${Math.round(v.nitroFill * 100)}%`;
      this.nitro.classList.toggle('on', v.nitroOn);
      this.nitro.classList.toggle('ready', v.nitroReady);
    }
    // wanted
    const w = me?.wanted || 0;
    const wk = `w${w}`;
    if (wk !== this.wk) {
      this.wk = wk;
      clear(this.wanted);
      if (w > 0) for (let i = 1; i <= 3; i++) this.wanted.append(icon('wanted', i <= w ? '' : 'off'));
      this.wanted.classList.toggle('flash', w > 0);
      this.police.classList.toggle('hidden', w === 0);
    }
    // banner: customers waiting / robbery
    const q = me?.biz?.queue || 0;
    const near = c.nearOwnCounter;
    let bn = null;
    if (q > 0 && !near && c.phase === 'day' && b && (b.pausedUntil || 0) < day) bn = ['banner', 'bell', t('hud.waiting', { n: q })];
    else if (c.myRobbed) bn = ['banner alert', 'siren', t('toast.robbingYou')];
    const bnk = JSON.stringify(bn);
    if (bnk !== this.bnk) {
      this.bnk = bnk;
      if (bn) { this.banner.className = bn[0]; put(clear(this.banner), icon(bn[1]), ' ', bn[2]); } else this.banner.className = 'banner hidden';
    }
    // key hints
    const hk = `${c.myScene}|${t('controls.map')}`;
    if (hk !== this.hk) {
      this.hk = hk;
      put(clear(this.bl),
        h('span', h('kbd', 'Tab'), ' ', t('controls.phone')),
        c.myScene === 'city' ? h('span', h('kbd', 'M'), ' ', t('controls.map')) : null,
        h('span', h('kbd', 'V'), ' ', t('controls.camera')),
        h('span', h('kbd', 'T'), ' ', t('hud.chatHint').replace(/^T:\s*/, '')),
        h('span', h('kbd', 'Esc'), ' ', t('controls.pause')));
    }
    // minimap at ~15 fps
    this.mapT -= dt;
    if (this.mapT <= 0 && c.map && c.myScene === 'city') {
      this.mapT = 0.066;
      const ctx = this.mapCanvas.getContext('2d');
      c.map.draw(ctx, {
        cx: c.ctrl.pos.x, cz: c.ctrl.pos.z, scale: 1.25, rot: c.ctrl.yaw, size: 190, circle: true,
        markers: buildMarkers(c, { policeNear: 60 }), me: { x: c.ctrl.pos.x, z: c.ctrl.pos.z, ry: c.ctrl.ry },
      });
    }
    this.minimap.classList.toggle('hidden', c.myScene !== 'city');
  }

  /** Daily quota: earned today vs what the boss expects. Warnings in the afternoon and in the evening. */
  updateQuota(b, me, st) {
    const show = !!(b && me && st.quota && c_inDay(this.c));
    this.quota.classList.toggle('hidden', !show);
    if (!show) return;
    const earned = E.dayEarnings(me.today);
    const free = (b.pausedUntil || 0) >= st.day || !!me.today?.paused;
    const done = !free && earned >= st.quota;
    const late = !free && !done && this.c.clock >= 17 * 60;
    const key = JSON.stringify([earned, st.quota, free, done, late, t('hud.quota', { a: 1, b: 1 })]);
    if (key !== this.qk) {
      this.qk = key;
      this.quota.className = `chip quota${done ? ' done' : ''}${late ? ' late' : ''}`;
      const bar = h('div');
      bar.style.width = `${free ? 100 : Math.min(100, Math.round((earned / st.quota) * 100))}%`;
      put(clear(this.quota),
        h('div.qline', icon(done ? 'check' : 'quota'), free ? t('hud.quotaFree') : t(done ? 'hud.quotaDone' : 'hud.quota', { a: formatMoney(earned), b: formatMoney(st.quota) })),
        free ? null : h('div.qbar', bar));
    }
    // reminders (once per day each)
    const c = this.c, dayKey = st.day;
    if (this.qDay !== dayKey) { this.qDay = dayKey; this.qWarned = {}; }
    if (!free && st.phase === 'day') {
      if (done && !this.qWarned.done) { this.qWarned.done = true; c.toast(t('toast.quotaDone'), 'good'); c.audio.play('upgrade'); }
      const passed = [15, 18, 19.25].filter((hr) => c.clock >= hr * 60);
      const last = passed[passed.length - 1];
      if (!done && last != null && !this.qWarned[last]) {
        for (const hr of passed) this.qWarned[hr] = true;
        c.toast(t('toast.quotaWarn', { v: formatMoney(st.quota - earned) }), 'bad');
      }
    }
  }
}

function c_inDay(c) { return c.myScene === 'city' && (c.phase === 'day' || c.phase === 'pickup'); }
