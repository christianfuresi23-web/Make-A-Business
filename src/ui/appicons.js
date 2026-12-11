// Phone app icons drawn like real smartphone apps: a rounded tile with a soft gradient and a clean white glyph.
const GLYPHS = {
  bank: '<path d="M3 9.2 12 4l9 5.2"/><path d="M5.2 9.6v7.6M9.7 9.6v7.6M14.3 9.6v7.6M18.8 9.6v7.6"/><path d="M3 20h18"/>',
  building: '<path d="M4 10.5V20h16v-9.5"/><path d="M3 10.5 5 4h14l2 6.5z"/><path d="M10 20v-5h4v5"/>',
  staff: '<circle cx="9" cy="8" r="3"/><path d="M3.5 19.5c.6-3.3 2.8-5 5.5-5s4.9 1.7 5.5 5"/><circle cx="16.5" cy="9" r="2.4"/><path d="M15.8 14.6c2.4.1 4.2 1.6 4.7 4.4"/>',
  reviews: '<path d="M12 3.8l2.5 5.1 5.6.8-4 3.9.9 5.6-5-2.6-5 2.6.9-5.6-4-3.9 5.6-.8z"/>',
  prices: '<path d="M3.5 12.2V4h8.2l8.8 8.8-8.2 8.2z"/><circle cx="8" cy="8.5" r="1.4"/>',
  map: '<path d="M3 6.3 8.7 4l6.6 2.3L21 4v13.7L15.3 20l-6.6-2.3L3 20z"/><path d="M8.7 4v13.7M15.3 6.3V20"/>',
  jobs: '<rect x="3" y="7.5" width="18" height="12.5" rx="2"/><path d="M8.5 7.5V5.6c0-.9.7-1.6 1.6-1.6h3.8c.9 0 1.6.7 1.6 1.6v1.9"/><path d="M3 12.5h18"/>',
  bag: '<path d="M6 9.5c0-2.8 2.7-5 6-5s6 2.2 6 5V20H6z"/><path d="M9.5 4.9V3.5h5v1.4"/><path d="M8.5 14h7v3.5h-7z"/>',
  city: '<path d="M3 20h18"/><path d="M5 20V9h5v11M10 20V4h6v16M16 20v-8h3.5v8"/><path d="M12 7.5h2M12 11h2M12 14.5h2"/>',
  garage: '<path d="M3.5 16.5v-3.3c0-.9.5-1.6 1.3-2l1.9-.8 2-3.1c.4-.6 1-.9 1.7-.9h3.9c.7 0 1.3.3 1.7.9l2 3.1 1.4.5c.9.3 1.4 1.1 1.4 2v3.6"/><path d="M3.5 16.5h17"/><circle cx="7.5" cy="17" r="1.9"/><circle cx="16.5" cy="17" r="1.9"/>',
  orders: '<path d="M12 3 20 7.4v9.2L12 21l-8-4.4V7.4z"/><path d="M4 7.4 12 12l8-4.6M12 12v9"/>',
  realestate: '<circle cx="8" cy="12" r="4"/><path d="M12 12h9M18 12v3M15.5 12v2.2"/>',
  dark: '<path d="M12 3.2c-.9 2.6-6.2 5-6.2 10.4a6.2 6.2 0 0 0 12.4 0C18.2 8.2 12.9 5.8 12 3.2z"/><path d="M12 8.2c-.6 1.8-3.1 3.3-3.1 5.9a3.1 3.1 0 0 0 6.2 0c0-2.6-2.5-4.1-3.1-5.9z"/><path d="M12 13v4"/>',
};

const TILES = {
  bank: ['#46b277', '#26804f'], building: ['#eaa458', '#c76f22'], staff: ['#5b97d6', '#2f62a8'],
  reviews: ['#f0c457', '#d7901e'], prices: ['#e2738b', '#b8435f'], map: ['#5bbca5', '#23806f'],
  jobs: ['#59606e', '#2b2f38'], bag: ['#c98b5a', '#8f5a32'], city: ['#8b80cf', '#5a4fa3'],
  garage: ['#e36a5f', '#b23a30'], orders: ['#51acd6', '#21709f'], realestate: ['#a58bd6', '#6c55ad'],
  dark: ['#3b3547', '#0c0a10'],
};

/** A phone app tile (size in px). */
export function appIcon(id, size = 58) {
  const el = document.createElement('span');
  el.className = 'appicon';
  const [a, b] = TILES[id] || ['#9aa3ad', '#5c6470'];
  el.style.width = el.style.height = `${size}px`;
  el.style.borderRadius = `${Math.round(size * 0.24)}px`;
  el.style.background = `linear-gradient(160deg, ${a}, ${b})`;
  el.innerHTML = `<svg viewBox="0 0 24 24" width="${Math.round(size * 0.56)}" height="${Math.round(size * 0.56)}" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${GLYPHS[id] || ''}</svg>`;
  el.setAttribute('aria-hidden', 'true');
  return el;
}
