// Entry point: settings, renderer, main menu (with the lobby garage in the background) and game sessions.
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow/700.css';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import './styles.css';
import { loadSettings, loadProfile, saveProfile } from './storage.js';
import { setLanguage, getLanguage, onLanguageChange, t } from './i18n.js';
import { Engine } from './render/engine.js';
import { LobbyView } from './render/lobbyview.js';
import { Character, ANIM } from './render/character.js';
import { Audio } from './game/audio.js';
import { Input } from './game/input.js';
import { MainMenu } from './ui/menu.js';
import { hostGame, joinGame } from './game/session.js';
import { h } from './ui/dom.js';
import { icon, preloadIconImages } from './ui/icons.js';
import { checkForUpdate } from './ui/update.js';
import { MAP_ICONS } from './ui/maprender.js';
import { bootAccount, startAccount, refreshAccount, accountState } from './cloud/account.js';

const NAMES = ['Boss', 'Tycoon', 'Capo', 'Mogul', 'Shark', 'Jefe'];

class App {
  constructor() {
    this.settings = loadSettings();
    setLanguage(this.settings.language);
    this.profile = loadProfile();
    this.ensureProfileName();
    this.profileStale = false;
    this.isElectron = /electron/i.test(navigator.userAgent);
    this.canvas = document.getElementById('game');
    this.uiRoot = document.getElementById('ui');
    this.engine = new Engine(this.canvas, this.settings);
    this.audio = new Audio(this.settings.volume);
    this.input = new Input(this.canvas, this.settings);
    this.lobbyView = new LobbyView();
    this.engine.scene.add(this.lobbyView.root);
    this.lobbyView.initEnvironment(this.engine.renderer, this.engine.scene);
    this.menu = new MainMenu(this);
    this.session = null;
    this.busy = false;
    this.menuT = 0;
    this.menuChar = null;
    this.loading = h('div.loading.hidden', h('div.spinner'), h('span', t('loading')));
    document.body.append(this.loading);
    onLanguageChange(() => {
      document.documentElement.lang = getLanguage();
      this.lobbyView.refreshLabels();
      this.loading.lastChild.textContent = t('loading');
      if (!this.session) this.menu.render();
    });
    document.documentElement.lang = getLanguage();
    this.showMenu();
    // signed-in account: check the sign-in and sync the online copy (nothing happens without a Firebase config)
    startAccount(this);
    // desktop .exe: is there a newer version on GitHub?
    setTimeout(() => checkForUpdate(this.uiRoot), 1500);
    this.last = performance.now();
    requestAnimationFrame((now) => this.loop(now));
  }

  ensureProfileName() {
    if (this.profile.name) return;
    const acct = accountState().account;
    this.profile.name = acct?.name ? acct.name.slice(0, 16)
      : `${NAMES[Math.floor(Math.random() * NAMES.length)]}${Math.floor(100 + Math.random() * 900)}`;
    saveProfile(this.profile);
  }

  /** After signing in or out: the profile (name, look, tokens) now comes from another copy. */
  reloadProfile() {
    if (this.session) { this.profileStale = true; return; }
    this.profile = loadProfile();
    this.ensureProfileName();
    this.refreshLocalAppearance();
    this.menu.render();
  }

  /** Newer data arrived from the account's online copy. */
  onAccountData(changed) {
    if (this.session) {
      if (changed.includes('profile')) this.profileStale = true;
      return;
    }
    if (changed.includes('profile')) this.reloadProfile();
    else this.menu.render();
  }

  applySettings() {
    const s = this.settings;
    if (getLanguage() !== s.language) setLanguage(s.language);
    this.audio.setVolume(s.volume);
    if (this.engine.quality !== s.quality) this.engine.setQuality(s.quality);
    this.engine.setFov(s.fov);
  }

  // ------------------------------------------------------------------ menu
  showMenu(error = null) {
    if (this.profileStale) {
      this.profileStale = false;
      this.profile = loadProfile();
      this.ensureProfileName();
      this.menuChar?.setAppearance(this.profile.appearance);
    }
    this.engine.setPreset('lobby');
    this.engine.setFog(30, 120);
    this.engine.setPost(true);
    this.lobbyView.root.visible = true;
    this.lobbyView.resetVan();
    this.lobbyView.updateBoard({ code: null, online: false, day: 1, players: [{ name: this.profile.name, host: true }] });
    if (!this.menuChar) {
      this.menuChar = new Character(this.profile.appearance, { outline: true });
      this.menuChar.root.position.set(9.2, 0, 4.4);
      this.menuChar.root.rotation.y = -0.7;
      this.engine.scene.add(this.menuChar.root);
    }
    this.menuChar.root.visible = true;
    this.menu.show('home', error);
    this.audio.setMusic('day');
    refreshAccount();
  }

  refreshLocalAppearance() {
    this.menuChar?.setAppearance(this.profile.appearance);
    this.lobbyView.updateBoard({ code: null, online: false, day: 1, players: [{ name: this.profile.name, host: true }] });
  }

  setLoading(v) { this.loading.classList.toggle('hidden', !v); }

  // ------------------------------------------------------------------ sessions
  async startHost({ slot, save }) {
    if (this.busy || this.session) return;
    this.busy = true;
    this.setLoading(true);
    await new Promise((r) => setTimeout(r, 30)); // let the spinner paint before the city is built
    let res;
    try { res = await hostGame(this, { slot, save }); } catch (e) { console.error(e); res = { error: t('join.failed') }; }
    this.setLoading(false);
    this.busy = false;
    if (res.error) { this.menu.show('home', res.error); return; }
    this.beginSession(res.session);
  }

  /** Returns an error message, or null when connected. */
  async startJoin(code) {
    if (this.busy || this.session) return null;
    this.busy = true;
    let res;
    try { res = await joinGame(this, code); } catch (e) { console.error(e); res = { error: t('join.failed') }; }
    this.busy = false;
    if (res.error) return res.error;
    this.beginSession(res.session);
    return null;
  }

  beginSession(session) {
    this.session = session;
    this.menu.hide();
    if (this.menuChar) this.menuChar.root.visible = false;
    session.client.onQuit = (opts) => this.endSession(opts);
    session.client.refreshView();
  }

  endSession({ save = false, error = null } = {}) {
    const s = this.session;
    if (!s) return;
    this.session = null;
    s.close({ save });
    this.showMenu(error);
  }

  // ------------------------------------------------------------------ loop
  loop(now) {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    try {
      if (this.session) this.session.client.frame(dt);
      else this.menuFrame(dt);
      this.engine.render();
    } catch (e) {
      console.error(e);
    }
    this.input.endFrame();
    requestAnimationFrame((n) => this.loop(n));
  }

  menuFrame(dt) {
    this.menuT += dt;
    const a = Math.sin(this.menuT * 0.05) * 0.55;
    const cam = this.engine.camera;
    cam.position.set(3.2 + Math.sin(a) * 9, 3.1, 9.5 + Math.cos(a) * 2.2);
    cam.lookAt(6.5, 1.6, -1.5);
    this.engine.follow(0, 0, 0);
    this.lobbyView.update(dt);
    this.menuChar?.update(dt, Math.sin(this.menuT * 0.45) > 0.86 ? ANIM.cheer : ANIM.idle);
  }
}

async function boot() {
  // before anything reads the profile or the saves: they may belong to the account signed in last time
  bootAccount();
  try {
    await Promise.all(['600 40px "Barlow Condensed"', '500 40px "Barlow Condensed"', '600 16px Barlow', '500 16px Barlow']
      .map((f) => document.fonts.load(f)));
  } catch { /* fonts are optional */ }
  preloadIconImages([...MAP_ICONS, 'coin', 'van', 'bot', 'user', 'crown', 'trophy', 'hanger', 'vending']);
  await new Promise((r) => setTimeout(r, 60)); // let the icon images decode
  try {
    const app = new App();
    window.__mab = app; // handy for debugging from the devtools console
  } catch (err) {
    // usually no WebGL (very old or broken graphics drivers): say so instead of leaving a black window
    console.error(err);
    const ui = document.getElementById('ui');
    ui.replaceChildren(h('div.overlay', h('div.panel.boot-error',
      h('h2', icon('warning'), ' ', t('boot.title')),
      h('p', t('boot.noWebgl')),
      h('p', h('small', String(err?.message || err))))));
  }
}

boot();
