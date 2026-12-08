// In-game HUD: money, day and clock, business status, wanted stars, minimap, prompts, toasts.
import { h, clear, put, stars } from './dom.js';
import { t } from '../i18n.js';
import { formatMoney, formatClock } from '../util.js';
import { BUSINESS_TYPES } from '../config.js';
import { buildMarkers } from './maprender.js';

export class Hud {
  constructor(client) {
    this.c = client;
    this.el = h('div.hud');
    this.tl = h('div.tl');
    this.money = h('div.chip.money');
    this.dayChip = h('div.chip.dark');
    this.bizChip = h('div.chip');
    this.extra = h('div.col', { style: { gap: '8px' } });
    this.tl.append(this.money, this.dayChip, this.bizChip, this.extra);
    this.tr = h('div.tr');
    this.mapCanvas = h('canvas', { width: 190, height: 190 });
    this.minimap = h('div.minimap', this.mapCanvas);
    this.wanted = h('div.wanted');
    this.tr.append(this.minimap, this.wanted);
    this.bottom = h('div.bottom');
    this.prompts = h('div.col', { style: { alignItems: 'center', gap: '6px' } });
    this.progressBar = h('div');
    this.progress = h('div.progress.hidden', this.progressBar);
    this.bottom.append(this.progress, this.prompts);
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
    const el = h(`div.toast.${kind}`, text);
    this.toasts.append(el);
    while (this.toasts.children.length > 5) this.toasts.firstChild.remove();
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 320); }, ms);
  }

  bigText(main, sub = '', ms = 2500) {
    put(clear(this.big), main, sub ? h('small', sub) : null);
    this.big.classList.remove('hidden');
    clearTimeout(this.bigT);
    if (ms) this.bigT = setTimeout(() => this.big.classList.add('hidden'), ms);
  }
  hideBig() { this.big.classList.add('hidden'); }

  /** prompts: [{ key: 'E', text, hold }] ; progress: 0..1 or null */
  setPrompts(prompts, progress) {
    const key = JSON.stringify(prompts);
    if (key !== this.lastKey) {
      this.lastKey = key;
      clear(this.prompts);
      for (const p of prompts) this.prompts.append(h('div.prompt', p.key ? h('kbd', p.key) : null, p.text));
    }
    if (progress == null) this.progress.classList.add('hidden');
    else { this.progress.classList.remove('hidden'); this.progressBar.style.width = `${Math.round(progress * 100)}%`; }
  }

  update(dt) {
    const c = this.c, me = c.mine, st = c.state;
    if (!st) return;
    const day = st.day;
    // money
    const money = me ? me.money : 0;
    this.money.textContent = `💰 ${formatMoney(money)}`;
    this.money.classList.toggle('neg', money < 0);
    this.dayChip.textContent = `📅 ${t('hud.day', { d: day })} · 🕐 ${formatClock(c.clock)}`;
    const b = c.myBiz();
    if (b && me?.biz) {
      const T = BUSINESS_TYPES[b.type];
      const paused = (b.pausedUntil || 0) >= day;
      const rating = me.biz.rating;
      put(clear(this.bizChip),
        `${T.icon} ${t(`biz.${b.type}`)} · `,
        h(`span.${paused ? 'status-paused' : 'status-open'}`, paused ? t('hud.paused', { d: b.pausedUntil }) : t('hud.open')),
        T.kind === 'shop' ? h('span.stars', ` ${stars(rating)} `) : null,
        T.kind === 'shop' ? h('span', rating == null ? t('hud.noRating') : rating.toFixed(1)) : null,
      );
      this.bizChip.classList.remove('hidden');
    } else this.bizChip.classList.add('hidden');
    // extra chips: register, loot, package
    const parts = [];
    if (me?.biz && b && BUSINESS_TYPES[b.type].kind === 'shop') parts.push(['', `🧾 ${t('hud.register', { v: formatMoney(me.biz.register) })}`]);
    if (me?.loot > 0) parts.push(['.loot', `💎 ${t('hud.loot', { v: formatMoney(me.loot) })}`]);
    if (me?.hasPackage) parts.push(['.pkg', `📦 ${t('hud.package')}`]);
    const ek = JSON.stringify(parts);
    if (ek !== this.extraKey) { this.extraKey = ek; clear(this.extra).append(...parts.map(([k, s]) => h(`div.chip${k}`, s))); }
    // wanted
    const w = me?.wanted || 0;
    const wk = `w${w}`;
    if (wk !== this.wk) {
      this.wk = wk;
      clear(this.wanted);
      if (w > 0) for (let i = 1; i <= 3; i++) this.wanted.append(h(`span${i <= w ? '' : '.off'}`, '⭐'));
      this.wanted.classList.toggle('flash', w > 0);
    }
    // queue banner
    const q = me?.biz?.queue || 0;
    const near = c.nearOwnCounter;
    if (q > 0 && !near && c.phase === 'day' && b && (b.pausedUntil || 0) < day) {
      this.banner.textContent = `🔔 ${t('hud.waiting', { n: q })}`;
      this.banner.className = 'banner';
    } else if (c.myRobbed) {
      this.banner.textContent = `🚨 ${t('toast.robbingYou')}`;
      this.banner.className = 'banner alert';
    } else this.banner.className = 'banner hidden';
    // hints
    const hk = `${c.ctrl.first}`;
    if (hk !== this.hk) {
      this.hk = hk;
      clear(this.bl).append(h('span', h('kbd', 'Tab'), ' ', t('controls.phone')), h('span', h('kbd', 'V'), ' ', t('controls.camera')), h('span', h('kbd', 'Esc'), ' ', t('controls.pause')));
    }
    // minimap at ~15 fps
    this.mapT -= dt;
    if (this.mapT <= 0 && c.map && c.myScene === 'city') {
      this.mapT = 0.066;
      const ctx = this.mapCanvas.getContext('2d');
      const radar = me && (me.buffs?.radar || 0) >= day;
      c.map.draw(ctx, {
        cx: c.ctrl.pos.x, cz: c.ctrl.pos.z, scale: 1.25, rot: c.ctrl.yaw, size: 190, circle: true,
        markers: buildMarkers(c, { police: radar }), me: { x: c.ctrl.pos.x, z: c.ctrl.pos.z, ry: c.ctrl.ry },
      });
    }
    this.minimap.classList.toggle('hidden', c.myScene !== 'city');
  }
}
