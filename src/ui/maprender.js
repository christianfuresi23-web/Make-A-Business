// 2D city map used by the HUD minimap and the phone's Map app.
import { HALF, CITY, plotToWorld, BIZ } from '../sim/citygen.js';
import { BUSINESS_TYPES } from '../config.js';
import { jobMarkers } from '../game/jobsclient.js';
import { iconImage } from './icons.js';

const PX = 2; // pixels per metre on the base map
const EXT = HALF + 24;
const KIND = { residential: '#a9bd85', downtown: '#bdb7ae', commercial: '#c8c1b5', shops: '#c8c1b5', industrial: '#a29f97', police: '#a9b7c6', park: '#89ab62', plaza: '#d9cdb3' };
const COUNTRY = '#8ea56b', LINE = '#1c2126';

export class MapRenderer {
  constructor(city) {
    this.city = city;
    this.base = document.createElement('canvas');
    this.base.width = this.base.height = Math.ceil(EXT * 2 * PX);
    const g = this.base.getContext('2d');
    const w = (v) => (v + EXT) * PX;
    g.fillStyle = COUNTRY; g.fillRect(0, 0, this.base.width, this.base.height);
    g.fillStyle = '#454a51'; g.fillRect(w(-HALF), w(-HALF), HALF * 2 * PX, HALF * 2 * PX);
    for (const b of city.blocks) {
      g.fillStyle = '#cfc9bf';
      g.fillRect(w(b.x0), w(b.z0), (b.x1 - b.x0) * PX, (b.z1 - b.z0) * PX);
      g.fillStyle = KIND[b.kind] || KIND.residential;
      const s = CITY.sidewalk;
      g.fillRect(w(b.x0 + s), w(b.z0 + s), (b.x1 - b.x0 - 2 * s) * PX, (b.z1 - b.z0 - 2 * s) * PX);
      for (const bd of b.buildings) {
        g.fillStyle = bd.police ? '#3e5878' : bd.tower ? '#7a828d' : bd.roof || '#a5a58d';
        g.fillRect(w(bd.x0), w(bd.z0), (bd.x1 - bd.x0) * PX, (bd.z1 - bd.z0) * PX);
      }
      for (const pr of b.props) {
        if (pr.type === 'pond') { g.fillStyle = '#6fa8c4'; g.beginPath(); g.arc(w(pr.x), w(pr.z), pr.r * PX, 0, Math.PI * 2); g.fill(); }
        if (pr.type === 'fountain') { g.fillStyle = '#6fa8c4'; g.beginPath(); g.arc(w(pr.x), w(pr.z), 4 * PX, 0, Math.PI * 2); g.fill(); }
      }
    }
    // plots
    for (const p of city.plots) {
      g.save();
      g.translate(w(p.x), w(p.z));
      g.rotate(-p.rot);
      g.fillStyle = '#ebe3d4';
      g.fillRect((BIZ.x0) * PX, (BIZ.z0) * PX, (BIZ.x1 - BIZ.x0) * PX, (BIZ.z1 - BIZ.z0) * PX);
      g.restore();
    }
  }

  toMap(x, z, cx, cz, scale, size) { return [(x - cx) * scale + size / 2, (z - cz) * scale + size / 2]; }

  /**
   * Draws a view of the map. opts: { cx, cz, scale (px per metre), rot (radians, rotate view), size,
   * markers: [{x, z, kind, color, label, icon}], me: {x, z, ry} }
   */
  draw(ctx, { cx, cz, scale, rot = 0, size, markers = [], me = null, circle = false }) {
    ctx.save();
    ctx.clearRect(0, 0, size, size);
    if (circle) { ctx.beginPath(); ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2); ctx.clip(); }
    ctx.fillStyle = COUNTRY; ctx.fillRect(0, 0, size, size);
    ctx.translate(size / 2, size / 2);
    ctx.rotate(rot);
    const k = scale / PX;
    ctx.drawImage(this.base, (-(cx + EXT) * PX) * k, (-(cz + EXT) * PX) * k, this.base.width * k, this.base.height * k);
    for (const m of markers) {
      const x = (m.x - cx) * scale, y = (m.z - cz) * scale;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-rot);
      if (m.icon) {
        const r = m.r || 11;
        ctx.fillStyle = m.color || '#fff';
        ctx.strokeStyle = LINE; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        const img = iconImage(m.icon, 64);
        if (img.complete && img.naturalWidth) { const s = r * 1.45; ctx.drawImage(img, -s / 2, -s / 2, s, s); }
      } else {
        ctx.fillStyle = m.color || '#fff';
        ctx.strokeStyle = LINE; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(0, 0, m.r || 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        if (m.ring) { ctx.strokeStyle = m.ring; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 0, (m.r || 5) + 4, 0, Math.PI * 2); ctx.stroke(); }
      }
      if (m.label) {
        ctx.font = '600 12px Barlow, "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3; ctx.strokeStyle = LINE; ctx.fillStyle = '#fff';
        ctx.strokeText(m.label, 0, -(m.r || 11) - 6);
        ctx.fillText(m.label, 0, -(m.r || 11) - 6);
      }
      ctx.restore();
    }
    if (me) {
      ctx.save();
      ctx.translate((me.x - cx) * scale, (me.z - cz) * scale);
      ctx.rotate(-me.ry + Math.PI);
      ctx.fillStyle = '#2f7ed8'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(8, 9); ctx.lineTo(0, 4); ctx.lineTo(-8, 9); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }
}

/**
 * Builds the marker list for the current game state.
 * policeNear: officers closer than this are shown (all of them with the radar buff).
 */
export function buildMarkers(client, { policeNear = 0, players = true, labels = false } = {}) {
  const out = [];
  const city = client.city;
  if (!city || !client.state) return out;
  const myBiz = client.myBiz();
  for (const b of client.state.biz) {
    const plot = city.plots[b.plot];
    const [x, z] = plotToWorld(plot, ...BIZ.lotFront);
    const mine = myBiz && b.id === myBiz.id;
    const rival = myBiz && !mine && b.type === myBiz.type;
    out.push({ x, z, icon: BUSINESS_TYPES[b.type].icon, color: mine ? '#e0a32b' : rival ? '#c03a30' : '#f4f4f0', r: mine ? 14 : 11, label: labels ? b.ownerName : null, top: mine });
  }
  if (city.garage) out.push({ x: city.garage.x, z: city.garage.z, icon: 'wrench', color: '#d9822b', r: 11 });
  const st = city.station;
  out.push({ x: st.door[0], z: st.door[1], icon: 'police', color: '#9cc3ec', r: 12 });
  const c = client.mine?.contract;
  if (c) {
    const d = city.drops.find((x) => x.id === c.drop);
    if (d) out.push({ x: d.x, z: d.z, icon: 'package', color: '#5cc287', r: 13 });
  }
  const radar = client.mine && (client.mine.buffs?.radar || 0) >= client.state.day;
  const pos = client.ctrl?.pos;
  if ((policeNear || radar) && pos) {
    const wanted = (client.mine?.wanted || 0) > 0;
    for (const cop of client.cops.values()) {
      if (!radar && Math.hypot(cop.x - pos.x, cop.z - pos.z) > policeNear) continue;
      out.push({ x: cop.x, z: cop.z, color: '#2c64a3', r: 5, ring: wanted ? '#c03a30' : null });
    }
  }
  if (players) {
    for (const [id, p] of client.players) {
      if (!p.inCity || id === client.myId || !p.present) continue;
      out.push({ x: p.x, z: p.z, color: p.wanted ? '#c03a30' : '#d9822b', r: 5 });
    }
  }
  out.push(...jobMarkers(client));
  // own business on top
  out.sort((a, b) => (a.top ? 1 : 0) - (b.top ? 1 : 0));
  return out;
}

/** Icons used on the maps, loaded early so they show on the first frame. */
export const MAP_ICONS = [...Object.values(BUSINESS_TYPES).map((x) => x.icon), 'police', 'package', 'courier', 'passenger', 'taxi', 'wrench', 'dealer'];
