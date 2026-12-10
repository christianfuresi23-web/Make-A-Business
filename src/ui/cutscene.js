// Bankruptcy: the van driver takes you into the forest. Then you choose: new business or leave the lobby.
import * as THREE from 'three';
import { h, clear } from './dom.js';
import { icon } from './icons.js';
import { t } from '../i18n.js';
import { ForestView } from '../render/forest.js';
import { Character, DRIVER_APPEARANCE, ANIM } from '../render/character.js';

export const DRIVER_LINE = "You didn't pay your debt, now you'll pay with your life.";
export const DRIVER_LINE_QUOTA = "You didn't make your quota, now you'll pay with your life.";

export class Cutscene {
  constructor(client) {
    this.c = client;
    this.el = h('div.overlay.clear.letterbox.hidden');
    this.sub = h('div.subtitle');
    this.fade = h('div.fade');
    this.skip = h('div.skip', t('cut.skip'));
    this.choice = h('div.overlay.hidden', { style: { background: '#000' } });
    this.el.append(this.fade, this.sub, this.skip);
    client.ui.append(this.el, this.choice);
    this.active = false;
    this.forest = null;
  }

  /** The "new business / leave" choice is on screen. */
  get choosing() { return !this.choice.classList.contains('hidden'); }

  ensureForest() {
    if (!this.forest) {
      this.forest = new ForestView();
      this.c.engine.scene.add(this.forest.root);
    }
    return this.forest;
  }

  /** reason: 'bankrupt' (didn't pay) or 'quota' (didn't make the daily quota). */
  start(reason = 'bankrupt') {
    const c = this.c;
    this.reason = reason;
    const f = this.ensureForest();
    f.root.visible = true;
    this.active = true;
    this.time = 0;
    this.said = {};
    this.el.classList.remove('hidden');
    this.choice.classList.add('hidden');
    clear(this.sub);
    this.fade.style.transition = 'none';
    this.fade.style.opacity = '1';
    requestAnimationFrame(() => { this.fade.style.transition = 'opacity 1.2s'; this.fade.style.opacity = '0'; });
    this.me = new Character(c.app.profile.appearance, { outline: true });
    this.driver = new Character(DRIVER_APPEARANCE, { kind: 'driver', outline: true });
    f.root.add(this.me.root, this.driver.root);
    // both step out of the van's side door
    this.me.root.position.set(-0.2, 0, -5.4);
    this.driver.root.position.set(-0.6, 0, -7.4);
    this.path = [[-0.2, -5.4], [-3, 0], [-6, 4.5], [-11, 8], [-17, 11.5], [-21, 13]];
    this.seg = 0;
    c.audio.setMusic('off');
    c.audio.play('door');
    c.engine.setPreset('night');
    c.engine.setFog(15, 120);
    c.onSceneChanged();
  }

  say(who, line) {
    clear(this.sub).append(h('div.who', who), h('span.line', line));
  }

  update(dt) {
    if (!this.active) return;
    const c = this.c, f = this.forest, cam = c.engine.camera;
    this.time += dt;
    const T = this.time;
    f.update(dt);
    if (c.input.hit('Space') && T > 1 && T < 15.5) this.time = 15.5;
    // walk along the path: the player in front, the driver right behind with a hand on the shoulder
    const speed = 1.5;
    let anim = ANIM.idle;
    if (T > 2.2 && T < 12.5 && this.seg < this.path.length - 1) {
      const [tx, tz] = this.path[this.seg + 1];
      const p = this.me.root.position;
      const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
      if (d < 0.1) this.seg++;
      else {
        const s = Math.min(d, speed * dt);
        p.x += (dx / d) * s; p.z += (dz / d) * s;
        this.me.root.rotation.y = Math.atan2(dx, dz);
        anim = ANIM.walk;
      }
    }
    const mp = this.me.root.position, ry = this.me.root.rotation.y;
    if (T > 2.2) {
      const bx = mp.x - Math.sin(ry) * 0.9, bz = mp.z - Math.cos(ry) * 0.9;
      const dp = this.driver.root.position;
      dp.x += (bx - dp.x) * Math.min(1, dt * 4);
      dp.z += (bz - dp.z) * Math.min(1, dt * 4);
      this.driver.root.rotation.y = ry;
    }
    this.me.update(dt, anim === ANIM.walk ? ANIM.escorted : (T > 12.5 ? ANIM.escorted : ANIM.idle));
    this.driver.update(dt, anim);
    if (anim === ANIM.walk) {
      // escorted walk keeps the legs moving
      this.me.legs[0].rotation.x = Math.sin(T * 8) * 0.5;
      this.me.legs[1].rotation.x = -Math.sin(T * 8) * 0.5;
    }
    // dialogue
    if (T > 4.2 && !this.said.plead) { this.said.plead = true; this.say(c.myName(), t('cut.plead')); }
    if (T > 8.2 && !this.said.driver) {
      this.said.driver = true;
      const line = this.reason === 'quota' ? DRIVER_LINE_QUOTA : DRIVER_LINE;
      this.say(t('cut.driver'), line);
      c.audio.speak(line);
    }
    if (T > 13.4 && !this.said.fade) {
      this.said.fade = true;
      this.fade.style.transition = 'opacity 0.35s';
      this.fade.style.opacity = '1';
      setTimeout(() => { if (this.active) { this.c.audio.play('thud'); setTimeout(() => this.c.audio.play('crows'), 700); } }, 450);
    }
    if (T > 16 && !this.said.end) { this.said.end = true; this.showChoice(); }
    // camera: wide shot of the van, then follow, then close-up on the driver
    const W = (x, y, z) => f.world(x, y, z);
    if (T < 2.5) {
      cam.position.copy(W(-6, 2.6, -1));
      cam.lookAt(W(0.5, 1.4, -6));
    } else if (T < 8) {
      const target = W(mp.x, 1.3, mp.z);
      const want = W(mp.x - 4.5, 2.4, mp.z + 5.5);
      cam.position.lerp(want, Math.min(1, dt * 2));
      cam.lookAt(target);
    } else {
      const dpos = this.driver.root.position;
      const want = W(dpos.x + Math.sin(ry) * 3.2 + 1.2, 1.75, dpos.z + Math.cos(ry) * 3.2 + 0.4);
      cam.position.lerp(want, Math.min(1, dt * 1.5));
      cam.lookAt(W(dpos.x, 1.65, dpos.z));
    }
    c.engine.follow(f.root.position.x + mp.x, 0, f.root.position.z + mp.z);
  }

  showChoice() {
    const c = this.c;
    clear(this.sub);
    this.el.classList.add('hidden');
    clear(this.choice).append(h('div.choice',
      h('div.bigtext', { style: { position: 'static', fontSize: '54px' } }, icon(this.reason === 'arrested' || this.reason === 'seized' ? 'jail' : 'skull'), ' ',
        this.reason === 'arrested' ? t('cut.arrestedTitle') : this.reason === 'seized' ? t('cut.seizedTitle') : this.reason === 'quota' ? t('cut.quotaTitle') : t('summary.bankrupt'),
        h('small', this.reason === 'arrested' ? t('cut.arrestedLine') : this.reason === 'seized' ? t('cut.seizedLine') : t('cut.over'))),
      h('button.btn.big.green', { on: { click: () => this.finish('new') } }, icon('store'), t('cut.newBusiness')),
      h('button.btn.big.red', { on: { click: () => this.finish('leave') } }, icon('door'), t('cut.leave'))));
    this.choice.classList.remove('hidden');
    c.input.unlock();
  }

  /** Shown directly when rejoining a game where you were already eliminated. */
  showChoiceOnly(reason) {
    if (reason) this.reason = reason;
    this.active = false;
    this.showChoice();
  }

  finish(choice) {
    const c = this.c;
    c.app.audio.play('click');
    this.stop();
    if (choice === 'new') { c.action('newBiz'); c.afterNewBusiness?.(); }
    else c.quit({ save: c.isHost });
  }

  stop() {
    this.active = false;
    this.el.classList.add('hidden');
    this.choice.classList.add('hidden');
    if (this.me) { this.me.dispose(); this.me = null; }
    if (this.driver) { this.driver.dispose(); this.driver = null; }
    if (this.forest) this.forest.root.visible = false;
    try { window.speechSynthesis?.cancel(); } catch { /* ignore */ }
    this.c.onSceneChanged();
  }
}

export { THREE };
