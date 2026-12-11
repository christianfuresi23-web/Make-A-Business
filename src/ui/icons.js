// The game's own icon set: 24x24, flat, muted colours with a dark outline (no emoji anywhere).
// icon(name) -> <span class="gi"> with an inline SVG; iconImage(name) -> <img> for canvases (maps, signs).

const INK = '#22272c';
const Y = '#e8b648', GOLD = '#d49a2a', G = '#3e9b66', GD = '#2b7a4f', B = '#3f74b5', LB = '#b5cde2', P = '#cf6b83',
  R = '#cc4a42', O = '#e08a36', V = '#6a5aa6', BR = '#9c6334', TAN = '#d9bf86', GR = '#b2b8bd', D = '#30353b', W = '#f8f8f5',
  SK = '#e6bb8e';

function poly(cx, cy, n, r1, r2, rot = -Math.PI / 2) {
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? r2 : r1, a = rot + (i * Math.PI) / n;
    pts.push(`${(cx + Math.cos(a) * r).toFixed(2)} ${(cy + Math.sin(a) * r).toFixed(2)}`);
  }
  return `M${pts.join('L')}Z`;
}
const STAR = poly(12, 12.6, 5, 9.6, 4.3);
const SMALL_STAR = (cx, cy, r) => poly(cx, cy, 5, r, r * 0.45);
const GEAR = (() => {
  const pts = [];
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    for (const [da, r] of [[-0.22, 7.2], [-0.13, 9.6], [0.13, 9.6], [0.22, 7.2]]) {
      pts.push(`${(12 + Math.cos(a + da) * r).toFixed(2)} ${(12 + Math.sin(a + da) * r).toFixed(2)}`);
    }
  }
  return `M${pts.join('L')}Z`;
})();

const car = (body, extra = '') => `
  <path d="M3 15.5v-3.1l2.1-4.3c.4-.7 1-1.1 1.8-1.1h10.2c.8 0 1.4.4 1.8 1.1l2.1 4.3v3.1z" fill="${body}"/>
  <path d="M7 11.6l1.3-2.8h7.4l1.3 2.8z" fill="${LB}" stroke-width="1.2"/>
  <rect x="2.6" y="14.6" width="18.8" height="3.4" rx="1.3" fill="${body}"/>
  <circle cx="7" cy="18.2" r="2" fill="${D}"/><circle cx="17" cy="18.2" r="2" fill="${D}"/>
  <path d="M4.4 13.3h1.6M18 13.3h1.6" stroke="${Y}" stroke-width="1.4"/>${extra}`;
const phone = (screen, extra = '') => `
  <rect x="6.2" y="2.4" width="11.6" height="19.2" rx="2.6" fill="${D}"/>
  <rect x="8" y="5" width="8" height="12.6" rx=".9" fill="${screen}" stroke-width="1.1"/>
  <path d="M10.8 19.6h2.4"/>${extra}`;
const laptop = (screen, extra = '') => `
  <rect x="4.2" y="4.6" width="15.6" height="10.6" rx="1.6" fill="${D}"/>
  <rect x="6" y="6.4" width="12" height="7" rx=".7" fill="${screen}" stroke-width="1.1"/>
  <path d="M2.4 17.6h19.2l-1.3 2.4H3.7z" fill="${GR}"/>${extra}`;
const shield = (fill, extra = '') => `<path d="M12 2.6 4.4 5.6v6.1c0 4.7 3.2 8.2 7.6 9.7 4.4-1.5 7.6-5 7.6-9.7V5.6z" fill="${fill}"/>${extra}`;
const balaclava = `
  <path d="M12 2.8c4.5 0 7.2 3.4 7.2 8.2v5.4c0 2.7-3.1 4.8-7.2 4.8s-7.2-2.1-7.2-4.8V11c0-4.8 2.7-8.2 7.2-8.2z" fill="${D}"/>
  <rect x="7.2" y="9.2" width="9.6" height="3.4" rx="1.7" fill="${SK}" stroke-width="1.2"/>
  <circle cx="9.9" cy="10.9" r=".8" fill="${INK}" stroke="none"/><circle cx="14.1" cy="10.9" r=".8" fill="${INK}" stroke="none"/>
  <ellipse cx="12" cy="16" rx="1.8" ry="1.2" fill="${SK}" stroke-width="1.1"/>`;
const scales = `
  <path d="M12 3.2v15.6M7 20.6h10M4.6 7.2h14.8"/>
  <circle cx="12" cy="3.6" r="1.3" fill="${Y}"/>
  <path d="M4.6 7.2 2.2 12.8h4.8zM19.4 7.2l-2.4 5.6h4.8z" fill="${TAN}" stroke-width="1.2"/>
  <path d="M2 12.8a2.6 2.6 0 0 0 5.2 0zM16.8 12.8a2.6 2.6 0 0 0 5.2 0z" fill="${Y}"/>`;
const dumbbell = `
  <rect x="2.3" y="8.4" width="3.4" height="7.2" rx="1.1" fill="${D}"/><rect x="18.3" y="8.4" width="3.4" height="7.2" rx="1.1" fill="${D}"/>
  <rect x="5.4" y="5.8" width="3.2" height="12.4" rx="1.1" fill="#dfa93a"/><rect x="15.4" y="5.8" width="3.2" height="12.4" rx="1.1" fill="#dfa93a"/>
  <path d="M8.6 12h6.8" stroke-width="2.6"/>`;
const computer = `
  <rect x="2.8" y="3.8" width="18.4" height="12.4" rx="1.8" fill="${D}"/>
  <rect x="4.8" y="5.8" width="14.4" height="8.4" rx=".7" fill="#3ba79c" stroke-width="1.1"/>
  <path d="M9 20.4h6M12 16.2v4.2"/><path d="M7 8.4h5M7 11h3" stroke="${W}" stroke-width="1.2"/>`;
const banknote = `
  <rect x="2.4" y="6.2" width="19.2" height="11.6" rx="2" fill="${G}"/>
  <circle cx="12" cy="12" r="3" fill="#cfe6d6" stroke-width="1.3"/>
  <path d="M5.4 9.4v5.2M18.6 9.4v5.2" stroke="#cfe6d6" stroke-width="1.4"/>`;
const siren = `
  <path d="M6.2 18.2v-6a5.8 5.8 0 0 1 11.6 0v6z" fill="${R}"/>
  <path d="M9.4 12.4a2.6 2.6 0 0 1 2.6-2.6" stroke="${W}" stroke-width="1.4"/>
  <rect x="4" y="18.2" width="16" height="3.2" rx="1.1" fill="${D}"/>
  <path d="M12 2.4v2.2M4.4 5.4l1.5 1.5M19.6 5.4l-1.5 1.5M1.9 11.2h2.1M20 11.2h2.1" stroke="${O}" stroke-width="1.8"/>`;
const doc = `
  <path d="M5.6 2.4h9.2l3.8 3.8v15.4H5.6z" fill="${W}"/><path d="M14.8 2.4v3.8h3.8"/>
  <path d="M8.4 10.2h7.2M8.4 13.2h7.2M8.4 16.2h4.2" stroke-width="1.3"/>`;
const person = (shirt, extra = '') => `
  <path d="M4.4 21.2c0-4.3 3.4-7.2 7.6-7.2s7.6 2.9 7.6 7.2z" fill="${shirt}"/>
  <circle cx="12" cy="8" r="4.4" fill="${SK}"/>${extra}`;

const RAW = {
  // ---- money & HUD
  money: `<path d="M8.3 6.6h7.4l-1.5-3c-.3-.6-.9-.8-1.5-.6L12 3.3l-.7-.3c-.6-.2-1.2 0-1.5.6z" fill="${TAN}"/>
    <path d="M8.6 7.4C5 9.9 3.4 13 3.4 16c0 3.4 3.3 5.2 8.6 5.2s8.6-1.8 8.6-5.2c0-3-1.6-6.1-5.2-8.6z" fill="${G}"/>
    <path d="M14.3 11.9c-.4-.8-1.3-1.3-2.3-1.3-1.2 0-2.1.6-2.1 1.5 0 2.1 4.5 1.1 4.5 3.4 0 .9-.9 1.6-2.3 1.6-1.1 0-2-.5-2.4-1.3M12 9.6v1M12 17.1v1.1" stroke="${W}" stroke-width="1.7"/>`,
  cash: banknote,
  coin: `<circle cx="12" cy="12" r="9.2" fill="${Y}"/><circle cx="12" cy="12" r="6.2" fill="${GOLD}" stroke-width="1.2"/>
    <path d="${SMALL_STAR(12, 12.4, 3.9)}" fill="#f6ecc6" stroke-width="1.1"/>`,
  calendar: `<rect x="3.4" y="4.8" width="17.2" height="15.8" rx="2.6" fill="${W}"/>
    <path d="M3.4 7.4a2.6 2.6 0 0 1 2.6-2.6h12a2.6 2.6 0 0 1 2.6 2.6v2.4H3.4z" fill="${R}"/>
    <path d="M8 2.8v4M16 2.8v4"/>
    <rect x="6.6" y="12.4" width="3" height="2.6" rx=".6" fill="${Y}" stroke-width="1"/><rect x="10.6" y="12.4" width="3" height="2.6" rx=".6" fill="${LB}" stroke-width="1"/><rect x="14.6" y="12.4" width="3" height="2.6" rx=".6" fill="${LB}" stroke-width="1"/>
    <rect x="6.6" y="16" width="3" height="2.6" rx=".6" fill="${LB}" stroke-width="1"/><rect x="10.6" y="16" width="3" height="2.6" rx=".6" fill="${LB}" stroke-width="1"/>`,
  clock: `<circle cx="12" cy="12" r="9.2" fill="${W}"/><path d="M12 6.8V12l3.6 2.2" stroke-width="1.9"/>
    <path d="M12 3.6v1.2M12 19.2v1.2M3.6 12h1.2M19.2 12h1.2" stroke-width="1.3"/>`,
  register: `<rect x="6.6" y="3" width="10.8" height="5.8" rx="1" fill="${LB}"/><path d="M9 5.9h3" stroke-width="1.3"/>
    <path d="M4.6 10.2h14.8l1.6 7.4H3z" fill="${V}"/>
    <circle cx="8" cy="12.6" r=".7" fill="${W}" stroke="none"/><circle cx="10.6" cy="12.6" r=".7" fill="${W}" stroke="none"/><circle cx="13.4" cy="12.6" r=".7" fill="${W}" stroke="none"/><circle cx="16" cy="12.6" r=".7" fill="${W}" stroke="none"/>
    <rect x="2.4" y="17.6" width="19.2" height="3.6" rx="1" fill="${D}"/><path d="M10.4 19.4h3.2" stroke="${Y}" stroke-width="1.4"/>`,
  star: `<path d="${STAR}" fill="${Y}"/>`,
  starOff: `<path d="${STAR}" fill="#e3e1ea"/>`,
  loot: `<path d="M9.2 5.8 7.6 3h8.8l-1.6 2.8" fill="${BR}"/>
    <path d="M9.2 5.8C5.2 8.2 3.4 11.6 3.4 15.1c0 3.7 3.5 6.1 8.6 6.1s8.6-2.4 8.6-6.1c0-3.5-1.8-6.9-5.8-9.3z" fill="#8f6544"/>
    <path d="M14.2 12.2c-.4-.8-1.2-1.2-2.2-1.2-1.2 0-2 .6-2 1.5 0 2 4.3 1 4.3 3.3 0 .9-.9 1.6-2.2 1.6-1 0-1.9-.5-2.3-1.3M12 10v1M12 17.2v1" stroke="${Y}" stroke-width="1.7"/>`,
  package: `<path d="M3.4 7.4 12 3l8.6 4.4v9.2L12 21l-8.6-4.4z" fill="${TAN}"/><path d="M3.4 7.4 12 11.8l8.6-4.4M12 11.8V21"/>
    <path d="M7.6 5.1l8.6 4.5v3.2" stroke="${BR}" stroke-width="1.7"/>`,
  quota: `<circle cx="11" cy="13" r="8.6" fill="${R}"/><circle cx="11" cy="13" r="5.4" fill="${W}" stroke-width="1.3"/><circle cx="11" cy="13" r="2.3" fill="${R}" stroke-width="1.2"/>
    <path d="M11 13 20.2 3.8M17.4 3.4l2.8.4.4 2.8" stroke-width="1.8"/>`,
  bell: `<path d="M6 16.6V11a6 6 0 0 1 12 0v5.6l1.6 2.2H4.4z" fill="${Y}"/><path d="M10 20.4a2 2 0 0 0 4 0"/><path d="M12 3.2v1.8"/>
    <path d="M9 9.6a3.2 3.2 0 0 1 2.4-2.2" stroke="${W}" stroke-width="1.4"/>`,
  siren,
  lock: `<rect x="5" y="10.4" width="14" height="10.4" rx="2.2" fill="${Y}"/><path d="M8.2 10.4V8a3.8 3.8 0 0 1 7.6 0v2.4"/>
    <circle cx="12" cy="14.6" r="1.4" fill="${INK}" stroke="none"/><path d="M12 15.4v2.4" stroke-width="1.8"/>`,
  guard: shield(B, `<path d="M8.4 12.1l2.6 2.6 4.8-5.2" stroke="${W}" stroke-width="2"/>`),
  police: `<path d="${poly(12, 12, 8, 9.8, 7.6)}" fill="${B}"/><path d="${SMALL_STAR(12, 12.3, 4.3)}" fill="${Y}" stroke-width="1.2"/>`,
  wanted: `<path d="${STAR}" fill="${R}"/>`,
  phone: phone(V, `<path d="M10 8.4h4M10 10.8h4M10 13.2h2.4" stroke="${W}" stroke-width="1.2"/>`),
  map: `<path d="M3 6.2 9 3.6l6 2.6 6-2.6v14.2L15 20.4l-6-2.6-6 2.6z" fill="#94b56a"/><path d="M9 3.6v14.2M15 6.2v14.2" stroke-width="1.3"/>
    <path d="M4.6 12.6c1.8-1 3 .6 5-.5 2-1 3.2-2.1 5.6-1 1.6.7 2.6.1 3.6-.7" stroke="${B}" stroke-width="1.5"/>
    <path d="M17 6.6a2.4 2.4 0 0 1 2.4 2.4c0 1.8-2.4 4-2.4 4s-2.4-2.2-2.4-4A2.4 2.4 0 0 1 17 6.6z" fill="${R}" stroke-width="1.2"/>`,
  // ---- businesses
  carwash: car(B, `<circle cx="5" cy="5" r="2" fill="${W}" stroke-width="1.2"/><circle cx="9.4" cy="3.4" r="1.3" fill="${W}" stroke-width="1.1"/><circle cx="18.6" cy="4.4" r="1.7" fill="${W}" stroke-width="1.2"/><circle cx="14.6" cy="3" r="1" fill="${W}" stroke-width="1"/>`),
  telephony: phone(V, `<path d="M19.4 6.4a5 5 0 0 1 0 6.4M21.4 4.4a8 8 0 0 1 0 10.4" stroke="${O}" stroke-width="1.6"/><path d="M10 9h4M10 11.4h4" stroke="${W}" stroke-width="1.2"/>`),
  computer,
  hacking: laptop('#5cc287', `<path d="M8 8.4l2 1.6-2 1.6M11.4 11.8h3.4" stroke="${INK}" stroke-width="1.4"/>`),
  cyber: shield('#3e9fc0', `<rect x="9" y="11" width="6" height="5" rx="1" fill="${Y}" stroke-width="1.3"/><path d="M10.2 11V9.6a1.8 1.8 0 0 1 3.6 0V11" stroke-width="1.3"/>`),
  cardealer: car(O, `<path d="M15.4 2.4h5.4v4.4l-3 3-4.4-4.4z" fill="${Y}" stroke-width="1.3"/><circle cx="18.6" cy="4.6" r=".8" fill="${INK}" stroke="none"/>`),
  thief: `<path d="M2.4 9.4c2.6-1.9 6.2-1.7 9.6.2 3.4-1.9 7-2.1 9.6-.2-.2 4.2-2.6 6.7-5.6 6.7-1.8 0-3.1-1-4-2.4-.9 1.4-2.2 2.4-4 2.4-3 0-5.4-2.5-5.6-6.7z" fill="${D}"/>
    <ellipse cx="7.4" cy="11.6" rx="2.1" ry="1.3" fill="${W}" stroke-width="1.1"/><ellipse cx="16.6" cy="11.6" rx="2.1" ry="1.3" fill="${W}" stroke-width="1.1"/>
    <path d="M10.4 16.6l1.6 4 1.6-4" fill="${R}" stroke-width="1.2"/>`,
  farmer: `<path d="M12 2.6c2.6 2 3.6 5.1 3.6 8.6S14 17.9 12 19.4c-2-1.5-3.6-4.7-3.6-8.2S9.4 4.6 12 2.6z" fill="${Y}"/>
    <path d="M10 7.4h4M9.4 10.4h5.2M9.6 13.4h4.8" stroke="${GOLD}" stroke-width="1.3"/>
    <path d="M12 21.4c-3.2-1-5.8-4.1-6.4-8.4 2.6 1.1 4.8 3.2 6.4 6.3 1.6-3.1 3.8-5.2 6.4-6.3-.6 4.3-3.2 7.4-6.4 8.4z" fill="#4e9f74"/>`,
  lawyer: scales,
  beauty: `<rect x="9.4" y="2.4" width="5.2" height="6.8" rx="1.2" fill="${D}"/>
    <path d="M7.4 11c0-1 .8-1.8 1.8-1.8h5.6c1 0 1.8.8 1.8 1.8v8.2c0 1.3-1.1 2.4-2.4 2.4H9.8c-1.3 0-2.4-1.1-2.4-2.4z" fill="${P}"/>
    <path d="M9.6 12.6v4.6" stroke="${W}" stroke-width="1.6"/>`,
  gym: dumbbell,
  scam: `<path d="M6.6 3.2 9.2 2.8l2 4.6-1.9 1.5c.8 2.1 2.9 4.2 5 5l1.5-1.9 4.6 2-.4 2.6c-.3 1.4-1.6 2.4-3 2.2C10.6 17.9 6.2 13.5 5.3 7.4c-.2-1.4.6-2.9 1.3-4.2z" fill="#9e9e9e"/>
    <circle cx="18" cy="6" r="3.6" fill="${R}"/><path d="M18 4.2v2.2M18 8.1v.1" stroke="${W}" stroke-width="1.7"/>`,
  // ---- phone apps
  bank: `<path d="M2.8 9.4 12 3.6l9.2 5.8z" fill="${G}"/><circle cx="12" cy="7.2" r="1.2" fill="${Y}" stroke-width="1"/>
    <path d="M5.4 10.6v6.8M9.8 10.6v6.8M14.2 10.6v6.8M18.6 10.6v6.8" stroke-width="2.1"/>
    <rect x="2.6" y="17.8" width="18.8" height="3" rx=".8" fill="${GD}"/>`,
  building: `<path d="M3.6 11.2 12 4l8.4 7.2v9.6H3.6z" fill="${O}"/><rect x="9.6" y="14.2" width="4.8" height="6.6" rx=".6" fill="${W}"/>
    <rect x="5.8" y="12.2" width="2.6" height="2.4" rx=".4" fill="${LB}" stroke-width="1"/>
    <circle cx="18.4" cy="5.6" r="3.8" fill="${G}"/><path d="M18.4 3.8v3.6M16.6 5.6h3.6" stroke="${W}" stroke-width="1.7"/>`,
  staff: person(B, `<path d="M12 14l-1.2 1.6 1.2 4.4 1.2-4.4z" fill="${R}" stroke-width="1"/><path d="M8.2 6.6c1.2-1.6 2.4-2.2 3.8-2.2s2.6.6 3.8 2.2" stroke="${BR}" stroke-width="1.8"/>`),
  reviews: `<path d="M4 5.2h16a1.6 1.6 0 0 1 1.6 1.6v9a1.6 1.6 0 0 1-1.6 1.6h-8.8L6.4 21v-3.6H4a1.6 1.6 0 0 1-1.6-1.6v-9A1.6 1.6 0 0 1 4 5.2z" fill="${W}"/>
    <path d="${SMALL_STAR(12, 11.6, 4.4)}" fill="${Y}" stroke-width="1.2"/>`,
  prices: `<path d="M2.8 12.6V4.4A1.6 1.6 0 0 1 4.4 2.8h8.2l8.6 8.6-9.8 9.8z" fill="${P}"/><circle cx="7.4" cy="7.4" r="1.7" fill="${W}"/>
    <path d="M10.6 13.8l3.8-3.8" stroke="${W}" stroke-width="1.6"/>`,
  jobs: balaclava,
  bag: `<path d="M5.8 9.2a6.2 6.2 0 0 1 12.4 0v10a2 2 0 0 1-2 2H7.8a2 2 0 0 1-2-2z" fill="${BR}"/>
    <path d="M9 4.4v-.6A1.4 1.4 0 0 1 10.4 2.4h3.2A1.4 1.4 0 0 1 15 3.8v.6"/>
    <rect x="8.4" y="12.8" width="7.2" height="5.2" rx="1.1" fill="${TAN}"/><path d="M8.4 15h7.2" stroke-width="1.1"/>`,
  city: `<rect x="2.8" y="10" width="5.4" height="10.8" fill="#9d95cf"/><rect x="8.2" y="4.2" width="7.4" height="16.6" fill="${V}"/><rect x="15.6" y="8.2" width="5.6" height="12.6" fill="#9d95cf"/>
    <path d="M1.8 20.8h20.4"/>
    <path d="M10.4 7.4h1M13 7.4h1M10.4 10.4h1M13 10.4h1M10.4 13.4h1M13 13.4h1M4.8 13h1M17.6 11.6h1M17.6 14.6h1" stroke="${Y}" stroke-width="1.6"/>`,
  // ---- building upgrades
  levelup: `<circle cx="12" cy="12" r="9.4" fill="${G}"/><path d="M12 17.4V7.2M7.8 11.2 12 7l4.2 4.2" stroke="${W}" stroke-width="2.4"/>`,
  plants: `<path d="M6.8 13.8h10.4l-1.4 7.4H8.2z" fill="${BR}"/><path d="M6.4 13.8h11.2" stroke-width="1.8"/>
    <path d="M12 13.6c-.2-4-.6-7.2-4.2-9.6-2.2 2.8-1 7 4.2 9.6z" fill="#4e9f74"/><path d="M12 13.6c.2-3.6 1.2-6.6 5.2-8 .8 3.6-1 6.6-5.2 8z" fill="#3f8463"/>`,
  speakers: `<rect x="5.4" y="2.4" width="13.2" height="19.2" rx="2.2" fill="${D}"/><circle cx="12" cy="15" r="4" fill="${GR}"/><circle cx="12" cy="15" r="1.4" fill="${D}" stroke-width="1"/>
    <circle cx="12" cy="7" r="2" fill="${GR}" stroke-width="1.2"/>`,
  neon: `<path d="M13.6 2.4 4.8 13.6h6.2L9.4 21.6l9.2-11.8h-6.2z" fill="#c25fa8"/>`,
  tv: `<rect x="2.4" y="5.4" width="19.2" height="12.8" rx="2" fill="${D}"/><rect x="4.2" y="7.2" width="15.6" height="9.2" rx=".8" fill="#4a82c4" stroke-width="1.1"/>
    <path d="M8 21h8M9 2.6l3 2.8 3-2.8"/>`,
  waiting: `<path d="M4.4 11.4V9a2.6 2.6 0 0 1 2.6-2.6h10A2.6 2.6 0 0 1 19.6 9v2.4" fill="${R}"/>
    <path d="M2.4 12.6a1.6 1.6 0 0 1 3.2 0V14h12.8v-1.4a1.6 1.6 0 0 1 3.2 0v5.6H2.4z" fill="${R}"/><path d="M4.4 18.2v2.2M19.6 18.2v2.2"/>`,
  ac: `<circle cx="12" cy="12" r="9.4" fill="${LB}"/>
    <path d="M12 4.6v14.8M5.6 8.3l12.8 7.4M5.6 15.7l12.8-7.4" stroke="${W}" stroke-width="2"/>
    <path d="M10.2 5.8 12 7.4l1.8-1.6M10.2 18.2 12 16.6l1.8 1.6" stroke="${W}" stroke-width="1.5"/>`,
  parking: `<rect x="3.4" y="3.4" width="17.2" height="17.2" rx="3.6" fill="${B}"/><path d="M9.4 17V7.4h3.4a2.9 2.9 0 0 1 0 5.8H9.4" stroke="${W}" stroke-width="2.3"/>`,
  equipment: `<rect x="2.4" y="8.8" width="19.2" height="11.4" rx="1.8" fill="${R}"/><path d="M8.4 8.8V6.6a1.4 1.4 0 0 1 1.4-1.4h4.4a1.4 1.4 0 0 1 1.4 1.4v2.2"/>
    <path d="M2.4 13.6h19.2"/><rect x="10" y="12" width="4" height="3.2" rx=".6" fill="${Y}"/>`,
  // ---- token shop items
  flyers: `<path d="M3.4 9.8v4.4h3.2l8 4.6V5.2l-8 4.6z" fill="${O}"/><path d="M6.6 14.2l1.4 5.2h2.6l-1-5.2" fill="${W}" stroke-width="1.3"/>
    <path d="M18 9.4c1 .7 1.6 1.6 1.6 2.6s-.6 1.9-1.6 2.6M20 7.2c1.4 1.3 2.2 3 2.2 4.8s-.8 3.5-2.2 4.8" stroke-width="1.5"/>`,
  influencer: `<rect x="3" y="5.4" width="18" height="13.8" rx="3" fill="${V}"/><circle cx="12" cy="12.3" r="4.2" fill="${W}"/>
    <path d="M12 14.8s-2.6-1.6-2.6-3.3a1.4 1.4 0 0 1 2.6-.8 1.4 1.4 0 0 1 2.6.8c0 1.7-2.6 3.3-2.6 3.3z" fill="${P}" stroke-width="1.1"/>
    <circle cx="17.6" cy="8.2" r=".9" fill="${Y}" stroke="none"/><path d="M8 5.4l1.2-2h5.6l1.2 2" fill="${V}"/>`,
  premium: `<path d="M9.4 2.4h5.2v3l1.6 2.3V20a1.6 1.6 0 0 1-1.6 1.6H9.4A1.6 1.6 0 0 1 7.8 20V7.7l1.6-2.3z" fill="${V}"/>
    <rect x="9.4" y="11" width="5.2" height="5.4" rx=".8" fill="${W}" stroke-width="1.1"/>
    <path d="M19.2 2.6v4.2M17.1 4.7h4.2" stroke="${Y}" stroke-width="1.7"/>`,
  shoes: `<path d="M2.4 15.6V9.4l3.2-1 2.6 3.2 3.6 1.4 7.2 1.6c1.6.4 2.8 1.6 2.8 3.1v.9H2.4z" fill="${W}"/>
    <path d="M2.4 17.4h19.4v1.4a1 1 0 0 1-1 1H3.4a1 1 0 0 1-1-1z" fill="${R}"/><path d="M8.6 11.8l1.1-1.1M10.8 12.8l1.1-1.1" stroke-width="1.3"/>`,
  lawyerItem: `${doc}<circle cx="16.2" cy="18" r="2.8" fill="${R}"/><path d="M15 20.6l-.6 2.4M17.4 20.6l.6 2.4" stroke="${R}" stroke-width="1.2"/>`,
  mask: balaclava,
  alarmkit: siren,
  // ---- buffs
  shine: `<path d="M10 2.8l1.7 4.8 4.8 1.7-4.8 1.7L10 15.8l-1.7-4.8L3.5 9.3l4.8-1.7z" fill="${Y}"/>
    <path d="M17.6 13l.9 2.4 2.4.9-2.4.9-.9 2.4-.9-2.4-2.4-.9 2.4-.9z" fill="${Y}" stroke-width="1.3"/>`,
  radar: `<circle cx="12" cy="12" r="9.4" fill="${GD}"/><circle cx="12" cy="12" r="5.6" stroke="#cfe6d6" stroke-width="1.1"/>
    <path d="M12 12l6.6-4.6" stroke="#cfe6d6" stroke-width="1.8"/><circle cx="15.4" cy="14.6" r="1.4" fill="${Y}" stroke="none"/>`,
  cleanrecord: `<rect x="3.6" y="9.4" width="16.8" height="10.2" rx="2.6" fill="${Y}"/>
    <circle cx="8" cy="13.4" r="1" fill="${GOLD}" stroke="none"/><circle cx="12.4" cy="15.6" r="1.2" fill="${GOLD}" stroke="none"/><circle cx="16" cy="12.6" r=".9" fill="${GOLD}" stroke="none"/>
    <circle cx="7.4" cy="5.6" r="2.2" fill="${W}" stroke-width="1.2"/><circle cx="12.6" cy="4.4" r="1.4" fill="${W}" stroke-width="1.1"/><circle cx="16.6" cy="6.4" r="1.8" fill="${W}" stroke-width="1.2"/>`,
  antivirus: `<ellipse cx="12" cy="13.4" rx="4.4" ry="5.8" fill="${G}"/><circle cx="12" cy="6.4" r="2.4" fill="${G}"/>
    <path d="M7.6 11H4.6M7.6 14.6H4M8.4 18l-2.4 2M16.4 11h3M16.4 14.6h3.6M15.6 18l2.4 2" stroke-width="1.4"/>
    <path d="M4 20 20 4" stroke="${R}" stroke-width="2.6"/>`,
  lockpick: `<circle cx="7.4" cy="12" r="4.6" fill="${Y}"/><circle cx="7.4" cy="12" r="1.7" fill="${W}" stroke-width="1.2"/>
    <path d="M12 12h9.6M18.2 12v3.2M15.6 12v2.4" stroke-width="2.1"/>`,
  healthyfood: `<path d="M4.4 19.6 14.6 9.4c-1.4-1.6-3.8-1.9-5.4-.6C7 10.6 5.2 15 4.4 19.6z" fill="${O}"/>
    <path d="M7.4 12.6l1.6 1M6.2 15.8l1.4.8" stroke-width="1.2"/>
    <path d="M13.6 8.2c.4-2.6 2-4.6 4.4-5.6.2 2.4-1.2 4.6-4.4 5.6zM14.8 9.4c2.6-.4 4.8.4 6.4 2.4-2.4.8-4.8.2-6.4-2.4z" fill="#4e9f74" stroke-width="1.3"/>`,
  charm: `<rect x="8.4" y="12" width="7.2" height="9.6" rx="1.2" fill="${D}"/><path d="M9.4 12V7.6l5.2-3.6V12z" fill="${R}"/><path d="M8.4 15.4h7.2" stroke="${Y}" stroke-width="1.4"/>`,
  contacts: `<rect x="5" y="2.4" width="14" height="19.2" rx="2.2" fill="${B}"/><circle cx="12" cy="9.6" r="2.6" fill="${W}" stroke-width="1.2"/>
    <path d="M7.8 16.8c.4-2.2 2.2-3.6 4.2-3.6s3.8 1.4 4.2 3.6" fill="${W}" stroke-width="1.2"/><path d="M3.4 6.4h3M3.4 10h3M3.4 13.6h3" stroke-width="1.6"/>`,
  // ---- people, rewards, places
  trophy: `<path d="M7 3.4h10v5.2a5 5 0 0 1-10 0z" fill="${Y}"/><path d="M7 5H4.4a2.6 2.6 0 0 0 2.8 4.2M17 5h2.6a2.6 2.6 0 0 1-2.8 4.2"/>
    <path d="M12 13.6v3.2"/><path d="M8.4 20.8h7.2l-.9-4h-5.4z" fill="${GOLD}"/><path d="M10 6v3" stroke="${W}" stroke-width="1.5"/>`,
  crown: `<path d="M2.8 8 7.4 12 12 4.6 16.6 12 21.2 8l-1.9 10.2H4.7z" fill="${Y}"/><rect x="4.7" y="18.2" width="14.6" height="2.8" rx=".8" fill="${GOLD}"/>
    <circle cx="12" cy="13.4" r="1.4" fill="${R}" stroke-width="1"/><circle cx="7.6" cy="15" r="1" fill="${B}" stroke-width=".9"/><circle cx="16.4" cy="15" r="1" fill="${B}" stroke-width=".9"/>`,
  bot: `<rect x="4.6" y="7.4" width="14.8" height="11.4" rx="3.2" fill="${GR}"/><circle cx="9.4" cy="12.6" r="1.8" fill="${B}"/><circle cx="14.6" cy="12.6" r="1.8" fill="${B}"/>
    <path d="M12 7.4V4.6"/><circle cx="12" cy="3.6" r="1.3" fill="${R}"/><path d="M9.6 16.2h4.8"/><path d="M2.6 11v4M21.4 11v4" stroke-width="2"/>`,
  user: person(R),
  account: person(B),
  customer: `<circle cx="12" cy="12" r="9.2" fill="${Y}"/><circle cx="9" cy="10.2" r="1.1" fill="${INK}" stroke="none"/><circle cx="15" cy="10.2" r="1.1" fill="${INK}" stroke="none"/>
    <path d="M8 14.2a4.6 4.6 0 0 0 8 0" stroke-width="1.7"/>`,
  businessman: `<rect x="3" y="7.4" width="18" height="12.6" rx="2" fill="${BR}"/><path d="M9 7.4V5.6A1.6 1.6 0 0 1 10.6 4h2.8A1.6 1.6 0 0 1 15 5.6v1.8"/>
    <path d="M3 12.6h18"/><rect x="10.4" y="11.2" width="3.2" height="2.8" rx=".6" fill="${Y}"/>`,
  van: `<path d="M2.4 16.4V7.8a2 2 0 0 1 2-2h10.8l4 4.6 2.4 1.2v4.8z" fill="${D}"/><path d="M15.6 7.2h-2.8v3.6h5.6z" fill="${LB}" stroke-width="1.1"/>
    <path d="M2.4 12.6h19.2" stroke="${Y}" stroke-width="1.7"/><circle cx="7" cy="17" r="2.2" fill="${GR}"/><circle cx="17" cy="17" r="2.2" fill="${GR}"/>`,
  sun: `<circle cx="12" cy="12" r="4.8" fill="${Y}"/>
    <path d="M12 2.4v2.4M12 19.2v2.4M2.4 12h2.4M19.2 12h2.4M5.2 5.2l1.7 1.7M17.1 17.1l1.7 1.7M5.2 18.8l1.7-1.7M17.1 6.9l1.7-1.7" stroke="${O}" stroke-width="2"/>`,
  moon: `<path d="M15.6 3.2A8.8 8.8 0 1 0 20.8 15.4 7.2 7.2 0 0 1 15.6 3.2z" fill="#f0dca4"/><path d="${SMALL_STAR(6.4, 5.6, 2)}" fill="${Y}" stroke-width="1"/>`,
  sunrise: `<path d="M5.4 16.4a6.6 6.6 0 0 1 13.2 0z" fill="${Y}"/><path d="M2.4 16.4h19.2M5 20h14" stroke-width="1.8"/>
    <path d="M12 4.4v3M4.6 8.6l2 2M19.4 8.6l-2 2" stroke="${O}" stroke-width="1.8"/>`,
  jail: `<rect x="3.4" y="3.4" width="17.2" height="17.2" rx="2.6" fill="${D}"/>
    <path d="M8 3.8v16.4M12 3.8v16.4M16 3.8v16.4" stroke="${GR}" stroke-width="2.4"/><path d="M3.6 8.6h16.8" stroke="${GR}" stroke-width="1.6"/>
    <rect x="3.4" y="3.4" width="17.2" height="17.2" rx="2.6"/>`,
  skull: `<path d="M12 2.8a8.2 8.2 0 0 0-8.2 8.2c0 2.7 1.2 4.8 3.2 6v3.4h10V17c2-1.2 3.2-3.3 3.2-6A8.2 8.2 0 0 0 12 2.8z" fill="#f3f4f2"/>
    <circle cx="8.8" cy="11.4" r="2.1" fill="${INK}" stroke="none"/><circle cx="15.2" cy="11.4" r="2.1" fill="${INK}" stroke="none"/>
    <path d="M12 14.2l-1.1 2h2.2z" fill="${INK}"/><path d="M10 20.4v-2.2M14 20.4v-2.2M12 20.4v-2.2" stroke-width="1.2"/>`,
  check: `<circle cx="12" cy="12" r="9.4" fill="${G}"/><path d="M7.4 12.4l3.2 3.2 6-6.4" stroke="${W}" stroke-width="2.4"/>`,
  cross: `<circle cx="12" cy="12" r="9.4" fill="${R}"/><path d="M8.4 8.4l7.2 7.2M15.6 8.4l-7.2 7.2" stroke="${W}" stroke-width="2.4"/>`,
  warning: `<path d="M12 3 22 20.4H2z" fill="${Y}"/><path d="M12 9.4v5.2" stroke-width="2.2"/><circle cx="12" cy="17.4" r="1.2" fill="${INK}" stroke="none"/>`,
  fire: `<path d="M12 21.4c-4.2 0-6.8-2.8-6.8-6.4 0-3.6 2.6-5.6 3.6-9 1.8 1.4 2.4 3.2 2.4 4.6 1-1 1.8-3.8 1.4-6.6 3.8 2.2 6.2 6.4 6.2 10.8 0 3.8-2.6 6.6-6.8 6.6z" fill="${O}"/>
    <path d="M12 21.4c-1.8 0-3-1.2-3-2.8 0-1.8 1.6-2.8 2.4-4.6 1.6 1.2 3.6 2.6 3.6 4.6 0 1.6-1.2 2.8-3 2.8z" fill="${Y}" stroke-width="1.2"/>`,
  // ---- menus
  store: `<path d="M3 9.6 4.6 3.6h14.8L21 9.6z" fill="${R}"/><path d="M3 9.6a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0" fill="${W}"/>
    <path d="M4.4 12v8.6h15.2V12" fill="${TAN}"/><rect x="9.8" y="14.4" width="4.4" height="6.2" fill="${LB}" stroke-width="1.2"/>`,
  load: `<path d="M2.8 6.6A1.8 1.8 0 0 1 4.6 4.8h4.6l2 2.2h8.2a1.8 1.8 0 0 1 1.8 1.8v10.2a1.8 1.8 0 0 1-1.8 1.8H4.6A1.8 1.8 0 0 1 2.8 19z" fill="${B}"/>
    <path d="M2.8 10.4h18.4"/><path d="M12 12.6v5M9.6 15.2 12 17.6l2.4-2.4" stroke="${W}" stroke-width="1.8"/>`,
  join: `<circle cx="8" cy="8" r="3.6" fill="${SK}"/><path d="M1.8 19.6c0-3.6 2.6-6 6.2-6s6.2 2.4 6.2 6z" fill="${P}"/>
    <circle cx="16.4" cy="8.6" r="3.2" fill="${SK}"/><path d="M12.6 14.6c1-.8 2.3-1.2 3.8-1.2 3.2 0 5.6 2.2 5.6 5.4h-6.6" fill="${B}"/>`,
  gear: `<path d="${GEAR}" fill="${GR}"/><circle cx="12" cy="12" r="3.2" fill="${W}"/>`,
  play: `<circle cx="12" cy="12" r="9.4" fill="${G}"/><path d="M10 7.8v8.4l6.6-4.2z" fill="${W}" stroke-width="1.4"/>`,
  save: `<path d="M3.4 5.2a1.8 1.8 0 0 1 1.8-1.8h11.4l4 4v11.4a1.8 1.8 0 0 1-1.8 1.8H5.2a1.8 1.8 0 0 1-1.8-1.8z" fill="${B}"/>
    <rect x="7.4" y="3.4" width="8.4" height="5.4" fill="${W}" stroke-width="1.3"/><rect x="6.6" y="12.6" width="10.8" height="7.8" rx=".6" fill="${W}" stroke-width="1.3"/>`,
  door: `<path d="M4.4 21V4.4A1.6 1.6 0 0 1 6 2.8h8.2V21z" fill="${BR}"/><circle cx="11.6" cy="12.4" r="1" fill="${Y}" stroke="none"/>
    <path d="M17 8.4l3.8 3.6-3.8 3.6M20.8 12h-6.4" stroke-width="1.9"/><path d="M2.4 21h12" stroke-width="1.8"/>`,
  chair: `<path d="M7 3.4h7.6v8.2H7z" fill="${B}"/><path d="M5.6 11.6h11v3H5.6z" fill="${B}"/><path d="M7 14.6V21M15.2 14.6V21" stroke-width="1.9"/>`,
  back: `<path d="M19.6 12H5.4M10.6 6.4 5 12l5.6 5.6" stroke-width="2.4"/>`,
  close: `<path d="M6 6l12 12M18 6 6 18" stroke-width="2.6"/>`,
  trash: `<path d="M5.4 7.2h13.2l-1.2 13.4a1.6 1.6 0 0 1-1.6 1.4H8.2a1.6 1.6 0 0 1-1.6-1.4z" fill="${R}"/>
    <path d="M3.6 7.2h16.8M9.4 7.2V4.6a1.2 1.2 0 0 1 1.2-1.2h2.8a1.2 1.2 0 0 1 1.2 1.2v2.6"/><path d="M10 11v7M14 11v7" stroke="${W}" stroke-width="1.5"/>`,
  copy: `<rect x="8.4" y="8.4" width="12.2" height="12.2" rx="2" fill="${W}"/><path d="M15.6 8.4V5.4a2 2 0 0 0-2-2H5.4a2 2 0 0 0-2 2v8.2a2 2 0 0 0 2 2h3" fill="${LB}"/>`,
  dice: `<rect x="3.4" y="3.4" width="17.2" height="17.2" rx="3.6" fill="${W}"/>
    <circle cx="8.2" cy="8.2" r="1.4" fill="${INK}" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="${INK}" stroke="none"/><circle cx="15.8" cy="15.8" r="1.4" fill="${INK}" stroke="none"/>
    <circle cx="15.8" cy="8.2" r="1.4" fill="${INK}" stroke="none"/><circle cx="8.2" cy="15.8" r="1.4" fill="${INK}" stroke="none"/>`,
  hanger: `<path d="M12 7.8V6.6a2 2 0 1 0-2-2" stroke-width="1.8"/><path d="M12 7.8 2.4 15.2a1.6 1.6 0 0 0 1 2.9h17.2a1.6 1.6 0 0 0 1-2.9z" fill="${P}"/>`,
  vending: `<rect x="4.4" y="2.4" width="15.2" height="19.2" rx="1.8" fill="${O}"/><rect x="6.4" y="4.6" width="7.6" height="11" rx=".8" fill="${LB}" stroke-width="1.2"/>
    <path d="M6.4 8.2h7.6M6.4 11.8h7.6" stroke-width="1.1"/><circle cx="16.8" cy="7" r="1.2" fill="${Y}" stroke-width="1"/><path d="M16.8 10.4v3" stroke-width="1.5"/>
    <rect x="6.4" y="17.6" width="11.2" height="2.2" rx=".6" fill="${D}"/>`,
  globe: `<circle cx="12" cy="12" r="9.4" fill="${LB}"/><path d="M2.6 12h18.8M12 2.6c2.6 2.6 3.8 6 3.8 9.4s-1.2 6.8-3.8 9.4c-2.6-2.6-3.8-6-3.8-9.4s1.2-6.8 3.8-9.4z" stroke-width="1.4"/>`,
  volume: `<path d="M3.4 9.4v5.2h3.8l5.2 4.4V5l-5.2 4.4z" fill="${V}"/><path d="M15.6 9a4.2 4.2 0 0 1 0 6M18.2 6.4a7.8 7.8 0 0 1 0 11.2" stroke-width="1.8"/>`,
  eye: `<path d="M2.2 12S5.8 5.6 12 5.6 21.8 12 21.8 12 18.2 18.4 12 18.4 2.2 12 2.2 12z" fill="${W}"/><circle cx="12" cy="12" r="3.6" fill="${B}"/><circle cx="12" cy="12" r="1.4" fill="${INK}" stroke="none"/>`,
  mouse: `<rect x="6" y="2.6" width="12" height="18.8" rx="6" fill="${W}"/><path d="M12 2.6v6.4M6 9h12" stroke-width="1.4"/><rect x="11" y="4.6" width="2" height="3" rx="1" fill="${B}" stroke-width="1"/>`,
  monitor: computer,
  invert: `<path d="M8 3.4v17.2M4.4 7 8 3.4 11.6 7M16 20.6V3.4M12.4 17 16 20.6l3.6-3.6" stroke-width="2"/>`,
  kick: `<path d="M3.4 12h11M10.4 7.4 15 12l-4.6 4.6" stroke-width="2.2"/><path d="M15 3.4h4a1.6 1.6 0 0 1 1.6 1.6v14a1.6 1.6 0 0 1-1.6 1.6h-4" stroke-width="2"/>`,
  plus: `<circle cx="12" cy="12" r="9.4" fill="${G}"/><path d="M12 7.4v9.2M7.4 12h9.2" stroke="${W}" stroke-width="2.4"/>`,
  minus: `<circle cx="12" cy="12" r="9.4" fill="${R}"/><path d="M7.4 12h9.2" stroke="${W}" stroke-width="2.4"/>`,
  shirt: `<path d="M8.4 3.4 3 6.6l2.2 4.4 2.2-1.2v11h9.2v-11l2.2 1.2L21 6.6l-5.4-3.2a3.6 3.6 0 0 1-7.2 0z" fill="${R}"/>`,
  wallet: `<rect x="2.6" y="6.4" width="18.8" height="13.2" rx="2.4" fill="${BR}"/><path d="M5 6.4 15.4 3l1.4 3.4"/><rect x="14.4" y="10.6" width="7" height="4.8" rx="1.4" fill="${TAN}"/>
    <circle cx="17" cy="13" r=".9" fill="${INK}" stroke="none"/>`,
  watch: `<rect x="8.4" y="2.4" width="7.2" height="4.4" rx="1" fill="${GR}"/><rect x="8.4" y="17.2" width="7.2" height="4.4" rx="1" fill="${GR}"/>
    <circle cx="12" cy="12" r="5.8" fill="${Y}"/><circle cx="12" cy="12" r="4" fill="${W}" stroke-width="1.1"/><path d="M12 9.8V12l1.4 1.2" stroke-width="1.3"/>`,
  jewelry: `<path d="M6.4 4h11.2l3.6 5.2L12 20.6 2.8 9.2z" fill="${LB}"/><path d="M2.8 9.2h18.4M9.2 4l-1.8 5.2L12 20.6l4.6-11.4L14.8 4" stroke-width="1.2"/>`,
  sandwich: `<path d="M3 11.6c0-3.6 4-6.8 9-6.8s9 3.2 9 6.8z" fill="${TAN}"/><path d="M2.6 13.2c3 1.2 4.2-1 6.4 0 2.2 1 3.8-1 6 0s3.4-.6 6.4 0" stroke="#4e9f74" stroke-width="2.2"/>
    <rect x="3" y="15" width="18" height="4.2" rx="2" fill="${TAN}"/>`,
  keys: `<circle cx="8.4" cy="8.4" r="4.4" fill="${Y}"/><circle cx="8.4" cy="8.4" r="1.5" fill="${W}" stroke-width="1.1"/><path d="M11.6 11.6 20 20M17 17l2-2M14.8 14.8l1.6-1.6" stroke-width="2"/>`,
  // ---- v0.3: cars, lobby fun, new jobs
  car: `<path d="M2.6 15.6v-2.2c0-1 .6-1.8 1.6-2.1l3-1 2.4-2.8c.5-.6 1.2-.9 2-.9h3.6c.8 0 1.5.4 2 1l2.2 2.8 1.6.4c1 .3 1.6 1.1 1.6 2.1v2.7z" fill="${R}"/>
    <path d="M9.4 10.4l1.6-1.9h3.4l1.5 1.9z" fill="${LB}" stroke-width="1.1"/><circle cx="7" cy="16" r="2.3" fill="${D}"/><circle cx="17.2" cy="16" r="2.3" fill="${D}"/>
    <circle cx="7" cy="16" r=".8" fill="${GR}" stroke="none"/><circle cx="17.2" cy="16" r=".8" fill="${GR}" stroke="none"/>`,
  taxi: car(Y, `<rect x="9.2" y="3" width="5.6" height="2.8" rx=".8" fill="${Y}" stroke-width="1.2"/><path d="M5.4 14.2h13.2" stroke="${INK}" stroke-width="1" stroke-dasharray="1.4 1.4"/>`),
  hand: `<path d="M7.6 12.4V5.6a1.4 1.4 0 0 1 2.8 0v5.2M10.4 10.6V4.2a1.4 1.4 0 0 1 2.8 0v6.4M13.2 10.6V5a1.4 1.4 0 0 1 2.8 0v6.6M16 11.4V8a1.4 1.4 0 0 1 2.8 0v6c0 4-2.6 7.2-6.6 7.2-2.6 0-4.4-1.2-5.8-3.4l-2.6-4.2a1.4 1.4 0 0 1 2.3-1.6l1.3 1.6z" fill="${SK}"/>`,
  bat: `<path d="M19.6 3.2c1 .9 1 2.4.1 3.4L9.4 16.4l-1.8-1.8L17.2 3.3c.8-.9 1.6-.9 2.4-.1z" fill="${P}"/><path d="M8.6 15.4 4 20a1.4 1.4 0 0 1-2-2l4.6-4.6z" fill="${D}"/><path d="M14.4 7.2l2.4 2.4" stroke="${W}" stroke-width="1.2"/>`,
  wrench: `<path d="M14.6 3.4a5 5 0 0 0-4.6 6.8l-6.4 6.4a2.2 2.2 0 0 0 3.2 3.2l6.4-6.4a5 5 0 0 0 6.8-4.6l-3 3-2.6-.6-.6-2.6z" fill="${GR}"/><circle cx="5.4" cy="18.6" r=".9" fill="${INK}" stroke="none"/>`,
  mechanic: `<path d="${GEAR}" fill="${O}" transform="translate(-3 -3) scale(.75)"/><circle cx="6" cy="6" r="2.2" fill="${W}"/>
    <path d="M17.6 9.6a4 4 0 0 0-3.8 5.4l-5 5a1.8 1.8 0 0 0 2.5 2.5l5-5a4 4 0 0 0 5.4-3.8l-2.4 2.4-2-.5-.5-2z" fill="${GR}"/>`,
  chat: `<path d="M4.4 4h15.2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H11l-4.6 3.6V17h-2a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" fill="${W}"/><path d="M7 9h10M7 12.4h6.4" stroke-width="1.6"/>`,
  dealer: `<path d="M6 9.4 9.6 6h4.8L18 9.4v9.4a2.2 2.2 0 0 1-2.2 2.2H8.2A2.2 2.2 0 0 1 6 18.8z" fill="${D}"/><path d="M9.6 6V3.6h4.8V6" stroke-width="1.5"/>
    <rect x="8.8" y="11" width="6.4" height="5.8" rx="1.2" fill="${G}" stroke-width="1.2"/><path d="M12 12.2v3.4M10.8 13.2h2.2" stroke="${W}" stroke-width="1.1"/>`,
  courier: `<path d="M8.4 7.4 14.4 4.4l6 3v7.2l-6 3-6-3z" fill="${TAN}"/><path d="M8.4 7.4l6 3 6-3M14.4 10.4v7.2"/><path d="M2.4 9h3.6M1.6 12.4h4.4M2.8 15.8h3.2" stroke="${B}" stroke-width="1.8"/>`,
  stairs: `<path d="M3 20.6v-4.4h4.4v-4.4h4.4V7.4h4.4V3h4.8v17.6z" fill="${TAN}"/><path d="M14.4 3.4l1.6 1.6" stroke="${O}" stroke-width="1.6"/>`,
  contract: `<path d="M5.4 2.8h9.4l4 4v13a1.6 1.6 0 0 1-1.6 1.6H5.4a1.6 1.6 0 0 1-1.6-1.6V4.4a1.6 1.6 0 0 1 1.6-1.6z" fill="${W}"/><path d="M14.8 2.8v4h4"/>
    <path d="M7 9.4h7.4M7 12.4h9" stroke-width="1.3"/><path d="M7 17.8c1.2-1.6 1.8-1.6 2.4 0s1.4 1.4 2.4-.4 1.8-.8 2.6.4" stroke="${B}" stroke-width="1.4"/>`,
  branch: `<path d="M2.6 21V10.4L7.8 7l5.2 3.4V21z" fill="${O}"/><path d="M11.4 21V6.2l5-3.2 5 3.2V21z" fill="${B}"/>
    <rect x="5.8" y="14.6" width="3.6" height="6.4" fill="${W}" stroke-width="1.2"/><rect x="14.6" y="9" width="3.6" height="3.2" fill="${LB}" stroke-width="1.1"/><rect x="14.6" y="14.6" width="3.6" height="3.2" fill="${LB}" stroke-width="1.1"/>`,
  taser: `<path d="M13.6 2.6 5.4 13.4h5.4l-1.6 8 8.4-11h-5.4z" fill="${LB}"/>`,
  receipt: `<path d="M5.4 2.8h13.2v18.4l-2.2-1.4-2.2 1.4-2.2-1.4-2.2 1.4-2.2-1.4-2.2 1.4z" fill="${W}"/><path d="M8.2 7.4h7.6M8.2 10.4h7.6M8.2 13.4h4.6" stroke-width="1.4"/>
    <path d="M13.8 16.2h2" stroke="${G}" stroke-width="2"/>`,
  tune_nitro: `<rect x="6.6" y="5.4" width="7.6" height="15" rx="2.6" fill="${B}"/><rect x="8.4" y="2.6" width="4" height="2.8" rx=".6" fill="${GR}"/>
    <path d="M8.6 10h3.6M8.6 13h3.6" stroke="${W}" stroke-width="1.4"/><path d="M15.6 9.4c2.6 1.4 3.6 3.4 3.6 5.6s-1 3.6-2.6 4.4c.6-1.6.2-3-1-4.2" fill="${O}" stroke-width="1.2"/>`,
  tune_speed: `<path d="M3 16a9 9 0 0 1 18 0z" fill="${W}"/><path d="M12 16l5-5.4" stroke="${R}" stroke-width="2.2"/><circle cx="12" cy="16" r="1.6" fill="${INK}" stroke="none"/>
    <path d="M5.6 12.4l1.2.8M12 7.2v1.4M18.4 12.4l-1.2.8" stroke-width="1.4"/>`,
  tune_accel: `<path d="M9 5.4 16.6 12 9 18.6z" fill="${G}"/><path d="M2.6 8.4h4M1.8 12h5M2.6 15.6h4" stroke="${O}" stroke-width="1.8"/><path d="M17.6 5.4v13.2" stroke-width="2"/>`,
  tune_brake: `<circle cx="12" cy="12" r="8.6" fill="${GR}"/><circle cx="12" cy="12" r="3" fill="${W}"/>
    <circle cx="12" cy="6.4" r=".9" fill="${INK}" stroke="none"/><circle cx="17.6" cy="12" r=".9" fill="${INK}" stroke="none"/><circle cx="12" cy="17.6" r=".9" fill="${INK}" stroke="none"/><circle cx="6.4" cy="12" r=".9" fill="${INK}" stroke="none"/>
    <path d="M15.4 3.8a9 9 0 0 1 4.8 4.8" stroke="${R}" stroke-width="3"/>`,
  tune_drift: `<path d="M4 19.4c3.6 0 5-2.4 6.6-6.2S14.8 5 19.6 5" stroke-width="2.2"/><path d="M16.6 2.8 19.8 5l-2.4 3" stroke-width="2"/>
    <circle cx="4.4" cy="15.6" r="1.6" fill="${GR}" stroke-width="1.1"/><circle cx="7.4" cy="20" r="1.3" fill="${GR}" stroke-width="1.1"/>`,
  passenger: `<circle cx="12" cy="6.4" r="3.4" fill="${SK}"/><path d="M5 20.6c0-4 3-6.8 7-6.8s7 2.8 7 6.8z" fill="${Y}"/><path d="M9.2 13.8 12 17l2.8-3.2" stroke-width="1.3"/>`,
};

// a few names point to the same drawing
const ALIAS = {
  gamingpc: 'computer', usedcar: 'cardealer', legal: 'lawyer', fitness: 'gym', alarm: 'siren', items: 'bag',
  lawyerItem: 'lawyerItem', phoneLoot: 'phone', register2: 'register', shop: 'vending', wardrobe: 'hanger', new: 'store',
  settings: 'gear', host: 'crown', you: 'user', day: 'sun', night: 'moon', stolen: 'loot', guarded: 'guard',
};

const svgCache = new Map();
function svgText(name) {
  const key = RAW[name] ? name : ALIAS[name] && RAW[ALIAS[name]] ? ALIAS[name] : null;
  if (!key) return null;
  let s = svgCache.get(key);
  if (!s) {
    s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">${RAW[key]}</svg>`;
    svgCache.set(key, s);
  }
  return s;
}

export function hasIcon(name) { return !!svgText(name); }

/** <span class="gi [cls]"> with the icon inside; unknown names give an empty span. */
export function icon(name, cls = '') {
  const el = document.createElement('span');
  el.className = cls ? `gi ${cls}` : 'gi';
  const s = svgText(name);
  if (s) el.innerHTML = s;
  el.setAttribute('aria-hidden', 'true');
  return el;
}

const imgCache = new Map();
/** An <img> of the icon for canvas drawing (draw it once img.complete is true). */
export function iconImage(name, size = 64) {
  const k = `${name}|${size}`;
  let img = imgCache.get(k);
  if (!img) {
    img = new Image(size, size);
    const s = svgText(name);
    if (s) img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(s.replace('<svg ', `<svg width="${size}" height="${size}" `))}`;
    imgCache.set(k, img);
  }
  return img;
}

/** Warms the image cache so canvases (maps, the lobby board) can draw icons right away. */
export function preloadIconImages(names) { for (const n of names) iconImage(n); }

export const ICON_NAMES = Object.keys(RAW);

/** Five star icons for a rating (null = no reviews yet). */
export function starIcons(r, cls = '') {
  const el = document.createElement('span');
  el.className = cls ? `gstars ${cls}` : 'gstars';
  const full = r == null ? 0 : Math.round(r);
  for (let i = 0; i < 5; i++) el.appendChild(icon(i < full ? 'star' : 'starOff'));
  return el;
}
