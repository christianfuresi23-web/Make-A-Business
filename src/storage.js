// Persistence: settings, player profile (appearance, gold tokens, items) and the 3 save slots.
import { DEFAULT_APPEARANCE, MAX_SLOTS } from './config.js';
import { uid } from './util.js';

const mem = new Map();
let backend = (typeof localStorage !== 'undefined') ? localStorage : {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
};
export function setStorageBackend(b) { backend = b; }

const KEY_SETTINGS = 'mab.settings';
const KEY_PROFILE = 'mab.profile';
const slotKey = (i) => `mab.save.${i}`;

function readJSON(key, fallback) {
  try {
    const raw = backend.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}
function writeJSON(key, value) { backend.setItem(key, JSON.stringify(value)); }

export function detectLanguage() {
  const nav = (typeof navigator !== 'undefined' && navigator.language) || 'it';
  if (nav.startsWith('es')) return 'es';
  if (nav.startsWith('en')) return 'en';
  return 'it';
}

export function defaultSettings() {
  return { sensitivity: 1, language: detectLanguage(), volume: 0.7, quality: 'medium', invertY: false, fov: 70 };
}
export function loadSettings() { return { ...defaultSettings(), ...readJSON(KEY_SETTINGS, {}) }; }
export function saveSettings(s) { writeJSON(KEY_SETTINGS, s); }

export function loadProfile() {
  const p = readJSON(KEY_PROFILE, null);
  const base = { id: uid('p'), name: '', appearance: { ...DEFAULT_APPEARANCE }, tokens: 0, items: {}, unlocked: [] };
  if (!p) { writeJSON(KEY_PROFILE, base); return base; }
  return { ...base, ...p, appearance: { ...DEFAULT_APPEARANCE, ...(p.appearance || {}) }, items: { ...(p.items || {}) } };
}
export function saveProfile(p) { writeJSON(KEY_PROFILE, p); }

/** Returns an array of MAX_SLOTS entries: null for empty slots, otherwise the save's meta. */
export function listSlots() {
  const out = [];
  for (let i = 1; i <= MAX_SLOTS; i++) {
    const s = readJSON(slotKey(i), null);
    out.push(s ? { slot: i, ...s.meta } : null);
  }
  return out;
}
export function readSlot(i) { return readJSON(slotKey(i), null); }
export function writeSlot(i, data) {
  if (i < 1 || i > MAX_SLOTS) throw new Error('bad slot');
  writeJSON(slotKey(i), data);
}
export function deleteSlot(i) { backend.removeItem(slotKey(i)); }
export function firstFreeSlot() {
  const slots = listSlots();
  const idx = slots.findIndex((s) => s === null);
  return idx === -1 ? null : idx + 1;
}
