// The police station you are taken to when arrested (a scene of its own). The cell doors stay open: you can walk
// around the cell block, the canteen, the gym, the showers and the yard, but the gate before the exit is locked.
// This file is the single source of truth for the floor plan: the colliders and the 3D view are both built from it.

export const JAIL = {
  cells: 6, cellW: 4.2, cellD: 4.4, wallH: 3.6, yardH: 6.5, wall: 0.25,
  minX: -17, maxX: 17, minZ: -18, maxZ: 16,
  barsZ: -13.6,     // front of the cells
  corridorZ: -10,   // south side of the corridor in front of the cells
  midZ: 1,          // canteen / gym on the north side, yard / exit hall on the south side
  gymX: -7,         // gym (west) | canteen (east)
  yardX: 3,         // yard (west) | exit hall (east)
  gateZ: 10.5,      // the locked gate across the exit hall
};

const cellX0 = (k) => JAIL.minX + k * JAIL.cellW;

/** Centre of cell k (cells side by side along the north wall, bars on the +z side). */
export function cellCenter(k) {
  return [cellX0(k) + JAIL.cellW / 2, (JAIL.minZ + JAIL.barsZ) / 2];
}

/** The open door of cell k: [x0, x1] of the gap in the bars. */
export function cellDoor(k) {
  const x = cellX0(k);
  return [x + 2.55, x + 3.65];
}

/** Rooms: floor and ceiling of each area. kind picks the floor finish in the view. */
export const ROOMS = [
  { id: 'cells', x0: JAIL.minX, z0: JAIL.minZ, x1: cellX0(JAIL.cells), z1: JAIL.barsZ, kind: 'cell' },
  { id: 'showers', x0: cellX0(JAIL.cells), z0: JAIL.minZ, x1: JAIL.maxX, z1: JAIL.barsZ, kind: 'tiles' },
  { id: 'corridor', x0: JAIL.minX, z0: JAIL.barsZ, x1: JAIL.maxX, z1: JAIL.corridorZ, kind: 'concrete' },
  { id: 'gym', x0: JAIL.minX, z0: JAIL.corridorZ, x1: JAIL.gymX, z1: JAIL.midZ, kind: 'rubber' },
  { id: 'canteen', x0: JAIL.gymX, z0: JAIL.corridorZ, x1: JAIL.maxX, z1: JAIL.midZ, kind: 'concrete' },
  { id: 'yard', x0: JAIL.minX, z0: JAIL.midZ, x1: JAIL.yardX, z1: JAIL.maxZ, kind: 'asphalt', open: true },
  { id: 'hall', x0: JAIL.yardX, z0: JAIL.midZ, x1: JAIL.maxX, z1: JAIL.gateZ, kind: 'lino' },
  { id: 'exit', x0: JAIL.yardX, z0: JAIL.gateZ, x1: JAIL.maxX, z1: JAIL.maxZ, kind: 'lino' },
];

/** Doorways (gaps in the walls). axis 'x': the wall runs along x at z = at; axis 'z': along z at x = at. */
export const DOORS = [
  { id: 'showers', axis: 'x', at: JAIL.barsZ, a: 11.4, b: 12.8, sign: 'showers' },
  { id: 'gym', axis: 'x', at: JAIL.corridorZ, a: -12.7, b: -11.1, sign: 'gym' },
  { id: 'canteen', axis: 'x', at: JAIL.corridorZ, a: 1.2, b: 3.6, sign: 'canteen' },
  { id: 'gymCanteen', axis: 'z', at: JAIL.gymX, a: -5.4, b: -3.8 },
  { id: 'gymYard', axis: 'x', at: JAIL.midZ, a: -12.7, b: -11.1 },
  { id: 'yard', axis: 'x', at: JAIL.midZ, a: -3.2, b: -1.0, sign: 'yard' },
  { id: 'hall', axis: 'x', at: JAIL.midZ, a: 8.8, b: 11.2, sign: 'exitWay' },
];

/** The locked gate and the exit door behind it (seen, never opened). */
export const GATE = { a: 9, b: 11, z: JAIL.gateZ };
export const EXIT_DOOR = { a: 9, b: 11, z: JAIL.maxZ };

function wallAlongX(out, z, x0, x1, h, gaps = []) {
  const t = JAIL.wall / 2;
  let x = x0;
  for (const [a, b] of [...gaps].sort((p, q) => p[0] - q[0])) {
    if (a > x) out.push({ x0: x, z0: z - t, x1: a, z1: z + t, h, wall: true });
    x = Math.max(x, b);
  }
  if (x < x1) out.push({ x0: x, z0: z - t, x1, z1: z + t, h, wall: true });
}

function wallAlongZ(out, x, z0, z1, h, gaps = []) {
  const t = JAIL.wall / 2;
  let z = z0;
  for (const [a, b] of [...gaps].sort((p, q) => p[0] - q[0])) {
    if (a > z) out.push({ x0: x - t, z0: z, x1: x + t, z1: a, h, wall: true });
    z = Math.max(z, b);
  }
  if (z < z1) out.push({ x0: x - t, z0: z, x1: x + t, z1, h, wall: true });
}

const gapsOn = (axis, at) => DOORS.filter((d) => d.axis === axis && d.at === at).map((d) => [d.a, d.b]);

/** Every wall (as boxes). Bars count as walls (you see through them, you don't walk through them). */
export function jailWalls() {
  const J = JAIL, H = J.wallH, YH = J.yardH, out = [];
  const cellsEnd = cellX0(J.cells);
  // outer shell (the yard walls are taller)
  wallAlongX(out, J.minZ, J.minX, J.maxX, H);
  wallAlongZ(out, J.minX, J.minZ, J.midZ, H);
  wallAlongZ(out, J.minX, J.midZ, J.maxZ, YH);
  wallAlongZ(out, J.maxX, J.minZ, J.maxZ, H);
  wallAlongX(out, J.maxZ, J.minX, J.yardX, YH);
  wallAlongX(out, J.maxZ, J.yardX, J.maxX, H); // the exit door is a closed door in this wall
  // cells: dividing walls, bars with an open door each
  for (let k = 1; k <= J.cells; k++) wallAlongZ(out, cellX0(k), J.minZ, J.barsZ, H);
  const bars = [];
  for (let k = 0; k < J.cells; k++) bars.push(cellDoor(k));
  for (const b of rangesBetween(J.minX, cellsEnd, bars)) out.push({ x0: b[0], z0: J.barsZ - 0.08, x1: b[1], z1: J.barsZ + 0.08, h: H, bars: true });
  // the open cell doors, swung out into the corridor (hinged on the east side of the gap)
  for (let k = 0; k < J.cells; k++) {
    const [, b] = cellDoor(k);
    out.push({ x0: b - 0.05, z0: J.barsZ + 0.08, x1: b + 0.05, z1: J.barsZ + 1.15, h: 2.4, bars: true, door: true });
  }
  // showers front wall, corridor wall, gym | canteen, middle wall, yard | hall
  wallAlongX(out, J.barsZ, cellsEnd, J.maxX, H, gapsOn('x', J.barsZ));
  wallAlongX(out, J.corridorZ, J.minX, J.maxX, H, gapsOn('x', J.corridorZ));
  wallAlongZ(out, J.gymX, J.corridorZ, J.midZ, H, gapsOn('z', J.gymX));
  wallAlongX(out, J.midZ, J.minX, J.yardX, YH, gapsOn('x', J.midZ).filter(([a]) => a < J.yardX));
  wallAlongX(out, J.midZ, J.yardX, J.maxX, H, gapsOn('x', J.midZ).filter(([a]) => a >= J.yardX));
  wallAlongZ(out, J.yardX, J.midZ, J.maxZ, YH);
  // the locked gate: bars across the hall, the gate itself is closed too
  out.push({ x0: J.yardX, z0: J.gateZ - 0.08, x1: J.maxX, z1: J.gateZ + 0.08, h: H, bars: true, gate: true });
  return out;
}

function rangesBetween(x0, x1, gaps) {
  const out = [];
  let x = x0;
  for (const [a, b] of [...gaps].sort((p, q) => p[0] - q[0])) { if (a > x) out.push([x, a]); x = Math.max(x, b); }
  if (x < x1) out.push([x, x1]);
  return out;
}

/**
 * Furniture you bump into (low pieces can be climbed: benches, beds, tables).
 * kind tells the view what to draw; seats are added separately (SEATS).
 */
export function jailFurniture() {
  const J = JAIL, out = [];
  const add = (kind, x0, z0, x1, z1, h, extra = {}) => out.push({ kind, x0, z0, x1, z1, h, ...extra });
  // cells: bunk on the west wall, toilet and sink in the back corner
  for (let k = 0; k < J.cells; k++) {
    const x = cellX0(k);
    add('bunk', x + 0.2, J.minZ + 0.15, x + 1.15, J.minZ + 2.25, 0.55);
    add('toilet', x + 3.4, J.minZ + 0.15, x + 3.95, J.minZ + 0.8, 0.45);
    add('sink', x + 2.4, J.minZ + 0.15, x + 3.0, J.minZ + 0.6, 0.9, { y0: 0.65 });
  }
  // showers: low dividers between the stalls, a bench
  for (const x of [11.2, 13.6]) add('divider', x - 0.05, J.minZ + 0.15, x + 0.05, J.minZ + 1.7, 2.0);
  add('bench', 9.0, J.barsZ - 0.75, 11.0, J.barsZ - 0.35, 0.45);
  // canteen: four long tables with benches, the serving counter, vending machines
  for (const [cx, cz] of [[-2.5, -6.8], [4.5, -6.8], [-2.5, -2.6], [4.5, -2.6]]) {
    add('table', cx - 1.4, cz - 0.45, cx + 1.4, cz + 0.45, 0.76);
    add('bench', cx - 1.4, cz - 1.0, cx + 1.4, cz - 0.62, 0.45);
    add('bench', cx - 1.4, cz + 0.62, cx + 1.4, cz + 1.0, 0.45);
  }
  add('counter', 13.6, J.corridorZ + 0.2, 14.5, -2.4, 1.0);
  add('counter', 13.6, -2.4, J.maxX - 0.2, -1.6, 1.0);
  add('vending', 5.4, J.midZ - 0.95, 6.35, J.midZ - 0.15, 1.9, { color: '#b5202e' });
  add('vending', 6.7, J.midZ - 0.95, 7.65, J.midZ - 0.15, 1.9, { color: '#1f4e9c' });
  // gym: weight bench, squat rack, punching bag, treadmill
  add('weightBench', -15.6, -8.6, -15.0, -6.9, 0.48);
  add('rack', -16.8, -5.4, -15.6, -3.2, 2.2);
  add('bag', -10.4, -8.4, -9.8, -7.8, 2.4);
  add('treadmill', -16.6, -1.8, -15.2, 0.6, 0.35);
  add('mat', -13.2, -6.2, -9.2, -3.0, 0.04);
  // yard: basketball hoop, picnic table, benches along the wall
  add('hoop', -16.75, 8.2, -16.35, 8.8, 3.6);
  add('table', -6.4, 12.4, -4.2, 13.3, 0.76, { picnic: true });
  add('bench', -6.4, 11.8, -4.2, 12.1, 0.45);
  add('bench', -6.4, 13.6, -4.2, 13.9, 0.45);
  add('bench', -1.2, J.maxZ - 0.75, 2.4, J.maxZ - 0.35, 0.45);
  // exit hall: the guard's desk, a row of chairs, lockers
  add('desk', 13.4, 3.2, 14.3, 8.4, 1.05);
  add('lockers', J.yardX + 0.15, 2.2, J.yardX + 0.75, 6.4, 2.0);
  add('chairs', 6.0, J.gateZ - 1.05, 8.2, J.gateZ - 0.55, 0.46);
  // behind the gate: metal detector frame, bench
  add('detector', 9.1, 13.0, 9.3, 13.6, 2.2);
  add('detector', 10.7, 13.0, 10.9, 13.6, 2.2);
  add('bench', 4.0, J.maxZ - 0.75, 6.4, J.maxZ - 0.35, 0.45);
  return out;
}

/** Places to sit down (E): position of the body and which way it faces. */
export function jailSeats() {
  const J = JAIL, out = [];
  for (let k = 0; k < J.cells; k++) out.push({ x: cellX0(k) + 1.0, z: J.minZ + 1.3, ry: Math.PI / 2, y: 0.55 });
  for (const [cx, cz] of [[-2.5, -6.8], [4.5, -6.8], [-2.5, -2.6], [4.5, -2.6]]) {
    for (const dx of [-0.8, 0.8]) {
      out.push({ x: cx + dx, z: cz - 0.81, ry: 0, y: 0.45 });
      out.push({ x: cx + dx, z: cz + 0.81, ry: Math.PI, y: 0.45 });
    }
  }
  out.push({ x: -5.3, z: 11.95, ry: 0, y: 0.45 }, { x: -5.3, z: 13.75, ry: Math.PI, y: 0.45 });
  for (const x of [-0.4, 1.6]) out.push({ x, z: J.maxZ - 0.55, ry: Math.PI, y: 0.45 });
  for (const x of [6.5, 7.6]) out.push({ x, z: J.gateZ - 0.8, ry: Math.PI, y: 0.46 });
  out.push({ x: 10.0, z: J.barsZ - 0.55, ry: Math.PI, y: 0.45 });
  return out;
}

/** Colliders for the player: walls, bars, furniture. */
export function jailColliders() {
  return [...jailWalls(), ...jailFurniture().filter((f) => f.h > 0.1)];
}

/** Boxes the camera must stay out of: the walls plus a ceiling over every covered room. */
export function jailCameraBoxes() {
  const J = JAIL;
  const out = jailWalls().map((w) => ({ ...w }));
  for (const r of ROOMS) {
    const y0 = (r.open ? J.yardH : J.wallH) - 0.25;
    out.push({ x0: r.x0 - 0.5, z0: r.z0 - 0.5, x1: r.x1 + 0.5, z1: r.z1 + 0.5, y0, h: y0 + 4 });
  }
  return out;
}

/** True when (x, z) is next to the locked gate (on the inside). */
export function nearGate(x, z, r = 2.2) {
  return z < JAIL.gateZ && z > JAIL.gateZ - r && x > JAIL.yardX && x < JAIL.maxX;
}

/** Inside the station's walls (used to put back anybody who glitched out). */
export function insideJail(x, z) {
  return x > JAIL.minX && x < JAIL.maxX && z > JAIL.minZ && z < JAIL.gateZ;
}
