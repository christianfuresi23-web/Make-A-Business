// The inside of the house you break into on a big job (a scene of its own, like the police station): a hall,
// living room, kitchen, bedroom and a study with the vault in the corner. Every house shares this floor plan;
// each one sits at its own spot far outside the city, so two players in two different houses never meet.
// Single source of truth for the colliders (host and client) and for the 3D view.

export const HOUSE = {
  minX: -7, maxX: 7, minZ: -11, maxZ: 0, wallH: 2.9, wall: 0.2,
  hallX: 1.6,                      // the hall runs from the front door to the back wall, between x = -1.6 and 1.6
  door: { a: -0.6, b: 0.6 },       // the front door, in the front wall (z = maxZ)
  vault: { x0: 4.3, x1: 7, z0: -11, z1: -8.4, a: 5.1, b: 6.3, wall: 0.4 }, // room, door gap [a, b] in its front wall
};

/** Where you stand right after the front door (looking into the house). */
export const HOUSE_SPAWN = [0, -1.2, Math.PI];
/** Spots that matter: the front door from inside, in front of the vault door (cracking), inside the vault (loot). */
export const HOUSE_SPOTS = { exit: [0, -0.7], vault: [5.7, -7.5], loot: [5.7, -9.5] };

export const HOUSE_ROOMS = [
  { id: 'hall', x0: -1.6, z0: -11, x1: 1.6, z1: 0, kind: 'wood' },
  { id: 'living', x0: -7, z0: -6, x1: -1.6, z1: 0, kind: 'wood' },
  { id: 'bedroom', x0: -7, z0: -11, x1: -1.6, z1: -6, kind: 'carpet' },
  { id: 'kitchen', x0: 1.6, z0: -5, x1: 7, z1: 0, kind: 'tiles' },
  { id: 'study', x0: 1.6, z0: -11, x1: 7, z1: -5, kind: 'wood' },
  { id: 'vault', x0: 4.3, z0: -11, x1: 7, z1: -8.4, kind: 'steel' },
];

/** Doorways. axis 'z': the wall runs along z at x = at. arch = open passage (no door leaf). */
export const HOUSE_DOORS = [
  { id: 'living', axis: 'z', at: -1.6, a: -4.4, b: -2.2, arch: true },
  { id: 'kitchen', axis: 'z', at: 1.6, a: -3.8, b: -1.8, arch: true },
  { id: 'bedroom', axis: 'z', at: -1.6, a: -8.8, b: -7.8 },
  { id: 'study', axis: 'z', at: 1.6, a: -7.4, b: -6.4 },
];

/** Windows (glass only, you can't climb out). axis 'x': in a wall along x at z = at; 'z': along z at x = at. */
export const HOUSE_WINDOWS = [
  { axis: 'x', at: 0, a: -6.6, b: -5.6, y0: 0.9, y1: 2.2 },
  { axis: 'x', at: 0, a: -3.2, b: -2.2, y0: 0.9, y1: 2.2 },
  { axis: 'z', at: -7, a: -5.1, b: -3.9, y0: 0.9, y1: 2.2 },
  { axis: 'z', at: -7, a: -7.6, b: -6.6, y0: 0.9, y1: 2.2 },
  { axis: 'z', at: 7, a: -3.6, b: -2.4, y0: 1.2, y1: 2.2 },
  { axis: 'x', at: 0, a: 4.2, b: 5.4, y0: 1.25, y1: 2.2 },
  { axis: 'z', at: 7, a: -7.4, b: -6.2, y0: 0.9, y1: 2.2 },
  { axis: 'x', at: -11, a: 2.2, b: 3.4, y0: 1.2, y1: 2.2 },
];

function wallAlongX(out, z, x0, x1, h, t, gaps = [], extra = {}) {
  let x = x0;
  for (const [a, b] of [...gaps].sort((p, q) => p[0] - q[0])) {
    if (a > x) out.push({ x0: x, z0: z - t, x1: a, z1: z + t, h, wall: true, ...extra });
    x = Math.max(x, b);
  }
  if (x < x1) out.push({ x0: x, z0: z - t, x1, z1: z + t, h, wall: true, ...extra });
}

function wallAlongZ(out, x, z0, z1, h, t, gaps = [], extra = {}) {
  let z = z0;
  for (const [a, b] of [...gaps].sort((p, q) => p[0] - q[0])) {
    if (a > z) out.push({ x0: x - t, z0: z, x1: x + t, z1: a, h, wall: true, ...extra });
    z = Math.max(z, b);
  }
  if (z < z1) out.push({ x0: x - t, z0: z, x1: x + t, z1, h, wall: true, ...extra });
}

const gapsAt = (at) => HOUSE_DOORS.filter((d) => d.at === at).map((d) => [d.a, d.b]);

/** Every wall as a box (the front door counts as wall: you leave with E). */
export function houseWalls() {
  const H = HOUSE, h = H.wallH, t = H.wall / 2, V = H.vault, vt = V.wall / 2, out = [];
  wallAlongX(out, H.maxZ, H.minX, H.maxX, h, t, [], { outer: true });
  wallAlongX(out, H.minZ, H.minX, H.maxX, h, t, [], { outer: true });
  wallAlongZ(out, H.minX, H.minZ, H.maxZ, h, t, [], { outer: true });
  wallAlongZ(out, H.maxX, H.minZ, H.maxZ, h, t, [], { outer: true });
  // the hall walls with the doorways, the walls between the rooms
  wallAlongZ(out, -H.hallX, H.minZ, H.maxZ, h, t, gapsAt(-H.hallX));
  wallAlongZ(out, H.hallX, H.minZ, H.maxZ, h, t, gapsAt(H.hallX));
  wallAlongX(out, -6, H.minX, -H.hallX, h, t);
  wallAlongX(out, -5, H.hallX, H.maxX, h, t);
  // the vault: thick concrete walls, a gap for its steel door
  wallAlongZ(out, V.x0, V.z0, V.z1 + vt, h, vt, [], { vault: true });
  wallAlongX(out, V.z1, V.x0, V.x1, h, vt, [[V.a, V.b]], { vault: true });
  return out;
}

/** The two room doors stand open against the wall inside their room. */
export function houseDoorLeaves() {
  return [
    { x0: -2.55, z0: -8.85, x1: -1.7, z1: -8.75, h: 2.1, leaf: true, hinge: [-1.7, -8.8], side: -1 },
    { x0: 1.7, z0: -7.45, x1: 2.55, z1: -7.35, h: 2.1, leaf: true, hinge: [1.7, -7.4], side: 1 },
  ];
}

/** The vault's steel door: closed it fills the gap; open it stands swung out into the study. */
export function vaultDoor(open) {
  const V = HOUSE.vault, vt = V.wall / 2;
  if (!open) return { x0: V.a, z0: V.z1 - vt, x1: V.b, z1: V.z1 + vt, h: 2.25, vaultDoor: true };
  return { x0: V.b, z0: V.z1 + vt, x1: V.b + 0.36, z1: V.z1 + vt + (V.b - V.a), h: 2.25, vaultDoor: true };
}

/** Furniture you bump into (low pieces can be climbed). kind tells the view what to draw. */
export function houseFurniture() {
  const out = [];
  const add = (kind, x0, z0, x1, z1, h, extra = {}) => out.push({ kind, x0, z0, x1, z1, h, ...extra });
  // living room
  add('sofa', -5.9, -5.85, -3.1, -5.0, 0.85, { face: 'z+' });
  add('coffeeTable', -5.0, -4.2, -4.0, -3.5, 0.42);
  add('tvStand', -5.3, -0.5, -3.7, -0.12, 0.5);
  add('armchair', -6.9, -3.4, -6.15, -2.6, 0.8, { face: 'x+' });
  add('bookshelf', -6.95, -1.9, -6.6, -0.3, 2.1, { face: 'x+' });
  add('plant', -2.3, -5.8, -1.85, -5.35, 1.2);
  // bedroom
  add('bed', -5.3, -10.95, -3.3, -8.7, 0.55);
  add('nightstand', -5.85, -10.95, -5.35, -10.5, 0.55);
  add('nightstand', -3.25, -10.95, -2.75, -10.5, 0.55);
  add('wardrobe', -6.95, -10.6, -6.35, -8.0, 2.2, { face: 'x+' });
  add('dresser', -6.6, -6.55, -5.0, -6.12, 0.85, { face: 'z-' });
  // kitchen
  add('counter', 6.35, -4.8, 6.95, -1.2, 0.92, { face: 'x-' });
  add('fridge', 6.2, -1.05, 6.95, -0.2, 1.95, { face: 'x-' });
  add('counter', 3.4, -0.6, 6.15, -0.05, 0.92, { face: 'z-', sink: true });
  add('table', 3.0, -3.6, 4.6, -2.6, 0.76);
  for (const [x, z, face] of [[3.4, -2.3, 'z-'], [4.2, -2.3, 'z-'], [3.4, -3.9, 'z+'], [4.2, -3.9, 'z+']]) {
    add('chair', x - 0.21, z - 0.21, x + 0.21, z + 0.21, 0.46, { face });
  }
  // study
  add('desk', 2.0, -10.9, 3.6, -10.15, 0.76);
  add('chair', 2.59, -9.95, 3.01, -9.53, 0.46, { face: 'z-', office: true });
  add('bookshelf', 1.75, -9.6, 2.1, -8.0, 2.1, { face: 'x+' });
  add('globe', 3.6, -6.0, 4.0, -5.6, 1.0);
  add('sideTable', 6.45, -5.9, 6.9, -5.45, 0.6);
  // hall
  add('console', 1.1, -1.7, 1.5, -0.6, 0.85, { face: 'x-' });
  add('coatRack', -1.5, -1.2, -1.15, -0.85, 1.8);
  add('plant', -0.35, -10.9, 0.35, -10.4, 1.4);
  // inside the vault: shelves along the back and the side wall
  add('vaultShelf', 4.7, -10.95, 6.95, -10.5, 1.9);
  add('vaultShelf', 6.5, -10.4, 6.95, -9.0, 1.9);
  return out;
}

/** Colliders for the player (furniture lower than 10 cm is just drawn). */
export function houseColliders(vaultOpen = false) {
  return [...houseWalls(), ...houseDoorLeaves(), vaultDoor(vaultOpen), ...houseFurniture().filter((f) => f.h > 0.1)];
}

/** Boxes the camera stays out of: the walls, the vault door and the ceiling. */
export function houseCameraBoxes(vaultOpen = false) {
  const H = HOUSE;
  const out = houseWalls().map((w) => ({ ...w }));
  out.push(vaultDoor(vaultOpen));
  out.push({ x0: H.minX - 0.5, z0: H.minZ - 0.5, x1: H.maxX + 0.5, z1: H.maxZ + 0.5, y0: H.wallH - 0.2, h: H.wallH + 4 });
  return out;
}

// every house gets its own patch of empty land, far outside the city (40 m apart, 16 to a row)
const ORIGIN = 3000, STEP = 40, ROW = 16;

/** World position of the house interior's local (0, 0) (the middle of the front wall). */
export function houseOrigin(id) {
  return [ORIGIN + (id % ROW) * STEP, ORIGIN + Math.floor(id / ROW) * STEP];
}

/** Which house interior a world position is in (null if it isn't near any). */
export function houseIdAt(x, z) {
  const i = Math.round((x - ORIGIN) / STEP), j = Math.round((z - ORIGIN + 5.5) / STEP);
  if (i < 0 || i >= ROW || j < 0) return null;
  return i + j * ROW;
}

export function insideHouse(lx, lz) {
  return lx > HOUSE.minX && lx < HOUSE.maxX && lz > HOUSE.minZ && lz < HOUSE.maxZ;
}

const near = (lx, lz, [x, z], r) => Math.hypot(lx - x, lz - z) <= r;
export const nearExit = (lx, lz, r = 1.6) => near(lx, lz, HOUSE_SPOTS.exit, r);
export const nearVault = (lx, lz, r = 1.8) => near(lx, lz, HOUSE_SPOTS.vault, r);
export const nearLoot = (lx, lz, r = 1.7) => near(lx, lz, HOUSE_SPOTS.loot, r);
