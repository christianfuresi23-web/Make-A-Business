// The player's phone: bank, building upgrades with a 3D preview, staff, reviews, prices, map, side jobs, backpack, city.
import * as THREE from 'three';
import { h, clear } from './dom.js';
import { icon, starIcons } from './icons.js';
import { appIcon } from './appicons.js';
import { t, tPool } from '../i18n.js';
import { formatMoney, formatClock } from '../util.js';
import { BUSINESS_TYPES, DECOR, LEVELS, SHOP_ITEMS, PLAYER_BUFFS, GUARD_COST_PER_DAY, ALARM_COST, PRICE_MIN, PRICE_MAX, HACK_PACKAGES, CAR, DELIVERY, BRANCH, FLOOR2, CAR_TUNE, POLICE, CAR_MODELS, CAR_TRADE_IN, TAX, LUXURY, UNLOCK, EXHAUST, DARK_WEB, HEIST } from '../config.js';
import { makeCar } from '../render/props.js';
import { TUNE_STATS, carStats, tuneCost, kmh, zeroTo50, brakeFrom60, normTune, carModel } from '../sim/carstats.js';
import * as E from '../sim/economy.js';
import { PreviewStage } from '../render/preview.js';
import { buildBusiness } from '../render/buildings.js';
import { buildMarkers } from './maprender.js';
import { saveProfile } from '../storage.js';

const APPS = [
  { id: 'bank', icon: 'bank', color: '#c8f7d9' },
  { id: 'building', icon: 'building', color: '#ffe3b8' },
  { id: 'staff', icon: 'staff', color: '#d6e6ff' },
  { id: 'reviews', icon: 'reviews', color: '#fff3b0' },
  { id: 'prices', icon: 'prices', color: '#ffd6e4' },
  { id: 'map', icon: 'map', color: '#dff2c8' },
  { id: 'jobs', icon: 'jobs', color: '#d9d4e8' },
  { id: 'bag', icon: 'bag', color: '#f3dcc4' },
  { id: 'city', icon: 'city', color: '#e3dbff' },
  { id: 'garage', icon: 'car', color: '#ffd6cc' },
  { id: 'orders', icon: 'courier', color: '#cdeffd' },
  { id: 'realestate', icon: 'branch', color: '#e2f0cb' },
  { id: 'dark', icon: 'lockpick', color: '#141416' },
];

export class Phone {
  constructor(client) {
    this.c = client;
    this.wrap = h('div.phone-wrap.hidden');
    this.screen = h('div.screen');
    this.wrap.append(h('div.phone', this.screen, h('div.home-btn')));
    client.ui.append(this.wrap);
    this.app = null;
    this.open = false;
    this.sel = null; // selected upgrade in the building app
    this.dirty = true;
    this.preview = null;
  }

  toggle() { if (this.open) this.close(); else this.show(); }

  show(app = null) {
    this.open = true;
    this.app = app;
    this.wrap.classList.remove('hidden');
    this.dirty = true;
    this.render();
    this.c.app.audio.play('click');
  }

  close() {
    if (!this.open) return;
    this.open = false;
    this.wrap.classList.add('hidden');
    this.disposePreview();
    this.c.onPhoneClosed?.();
  }

  go(app) { this.c.app.audio.play('click'); this.app = app; this.sel = null; this.disposePreview(); this.render(); }

  disposePreview() {
    if (this.preview) { this.preview.stage.dispose(); this.preview = null; }
  }

  /** Called when game data changes; re-renders the open app (cheaply rate-limited). */
  refresh() { this.dirty = true; }

  tick(dt) {
    if (!this.open) return;
    this.refreshT = (this.refreshT || 0) - dt;
    if (this.app === 'map') { this.drawMap(); }
    if (this.dirty && this.refreshT <= 0) {
      this.refreshT = 0.4;
      this.dirty = false;
      if (this.appKey() !== this.lastKey) this.render();
    }
  }

  /** Only re-render an app when the data it shows has changed (keeps sliders and the 3D preview stable). */
  appKey() {
    const c = this.c, me = c.mine || {}, b = c.myBiz() || {}, st = c.state || {};
    const brp = me.branch && (st.biz || []).find((x) => x.id === me.branch.id);
    const branchKey = brp ? [brp.level, brp.decor, brp.floors, brp.guard, brp.alarm] : null;
    const k = {
      null: [st.day],
      bank: [me.money, me.biz?.register, me.today, b.cashier, b.guard, st.day],
      building: [b.level, b.decor, me.money, this.sel, b.floors, b.luxury, me.biz?.xp?.total, this.site, branchKey],
      staff: [b.cashier, b.guard, b.alarm, b.type, b.courier, this.site, branchKey],
      reviews: [me.biz?.nReviews, me.biz?.rating, me.biz?.reviews?.length],

      map: [],
      jobs: [me.contract, me.offers, me.channel?.kind, me.bigOffer, !!me.branch, me.dark],
      bag: [c.app.profile.items, me.buffs, me.shoesDay, me.maskDay, me.lawyerShield, c.phase],
      city: [(st.biz || []).map((x) => [x.id, x.level, x.pausedUntil, x.ownerOnline, x.price, x.ownerName])],
      garage: [me.carOwned, me.carColor, me.car?.hp, me.money, this.carColor, b.type, me.carTune, me.carModel, this.carPick, me.carUnlocked, Math.floor(me.carKm || 0), this.carConfirm, me.carExhaust],
      prices: [b.priceMult, b.type, b.luxury, me.biz?.receipts, me.biz?.unprinted],
      orders: [me.orders, me.rides, me.breakdown, me.deals, me.order, b.type],
      realestate: [me.branch, me.money, (st.biz || []).map((x) => x.plot), this.rePlot, b.type],
      dark: [me.dark, me.money, me.contract?.big],
    }[this.app];
    return `${this.app}|${JSON.stringify(k)}`;
  }

  render() {
    this.dirty = false;
    this.lastKey = this.appKey();
    const c = this.c;
    const scr = clear(this.screen);
    const st = c.state;
    scr.append(h('div.bar', h('span', formatClock(c.clock)), h('span', st ? t('hud.day', { d: st.day }) : '')));
    if (!this.app) {
      scr.append(
        h('div.head', h('h3', t('phone.home')), h('div.grow'), h('button.btn.small.white', { on: { click: () => this.close() } }, icon('close'))),
        h('div.apps', APPS.map((a) => h('button.app', { on: { click: () => this.go(a.id) } }, appIcon(a.id, 58), t(`app.${a.id}`)))),
        h('div', { style: { padding: '0 18px', fontWeight: 600, fontSize: '13px', opacity: 0.7 } }, t('hud.phoneHint')),
      );
      return;
    }
    const app = APPS.find((a) => a.id === this.app);
    const body = h(`div.body${app.id === 'dark' ? '.darkweb' : ''}`);
    scr.append(h('div.head', h('button.btn.small.white', { on: { click: () => this.go(null) } }, icon('back')), h('h3', appIcon(app.id, 28), ' ', t(`app.${app.id}`)), h('div.grow'),
      h('button.btn.small.white', { on: { click: () => this.close() } }, icon('close'))), body);
    const fn = this[`app_${this.app}`];
    if (fn) fn.call(this, body);
  }

  // ------------------------------------------------------------------ apps
  app_bank(body) {
    const c = this.c, me = c.mine, b = c.myBiz(), st = c.state;
    if (!me) return;
    body.append(h('div.card.hl', h('div.k', t('bank.balance')), h('div.v', formatMoney(me.money))));
    if (b && me.biz) {
      const T = BUSINESS_TYPES[b.type];
      if (T.kind === 'shop') body.append(h('div.card', h('div.k', t('bank.register')), h('div.v', formatMoney(me.biz.register)), h('div', { style: { fontSize: '12px', fontWeight: 500 } }, t('bank.registerNote'))));
      const up = E.upcomingBills(b, me.branch && st.biz.find((x) => x.id === me.branch.id));
      const days = E.daysUntilBills(st.day);
      body.append(h('div.card',
        h('div', { style: { fontWeight: 600, marginBottom: '4px' } }, days === 0 ? [icon('warning'), ' ', t('bank.billsToday')] : t('bank.nextBills', { n: days })),
        h('div.line', h('span', t('bank.rent')), h('span', formatMoney(up.rent))),
        h('div.line', h('span', t('bank.products')), h('span', formatMoney(up.products))),
        b.cashier ? h('div.line', h('span', t('bank.cashier')), h('span', formatMoney(up.cashier))) : null,
        up.courier ? h('div.line', h('span', t('bank.courier')), h('span', formatMoney(up.courier))) : null,
        up.floor ? h('div.line', h('span', t('bank.floor')), h('span', formatMoney(up.floor))) : null,
        up.branch ? h('div.line', h('span', t('bank.branch')), h('span', formatMoney(up.branch))) : null,
        h('div.line.total', h('span', t('bank.total')), h('span', formatMoney(up.total))),
        b.guard ? h('div.line', h('span', t('bank.guard')), h('span', formatMoney(GUARD_COST_PER_DAY))) : null,
        h('div', { style: { fontSize: '12px', fontWeight: 600, color: 'var(--alarm)', marginTop: '6px' } }, t('bank.warning'))));
    }
    const td = me.today || {};
    const rows = [['summary.sales', td.sales], ['summary.crime', td.crime], ['bank.taxes', -td.taxes], ['summary.upgrades', -td.spent], ['summary.stolen', -td.stolen], ['report.fines', -td.fines]].filter(([, v]) => v);
    body.append(h('div.card', h('div', { style: { fontWeight: 600 } }, t('bank.log')),
      rows.length ? rows.map(([k, v]) => h('div.line', h('span', t(k)), h('span', { style: { color: v < 0 ? 'var(--alarm)' : 'var(--money)' } }, `${v > 0 ? '+' : ''}${formatMoney(v)}`))) : h('div.muted', t('bank.noLog'))));
  }

  /** Main shop or branch: a switch at the top of the Building and Staff apps when you own a branch. */
  pickSite(body) {
    const c = this.c, main = c.myBiz(), me = c.mine || {};
    const br = me.branch && c.state?.biz.find((x) => x.id === me.branch.id);
    if (!main || !br) { this.site = 'main'; return { b: main, site: 'main', main }; }
    const site = this.site === 'branch' ? 'branch' : 'main';
    body.append(h('div.seg', ['main', 'branch'].map((k) => h(`button.btn.small${k === site ? '.on' : '.white'}`, {
      on: { click: () => { this.site = k; this.sel = null; this.disposePreview(); this.render(); } },
    }, t(`site.${k}`)))));
    return { b: site === 'branch' ? br : main, site, main };
  }

  app_building(body) {
    const c = this.c, me = c.mine;
    const { b, site } = this.pickSite(body);
    if (!b) { body.append(h('div.card', t('building.noBiz'))); return; }
    const next = E.nextLevelCost(b.level);
    const opts = [];
    if (next != null) opts.push({ id: 'level', icon: 'levelup', name: t('building.levelUp', { n: b.level + 1 }), desc: '', cost: next });
    if (BUSINESS_TYPES[b.type].kind !== 'dealer') {
      const req = b.level < FLOOR2.minLevel ? ` ${t('building.floor2.req')}.` : '';
      opts.push({ id: 'floor2', icon: 'stairs', name: t('building.floor2'), desc: t('building.floor2.d', { c: formatMoney(FLOOR2.bills) }) + req, cost: FLOOR2.cost, owned: (b.floors || 1) >= 2, locked: !!req });
    }
    for (const d of DECOR) opts.push({ id: d.id, icon: d.icon, name: t(`decor.${d.id}`), desc: t(`decor.${d.id}.d`), cost: d.cost, owned: b.decor.includes(d.id) });
    if (!this.sel) this.sel = opts.find((o) => !o.owned)?.id || null;
    const sel = opts.find((o) => o.id === this.sel);
    // preview
    const canvas = h('canvas');
    const lbl = h('div.lbl', sel && !sel.owned ? t('building.after') : t('building.current'));
    const xp = me?.biz?.xp;
    if (xp) {
      const bar = h('div'); bar.style.width = `${Math.round((xp.into / xp.need) * 100)}%`;
      const canLux = !b.luxury && ['shop', 'taxi'].includes(BUSINESS_TYPES[b.type].kind);
      body.append(h('div.card.hl',
        h('div', { style: { fontWeight: 600 } }, icon('levelup'), ' ', t('xp.level', { n: xp.level }), b.luxury ? h('span', { style: { marginLeft: '10px' } }, icon('crown'), ' Luxury') : null),
        h('div.qbar', bar), h('div', { style: { fontSize: '12px', fontWeight: 500 } }, t('xp.next', { a: xp.into, b: xp.need })),
        canLux ? h('div', { style: { fontSize: '12px', fontWeight: 500, marginTop: '4px' } }, t('luxury.desc', { n: LUXURY.level })) : null,
        canLux ? h('button.btn.small.green', { disabled: xp.level < LUXURY.level || (me.money || 0) < LUXURY.cost, on: { click: () => c.action('luxury') } },
          xp.level < LUXURY.level ? t('luxury.locked', { n: LUXURY.level }) : t('luxury.buy', { c: formatMoney(LUXURY.cost) })) : null));
    }
    body.append(h('div', { style: { fontWeight: 600 } }, `${t('building.level', { n: b.level })} / ${LEVELS.length}`), h('div.preview-box', canvas, lbl));
    const state = { type: b.type, level: b.level, decor: [...b.decor], cashier: b.cashier, guard: b.guard, alarm: b.alarm, floors: b.floors || 1, courier: b.courier, luxury: b.luxury, signLines: [t(`biz.${b.type}`).toUpperCase(), t(site === 'branch' ? 'city.branch' : 'city.owner', { n: b.ownerName })] };
    if (sel && !sel.owned) { if (sel.id === 'level') state.level++; else if (sel.id === 'floor2') state.floors = 2; else state.decor.push(sel.id); }
    this.disposePreview();
    const stage = new PreviewStage(canvas, { distance: 30, height: 15, target: new THREE.Vector3(0, 2, -1.5) });
    const group = buildBusiness(state);
    stage.setObject(group, { dispose: (g) => { for (const ch of g.userData.staff || []) ch.dispose(); } });
    stage.start((dt) => { for (const s of group.userData.staff) s.update(dt, 0); });
    this.preview = { stage };
    if (next == null) body.append(h('div.card.hl', icon('trophy'), ' ', t('building.max')));
    for (const o of opts) {
      body.append(h(`div.upg${o.id === this.sel ? '.sel' : ''}${o.owned ? '.owned' : ''}`, { on: { click: () => { this.sel = o.id; this.disposePreview(); this.render(); } } },
        h('div.uico', icon(o.icon)), h('div', h('div.nm', o.name), o.desc ? h('div.ds', o.desc) : null),
        h('div.cost', o.owned ? [icon('check'), ' ', t('building.owned')] : formatMoney(o.cost))));
    }
    if (sel && !sel.owned) {
      body.append(h('button.btn.green', {
        disabled: (me?.money || 0) < sel.cost || !!sel.locked,
        on: { click: () => { c.action(sel.id === 'level' ? 'level' : sel.id === 'floor2' ? 'floor2' : 'decor', sel.id === 'level' || sel.id === 'floor2' ? { site } : { id: sel.id, site }); this.sel = null; setTimeout(() => this.refresh(), 250); } },
      }, t('building.buy', { c: formatMoney(sel.cost) })));
    }
  }

  app_staff(body) {
    const c = this.c, b = c.myBiz();
    const { b: sb, site } = this.pickSite(body);
    if (!b) { body.append(h('div.card', t('building.noBiz'))); return; }
    const T = BUSINESS_TYPES[b.type];
    if (site === 'branch') body.append(h('div.card', h('div', { style: { fontSize: '12px', fontWeight: 500 } }, t('site.branchStaff'))));
    else if (T.kind !== 'shop') body.append(h('div.card', t('staff.notShop')));
    else {
      body.append(h('div.card',
        h('div.row', h('div.bigico', icon('staff')), h('div.grow', h('div', { style: { fontWeight: 600 } }, t('staff.cashier')), h('div', { style: { fontSize: '12px', fontWeight: 500 } }, t('staff.cashier.d', { c: formatMoney(T.cashier) })))),
        h('div.row', { style: { justifyContent: 'flex-end', marginTop: '6px' } }, b.cashier
          ? h('button.btn.small.red', { on: { click: () => c.action('fire', { role: 'cashier' }) } }, t('staff.fire'))
          : h('button.btn.small.green', { on: { click: () => c.action('hire', { role: 'cashier' }) } }, t('staff.hire')))));
    }
    if (site === 'main' && T.kind === 'shop' && b.type !== 'mechanic') {
      body.append(h('div.card',
        h('div.row', h('div.bigico', icon('courier')), h('div.grow', h('div', { style: { fontWeight: 600 } }, t('staff.courier')), h('div', { style: { fontSize: '12px', fontWeight: 500 } }, t('staff.courier.d', { c: formatMoney(DELIVERY.courierCost) })))),
        h('div.row', { style: { justifyContent: 'flex-end', marginTop: '6px' } }, T.illegal ? h('span', { style: { fontWeight: 600 } }, t('toast.courierIllegal')) : b.courier
          ? h('button.btn.small.red', { on: { click: () => c.action('fire', { role: 'courier' }) } }, t('staff.fire'))
          : h('button.btn.small.green', { on: { click: () => c.action('hire', { role: 'courier' }) } }, t('staff.hire')))));
    }
    body.append(h('div.card',
      h('div.row', h('div.bigico', icon('guard')), h('div.grow', h('div', { style: { fontWeight: 600 } }, t('staff.guard')), h('div', { style: { fontSize: '12px', fontWeight: 500 } }, t('staff.guard.d')))),
      h('div.row', { style: { justifyContent: 'flex-end', marginTop: '6px' } }, T.kind !== 'shop' ? null : sb.guard
        ? h('button.btn.small.red', { on: { click: () => c.action('fire', { role: 'guard', site }) } }, t('staff.fire'))
        : h('button.btn.small.green', { on: { click: () => c.action('hire', { role: 'guard', site }) } }, t('staff.hire')))));
    body.append(h('div.card',
      h('div.row', h('div.bigico', icon('siren')), h('div.grow', h('div', { style: { fontWeight: 600 } }, t('staff.alarm')), h('div', { style: { fontSize: '12px', fontWeight: 500 } }, t('staff.alarm.d', { c: formatMoney(ALARM_COST) })))),
      h('div.row', { style: { justifyContent: 'flex-end', marginTop: '6px' } }, sb.alarm
        ? h('span', { style: { fontWeight: 600 } }, icon('check'), ' ', t('staff.installed'))
        : h('button.btn.small.green', { on: { click: () => c.action('alarm', { site }) } }, `${t('staff.install')} ${formatMoney(ALARM_COST)}`))));
  }

  /** Before buying: the car turning in 3D, its numbers, the price after the trade-in. */
  garageConfirm(body) {
    const c = this.c, me = c.mine || {};
    const m = CAR_MODELS.find((x) => x.id === this.carConfirm);
    if (!m) { this.carConfirm = null; return false; }
    const col = me.carOwned ? me.carColor : this.carColor || CAR.colors[0];
    const tradeIn = me.carOwned ? Math.round(carModel(me.carModel).price * CAR_TRADE_IN) : 0;
    const cost = m.price - tradeIn, s = carStats(me.carTune, m.id, me.carUnlocked);
    const small = (txt) => h('div', { style: { fontSize: '13px', fontWeight: 500 } }, txt);
    const canvas = h('canvas');
    body.append(h('div.preview-box.big', canvas, h('div.lbl', t(`carm.${m.id}`))));
    this.disposePreview();
    const stage = new PreviewStage(canvas, { distance: 7.2, height: 2.4, target: new THREE.Vector3(0, 0.6, 0) });
    const mesh = makeCar(col, { iridescent: false, model: m.id, tune: me.carTune });
    stage.setObject(mesh);
    stage.start((dt) => { mesh.rotation.y += dt * 0.6; });
    this.preview = { stage };
    body.append(h('div.card',
      h('div', { style: { fontWeight: 600, fontSize: '20px', display: 'flex', justifyContent: 'space-between', gap: '10px' } }, h('span', t(`carm.${m.id}`)), h('span', formatMoney(m.price))),
      small(`${t('tune.speed')}: ${kmh(s.maxSpeed)} km/h`), small(`${t('tune.accel')}: 0-50 km/h ${zeroTo50(s).toFixed(1)} s`),
      small(`${t('tune.brake')}: ${brakeFrom60(s).toFixed(1)} m`), small(`${t('tune.nitro')}: ${kmh(s.maxSpeed * s.nitroBoost)} km/h`),
      me.carOwned ? small(t('garage.tradeIn', { c: formatMoney(tradeIn) })) : null));
    body.append(h('div.row', { style: { gap: '8px' } },
      h('button.btn.white', { style: { flex: 1, minWidth: 0, padding: '10px 6px' }, on: { click: () => { this.carConfirm = null; this.render(); } } }, t('garage.cancel')),
      h('button.btn.green', { style: { flex: 2, minWidth: 0, padding: '10px 6px', fontSize: '16px' }, disabled: (me.money || 0) < cost, on: { click: () => {
        c.action('buyCar', { model: m.id, color: col }); this.carConfirm = null; this.carPick = null; setTimeout(() => this.refresh(), 300);
      } } }, cost > 0 ? t('garage.buy', { c: formatMoney(cost) }) : t('garage.swap'))));
    return true;
  }

  app_garage(body) {
    const c = this.c, me = c.mine || {}, b = c.myBiz();
    if (this.carConfirm && this.garageConfirm(body)) return;
    const car = me.car;
    const owned = !!me.carOwned || !!car;
    const color = car?.kind === 'taxi' ? '#ffcc00' : owned ? me.carColor || CAR.colors[0] : this.carColor || CAR.colors[0];
    const showModel = this.carPick || me.carModel || 'city';
    const canvas = h('canvas');
    body.append(h('div.preview-box', canvas, h('div.lbl', car?.kind === 'taxi' ? t('garage.yourTaxi') : owned ? t('garage.yourCar') : t('garage.buyTitle'))));
    this.disposePreview();
    const stage = new PreviewStage(canvas, { distance: 7.5, height: 2.8, target: new THREE.Vector3(0, 0.6, 0) });
    const mesh = makeCar(color, { iridescent: false, taxi: car?.kind === 'taxi' && !this.carPick, tune: me.carTune, model: showModel });
    stage.setObject(mesh);
    stage.start((dt) => { mesh.rotation.y += dt * 0.5; });
    this.preview = { stage };
    const small = (txt) => h('div', { style: { fontSize: '12px', fontWeight: 500 } }, txt);
    // the dealership: six models, dearer when faster (your old car is traded in)
    const tradeIn = me.carOwned ? Math.round(carModel(me.carModel).price * CAR_TRADE_IN) : 0;
    const shop = h('div.card', h('div', { style: { fontWeight: 600 } }, t('garage.models')), small(me.carOwned ? t('garage.tradeIn', { c: formatMoney(tradeIn) }) : t('garage.buyDesc')));
    for (const m of CAR_MODELS) {
      const s = carStats(me.carTune, m.id), mine = me.carOwned && me.carModel === m.id, cost = m.price - tradeIn;
      shop.append(h(`div.tune-row${showModel === m.id ? '.pick' : ''}`, { on: { click: () => { this.carPick = m.id; this.render(); } } },
        h('div.bigico', icon('car')),
        h('div.grow', h('div', { style: { fontWeight: 600, display: 'flex', justifyContent: 'space-between', gap: '10px' } }, h('span', t(`carm.${m.id}`)), h('span', formatMoney(m.price))),
          small(`${kmh(s.maxSpeed)} km/h, 0-50 ${zeroTo50(s).toFixed(1)} s, ${brakeFrom60(s).toFixed(1)} m`)),
        mine ? h('span', { style: { fontWeight: 600 } }, icon('check'))
          : h('button.btn.small.green', { on: { click: (e) => { e.stopPropagation(); this.carConfirm = m.id; this.render(); this.screen.scrollTop = 0; } } },
            cost > 0 ? formatMoney(cost) : t('garage.swap'))));
    }
    if (!owned) {
      body.append(h('div', { style: { fontWeight: 600 } }, t('garage.color')));
      body.append(h('div.swatches', CAR.colors.map((col) => h(`button.swatch${col === color ? '.on' : ''}`, { style: { background: col }, on: { click: () => { this.carColor = col; this.render(); } } }))));
      body.append(shop);
      if (!b) body.append(h('div.card', small(t('garage.noBiz'))));
    } else {
      const hp = car ? car.hp : 100;
      const bar = h('div'); bar.style.width = `${hp}%`;
      body.append(h('div.card', h('div', { style: { fontWeight: 600 } }, icon('wrench'), ' ', t('garage.condition', { v: hp })), h('div.qbar', bar)));
      if (hp < 100) {
        body.append(h('button.btn.green', { disabled: (me.money || 0) < CAR.repairCost, on: { click: () => c.action('repairCar') } }, t('garage.tow', { c: formatMoney(CAR.repairCost) })), small(t('garage.mechanicHint')));
      } else body.append(h('div.card', small(car?.kind === 'taxi' ? t('garage.taxi') : t('garage.parked'))));
      // tuning: 5 levels of speed, acceleration, brakes and drift
      if (!me.carOwned) body.append(h('div.card', small(t('garage.needCar'))));
      else {
        const tune = normTune(me.carTune), now = carStats(tune, me.carModel, me.carUnlocked);
        const val = (k, s) => (k === 'speed' ? t('tune.speed.v', { v: kmh(s.maxSpeed) }) : k === 'accel' ? t('tune.accel.v', { v: zeroTo50(s).toFixed(1) })
          : k === 'brake' ? t('tune.brake.v', { v: brakeFrom60(s).toFixed(1) }) : k === 'nitro' ? t('tune.nitro.v', { v: kmh(s.maxSpeed * s.nitroBoost), s: s.nitroTime.toFixed(1), r: s.nitroRecharge.toFixed(0) })
          : t('tune.drift.v', { v: Math.round((s.driftSteer / 1.5) * 100) }));
        const short = (k, s) => (k === 'speed' ? `${kmh(s.maxSpeed)} km/h` : k === 'accel' ? `${zeroTo50(s).toFixed(1)} s` : k === 'brake' ? `${brakeFrom60(s).toFixed(1)} m`
          : k === 'nitro' ? `${kmh(s.maxSpeed * s.nitroBoost)} km/h, ${s.nitroTime.toFixed(1)} s, ${s.nitroRecharge.toFixed(0)} s` : `${Math.round((s.driftSteer / 1.5) * 100)}%`);
        const card = h('div.card', h('div', { style: { fontWeight: 600 } }, t('garage.stats')), small(t('garage.tuneHint')),
          small(t('garage.police', { v: kmh(POLICE.carSpeed), w: kmh(POLICE.carSpeed + POLICE.carPerStar) })));
        for (const k of TUNE_STATS) {
          const lvl = tune[k], cost = tuneCost(lvl);
          const next = cost != null ? carStats({ ...tune, [k]: lvl + 1 }, me.carModel, me.carUnlocked) : null;
          const dots = h('span.tune-dots', ...Array.from({ length: CAR_TUNE.max }, (_, i) => h(`i${i < lvl ? '.on' : ''}`)));
          card.append(h('div.tune-row',
            h('div.bigico', icon(`tune_${k}`)),
            h('div.grow', h('div', { style: { fontWeight: 600 } }, t(`tune.${k}`), ' ', dots), small(val(k, now)), next ? small(`> ${short(k, next)}`) : null),
            cost != null
              ? h('button.btn.small.green', { disabled: (me.money || 0) < cost, on: { click: () => { c.action('tuneCar', { stat: k }); setTimeout(() => this.refresh(), 300); } } }, t('tune.up', { c: formatMoney(cost) }))
              : h('span', { style: { fontWeight: 600 } }, icon('check'), ' ', t('tune.max'))));
        }
        // exhaust: louder engine; the full system spits flames at the rev limiter
        const ex = me.carExhaust || 0;
        const exRow = (lvl, name, desc) => h('div.tune-row', h('div.bigico', icon('tune_nitro')),
          h('div.grow', h('div', { style: { fontWeight: 600 } }, name), small(desc)),
          ex >= lvl ? h('span', { style: { fontWeight: 600 } }, icon('check'))
            : h('button.btn.small.green', { disabled: (me.money || 0) < EXHAUST.cost[lvl], on: { click: () => c.action('exhaust', { level: lvl }) } }, formatMoney(EXHAUST.cost[lvl])));
        body.append(h('div.card', h('div', { style: { fontWeight: 600 } }, t('exhaust.title')),
          exRow(1, t('exhaust.muffler'), t('exhaust.mufflerD')), exRow(2, t('exhaust.full'), t('exhaust.fullD'))));
        // the mechanic's limiter unlock and the odometer
        body.append(h('div.card', h('div', { style: { fontWeight: 600 } }, icon('wrench'), ' ', t('unlock.title')),
          small(me.carUnlocked ? t('unlock.done') : t('unlock.desc', { v: me.carModel === 'hyper' ? UNLOCK.hyperKmh : UNLOCK.kmh, c: formatMoney(UNLOCK.cost) })),
          small(t('garage.odo', { v: (me.carKm || 0).toFixed(1) }))));
        body.append(card, shop);
        // repaint
        const pick = this.carColor && this.carColor !== me.carColor ? this.carColor : null;
        body.append(h('div', { style: { fontWeight: 600 } }, t('garage.color')));
        body.append(h('div.swatches', CAR.colors.map((col) => h(`button.swatch${col === (pick || me.carColor) ? '.on' : ''}`, { style: { background: col }, on: { click: () => { this.carColor = col; this.render(); } } }))));
        if (pick) body.append(h('button.btn', { disabled: (me.money || 0) < CAR_TUNE.paint, on: { click: () => { c.action('paintCar', { color: pick }); this.carColor = null; setTimeout(() => this.refresh(), 300); } } }, t('garage.paint', { c: formatMoney(CAR_TUNE.paint) })));
      }
    }
    body.append(h('div.card', small(t('garage.controls'))));
  }

  app_orders(body) {
    const c = this.c, me = c.mine || {}, b = c.myBiz();
    if (!b) { body.append(h('div.card', t('building.noBiz'))); return; }
    const T = BUSINESS_TYPES[b.type];
    const small = (txt) => h('div', { style: { fontSize: '12px', fontWeight: 500 } }, txt);
    const row = (ic, title, sub) => h('div.card', h('div.row', h('div.bigico', icon(ic)), h('div.grow', h('div', { style: { fontWeight: 600 } }, title), sub ? small(sub) : null)));
    let n = 0;
    if (b.type === 'taxi') {
      body.append(h('div.card', h('div', { style: { fontWeight: 600 } }, t('orders.taxiTitle')), small(t('orders.taxiHelp'))));
      for (const r of me.rides || []) { n++; body.append(row('passenger', t('orders.ride', { n: r.name, v: formatMoney(r.fare) }), r.state === 'aboard' ? t('orders.rideOnboard') : `${t('orders.rideWaiting')} (${t('orders.left', { s: r.left })})`)); }
    } else if (b.type === 'mechanic') {
      body.append(h('div.card', h('div', { style: { fontWeight: 600 } }, t('orders.mechTitle')), small(t('orders.mechHelp'))));
      if (me.breakdown) { n++; body.append(row('wrench', t('orders.breakdown', { v: formatMoney(me.breakdown.reward) }), t('orders.left', { s: me.breakdown.left }))); }
    } else if (b.type === 'dealer') {
      body.append(h('div.card', h('div', { style: { fontWeight: 600 } }, t('orders.dealTitle')), small(t('orders.dealHelp'))));
      for (const d of me.deals || []) { n++; body.append(row('dealer', t('orders.buyer', { v: formatMoney(d.reward) }), t('orders.left', { s: d.left }))); }
    } else if (T.kind === 'shop') {
      body.append(h('div.card', h('div', { style: { fontWeight: 600 } }, t('orders.deliveryTitle')), small(t('orders.deliveryHelp'))));
      for (const o of me.orders || []) {
        n++;
        const st = o.state === 'carry' ? t('orders.carrying') : o.state === 'out' ? t('orders.courier') : t('orders.waiting');
        body.append(row('courier', t('orders.order', { n: o.n, v: formatMoney(o.value) }), o.state === 'out' ? st : `${st} (${t('orders.left', { s: o.left })})`));
      }
    }
    if (!n) body.append(h('div.card', small(t('orders.none'))));
  }

  app_realestate(body) {
    const c = this.c, me = c.mine || {}, b = c.myBiz(), st = c.state;
    const small = (txt) => h('div', { style: { fontSize: '12px', fontWeight: 500 } }, txt);
    body.append(h('div.card', small(t('re.intro'))));
    if (!b || BUSINESS_TYPES[b.type].kind !== 'shop' || !c.city) { body.append(h('div.card', small(t('re.onlyShops')))); return; }
    const T = BUSINESS_TYPES[b.type];
    const home = c.city.plots[b.plot];
    if (me.branch) {
      const p = c.city.plots[me.branch.plot];
      body.append(h('div.card.hl', h('div', { style: { fontWeight: 600 } }, icon('branch'), ' ', t('re.owned')),
        small(t('re.dist', { m: Math.round(Math.hypot(p.x - home.x, p.z - home.z)) })),
        h('div.line', h('span', t('bank.register')), h('span', formatMoney(me.branch.register))),
        h('div.line', h('span', t('bank.branch')), h('span', formatMoney(T.rent + T.cashier)))));
      body.append(h('button.btn.red', { on: { click: () => c.action('closeBranch') } }, t('re.sell')));
      return;
    }
    const used = new Set(st.biz.map((x) => x.plot));
    const free = c.city.plots.filter((p) => !used.has(p.index)).map((p) => ({ p, d: Math.round(Math.hypot(p.x - home.x, p.z - home.z)) })).sort((a, z) => a.d - z.d);
    if (!free.length) { body.append(h('div.card', small(t('re.none')))); return; }
    if (this.rePlot == null || used.has(this.rePlot)) this.rePlot = free[0].p.index;
    body.append(h('div', { style: { fontWeight: 600 } }, t('re.choose')));
    for (const f of free.slice(0, 6)) {
      body.append(h(`div.upg${f.p.index === this.rePlot ? '.sel' : ''}`, { on: { click: () => { this.rePlot = f.p.index; this.render(); } } },
        h('div.uico', icon('building')), h('div', h('div.nm', t('re.free', { m: f.d })))));
    }
    body.append(h('div.card.contract',
      h('div', { style: { fontWeight: 600, letterSpacing: '1px' } }, icon('contract'), ' ', t('re.contract')),
      small(`1. ${t('re.term1', { c: formatMoney(BRANCH.price) })}`), small(`2. ${t('re.term2', { c: formatMoney(T.rent + T.cashier) })}`),
      small(`3. ${t('re.term3')}`), small(`4. ${t('re.term4')}`)));
    body.append(h('button.btn.green', { disabled: (me.money || 0) < BRANCH.price, on: { click: () => { c.action('buyBranch', { plot: this.rePlot }); setTimeout(() => this.refresh(), 300); } } }, t('re.sign', { c: formatMoney(BRANCH.price) })));
  }

  app_reviews(body) {
    const c = this.c, me = c.mine, b = c.myBiz();
    if (!b || !me?.biz) { body.append(h('div.card', t('building.noBiz'))); return; }
    const r = me.biz.rating;
    body.append(h('div.card.hl',
      h('div', { style: { fontSize: '26px' } }, starIcons(r)),
      h('div', { style: { fontWeight: 600 } }, r == null ? t('reviews.none') : t('reviews.summary', { r: r.toFixed(1), n: me.biz.nReviews })),
      h('div', { style: { fontSize: '13px', fontWeight: 600 } }, t('reviews.businessmanChance', { p: `${(E.businessmanChance(r) * 100).toFixed(1)}%` })),
      h('div', { style: { fontSize: '12px', fontWeight: 500, opacity: 0.7 } }, t('reviews.private'))));
    for (const rv of [...me.biz.reviews].reverse()) {
      body.append(h('div.review', h('div.st', starIcons(rv.s)), h('div.tx', tPool(rv.k, rv.i)), h('div.by', rv.n, h('span', { style: { marginLeft: '8px', fontWeight: 500 } }, t('hud.day', { d: rv.d })))));
    }
  }

  app_prices(body) {
    const c = this.c, b = c.myBiz();
    if (!b) { body.append(h('div.card', t('building.noBiz'))); return; }
    const T = BUSINESS_TYPES[b.type];
    if (T.price <= 0) { body.append(h('div.card', t('staff.notShop'))); return; }
    const val = h('div.v');
    const show = (m) => { val.textContent = `${formatMoney(Math.round(T.price * m))} (${Math.round(m * 100)}%)`; };
    show(b.priceMult);
    const slider = h('input.price', {
      type: 'range', min: PRICE_MIN, max: b.luxury ? LUXURY.priceMax : PRICE_MAX, step: 0.05, value: b.priceMult,
      on: { input: (e) => show(+e.target.value), change: (e) => c.action('price', { m: +e.target.value }) },
    });
    body.append(h('div.card.hl', h('div.k', t('prices.title')), val, slider, h('div', { style: { fontSize: '13px', fontWeight: 600 } }, t('prices.base', { p: formatMoney(T.price) }))),
      h('div.card', { style: { fontWeight: 500, fontSize: '14px' } }, t(b.luxury ? 'prices.hintLuxury' : 'prices.hint')));
    // receipts: 24% tax, or none and the risk of a tax check
    const me = c.mine || {};
    const on = me.biz?.receipts !== false;
    body.append(h('div.card',
      h('div.row', h('div.bigico', icon('receipt')), h('div.grow', h('div', { style: { fontWeight: 600 } }, t('receipts.title')),
        h('div', { style: { fontSize: '12px', fontWeight: 500 } }, t(on ? 'receipts.on' : 'receipts.off', { p: Math.round(TAX.rate * 100), n: TAX.maxUnprinted, v: formatMoney(TAX.fine) })))),
      h('div.row', { style: { justifyContent: 'space-between', marginTop: '6px' } },
        h('span', { style: { fontWeight: 600, fontSize: '13px' } }, t('receipts.today', { n: me.biz?.unprinted || 0, t: formatMoney(me.today?.taxes || 0) })),
        h(`button.btn.small.${on ? 'red' : 'green'}`, { on: { click: () => c.action('receipts', { on: !on }) } }, t(on ? 'receipts.stop' : 'receipts.start')))));
  }

  app_map(body) {
    this.mapCanvas = h('canvas', { width: 600, height: 600 });
    body.append(h('div.mapbox', this.mapCanvas),
      h('div.legend', h('span', h('span.dot', { style: { display: 'inline-block', width: '12px', height: '12px', borderRadius: '50%', border: '2px solid #1c2126', background: '#e0a32b' } }), t('map.yourBiz')),
        h('span', icon('police'), t('map.station')), h('span', icon('package'), t('map.drop')), h('span', h('kbd', 'M'), t('map.title'))));
    this.drawMap();
  }

  drawMap() {
    const c = this.c;
    if (!this.mapCanvas || !c.map || !this.mapCanvas.isConnected) return;
    const ctx = this.mapCanvas.getContext('2d');
    const me = c.mine;
    const radar = me && (me.buffs?.radar || 0) >= c.state.day;
    const inCity = c.myScene === 'city';
    c.map.draw(ctx, {
      cx: 0, cz: 0, scale: 600 / 680, size: 600,
      markers: buildMarkers(c, { policeNear: radar ? 1e9 : 0, labels: true }),
      me: inCity ? { x: c.ctrl.pos.x, z: c.ctrl.pos.z, ry: c.ctrl.ry } : null,
    });
  }

  app_jobs(body) {
    const c = this.c, me = c.mine;
    if (!me) return;
    body.append(h('div.card', { style: { background: 'var(--alarm-soft)' } }, h('div', { style: { fontWeight: 600 } }, icon('warning'), ' ', t('jobs.title')), h('div', { style: { fontSize: '13px', fontWeight: 500 } }, t('jobs.warning'))));
    body.append(h('div.card', { style: { fontSize: '13px', fontWeight: 500 } }, h('div', icon('wallet'), ' ', t('jobs.pickpocket')), h('div', { style: { marginTop: '6px' } }, icon('loot'), ' ', t('jobs.rob'))));
    body.append(h('h3', { style: { margin: '4px 0 0', fontFamily: 'var(--font-title)' } }, icon('hacking'), ' ', t('jobs.contracts')));
    const jm = me.jobMult || 1;
    body.append(h('div.card.hl', h('div', { style: { fontWeight: 600 } }, icon('levelup'), ' ', t('jobs.levelBonus', { n: me.biz?.xp?.level || 1, p: Math.round((jm - 1) * 100) })),
      h('div', { style: { fontSize: '12px', fontWeight: 500 } }, t('jobs.levelBonusD'))));
    const ct = me.contract;
    // big jobs: $5,000+, but caught with the loot = one of your buildings closed for good
    const bigWarn = h('div', { style: { fontSize: '12px', fontWeight: 600, color: 'var(--alarm)' } }, icon('warning'), ' ', t(me.branch ? 'big.riskBranch' : 'big.riskAll'));
    if (ct?.big) {
      body.append(h('div.card.hl', { style: { background: 'var(--alarm-soft)' } },
        h('div', { style: { fontWeight: 600 } }, icon('loot'), ' ', `${t('big.active')}: ${t(`big.${ct.kind}`)}`),
        h('div', { style: { fontWeight: 600, fontSize: '22px' } }, formatMoney(ct.reward)), bigWarn,
        bigSteps(ct).map(([k, done, p]) => h('div', { style: { fontSize: '13px', fontWeight: 600, marginTop: '5px', opacity: done ? 0.5 : 1 } }, done ? [icon('check'), ' '] : null, t(k, p))),
        h('div', { style: { fontSize: '12px', fontWeight: 600, marginTop: '6px' } }, icon('lockpick'), ' ', t('big.tools', { n: me.dark?.picks || 0 }), me.dark?.pc ? h('span', { style: { marginLeft: '10px' } }, icon('gamingpc'), ' ', t('dark.pc')) : null),
        h('div.row', { style: { marginTop: '8px' } }, h('button.btn.small.white', { on: { click: () => this.go('dark') } }, t('big.openDark')), h('div.grow'), h('button.btn.small.red', { on: { click: () => c.action('abandon') } }, t('jobs.abandon')))));
    } else if (me.bigOffer) {
      const o = me.bigOffer;
      body.append(h('h3', { style: { margin: '4px 0 0', fontFamily: 'var(--font-title)' } }, icon('loot'), ' ', t('big.title')));
      body.append(h('div.card', { style: { background: 'var(--alarm-soft)' } },
        h('div', { style: { fontWeight: 600 } }, t(`big.${o.kind}`)),
        h('div', { style: { fontWeight: 600, fontSize: '22px' } }, formatMoney(o.reward)), bigWarn,
        h('div.row', { style: { justifyContent: 'flex-end', marginTop: '6px' } }, h('button.btn.small.green', { disabled: !!ct, on: { click: () => c.action('acceptBig') } }, t('jobs.accept')))));
    }
    if (ct && !ct.big) {
      const pk = HACK_PACKAGES.find((p) => p.id === ct.pkg);
      body.append(h('div.card.hl',
        h('div', { style: { fontWeight: 600 } }, `${t('jobs.active')}: ${t('jobs.contract', { pkg: t(`pkg.${ct.pkg}`), client: t(`client.${ct.client}`) })}`),
        h('div', { style: { fontWeight: 600, fontSize: '22px' } }, formatMoney(ct.reward)),
        h('div', { style: { fontSize: '12px', fontWeight: 600, color: 'var(--alarm)' } }, t('jobs.risk', { d: ct.days }), pk ? h('span', { style: { marginLeft: '8px' } }, Array.from({ length: pk.risk + 1 }, () => icon('fire'))) : null),
        h('div', { style: { fontSize: '13px', fontWeight: 600, marginTop: '6px', opacity: ct.hacked ? 0.5 : 1 } }, ct.hacked ? icon('check') : null, ct.hacked ? ' ' : '', t('jobs.step.hack')),
        h('div', { style: { fontSize: '13px', fontWeight: 600, marginTop: '4px' } }, t('jobs.step.deliver')),
        h('div.row', { style: { marginTop: '8px', flexWrap: 'wrap' } },
          !ct.hacked && !me.channel ? h('button.btn.small.purple', { on: { click: () => { c.action('chStart', { kind: 'hack', target: 'phone' }); this.close(); } } }, icon('phone'), t('jobs.hackPhone')) : null,
          me.channel?.kind === 'hack' ? h('span', { style: { fontWeight: 600 } }, t('jobs.hacking')) : null,
          h('div.grow'),
          h('button.btn.small.red', { on: { click: () => c.action('abandon') } }, t('jobs.abandon')))));
    }
    if (!me.offers?.length && !ct) body.append(h('div.card.muted', t('jobs.none')));
    for (const o of me.offers || []) {
      body.append(h('div.card',
        h('div', { style: { fontWeight: 600 } }, t('jobs.contract', { pkg: t(`pkg.${o.pkg}`), client: t(`client.${o.client}`) })),
        h('div.row', h('div', { style: { fontWeight: 600, fontSize: '20px' } }, formatMoney(o.reward)), h('div.grow'),
          h('div', { style: { fontSize: '12px', fontWeight: 600, color: 'var(--alarm)' } }, t('jobs.risk', { d: o.days }))),
        h('div.row', { style: { justifyContent: 'flex-end' } }, h('button.btn.small.green', { disabled: !!ct, on: { click: () => c.action('accept', { id: o.id }) } }, t('jobs.accept')))));
    }
  }

  app_bag(body) {
    const c = this.c, prof = c.app.profile, me = c.mine;
    const items = SHOP_ITEMS.filter((it) => (prof.items[it.id] || 0) > 0);
    if (!items.length) body.append(h('div.card.muted', t('bag.empty')));
    for (const it of items) {
      body.append(h('div.upg', h('div.uico', icon(it.icon)), h('div', h('div.nm', `${t(`item.${it.id}`)} ×${prof.items[it.id]}`), h('div.ds', t(`item.${it.id}.d`))),
        h('button.btn.small.green', { style: { marginLeft: 'auto' }, disabled: c.phase !== 'day' && it.id !== 'cash', on: { click: () => { c.action('use', { item: it.id }); } } }, t('bag.use'))));
    }
    const day = c.state?.day || 1;
    const active = Object.entries(me?.buffs || {}).filter(([, until]) => until >= day);
    if (me?.shoesDay === day) active.push(['shoes', day]);
    if (me?.maskDay === day) active.push(['mask', day]);
    if (me?.lawyerShield) active.push(['lawyer', day]);
    if (active.length) {
      body.append(h('h3', { style: { margin: '6px 0 0', fontFamily: 'var(--font-title)' } }, t('bag.buffs')));
      for (const [id] of active) {
        const ic = PLAYER_BUFFS[id]?.icon || SHOP_ITEMS.find((x) => x.id === id)?.icon || 'shine';
        const text = PLAYER_BUFFS[id] ? t(`buff.${id}`) : t(`item.${id}.d`);
        body.append(h('div.card', { style: { fontWeight: 600, fontSize: '13px' } }, icon(ic), ' ', text));
      }
    }
    void saveProfile;
  }

  app_dark(body) {
    const c = this.c, me = c.mine;
    if (!me) return;
    const d = me.dark || {};
    body.append(h('div.dw-head', h('div.dw-url', icon('lock'), ' hx7q2mvb4ksd.onion'), h('div.dw-note', t('dark.note'))));
    const row = (id, ic, price, info, action) => h('div.dw-item',
      h('div.dw-ico', icon(ic)),
      h('div.dw-txt', h('div.dw-nm', t(`dark.${id}`)), h('div.dw-ds', t(`dark.${id}.d`, { a: HEIST.alarmPhone, b: HEIST.alarmPc, s: HEIST.crackPc, n: DARK_WEB.disablerUses })), info),
      h('div.dw-side', h('div.dw-price', formatMoney(price)), action));
    const buy = (item, can) => h('button.dw-buy', { disabled: !can, on: { click: () => c.action('darkBuy', { item }) } }, t('dark.buy'));
    const owned = h('span.dw-owned', icon('check'), ' ', t('dark.owned'));
    body.append(row('pick', 'lockpick', DARK_WEB.pick, h('div.dw-info', t('dark.picks', { n: d.picks || 0, m: DARK_WEB.maxPicks })),
      buy('pick', (d.picks || 0) < DARK_WEB.maxPicks && me.money >= DARK_WEB.pick)));
    body.append(row('pc', 'gamingpc', DARK_WEB.pc, null, d.pc ? owned : buy('pc', me.money >= DARK_WEB.pc)));
    const dis = d.disabler
      ? h('div.dw-info', t('dark.left', { n: d.left ?? 0, m: DARK_WEB.disablerUses }), h('label.dw-switch',
        h('input', { type: 'checkbox', checked: !!d.disablerOn, on: { change: (e) => c.action('darkToggle', { on: e.target.checked }) } }),
        h('span', t(d.disablerOn ? 'dark.on' : 'dark.off'))))
      : null;
    body.append(row('disabler', 'alarmkit', DARK_WEB.disabler, dis, d.disabler ? owned : buy('disabler', me.money >= DARK_WEB.disabler)));
    body.append(h('div.dw-foot', t('dark.foot')));
  }

  app_city(body) {
    const c = this.c, st = c.state, mine = c.myBiz();
    for (const b of st.biz) {
      const T = BUSINESS_TYPES[b.type];
      const rival = mine && b.id !== mine.id && b.type === mine.type;
      const paused = (b.pausedUntil || 0) >= st.day;
      body.append(h(`div.card${mine && b.id === mine.id ? '.hl' : ''}`,
        h('div.row', h('div.bigico', icon(T.icon)),
          h('div.grow', h('div', { style: { fontWeight: 600 } }, t(`biz.${b.type}`)), h('div', { style: { fontSize: '13px', fontWeight: 600 } }, t('city.owner', { n: b.ownerName }), !b.ownerOnline ? ` ${t('city.offline')}` : '')),
          rival ? h('span.tag', { style: { background: 'var(--alarm)', color: '#fff', borderRadius: '4px', padding: '1px 6px', fontWeight: 600, fontSize: '12px' } }, t('city.rival')) : null),
        h('div', { style: { fontSize: '12px', fontWeight: 600, marginTop: '4px', display: 'flex', gap: '10px', flexWrap: 'wrap' } }, h('span', paused ? t('hud.paused', { d: b.pausedUntil }) : t('hud.open')), h('span', t('building.level', { n: b.level })), h('span', formatMoney(b.price))),
        h('div', { style: { fontSize: '12px', fontWeight: 500, opacity: 0.8 } }, t(`bizd.${b.type}`))));
    }
  }
}

/** The big job's steps for the jobs app: [key, done, params]. */
function bigSteps(ct) {
  return [
    ['big.step1', !!ct.doorOpen],
    ['big.step2', !!ct.vaultOpen, { s: HEIST.crackPhone }],
    ['big.step3', !!ct.hacked],
    ['big.step4', false],
  ];
}
