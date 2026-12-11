// The player's account, as the rest of the game sees it: who is signed in, how the online copy is doing, and
// the sign-in and sign-out actions. Without a Firebase config (and outside ?cloud=mock in development) none of
// this runs and storage.js keeps using this computer's storage exactly as before.
import { setStorageBackend } from '../storage.js';
import { t, getLanguage } from '../i18n.js';
import { createCloudStore } from './sync.js';
import { normalizeUsername, usernameProblem, passwordProblem, usernameToEmail, codeError } from './names.js';

const env = import.meta.env || {};
export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || '',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: env.VITE_FIREBASE_PROJECT_ID || '',
  appId: env.VITE_FIREBASE_APP_ID || '',
};
const desktopGoogle = { clientId: env.VITE_GOOGLE_DESKTOP_CLIENT_ID || '', clientSecret: env.VITE_GOOGLE_DESKTOP_CLIENT_SECRET || '' };
const SAVED_KEY = 'mab.account'; // the account last signed in on this computer: { uid, name, method }
const REFRESH_EVERY = 20000;
const FIRST_SYNC_WAIT = 12000;

let raw = null;
let store = null;
let provider = null;
let app = null;
let lastRefresh = 0;
let pendingUser = null; // signed in online at start-up while a game was already running: switch afterwards
const listeners = new Set();
const st = { mode: 'off', ready: false, failed: false, account: null, session: false, busy: null, imported: false, waiting: false };

function pickMode() {
  const q = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
  if (import.meta.env.DEV && q.get('cloud') === 'mock') return 'mock';
  return firebaseConfig.apiKey && firebaseConfig.projectId ? 'firebase' : 'off';
}

function readSaved() {
  try {
    const a = JSON.parse(raw.getItem(SAVED_KEY));
    return a && typeof a.uid === 'string' ? a : null;
  } catch {
    return null;
  }
}
function writeSaved(a) {
  if (a) raw.setItem(SAVED_KEY, JSON.stringify({ uid: a.uid, name: a.name, method: a.method }));
  else raw.removeItem(SAVED_KEY);
}

/** A snapshot for the menu. */
export function accountState() {
  return {
    mode: st.mode,
    ready: st.ready,
    failed: st.failed,
    account: st.account,
    session: st.session,
    busy: st.busy,
    imported: st.imported,
    waiting: st.waiting,
    googleAvailable: !!provider?.googleAvailable,
    sync: store ? store.state() : { status: 'guest', pending: 0, error: null },
  };
}
export function onAccount(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function emit() {
  const s = accountState();
  for (const fn of listeners) fn(s);
}

/**
 * Before the game reads the profile: puts the sync store under storage.js and, if an account was signed in
 * here last time, switches to its copy on this computer straight away (the online check follows).
 */
export function bootAccount(storage = globalThis.localStorage) {
  st.mode = pickMode();
  if (st.mode === 'off' || !storage) return;
  raw = storage;
  store = createCloudStore({ raw, onData: (changed) => app?.onAccountData?.(changed) });
  store.subscribe(emit);
  setStorageBackend(store.backend);
  const saved = readSaved();
  if (saved && store.hasLocal(saved.uid)) {
    store.useAccount(saved.uid);
    st.account = saved;
  }
  // until the online copy has been read, the slot screens wait (a game started from an old copy would
  // overwrite newer progress made on another computer)
  st.waiting = !!saved;
}

/** Loads Firebase (or the stand-in), checks the saved sign-in and starts syncing. */
export async function startAccount(appRef) {
  app = appRef;
  if (!store) return;
  const stopWaiting = setTimeout(() => { if (st.waiting) { st.waiting = false; emit(); } }, FIRST_SYNC_WAIT);
  try {
    // the stand-in never reaches a release build
    if (import.meta.env.DEV && st.mode === 'mock') {
      provider = (await import('./mock.js')).createMockProvider();
    } else {
      const { createFirebaseProvider } = await import('./firebase.js');
      provider = createFirebaseProvider({
        config: firebaseConfig,
        desktopGoogle,
        pageText: () => ({ ok: t('acct.page.ok'), fail: t('acct.page.fail') }),
        language: getLanguage,
        // local Firebase emulators, for development (see README)
        authEmulator: env.VITE_FIREBASE_AUTH_EMULATOR ? `http://${env.VITE_FIREBASE_AUTH_EMULATOR}` : null,
        firestoreBase: env.VITE_FIRESTORE_EMULATOR ? `http://${env.VITE_FIRESTORE_EMULATOR}/v1` : undefined,
      });
    }
    const user = await provider.ready();
    st.ready = true;
    provider.onChange(onProviderUser);
    if (user) await adopt(user, { restored: true }).catch((e) => console.warn('account sync', e));
    else if (st.account) st.session = false; // the sign-in expired: the copy here stays, sign in again to sync
  } catch (e) {
    console.error('account', e);
    st.ready = true;
    st.failed = true;
  }
  clearTimeout(stopWaiting);
  st.waiting = false;
  emit();
  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => { if (st.session) store.refresh(); });
  }
}

function onProviderUser(user) {
  // signed out from elsewhere, or the sign-in was revoked: keep this computer's copy, queue the changes
  if (!user && st.session && !st.busy) {
    st.session = false;
    store.detach();
    emit();
  }
}

/** Switches the game to a signed-in account's data. */
async function adopt(user, { restored = false } = {}) {
  if (st.account && st.account.uid === user.uid && store.state().uid === user.uid) {
    st.account = { uid: user.uid, name: user.name || st.account.name, method: user.method || st.account.method };
    st.session = true;
    writeSaved(st.account);
    emit();
    return store.attach(user.uid, provider.remote);
  }
  // first time this account is used on this computer: read the online copy before switching to it
  const res = await store.attach(user.uid, provider.remote, { importGuest: true, canSwitch: () => !app?.session });
  if (res.deferred) { pendingUser = user; return res; }
  if (!res.ok && store.state().uid !== user.uid) {
    if (!restored) await provider.signOut().catch(() => {});
    throw res.error || codeError('cloud');
  }
  st.account = { uid: user.uid, name: user.name, method: user.method };
  st.session = true;
  st.imported = !!res.imported;
  writeSaved(st.account);
  app?.reloadProfile?.();
  emit();
  return res;
}

async function run(kind, fn) {
  if (!provider) throw codeError(st.mode === 'off' ? 'not-configured' : 'cloud');
  if (st.busy) throw codeError('busy');
  st.busy = kind;
  emit();
  try {
    return await fn();
  } finally {
    st.busy = null;
    emit();
  }
}

export function signInWithUsername(name, password) {
  return run('password', async () => {
    const n = normalizeUsername(name);
    if (usernameProblem(n) || !password) throw codeError('auth/invalid-credential');
    await adopt(await provider.signInPassword(usernameToEmail(n), password));
  });
}

export function createUsernameAccount(name, password, repeat) {
  return run('password', async () => {
    const n = normalizeUsername(name);
    const bad = usernameProblem(n) || passwordProblem(password) || (password !== repeat ? 'acct.err.mismatch' : null);
    if (bad) throw codeError(bad);
    await adopt(await provider.signUpPassword(usernameToEmail(n), password, n));
  });
}

export function signInWithGoogle() {
  return run('google', async () => { await adopt(await provider.signInGoogle()); });
}

export function cancelGoogle() { provider?.cancelGoogle?.(); }

/** Uploads what is left, signs out and goes back to this computer's guest data. */
export function signOutAccount() {
  return run('signout', async () => {
    if (st.session) await flushAccount(4000);
    await provider.signOut().catch(() => {});
    store.useGuest();
    st.account = null;
    st.session = false;
    st.imported = false;
    writeSaved(null);
    app?.reloadProfile?.();
  });
}

/** Back in the menu: fetch what another computer may have saved meanwhile. */
export function refreshAccount({ force = false } = {}) {
  if (pendingUser && !app?.session && !st.busy) {
    const user = pendingUser;
    pendingUser = null;
    adopt(user, { restored: true }).catch((e) => console.warn('account sync', e));
    return;
  }
  if (!store || !st.session || st.busy) return;
  const now = Date.now();
  if (!force && now - lastRefresh < REFRESH_EVERY) return;
  lastRefresh = now;
  store.refresh();
}

/** Before quitting: upload the queued changes, waiting at most `ms`. */
export async function flushAccount(ms = 3000) {
  if (!store || !st.session) return true;
  let timer;
  const r = await Promise.race([store.flush(), new Promise((res) => { timer = setTimeout(() => res(false), ms); })]);
  clearTimeout(timer);
  return r;
}
