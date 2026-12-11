// Development only (?cloud=mock): accounts and an "online" copy kept in this browser, to try the whole account
// flow without a Firebase project. Add &cloudOffline=1, or set localStorage 'mab.mock.offline' to '1', to act
// as if the connection dropped; 'mab.mock.latency' (ms) slows every call down.
import { codeError, emailToUsername } from './names.js';

const DB_KEY = 'mab.mock.cloud';
const OFFLINE_KEY = 'mab.mock.offline';

export function createMockProvider({ raw = globalThis.localStorage, latency = +(globalThis.localStorage?.getItem('mab.mock.latency')) || 180 } = {}) {
  const read = () => {
    try { return JSON.parse(raw.getItem(DB_KEY)) || { users: {}, docs: {}, current: null, next: 1 }; } catch { return { users: {}, docs: {}, current: null, next: 1 }; }
  };
  const write = (db) => raw.setItem(DB_KEY, JSON.stringify(db));
  const offline = () => raw.getItem(OFFLINE_KEY) === '1' || /[?&]cloudOffline=1/.test(globalThis.location?.search || '');
  const wait = async () => {
    await new Promise((r) => setTimeout(r, latency));
    if (offline()) throw codeError('network');
  };
  const listeners = new Set();
  const toUser = (db, uid) => {
    const u = uid && Object.values(db.users).find((x) => x.uid === uid);
    return u ? { uid: u.uid, name: u.google ? u.name : emailToUsername(u.email) || u.email, method: u.google ? 'google' : 'password' } : null;
  };
  const setCurrent = (uid) => {
    const db = read();
    db.current = uid;
    write(db);
    const user = toUser(db, uid);
    for (const fn of listeners) fn(user);
    return user;
  };
  const doc = (db, uid) => (db.docs[uid] ||= { profile: null, slots: {} });

  return {
    googleAvailable: true,
    async ready() { const db = read(); return toUser(db, db.current); },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    async signInPassword(email, password) {
      await wait();
      const u = read().users[email];
      if (!u || u.password !== password) throw codeError('auth/invalid-credential');
      return setCurrent(u.uid);
    },
    async signUpPassword(email, password) {
      await wait();
      const db = read();
      if (db.users[email]) throw codeError('auth/email-already-in-use');
      const uid = `mock${db.next++}`;
      db.users[email] = { uid, email, password };
      write(db);
      return setCurrent(uid);
    },
    async signInGoogle() {
      await wait();
      const db = read();
      const email = 'google.player@mock';
      if (!db.users[email]) { db.users[email] = { uid: `mock${db.next++}`, email, google: true, name: 'Giocatore Google' }; write(db); }
      return setCurrent(db.users[email].uid);
    },
    cancelGoogle() {},
    async signOut() { setCurrent(null); },
    remote: {
      async pull(uid) {
        await wait();
        return JSON.parse(JSON.stringify(doc(read(), uid)));
      },
      async pushProfile(uid, { at, data }) {
        await wait();
        const db = read();
        doc(db, uid).profile = { at, data };
        write(db);
      },
      async pushSlot(uid, n, entry) {
        await wait();
        const db = read();
        doc(db, uid).slots[n] = entry.deleted ? { at: entry.at, deleted: true } : { at: entry.at, data: entry.data };
        write(db);
      },
    },
  };
}
