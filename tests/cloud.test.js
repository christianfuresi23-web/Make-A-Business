import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createCloudStore } from '../src/cloud/sync.js';
import { firestoreRemote, encodeFields, decodeFields } from '../src/cloud/firestore.js';
import { usernameProblem, passwordProblem, usernameToEmail, emailToUsername, errorKey, normalizeUsername } from '../src/cloud/names.js';
import { setStorageBackend, loadProfile, saveProfile, listSlots, readSlot, writeSlot, deleteSlot, loadSettings, saveSettings } from '../src/storage.js';
import { S } from '../src/i18n.js';

function memoryBackend() {
  const m = new Map();
  return {
    m,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
  };
}

/** The online copy, kept in memory; `offline = true` makes every call fail like a dropped connection. */
function fakeRemote() {
  const db = new Map();
  const log = [];
  const r = {
    db,
    log,
    offline: false,
    gate: null, // a promise every upload waits for, to change data mid-upload
    async pull(uid) {
      if (r.offline) throw Object.assign(new Error('network'), { code: 'network' });
      log.push(['pull', uid]);
      return structuredClone(db.get(uid) || { profile: null, slots: {} });
    },
    async pushProfile(uid, doc) {
      if (r.gate) await r.gate;
      if (r.offline) throw Object.assign(new Error('network'), { code: 'network' });
      log.push(['profile', uid, doc.at]);
      (db.get(uid) || db.set(uid, { profile: null, slots: {} }).get(uid)).profile = { ...doc };
    },
    async pushSlot(uid, n, doc) {
      if (r.gate) await r.gate;
      if (r.offline) throw Object.assign(new Error('network'), { code: 'network' });
      log.push(['slot', uid, n, doc.deleted ? 'deleted' : 'data']);
      (db.get(uid) || db.set(uid, { profile: null, slots: {} }).get(uid)).slots[n] = { ...doc };
    },
  };
  return r;
}

const NO_TIMERS = { setTimeout: () => 0, clearTimeout: () => {} };
let clock = 1000;
const now = () => clock;
const tick = (ms = 1000) => { clock += ms; };

/** One computer: its own storage and sync store. storage.js talks to whichever was installed last. */
function computer(opts = {}) {
  const raw = memoryBackend();
  const store = createCloudStore({ raw, now, timers: NO_TIMERS, ...opts });
  const use = () => setStorageBackend(store.backend);
  use();
  return { raw, store, use };
}
const save = (name, day = 1) => ({ v: 1, meta: { name, day, players: 1, updatedAt: clock }, players: [], biz: [] });

describe('usernames', () => {
  it('accepts plain names and refuses odd ones', () => {
    for (const ok of ['mario', 'Mario_99', 'a.b-c', 'abc', 'x'.repeat(20)]) expect(usernameProblem(ok)).toBeNull();
    for (const bad of ['ab', 'x'.repeat(21), 'with space', '.dot', 'dot.', 'a..b', 'é-accent', 'name@mail', '']) {
      expect(usernameProblem(bad)).toBe('acct.err.badUsername');
    }
    expect(passwordProblem('12345')).toBe('acct.err.weakPassword');
    expect(passwordProblem('123456')).toBeNull();
  });

  it('maps a name to its made-up address and back, ignoring case and spaces', () => {
    expect(normalizeUsername('  Mario.Rossi ')).toBe('mario.rossi');
    expect(usernameToEmail('Mario.Rossi')).toBe('mario.rossi@players.makeabusiness.invalid');
    expect(emailToUsername(usernameToEmail('Mario.Rossi'))).toBe('mario.rossi');
    expect(emailToUsername('someone@gmail.com')).toBeNull();
  });

  it('turns every failure into a message the game has in all three languages', () => {
    expect(errorKey({ code: 'auth/invalid-credential' })).toBe('acct.err.wrong');
    expect(errorKey({ code: 'auth/email-already-in-use' })).toBe('acct.err.taken');
    expect(errorKey({ code: 'auth/network-request-failed' })).toBe('acct.err.network');
    expect(errorKey({ code: 'auth/popup-closed-by-user' })).toBe('acct.err.closed');
    expect(errorKey({ code: 'acct.err.mismatch' })).toBe('acct.err.mismatch');
    expect(errorKey({ code: 'something-new' })).toBe('acct.err.unknown');
    expect(errorKey(new Error('timeout'))).toBe('acct.err.timeout');
    const codes = ['auth/invalid-credential', 'auth/email-already-in-use', 'auth/weak-password', 'auth/too-many-requests',
      'auth/network-request-failed', 'auth/popup-blocked', 'timeout', 'auth/operation-not-allowed', 'auth/user-disabled',
      'permission-denied', 'cancelled', 'x'];
    for (const c of codes) {
      const key = errorKey({ code: c });
      expect(S[key], key).toBeTruthy();
      expect(S[key].every((s) => s.length > 0)).toBe(true);
    }
  });
});

describe('Firestore REST remote', () => {
  it('encodes and decodes fields', () => {
    const f = encodeFields({ data: '{"a":[1,[2]]}', at: 1712345678901, deleted: true });
    expect(f).toEqual({ fields: { data: { stringValue: '{"a":[1,[2]]}' }, at: { integerValue: '1712345678901' }, deleted: { booleanValue: true } } });
    expect(decodeFields(f)).toEqual({ data: '{"a":[1,[2]]}', at: 1712345678901, deleted: true });
  });

  function fakeFetch(handler) {
    const calls = [];
    const fn = async (url, init = {}) => {
      calls.push({ url, method: init.method, headers: init.headers, body: init.body ? JSON.parse(init.body) : null });
      const [status, json] = handler(url, init);
      return { ok: status >= 200 && status < 300, status, json: async () => json };
    };
    fn.calls = calls;
    return fn;
  }

  it('reads the profile and the slots with the player\'s token, and writes each document whole', async () => {
    const base = 'https://firestore.googleapis.com/v1/projects/my-game/databases/(default)/documents';
    const fetchImpl = fakeFetch((url, init) => {
      if (init.method === 'PATCH') return [200, {}];
      if (url === `${base}/users/u1`) return [200, { name: 'x/users/u1', fields: { profile: { stringValue: '{"name":"Ada"}' }, profileAt: { integerValue: '50' } } }];
      if (url.startsWith(`${base}/users/u1/slots`)) {
        return [200, { documents: [
          { name: `projects/my-game/databases/(default)/documents/users/u1/slots/1`, fields: { data: { stringValue: '{"v":1}' }, at: { integerValue: '70' } } },
          { name: `projects/my-game/databases/(default)/documents/users/u1/slots/3`, fields: { deleted: { booleanValue: true }, at: { integerValue: '90' } } },
        ] }];
      }
      return [404, { error: { message: 'Document "projects/my-game/databases/(default)/documents/users/u1" not found.' } }];
    });
    const remote = firestoreRemote({ projectId: 'my-game', getToken: async () => 'TOKEN', fetchImpl });
    const data = await remote.pull('u1');
    expect(data).toEqual({ profile: { at: 50, data: '{"name":"Ada"}' }, slots: { 1: { at: 70, data: '{"v":1}' }, 3: { at: 90, deleted: true } } });
    expect(fetchImpl.calls.every((c) => c.headers.Authorization === 'Bearer TOKEN')).toBe(true);

    await remote.pushSlot('u1', '2', { at: 99, data: '{"v":2}' });
    await remote.pushSlot('u1', '3', { at: 100, deleted: true });
    await remote.pushProfile('u1', { at: 101, data: '{"name":"Ada"}' });
    const writes = fetchImpl.calls.filter((c) => c.method === 'PATCH');
    expect(writes.map((c) => c.url)).toEqual([`${base}/users/u1/slots/2`, `${base}/users/u1/slots/3`, `${base}/users/u1`]);
    expect(writes[0].body).toEqual({ fields: { data: { stringValue: '{"v":2}' }, at: { integerValue: '99' } } });
    expect(writes[1].body).toEqual({ fields: { deleted: { booleanValue: true }, at: { integerValue: '100' } } });
    expect(writes[2].body).toEqual({ fields: { profile: { stringValue: '{"name":"Ada"}' }, profileAt: { integerValue: '101' } } });
  });

  it('a new player has nothing online; a missing database, refused rules and no connection are errors', async () => {
    const notFound = firestoreRemote({
      projectId: 'p', getToken: async () => 't',
      fetchImpl: fakeFetch((url) => (url.includes('/slots') ? [200, {}] : [404, { error: { message: 'Document "projects/p/databases/(default)/documents/users/n" not found.' } }])),
    });
    expect(await notFound.pull('n')).toEqual({ profile: null, slots: {} });

    const noDb = firestoreRemote({ projectId: 'p', getToken: async () => 't', fetchImpl: fakeFetch(() => [404, { error: { message: 'The database (default) does not exist for project p Please visit …' } }]) });
    await expect(noDb.pull('n')).rejects.toMatchObject({ code: 'no-database' });

    const denied = firestoreRemote({ projectId: 'p', getToken: async () => 't', fetchImpl: fakeFetch(() => [403, { error: { message: 'Missing or insufficient permissions.' } }]) });
    await expect(denied.pushSlot('n', '1', { at: 1, data: '{}' })).rejects.toMatchObject({ code: 'permission-denied' });

    const down = firestoreRemote({ projectId: 'p', getToken: async () => 't', fetchImpl: async () => { throw new TypeError('Failed to fetch'); } });
    await expect(down.pull('n')).rejects.toMatchObject({ code: 'network' });
  });
});

describe('account sync store', () => {
  beforeEach(() => { clock = 1000; });

  it('a guest keeps the plain keys and nothing goes online', async () => {
    const { raw, store } = computer();
    const p = loadProfile();
    p.name = 'Guest';
    saveProfile(p);
    writeSlot(1, save('Guest game'));
    expect(JSON.parse(raw.getItem('mab.profile')).name).toBe('Guest');
    expect(raw.getItem('mab.save.1')).toContain('Guest game');
    expect(store.state()).toMatchObject({ uid: null, status: 'guest', pending: 0 });
    expect(await store.flush()).toBe(true);
  });

  it('first sign-in with an empty account copies this computer\'s profile and games into it', async () => {
    const { raw, store } = computer();
    const p = loadProfile();
    p.name = 'Ada';
    p.tokens = 7;
    saveProfile(p);
    writeSlot(2, save('Ada and Co', 4));
    const remote = fakeRemote();
    tick();
    const res = await store.attach('u1', remote, { importGuest: true });
    expect(res).toMatchObject({ ok: true, imported: true });
    expect(store.state()).toMatchObject({ uid: 'u1', status: 'synced', pending: 0 });
    // the game now reads the account's copy
    expect(loadProfile()).toMatchObject({ name: 'Ada', tokens: 7 });
    expect(listSlots()[1]).toMatchObject({ slot: 2, name: 'Ada and Co', day: 4 });
    // and the same went online
    const online = remote.db.get('u1');
    expect(JSON.parse(online.profile.data)).toMatchObject({ name: 'Ada', tokens: 7 });
    expect(JSON.parse(online.slots['2'].data).meta.name).toBe('Ada and Co');
    // the guest copy is untouched
    expect(raw.getItem('mab.save.2')).toContain('Ada and Co');
    expect(raw.getItem('mab.u.u1.save.2')).toContain('Ada and Co');
  });

  it('on another computer the online copy replaces nothing of the guest and is not mixed with it', async () => {
    const remote = fakeRemote();
    const a = computer();
    const pa = loadProfile();
    pa.name = 'Ada';
    saveProfile(pa);
    writeSlot(1, save('From A', 9));
    await a.store.attach('u1', remote, { importGuest: true });

    const b = computer();
    const pb = loadProfile();
    pb.name = 'Guest on B';
    saveProfile(pb);
    writeSlot(3, save('B guest game'));
    tick();
    const res = await b.store.attach('u1', remote, { importGuest: true });
    expect(res).toMatchObject({ ok: true, imported: false });
    expect(res.changed).toEqual(expect.arrayContaining(['profile', '1']));
    expect(loadProfile().name).toBe('Ada');
    expect(listSlots().map((s) => s && s.name)).toEqual(['From A', null, null]);
    // B's guest data stays B's, and did not go online
    expect(JSON.parse(b.raw.getItem('mab.profile')).name).toBe('Guest on B');
    expect(remote.db.get('u1').slots['3']).toBeUndefined();
  });

  it('the newer copy wins, in both directions', async () => {
    const remote = fakeRemote();
    const a = computer();
    await a.store.attach('u1', remote, { importGuest: true });
    const b = computer();
    await b.store.attach('u1', remote);

    a.use();
    tick();
    writeSlot(1, save('A day 2', 2));
    await a.store.flush();
    b.use();
    const r1 = await b.store.refresh();
    expect(r1.changed).toEqual(['1']);
    expect(readSlot(1).meta.day).toBe(2);

    tick();
    writeSlot(1, save('B day 3', 3));
    await b.store.flush();
    a.use();
    await a.store.refresh();
    expect(readSlot(1).meta.name).toBe('B day 3');

    // A changes slot 2 but can't upload; B changes it later and uploads: B's is newer and wins on A
    remote.offline = true;
    tick();
    writeSlot(2, save('A offline'));
    expect(await a.store.flush()).toBe(false);
    expect(a.store.state()).toMatchObject({ status: 'offline', pending: 1 });
    remote.offline = false;
    b.use();
    tick();
    writeSlot(2, save('B later'));
    await b.store.flush();
    a.use();
    await a.store.refresh();
    expect(readSlot(2).meta.name).toBe('B later');
    expect(a.store.state()).toMatchObject({ status: 'synced', pending: 0 });

    // and a change made here after the online one is uploaded over it
    tick();
    writeSlot(2, save('A newest'));
    await a.store.refresh();
    expect(JSON.parse(remote.db.get('u1').slots['2'].data).meta.name).toBe('A newest');
  });

  it('a deleted game is deleted on the other computer too', async () => {
    const remote = fakeRemote();
    const a = computer();
    writeSlot(1, save('Doomed'));
    await a.store.attach('u1', remote, { importGuest: true });
    const b = computer();
    await b.store.attach('u1', remote);
    expect(listSlots()[0]).toMatchObject({ name: 'Doomed' });

    a.use();
    tick();
    deleteSlot(1);
    await a.store.flush();
    expect(remote.db.get('u1').slots['1']).toMatchObject({ deleted: true });
    b.use();
    await b.store.refresh();
    expect(listSlots()[0]).toBeNull();
    expect(b.raw.getItem('mab.u.u1.save.1')).toBeNull();

    // an older copy written over the deletion online (a computer with a slow clock): the deletion is sent again
    remote.db.get('u1').slots['1'] = { at: 5, data: JSON.stringify(save('Old copy')) };
    await b.store.refresh();
    expect(listSlots()[0]).toBeNull();
    expect(remote.db.get('u1').slots['1']).toMatchObject({ deleted: true });
  });

  it('without a connection a new account is not switched to; a known one keeps working and uploads later', async () => {
    const remote = fakeRemote();
    const a = computer();
    const p = loadProfile();
    p.name = 'Guest';
    saveProfile(p);
    remote.offline = true;
    const res = await a.store.attach('u9', remote, { importGuest: true });
    expect(res.ok).toBe(false);
    expect(a.store.state().uid).toBeNull();
    expect(loadProfile().name).toBe('Guest');

    // a known account: sign in online once, then restart the game offline
    remote.offline = false;
    await a.store.attach('u9', remote, { importGuest: true });
    const restarted = createCloudStore({ raw: a.raw, now, timers: NO_TIMERS });
    setStorageBackend(restarted.backend);
    expect(restarted.hasLocal('u9')).toBe(true);
    restarted.useAccount('u9');
    expect(loadProfile().name).toBe('Guest');
    remote.offline = true;
    const r2 = await restarted.attach('u9', remote);
    expect(r2.ok).toBe(false);
    expect(restarted.state()).toMatchObject({ uid: 'u9', status: 'offline' });
    tick();
    writeSlot(3, save('Played offline'));
    expect(restarted.state().pending).toBe(1);
    remote.offline = false;
    const r3 = await restarted.refresh();
    expect(r3.ok).toBe(true);
    expect(JSON.parse(remote.db.get('u9').slots['3'].data).meta.name).toBe('Played offline');
    expect(restarted.state()).toMatchObject({ status: 'synced', pending: 0 });
  });

  it('a change made while uploading stays queued', async () => {
    const remote = fakeRemote();
    const a = computer();
    await a.store.attach('u1', remote, { importGuest: true });
    let open;
    remote.gate = new Promise((r) => { open = r; });
    tick();
    writeSlot(1, save('first'));
    const pushing = a.store.flush();
    await new Promise((r) => setTimeout(r, 0)); // the upload of 'first' is now under way
    tick();
    writeSlot(1, save('second'));
    open();
    remote.gate = null;
    await pushing;
    expect(a.store.state().pending).toBe(1);
    await a.store.flush();
    expect(JSON.parse(remote.db.get('u1').slots['1'].data).meta.name).toBe('second');
    expect(a.store.state().pending).toBe(0);
  });

  it('never swaps the data under a running game', async () => {
    const remote = fakeRemote();
    const a = computer();
    writeSlot(1, save('Guest game'));
    const res = await a.store.attach('u1', remote, { importGuest: true, canSwitch: () => false });
    expect(res).toMatchObject({ ok: false, deferred: true });
    expect(a.store.state().uid).toBeNull();
    expect(remote.log.filter((l) => l[0] !== 'pull')).toEqual([]);
  });

  it('signing out brings back the guest data; settings are shared by everyone on this computer', async () => {
    const remote = fakeRemote();
    const a = computer();
    const p = loadProfile();
    p.name = 'Guest';
    saveProfile(p);
    saveSettings({ ...loadSettings(), volume: 0.3 });
    await a.store.attach('u1', remote, { importGuest: true });
    const q = loadProfile();
    q.name = 'Account name';
    saveProfile(q);
    expect(loadSettings().volume).toBe(0.3);
    a.store.useGuest();
    expect(loadProfile().name).toBe('Guest');
    expect(loadSettings().volume).toBe(0.3);
    expect(a.raw.getItem('mab.settings')).toContain('0.3');
  });

  it('uploads by itself a moment after a change, and retries after a dropped connection', async () => {
    vi.useFakeTimers();
    try {
      const remote = fakeRemote();
      const raw = memoryBackend();
      const store = createCloudStore({ raw, now, delay: 1500 });
      setStorageBackend(store.backend);
      await store.attach('u1', remote, { importGuest: true });
      tick();
      writeSlot(1, save('auto'));
      expect(store.state().status).toBe('syncing');
      await vi.advanceTimersByTimeAsync(1000);
      expect(remote.db.get('u1')?.slots?.['1']).toBeUndefined();
      await vi.advanceTimersByTimeAsync(600);
      expect(JSON.parse(remote.db.get('u1').slots['1'].data).meta.name).toBe('auto');
      expect(store.state().status).toBe('synced');

      remote.offline = true;
      tick();
      writeSlot(2, save('later'));
      await vi.advanceTimersByTimeAsync(1600);
      expect(store.state().status).toBe('offline');
      remote.offline = false;
      await vi.advanceTimersByTimeAsync(2100); // first retry after 2 s
      expect(JSON.parse(remote.db.get('u1').slots['2'].data).meta.name).toBe('later');
      expect(store.state()).toMatchObject({ status: 'synced', pending: 0 });
      store.dispose();
    } finally {
      vi.useRealTimers();
    }
  });
});

afterEach(() => { setStorageBackend(memoryBackend()); });
