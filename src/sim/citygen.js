// Deterministic city layout shared by the host simulation and every client renderer.
// The same seed always produces the same roads, blocks, business plots, sidewalk graph and colliders.
import { Rng } from '../util.js';

export const CITY = { n: 9, block: 56, road: 12, sidewalk: 3, margin: 34 };
export const PITCH = CITY.block + CITY.road;
export const HALF = (CITY.n * PITCH + CITY.road) / 2; // 312
export const LOT = { w: 22, d: 18 };

// Business building in plot-local coordinates (+z = front, towards the road).
export const BIZ = {
  wallH: 4.2,
  x0: -7, x1: 7, z0: -8, z1: 3,
  doorHalf: 1.6,
  counter: { x0: -4, x1: 2.5, z0: -5.4, z1: -4.6, h: 1.1 },
  register: [-0.8, -5.0],
  owner: [0, -6.4],
  queue: [[0, -3.9], [0, -2.8], [0, -1.7], [0, -0.6], [0, 0.5], [0, 1.6], [1.4, 0.5], [1.4, -0.6]],
  doorIn: [0, 2.2],
  doorOut: [0, 4.2],
  lotFront: [0, 8.2],
  computer: [1.6, -5.0],
};

export function blockBounds(i, j) {
  const x0 = -HALF + CITY.road + i * PITCH;
  const z0 = -HALF + CITY.road + j * PITCH;
  return { x0, z0, x1: x0 + CITY.block, z1: z0 + CITY.block };
}

/** Road centre-line coordinates (10 lines on each axis). */
export function roadLines() {
  const out = [];
  for (let k = 0; k <= CITY.n; k++) out.push(-HALF + CITY.road / 2 + k * PITCH);
  return out;
}

export function plotToWorld(plot, lx, lz) {
  const c = Math.cos(plot.rot), s = Math.sin(plot.rot);
  return [plot.x + lx * c + lz * s, plot.z - lx * s + lz * c];
}

function rotatedAabb(plot, x0, z0, x1, z1, h) {
  const a = plotToWorld(plot, x0, z0), b = plotToWorld(plot, x1, z1);
  return { x0: Math.min(a[0], b[0]), z0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), z1: Math.max(a[1], b[1]), h };
}

/**
 * Second floor (plot-local): a room on top of the shop, reached by outside stairs on the left side
 * that climb from the front towards the back, then a landing and a door in the left wall.
 */
export const UPPER = {
  y: BIZ.wallH + 0.35, h: 3.4,
  stairX0: -8.6, stairX1: -7.25, stairFront: 2.6, stairBack: -5.9, steps: 15,
  landZ0: -8.3, door: [-7.75, -6.25],
};

/** Colliders of the second floor: steps and landing you can stand on, the floor slab, walls with a door. */
export function upperColliders(plot) {
  const U = UPPER, { x0, x1, z0, z1 } = BIZ;
  const out = [];
  const box = (ax, az, bx, bz, h, extra = {}) => Object.assign(rotatedAabb(plot, ax, az, bx, bz, h), extra);
  const stepD = (U.stairFront - U.stairBack) / U.steps;
  for (let i = 0; i < U.steps; i++) {
    const top = (U.y * (i + 1)) / U.steps;
    out.push(box(U.stairX0, U.stairFront - (i + 1) * stepD, U.stairX1, U.stairFront - i * stepD, top, { walk: true }));
  }
  out.push(box(U.stairX0, U.landZ0, x0 + 0.2, U.stairBack, U.y, { walk: true, y0: U.y - 0.3 }));
  // railings on the outer side of the stairs and around the landing
  out.push(box(U.stairX0 - 0.12, U.landZ0, U.stairX0, U.stairFront - stepD * 3, U.y + 1.1, { y0: 1.0 }));
  out.push(box(U.stairX0, U.landZ0 - 0.12, x0, U.landZ0, U.y + 1.1, { y0: U.y }));
  // the floor of the room upstairs (the roof of the shop)
  out.push(box(x0, z0, x1, z1, U.y, { y0: BIZ.wallH - 0.1, walk: true }));
  const t = 0.2, top = U.y + U.h, y0 = U.y;
  out.push(box(x0, z0 - t, x1, z0 + t, top, { y0 }));
  out.push(box(x1 - t, z0, x1 + t, z1 + t, top, { y0 }));
  out.push(box(x0, z1 - t, x1, z1 + t, top, { y0 }));
  out.push(box(x0 - t, z0, x0 + t, U.door[0], top, { y0 }));
  out.push(box(x0 - t, U.door[1], x0 + t, z1 + t, top, { y0 }));
  out.push(box(x0 - t, U.door[0], x0 + t, U.door[1], top, { y0: y0 + 2.4 }));
  // furniture upstairs: desk, sofa, shelf
  out.push(box(2.2, -7.4, 5.6, -6.2, y0 + 0.85, { y0 }));
  out.push(box(-5.6, 0.4, -2.2, 1.6, y0 + 0.7, { y0 }));
  out.push(box(6.2, -3.6, 6.8, 0.2, y0 + 2.2, { y0 }));
  return out;
}

/** Camera only: the ceiling of the room upstairs. */
export function upperCeiling(plot) {
  const U = UPPER;
  return Object.assign(rotatedAabb(plot, BIZ.x0, BIZ.z0, BIZ.x1, BIZ.z1, U.y + U.h + 4), { y0: U.y + U.h - 0.45 });
}

export function businessColliders(plot) {
  const { x0, x1, z0, z1, doorHalf, counter, wallH } = BIZ;
  const t = 0.2;
  return [
    rotatedAabb(plot, x0, z0 - t, x1, z0 + t, wallH),
    rotatedAabb(plot, x0 - t, z0, x0 + t, z1 + t, wallH),
    rotatedAabb(plot, x1 - t, z0, x1 + t, z1 + t, wallH),
    rotatedAabb(plot, x0, z1 - t, -doorHalf, z1 + t, wallH),
    rotatedAabb(plot, doorHalf, z1 - t, x1, z1 + t, wallH),
    rotatedAabb(plot, counter.x0, counter.z0, counter.x1, counter.z1, counter.h),
  ];
}

/** Which side of a building faces the closest street ('n' | 's' | 'w' | 'e'): its front door goes there. */
export function buildingFace(blk, bd) {
  const dists = [['n', bd.z0 - blk.z0], ['s', blk.z1 - bd.z1], ['w', bd.x0 - blk.x0], ['e', blk.x1 - bd.x1]];
  let best = dists[0];
  for (const d of dists) if (d[1] < best[1]) best = d;
  return best[0];
}

const FACE_NORMAL = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] };

/**
 * Every house (residential building with a roof) with its front door: the door on the facade (x, z), the point
 * in front of it on the path (fx, fz), the outward normal (nx, nz) and the way you face when you walk out (ry).
 */
export function cityHouses(blocks) {
  const out = [];
  for (const blk of blocks) {
    if (blk.kind !== 'residential') continue;
    for (const bd of blk.buildings) {
      if (!bd.roof) continue;
      const face = buildingFace(blk, bd);
      const [nx, nz] = FACE_NORMAL[face];
      const cx = (bd.x0 + bd.x1) / 2, cz = (bd.z0 + bd.z1) / 2;
      const x = nx ? (nx > 0 ? bd.x1 : bd.x0) : cx;
      const z = nz ? (nz > 0 ? bd.z1 : bd.z0) : cz;
      out.push({ id: out.length + 1, x, z, fx: x + nx * 1.0, fz: z + nz * 1.0, nx, nz, ry: Math.atan2(nx, nz), face, h: bd.h });
    }
  }
  return out;
}

// facade colours of real streets: render in creams, ochres and greys, some brick, stone and concrete downtown
const KIND_PALETTE = {
  downtown: ['#b9b3a8', '#a3a6a7', '#c9c1b2', '#8f9294', '#d3cbbd', '#a89e8f'],
  residential: ['#e6d6b6', '#d8b48c', '#c98f66', '#ece3d2', '#9a5843', '#d9c28f', '#8b4c39'],
  commercial: ['#ddd0b8', '#a8674c', '#e5dac6', '#b9ab95', '#cdbf9c', '#a7aa98'],
  industrial: ['#8e9396', '#a19c91', '#7f8781', '#b0aca3'],
};

export function generateCity(seed = 1234) {
  const rng = new Rng(seed);
  const n = CITY.n, c = (n - 1) / 2;
  const blocks = [];
  const colliders = [];
  const plots = [];

  // ---- block kinds
  const kinds = {};
  const key = (i, j) => `${i},${j}`;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const d = Math.max(Math.abs(i - c), Math.abs(j - c));
    let k = 'residential';
    if (d === 0) k = 'plaza';
    else if (d === 1) k = 'downtown';
    else if (d === 4 && (i === 0 || i === n - 1) && (j === 0 || j === n - 1)) k = 'industrial';
    kinds[key(i, j)] = k;
  }
  kinds[key(c - 2, c)] = 'police';
  for (const [i, j] of [[1, 1], [7, 7], [1, 6], [6, 1], [c, c + 3]]) kinds[key(i, j)] = 'park';
  for (const [i, j] of [[0, 4], [8, 4], [4, 0]]) kinds[key(i, j)] = 'industrial';
  // ring 2 around the centre holds the business plots
  const ring2 = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    if (Math.max(Math.abs(i - c), Math.abs(j - c)) === 2 && kinds[key(i, j)] === 'residential') ring2.push([i, j]);
  }
  rng.shuffle(ring2);
  const commercial = ring2.slice(0, 12);
  for (const [i, j] of commercial) kinds[key(i, j)] = 'commercial';
  // a few more shops in ring 3 for a busier town
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    if (Math.max(Math.abs(i - c), Math.abs(j - c)) === 3 && kinds[key(i, j)] === 'residential' && rng.chance(0.3)) kinds[key(i, j)] = 'shops';
  }

  const addBox = (blk, x0, z0, x1, z1, h, color, extra = {}) => {
    const b = { x0, z0, x1, z1, h, color, ...extra };
    blk.buildings.push(b);
    colliders.push({ x0, z0, x1, z1, h });
    return b;
  };

  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const bb = blockBounds(i, j);
    const kind = kinds[key(i, j)];
    const blk = { i, j, ...bb, kind, buildings: [], trees: [], props: [] };
    const sw = CITY.sidewalk;
    const ix0 = bb.x0 + sw, iz0 = bb.z0 + sw, ix1 = bb.x1 - sw, iz1 = bb.z1 - sw; // inner area
    const mx = (bb.x0 + bb.x1) / 2, mz = (bb.z0 + bb.z1) / 2;

    if (kind === 'downtown') {
      const pal = KIND_PALETTE.downtown;
      const gap = 3;
      const hw = (ix1 - ix0 - gap) / 2;
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
        if (rng.chance(0.15)) { blk.trees.push([ix0 + a * (hw + gap) + hw / 2, iz0 + b * (hw + gap) + hw / 2]); continue; }
        const x0 = ix0 + a * (hw + gap), z0 = iz0 + b * (hw + gap);
        const shrink = rng.float(0, 3);
        addBox(blk, x0 + shrink, z0 + shrink, x0 + hw - shrink, z0 + hw - shrink, rng.float(22, 58), rng.pick(pal), { tower: true });
      }
    } else if (kind === 'residential') {
      const pal = KIND_PALETTE.residential;
      const cols = 3, rows = 3, cw = (ix1 - ix0) / cols, rh = (iz1 - iz0) / rows;
      for (let a = 0; a < cols; a++) for (let b = 0; b < rows; b++) {
        if (a === 1 && b === 1) { blk.trees.push([ix0 + cw * 1.5, iz0 + rh * 1.5]); continue; }
        const x0 = ix0 + a * cw + 2.5, z0 = iz0 + b * rh + 2.5;
        if (rng.chance(0.2)) { blk.trees.push([x0 + cw / 2 - 2.5, z0 + rh / 2 - 2.5]); continue; }
        addBox(blk, x0, z0, x0 + cw - 5, z0 + rh - 5, rng.float(4.5, 7.5), rng.pick(pal), { roof: rng.pick(['#9c4a32', '#87452f', '#4b5056', '#6e4a3a']) });
      }
    } else if (kind === 'shops' || kind === 'commercial') {
      const pal = KIND_PALETTE.commercial;
      let plotEdge = null;
      if (kind === 'commercial') {
        // the plot faces the road that is closer to the city centre
        const di = c - i, dj = c - j;
        if (Math.abs(di) >= Math.abs(dj)) plotEdge = di > 0 ? 'e' : 'w';
        else plotEdge = dj > 0 ? 's' : 'n';
        const lotDepth = LOT.d;
        let px, pz, rot;
        if (plotEdge === 's') { px = mx; pz = bb.z1 - sw - lotDepth / 2; rot = 0; }
        if (plotEdge === 'n') { px = mx; pz = bb.z0 + sw + lotDepth / 2; rot = Math.PI; }
        if (plotEdge === 'e') { px = bb.x1 - sw - lotDepth / 2; pz = mz; rot = Math.PI / 2; }
        if (plotEdge === 'w') { px = bb.x0 + sw + lotDepth / 2; pz = mz; rot = -Math.PI / 2; }
        const plot = { index: plots.length, i, j, x: px, z: pz, rot, edge: plotEdge };
        plots.push(plot);
        for (const col of businessColliders(plot)) colliders.push(col);
      }
      // filler shops on the edges without the plot
      for (const edge of ['n', 's', 'e', 'w']) {
        if (edge === plotEdge) continue;
        const depth = 12, len = 16;
        for (const side of [0, 1]) {
          if (rng.chance(0.25)) continue;
          let x0, z0, x1, z1;
          if (edge === 'n' || edge === 's') {
            x0 = side === 0 ? ix0 : ix1 - len; x1 = x0 + len;
            z0 = edge === 'n' ? iz0 : iz1 - depth; z1 = z0 + depth;
          } else {
            z0 = side === 0 ? iz0 : iz1 - len; z1 = z0 + len;
            x0 = edge === 'w' ? ix0 : ix1 - depth; x1 = x0 + depth;
          }
          if (plotEdge) {
            // keep away from the plot lot
            const p = plots[plots.length - 1];
            const lot = rotatedAabb(p, -LOT.w / 2 - 1, -LOT.d / 2 - 1, LOT.w / 2 + 1, LOT.d / 2 + 1, 0);
            if (x0 < lot.x1 && x1 > lot.x0 && z0 < lot.z1 && z1 > lot.z0) continue;
          }
          const h = rng.float(5, 10), color = rng.pick(pal), awning = rng.pick(['#7c2f2c', '#2f5a4c', '#a8733a', '#2f4a63', '#4f5254']);
          // a side-street shop would sit inside the corner shop already there (walls in the same plane flicker)
          if (blk.buildings.some((o) => x0 < o.x1 && x1 > o.x0 && z0 < o.z1 && z1 > o.z0)) continue;
          addBox(blk, x0, z0, x1, z1, h, color, { shop: true, awning });
        }
      }
      for (let k = 0; k < 3; k++) blk.trees.push([rng.float(ix0 + 18, ix1 - 18), rng.float(iz0 + 18, iz1 - 18)]);
    } else if (kind === 'industrial') {
      const pal = KIND_PALETTE.industrial;
      addBox(blk, ix0 + 2, iz0 + 2, ix0 + 26, iz1 - 2, rng.float(8, 11), rng.pick(pal), { warehouse: true });
      addBox(blk, ix0 + 30, iz0 + 4, ix1 - 2, iz0 + 24, rng.float(6, 9), rng.pick(pal), { warehouse: true });
      blk.props.push({ type: 'crates', x: ix1 - 10, z: iz1 - 10 });
    } else if (kind === 'police') {
      // station faces east (towards downtown)
      const b = addBox(blk, ix0 + 14, iz0 + 10, ix1 - 4, iz1 - 10, 11, '#d2c6ad', { police: true });
      blk.station = { x: b.x1 + 0.5, z: mz, door: [bb.x1 - 1.5, mz] };
      blk.props.push({ type: 'policecars', x: ix0 + 6, z: mz });
    } else if (kind === 'park') {
      blk.props.push({ type: 'pond', x: mx, z: mz, r: 9 });
      colliders.push({ x0: mx - 7.5, z0: mz - 7.5, x1: mx + 7.5, z1: mz + 7.5, h: 0.6 });
      for (let k = 0; k < 22; k++) {
        const tx = rng.float(ix0 + 2, ix1 - 2), tz = rng.float(iz0 + 2, iz1 - 2);
        if (Math.hypot(tx - mx, tz - mz) < 13) continue;
        blk.trees.push([tx, tz]);
      }
      blk.props.push({ type: 'benches', x: mx, z: mz });
    } else if (kind === 'plaza') {
      blk.props.push({ type: 'fountain', x: mx, z: mz });
      colliders.push({ x0: mx - 4, z0: mz - 4, x1: mx + 4, z1: mz + 4, h: 1.2 });
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) blk.trees.push([mx + a * 18, mz + b * 18]);
    }
    for (const [tx, tz] of blk.trees) colliders.push({ x0: tx - 0.45, z0: tz - 0.45, x1: tx + 0.45, z1: tz + 0.45, h: 3 });
    blocks.push(blk);
  }

  // world boundary
  const W = HALF + CITY.margin - 4;
  colliders.push({ x0: -W - 2, z0: -W - 2, x1: W + 2, z1: -W, h: 3 });
  colliders.push({ x0: -W - 2, z0: W, x1: W + 2, z1: W + 2, h: 3 });
  colliders.push({ x0: -W - 2, z0: -W, x1: -W, z1: W, h: 3 });
  colliders.push({ x0: W, z0: -W, x1: W + 2, z1: W, h: 3 });

  // ---- sidewalk graph
  const nodes = []; // [x, z]
  const adj = [];
  const nodeAt = new Map();
  const addNode = (x, z) => {
    const k = `${Math.round(x * 10)},${Math.round(z * 10)}`;
    if (nodeAt.has(k)) return nodeAt.get(k);
    nodes.push([x, z]); adj.push([]);
    nodeAt.set(k, nodes.length - 1);
    return nodes.length - 1;
  };
  const link = (a, b) => { if (a !== b && !adj[a].includes(b)) { adj[a].push(b); adj[b].push(a); } };
  const inset = CITY.sidewalk / 2;
  const segs = 4;
  const corner = {}; // key i,j,sx,sz -> node
  const edgeMid = {}; // key i,j,edge -> node
  for (const blk of blocks) {
    const xs = [blk.x0 + inset, blk.x1 - inset], zs = [blk.z0 + inset, blk.z1 - inset];
    const ring = [];
    const pts = [[xs[0], zs[0]], [xs[1], zs[0]], [xs[1], zs[1]], [xs[0], zs[1]]];
    const edgeNames = ['n', 'e', 's', 'w'];
    for (let e = 0; e < 4; e++) {
      const [ax, az] = pts[e], [bx, bz] = pts[(e + 1) % 4];
      for (let s = 0; s < segs; s++) {
        const id = addNode(ax + ((bx - ax) * s) / segs, az + ((bz - az) * s) / segs);
        ring.push(id);
        if (s === segs / 2) edgeMid[`${blk.i},${blk.j},${edgeNames[e]}`] = id;
      }
    }
    for (let k = 0; k < ring.length; k++) link(ring[k], ring[(k + 1) % ring.length]);
    corner[`${blk.i},${blk.j},0,0`] = ring[0];
    corner[`${blk.i},${blk.j},1,0`] = ring[segs];
    corner[`${blk.i},${blk.j},1,1`] = ring[segs * 2];
    corner[`${blk.i},${blk.j},0,1`] = ring[segs * 3];
  }
  // crosswalks
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    if (i < n - 1) for (const sz of [0, 1]) link(corner[`${i},${j},1,${sz}`], corner[`${i + 1},${j},0,${sz}`]);
    if (j < n - 1) for (const sx of [0, 1]) link(corner[`${i},${j},${sx},1`], corner[`${i},${j + 1},${sx},0`]);
  }
  for (const p of plots) p.node = edgeMid[`${p.i},${p.j},${p.edge}`];

  // police station node and hacking drop-off points
  const pblk = blocks.find((b) => b.kind === 'police');
  const station = { ...pblk.station, node: edgeMid[`${pblk.i},${pblk.j},e`] };
  const dropCandidates = blocks.filter((b) => ['industrial', 'park', 'residential'].includes(b.kind));
  rng.shuffle(dropCandidates);
  const drops = [];
  for (const b of dropCandidates) {
    if (drops.length >= 10) break;
    const node = corner[`${b.i},${b.j},${rng.int(0, 1)},${rng.int(0, 1)}`];
    const [x, z] = nodes[node];
    if (drops.some((d) => Math.hypot(d.x - x, d.z - z) < 120)) continue;
    drops.push({ id: drops.length + 1, x, z, node });
  }

  // the tuning garage: always open, on the north side of the first industrial block
  const gblk = blocks.find((b) => b.kind === 'industrial') || blocks[0];
  const gnode = edgeMid[`${gblk.i},${gblk.j},n`];
  const garage = { x: nodes[gnode][0], z: nodes[gnode][1], node: gnode, block: { x0: gblk.x0, z0: gblk.z0, x1: gblk.x1, z1: gblk.z1 } };
  const houses = cityHouses(blocks);
  for (const hs of houses) hs.node = nearestNodeIn(nodes, hs.fx, hs.fz);
  const city = { seed, blocks, plots, colliders, nodes, adj, station, drops, garage, houses, half: HALF };
  buildGrids(city);
  return city;
}

function nearestNodeIn(nodes, x, z) {
  let best = 0, bd = Infinity;
  for (let i = 0; i < nodes.length; i++) {
    const d = (nodes[i][0] - x) ** 2 + (nodes[i][1] - z) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

// ---------- spatial queries
const CELL = 16;
function buildGrids(city) {
  const size = Math.ceil(((HALF + CITY.margin) * 2) / CELL) + 2;
  city.gridSize = size;
  city.colGrid = Array.from({ length: size * size }, () => []);
  city.nodeGrid = Array.from({ length: size * size }, () => []);
  city.colliders.forEach((c, idx) => addToGrid(city, city.colGrid, c, idx));
  city.nodes.forEach(([x, z], idx) => {
    const ci = cellIndex(city, x, z);
    if (ci >= 0) city.nodeGrid[ci].push(idx);
  });
}
function cellCoord(v) { return Math.floor((v + HALF + CITY.margin + CELL) / CELL); }
function cellIndex(city, x, z) {
  const cx = cellCoord(x), cz = cellCoord(z);
  if (cx < 0 || cz < 0 || cx >= city.gridSize || cz >= city.gridSize) return -1;
  return cz * city.gridSize + cx;
}
export function addToGrid(city, grid, c, idx) {
  const cx0 = Math.max(0, cellCoord(c.x0)), cx1 = Math.min(city.gridSize - 1, cellCoord(c.x1));
  const cz0 = Math.max(0, cellCoord(c.z0)), cz1 = Math.min(city.gridSize - 1, cellCoord(c.z1));
  for (let x = cx0; x <= cx1; x++) for (let z = cz0; z <= cz1; z++) grid[z * city.gridSize + x].push(idx);
}

/** Colliders (indices) whose grid cells overlap the circle. */
export function collidersNear(city, x, z, r, list = city.colliders, grid = city.colGrid) {
  const out = new Set();
  const cx0 = cellCoord(x - r), cx1 = cellCoord(x + r), cz0 = cellCoord(z - r), cz1 = cellCoord(z + r);
  for (let cx = cx0; cx <= cx1; cx++) for (let cz = cz0; cz <= cz1; cz++) {
    if (cx < 0 || cz < 0 || cx >= city.gridSize || cz >= city.gridSize) continue;
    for (const i of grid[cz * city.gridSize + cx]) out.add(i);
  }
  return [...out].map((i) => list[i]);
}

export function nearestNode(city, x, z) {
  let best = -1, bd = Infinity;
  for (let r = 1; r <= 6 && best < 0; r++) {
    const cx0 = cellCoord(x) - r, cx1 = cellCoord(x) + r, cz0 = cellCoord(z) - r, cz1 = cellCoord(z) + r;
    for (let cx = cx0; cx <= cx1; cx++) for (let cz = cz0; cz <= cz1; cz++) {
      if (cx < 0 || cz < 0 || cx >= city.gridSize || cz >= city.gridSize) continue;
      for (const i of city.nodeGrid[cz * city.gridSize + cx]) {
        const [nx, nz] = city.nodes[i];
        const d = (nx - x) ** 2 + (nz - z) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
    }
  }
  return best;
}

/** A* on the sidewalk graph. Returns a list of [x, z] points (including start and goal nodes). */
export function findPath(city, from, to) {
  if (from === to) return [city.nodes[from]];
  const N = city.nodes.length;
  const g = new Float64Array(N).fill(Infinity);
  const prev = new Int32Array(N).fill(-1);
  const closed = new Uint8Array(N);
  const [tx, tz] = city.nodes[to];
  const h = (i) => Math.hypot(city.nodes[i][0] - tx, city.nodes[i][1] - tz);
  const open = [[h(from), from]];
  g[from] = 0;
  while (open.length) {
    // small binary-heap-free selection; graph is ~1300 nodes so this stays cheap
    let bi = 0;
    for (let k = 1; k < open.length; k++) if (open[k][0] < open[bi][0]) bi = k;
    const [, cur] = open[bi];
    open[bi] = open[open.length - 1]; open.pop();
    if (closed[cur]) continue;
    if (cur === to) break;
    closed[cur] = 1;
    const [cx, cz] = city.nodes[cur];
    for (const nb of city.adj[cur]) {
      if (closed[nb]) continue;
      const ng = g[cur] + Math.hypot(city.nodes[nb][0] - cx, city.nodes[nb][1] - cz);
      if (ng < g[nb]) { g[nb] = ng; prev[nb] = cur; open.push([ng + h(nb), nb]); }
    }
  }
  if (prev[to] === -1) return null;
  const path = [];
  for (let v = to; v !== -1; v = prev[v]) path.push(city.nodes[v]);
  return path.reverse();
}

/** True if the straight segment crosses a tall collider (used for police line of sight). */
export function segmentBlocked(city, ax, az, bx, bz, minH = 2) {
  const len = Math.hypot(bx - ax, bz - az);
  const steps = Math.ceil(len / 4);
  const seen = new Set();
  for (let s = 0; s <= steps; s++) {
    const x = ax + ((bx - ax) * s) / steps, z = az + ((bz - az) * s) / steps;
    const ci = cellIndex(city, x, z);
    if (ci < 0) continue;
    for (const i of city.colGrid[ci]) {
      if (seen.has(i)) continue;
      seen.add(i);
      const c = city.colliders[i];
      if (c.h < minH) continue;
      if (segAabb(ax, az, bx, bz, c)) return true;
    }
  }
  return false;
}
function segAabb(ax, az, bx, bz, c) {
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dz = bz - az;
  for (const [p, d, lo, hi] of [[ax, dx, c.x0, c.x1], [az, dz, c.z0, c.z1]]) {
    if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return false; continue; }
    let ta = (lo - p) / d, tb = (hi - p) / d;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    if (t0 > t1) return false;
  }
  return true;
}

/** Pushes a circle out of the colliders. Returns the corrected [x, z]. */
export function resolveCircle(cols, x, z, r) {
  for (let iter = 0; iter < 3; iter++) {
    let moved = false;
    for (const c of cols) {
      const cx = Math.max(c.x0, Math.min(x, c.x1));
      const cz = Math.max(c.z0, Math.min(z, c.z1));
      const dx = x - cx, dz = z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        x = cx + (dx / d) * r; z = cz + (dz / d) * r;
      } else {
        // centre inside the box: push out along the smallest axis
        const pl = x - c.x0, pr = c.x1 - x, pt = z - c.z0, pb = c.z1 - z;
        const m = Math.min(pl, pr, pt, pb);
        if (m === pl) x = c.x0 - r; else if (m === pr) x = c.x1 + r; else if (m === pt) z = c.z0 - r; else z = c.z1 + r;
      }
      moved = true;
    }
    if (!moved) break;
  }
  return [x, z];
}

/** Ground height: blocks (sidewalks, lots) are slightly raised above the road. */
export function groundY(x, z) {
  const ox = x + HALF - CITY.road, oz = z + HALF - CITY.road;
  if (ox < 0 || oz < 0) return 0;
  const i = Math.floor(ox / PITCH), j = Math.floor(oz / PITCH);
  if (i >= CITY.n || j >= CITY.n) return 0;
  const lx = ox - i * PITCH, lz = oz - j * PITCH;
  return lx <= CITY.block && lz <= CITY.block ? 0.12 : 0;
}

/** Inside the business building of a plot? (plot-local test) */
export function insideBusiness(plot, x, z, pad = 0) {
  const dx = x - plot.x, dz = z - plot.z;
  const c = Math.cos(plot.rot), s = Math.sin(plot.rot);
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  return lx > BIZ.x0 - pad && lx < BIZ.x1 + pad && lz > BIZ.z0 - pad && lz < BIZ.z1 + pad;
}

export function worldToPlot(plot, x, z) {
  const dx = x - plot.x, dz = z - plot.z;
  const c = Math.cos(plot.rot), s = Math.sin(plot.rot);
  return [dx * c - dz * s, dx * s + dz * c];
}
