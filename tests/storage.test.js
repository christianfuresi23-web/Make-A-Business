import { describe, it, expect, beforeEach } from 'vitest';
import { setStorageBackend, listSlots, writeSlot, deleteSlot, firstFreeSlot, readSlot, loadProfile, saveProfile, loadSettings } from '../src/storage.js';
import { S, LANGS, P } from '../src/i18n.js';

function memoryBackend() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
}

describe('save slots (max 3)', () => {
  beforeEach(() => setStorageBackend(memoryBackend()));
  it('starts with 3 empty slots', () => {
    expect(listSlots()).toEqual([null, null, null]);
    expect(firstFreeSlot()).toBe(1);
  });
  it('when all 3 are full there is no free slot until one is deleted', () => {
    for (let i = 1; i <= 3; i++) writeSlot(i, { meta: { name: `G${i}`, day: i }, state: {} });
    expect(firstFreeSlot()).toBe(null);
    expect(listSlots().map((s) => s.name)).toEqual(['G1', 'G2', 'G3']);
    deleteSlot(2);
    expect(firstFreeSlot()).toBe(2);
    expect(readSlot(2)).toBe(null);
  });
  it('rejects slot numbers outside 1..3', () => {
    expect(() => writeSlot(4, {})).toThrow();
  });
});

describe('profile and settings', () => {
  beforeEach(() => setStorageBackend(memoryBackend()));
  it('creates a persistent profile id', () => {
    const a = loadProfile();
    a.tokens = 30;
    saveProfile(a);
    const b = loadProfile();
    expect(b.id).toBe(a.id);
    expect(b.tokens).toBe(30);
  });
  it('settings have mouse sensitivity and language', () => {
    const s = loadSettings();
    expect(s.sensitivity).toBe(1);
    expect(['it', 'en', 'es']).toContain(s.language);
  });
});

describe('translations', () => {
  it('every string has Italian, English and Spanish', () => {
    for (const [k, row] of Object.entries(S)) {
      expect(row.length, k).toBe(LANGS.length);
      row.forEach((s) => expect(typeof s === 'string' && s.length > 0, k).toBe(true));
    }
    for (const [k, row] of Object.entries(P)) {
      expect(row.length, k).toBe(3);
      expect(row[0].length, k).toBe(row[1].length);
      expect(row[2].length, k).toBe(row[1].length);
    }
  });
});
