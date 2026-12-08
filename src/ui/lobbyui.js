// Lobby overlay: room code, players, host controls, wardrobe and gold-token shop.
import * as THREE from 'three';
import { h, clear, put } from './dom.js';
import { t } from '../i18n.js';
import { COSMETICS, SHOP_ITEMS, MAX_PLAYERS } from '../config.js';
import { saveProfile } from '../storage.js';
import { PreviewStage } from '../render/preview.js';
import { Character } from '../render/character.js';

const CATS = ['skin', 'hair', 'hairColor', 'hat', 'glasses', 'top', 'topColor', 'bottom', 'bottomColor', 'shoes', 'acc'];
const ICONS = {
  none: '🚫', short: '✂️', spiky: '⚡', long: '💇', afro: '🌀', bun: '🍡', mohawk: '🦔', curly: '➰', cap: '🧢', beanie: '🧶', cowboy: '🤠',
  headphones: '🎧', chef: '👨‍🍳', tophat: '🎩', crown: '👑', round: '👓', sun: '🕶️', nerd: '🤓', star: '⭐', monocle: '🧐', tshirt: '👕', hoodie: '🧥',
  tank: '🎽', jacket: '🥼', suit: '👔', tux: '🤵', pants: '👖', shorts: '🩳', skirt: '👗', tie: '👔', scarf: '🧣', backpack: '🎒', mustache: '🥸',
  beard: '🧔', chain: '⛓️', cape: '🦸',
};

export class LobbyUI {
  constructor(client) {
    this.c = client;
    this.el = h('div.lobby-ui');
    this.codeBox = h('div.panel.code-box');
    this.tokensBox = h('div.tokens.tokens-box');
    this.hint = h('div.prompt.hint');
    this.count = h('div.countdown.hidden');
    this.el.append(this.codeBox, this.tokensBox, this.hint, this.count);
    this.side = null;
    this.cat = 'hair';
    client.ui.append(this.el);
    this.key = '';
  }

  setVisible(v) { this.el.classList.toggle('hidden', !v); if (!v) this.closeSide(); }

  update() {
    const c = this.c, st = c.state;
    if (!st) return;
    const room = c.room;
    const me = st.players.find((p) => p.id === c.myId);
    const key = JSON.stringify([room, st.players.map((p) => [p.name, p.bot, p.host, p.inVan, p.eliminated]), st.countdown, st.day, c.isHost, c.app.profile.tokens, me?.inVan, c.myBiz()?.type]);
    if (key === this.key) return;
    this.key = key;
    clear(this.codeBox);
    const codeEl = room.online
      ? h('div.code', room.code)
      : h('div.code.off', room.opening ? t('net.opening') : t('lobby.offline'));
    put(this.codeBox,
      h('div.row', h('h2', { style: { margin: 0, fontSize: '26px' } }, `🚐 ${t('lobby.title')}`), h('div.grow'), h('span', { style: { fontWeight: 900 } }, t('hud.day', { d: st.day }))),
      h('div', { style: { fontWeight: 800, fontSize: '14px' } }, t('lobby.code')),
      codeEl,
      room.online ? h('div.row', h('div', { style: { fontSize: '13px', fontWeight: 800, flex: 1 } }, t('net.online')),
        h('button.btn.small.white', { on: { click: () => { navigator.clipboard?.writeText(room.code); c.toast(t('lobby.copied'), 'good'); } } }, t('lobby.copy'))) : null,
      !room.online && !room.opening && c.isHost ? h('div', { style: { fontSize: '13px', fontWeight: 800 } }, t('net.offline')) : null,
      h('div', { style: { fontWeight: 900, marginTop: '8px' } }, t('lobby.players', { n: st.players.length })),
      h('div.players', st.players.map((p) => h(`div.pl${p.inVan ? '.van' : ''}${p.eliminated ? '.out' : ''}`,
        p.inVan ? '🚐' : '🧍', h('span.grow', p.name),
        p.host ? h('span.tag', t('lobby.host')) : null, p.bot ? h('span.tag', t('lobby.bot')) : null, p.eliminated ? h('span.tag', t('lobby.eliminated')) : null))),
      c.isHost ? h('div.row', { style: { marginTop: '10px', flexWrap: 'wrap' } },
        h('button.btn.small.white', { disabled: st.players.length >= MAX_PLAYERS, on: { click: () => c.action('addBot') } }, t('lobby.addBot')),
        h('button.btn.small.white', { disabled: !st.players.some((p) => p.bot), on: { click: () => c.action('removeBot') } }, t('lobby.removeBot')),
        h('button.btn.small.green', { on: { click: () => c.action('start') } }, `🚐 ${t('lobby.start')}`)) : null,
      h('div', { style: { marginTop: '10px', fontWeight: 800, fontSize: '14px' } }, c.myBiz() ? t('lobby.yourBiz', { b: t(`biz.${c.myBiz().type}`) }) : t('lobby.noBizYet')),
    );
    this.tokensBox.textContent = `🪙 ${c.app.profile.tokens}`;
    this.hint.textContent = me?.inVan ? t('lobby.inVan') : `${t('lobby.hint')}`;
    if (st.countdown != null) {
      this.count.textContent = t('lobby.countdown', { s: st.countdown });
      this.count.classList.remove('hidden');
    } else {
      const inVan = st.players.filter((p) => p.inVan && !p.bot).length;
      const humans = st.players.filter((p) => !p.bot && !p.eliminated).length;
      this.count.textContent = t('lobby.waiting', { a: inVan, b: humans });
      this.count.classList.toggle('hidden', inVan === 0);
    }
  }

  // ------------------------------------------------------------------ wardrobe
  openWardrobe() {
    this.closeSide();
    const c = this.c, app = c.app;
    const prof = app.profile;
    const panel = h('div.panel.side-panel.left');
    const canvas = h('canvas');
    const prevBox = h('div.wardrobe-preview', canvas);
    const body = h('div.scroll');
    const tabs = h('div.tabs');
    panel.append(h('h2', `👕 ${t('wardrobe.title')}`), prevBox, tabs, body,
      h('div.row', { style: { marginTop: '12px' } },
        h('button.btn.white', { on: { click: () => { this.randomize(); } } }, `🎲 ${t('wardrobe.random')}`),
        h('div.grow'),
        h('button.btn.green', { on: { click: () => this.closeSide() } }, t('wardrobe.done'))));
    this.el.append(panel);
    this.side = panel;
    // 3D preview
    const stage = new PreviewStage(canvas, { distance: 3.6, height: 0.35, target: new THREE.Vector3(0, 0.95, 0), fov: 34, ground: '#8e7dbe', bg: '#d7c8ff' });
    const ch = new Character(prof.appearance, { outline: true });
    stage.setObject(ch.root);
    stage.autoRotate = true;
    let tt = 0;
    stage.start((dt) => { tt += dt; ch.update(dt, Math.sin(tt * 0.5) > 0.6 ? 7 : 0); });
    this.preview = { stage, ch };
    const renderTabs = () => {
      clear(tabs).append(...CATS.map((k) => h('button', { class: k === this.cat ? 'on' : '', on: { click: () => { this.cat = k; renderTabs(); renderBody(); app.audio.play('click'); } } }, t(`wardrobe.${k}`))));
    };
    const renderBody = () => {
      clear(body);
      const k = this.cat;
      const list = COSMETICS[k];
      const cur = prof.appearance[k];
      if (typeof list[0] === 'string') {
        body.append(h('div.swatches', list.map((col) => h(`div.swatch${col === cur ? '.on' : ''}`, {
          style: { background: col },
          on: { click: () => this.setApp(k, col, renderBody) },
        }))));
      } else {
        body.append(h('div.swatches', list.map((o) => {
          const locked = o.cost && !prof.unlocked.includes(`${k}:${o.id}`);
          return h(`button.opt${o.id === cur ? '.on' : ''}`, {
            on: {
              click: () => {
                if (locked) {
                  if (prof.tokens < o.cost) { c.toast(t('shop.notEnough'), 'bad'); app.audio.play('error'); return; }
                  prof.tokens -= o.cost;
                  prof.unlocked.push(`${k}:${o.id}`);
                  app.audio.play('gold');
                  this.key = '';
                }
                this.setApp(k, o.id, renderBody);
              },
            },
          }, `${ICONS[o.id] || ''} ${t(`cos.${o.id}`)}`, locked ? h('span.lock', `🔒 ${o.cost}🪙`) : null);
        })));
      }
    };
    renderTabs();
    renderBody();
    this.renderWardrobe = renderBody;
  }

  setApp(k, v, rerender) {
    const c = this.c, prof = c.app.profile;
    prof.appearance = { ...prof.appearance, [k]: v };
    saveProfile(prof);
    c.app.audio.play('click');
    this.preview?.ch.setAppearance(prof.appearance);
    c.applyMyAppearance();
    rerender?.();
  }

  randomize() {
    const c = this.c, prof = c.app.profile;
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const a = { ...prof.appearance };
    for (const k of CATS) {
      const list = COSMETICS[k];
      if (typeof list[0] === 'string') a[k] = pick(list);
      else a[k] = pick(list.filter((o) => !o.cost || prof.unlocked.includes(`${k}:${o.id}`))).id;
    }
    prof.appearance = a;
    saveProfile(prof);
    this.preview?.ch.setAppearance(a);
    c.applyMyAppearance();
    c.app.audio.play('upgrade');
    this.renderWardrobe?.();
  }

  // ------------------------------------------------------------------ token shop
  openShop() {
    this.closeSide();
    const c = this.c, app = c.app, prof = app.profile;
    const panel = h('div.panel.side-panel.left');
    const grid = h('div.items-grid');
    const tok = h('div.tokens');
    const render = () => {
      clear(grid);
      tok.textContent = `🪙 ${prof.tokens}`;
      for (const it of SHOP_ITEMS) {
        const owned = prof.items[it.id] || 0;
        grid.append(h('div.item-card',
          h('div.row', h('div.ico', it.icon), h('div.grow'), h('div.tokens', { style: { fontSize: '16px', padding: '4px 10px' } }, `${it.cost} 🪙`)),
          h('div.nm', t(`item.${it.id}`)),
          h('div.ds', t(`item.${it.id}.d`)),
          h('div.row', h('span', { style: { fontWeight: 800, fontSize: '13px' } }, t('shop.owned', { n: owned })), h('div.grow'),
            h('button.btn.small.green', {
              disabled: prof.tokens < it.cost,
              on: {
                click: () => {
                  if (prof.tokens < it.cost) { c.toast(t('shop.notEnough'), 'bad'); return; }
                  prof.tokens -= it.cost;
                  prof.items[it.id] = owned + 1;
                  saveProfile(prof);
                  app.audio.play('cash');
                  c.toast(`${it.icon} ${t('shop.bought')}`, 'good');
                  this.key = '';
                  render();
                },
              },
            }, t('shop.buy')))));
      }
    };
    render();
    panel.append(h('h2', `🪙 ${t('shop.title')}`), h('div', { style: { fontWeight: 800, marginBottom: '10px' } }, t('shop.info')),
      h('div.scroll', grid),
      h('div.row', { style: { marginTop: '12px' } }, tok, h('div.grow'), h('button.btn.green', { on: { click: () => this.closeSide() } }, t('wardrobe.done'))));
    this.el.append(panel);
    this.side = panel;
  }

  closeSide() {
    if (this.preview) { this.preview.stage.dispose(); this.preview.ch.dispose(); this.preview = null; }
    if (this.side) { this.side.remove(); this.side = null; this.c.onSideClosed?.(); }
  }

  get open() { return !!this.side; }
}
