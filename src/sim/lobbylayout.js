// Layout of the lobby garage (shared by the host simulation and the client renderer).
export const LOBBY = {
  w: 36, d: 26, h: 8,
  spawn: [[-6, 5], [-3, 5], [0, 5], [3, 5], [-6, 8], [-3, 8], [0, 8], [3, 8], [-4.5, 6.5], [1.5, 6.5]],
  // the van is parked with its open sliding door facing the room; players walk in
  van: { x: 11.5, z: -1.5, ry: 0, s: 1.25 },
  wardrobe: { x: -16.6, z: -5, ry: Math.PI / 2 },
  mirror: { x: -17.4, z: -0.9 },
  shop: { x: -16.7, z: 5.2, ry: Math.PI / 2 },
  board: { x: -2, z: -12.7, ry: 0 },
};

/** Rack with the foam bats (stun your friends in the lobby). */
export const BAT_RACK = { x: 6.9, z: -12.1 };

/**
 * The van in its own space (unscaled, +z = front, the sliding door is on the right = -x side).
 * The renderer builds the van from these numbers and the colliders below match them.
 */
export const VAN = {
  halfW: 1.1, rear: -2.8, front: 2.8, nose: 3.5,
  floorY: 0.53, roofY: 2.58,
  cargo: { x0: -0.98, x1: 0.98, z0: -2.68, z1: 1.28 },
  door: { z0: -0.3, z1: 1.2 },
  // benches: left side (+x) the whole length, right side only behind the door
  seats: [
    [0.62, -2.3, -Math.PI / 2], [0.62, -1.6, -Math.PI / 2], [0.62, -0.9, -Math.PI / 2], [0.62, -0.2, -Math.PI / 2], [0.62, 0.5, -Math.PI / 2],
    [-0.62, -2.3, Math.PI / 2], [-0.62, -1.6, Math.PI / 2], [-0.62, -0.9, Math.PI / 2],
    [0, -2.3, 0],
  ],
  benchY: 0.98, // seat top
};

/** Van-local (unscaled) point -> lobby world [x, y, z]. */
export function vanToWorld(lx, ly, lz) {
  const v = LOBBY.van, c = Math.cos(v.ry), s = Math.sin(v.ry);
  const x = lx * v.s, z = lz * v.s;
  return [v.x + x * c + z * s, ly * v.s, v.z - x * s + z * c];
}

/** Is a lobby position inside the van's cargo area (standing on its floor)? */
export function insideVan(x, y, z, margin = 0) {
  const v = LOBBY.van, c = Math.cos(-v.ry), s = Math.sin(-v.ry);
  const dx = x - v.x, dz = z - v.z;
  const lx = (dx * c + dz * s) / v.s, lz = (-dx * s + dz * c) / v.s;
  const k = VAN.cargo;
  return y > VAN.floorY * v.s * 0.5 && lx > k.x0 - margin && lx < k.x1 + margin && lz > k.z0 - margin && lz < k.z1 + margin;
}

/** Seat i in the van: [x, y, z, ry] in the lobby. */
export function vanSeat(i) {
  const [lx, lz, r] = VAN.seats[i % VAN.seats.length];
  const [x, y, z] = vanToWorld(lx, VAN.benchY - 0.4, lz);
  return [x, y, z, LOBBY.van.ry + r];
}

function vanColliders() {
  const v = LOBBY.van, S = v.s;
  // axis-aligned boxes are enough: the van is parked straight (ry = 0)
  const box = (x0, z0, x1, z1, h, y0) => {
    const a = vanToWorld(x0, 0, z0), b = vanToWorld(x1, 0, z1);
    const out = { x0: Math.min(a[0], b[0]), z0: Math.min(a[2], b[2]), x1: Math.max(a[0], b[0]), z1: Math.max(a[2], b[2]), h: h * S };
    if (y0 != null) out.y0 = y0 * S;
    return out;
  };
  const top = VAN.roofY + 0.05, W = VAN.halfW;
  return [
    // floor you can step onto (there is a step by the door)
    box(-W, VAN.rear, W, VAN.cargo.z1, VAN.floorY),
    box(-W - 0.42, VAN.door.z0, -W, VAN.door.z1, VAN.floorY / 2),
    // walls (a bit thicker than they look, so nobody slips through)
    box(VAN.cargo.x1, VAN.rear - 0.2, W + 0.2, VAN.front, top),
    box(-W - 0.2, VAN.rear - 0.2, VAN.cargo.x0, VAN.door.z0, top),
    box(-W - 0.2, VAN.door.z1, VAN.cargo.x0, VAN.front, top),
    box(-W - 0.2, VAN.rear - 0.2, W + 0.2, VAN.cargo.z0, top),
    // cabin behind the partition and the bonnet
    box(-W, VAN.cargo.z1, W, VAN.front, top),
    box(-W, VAN.front, W, VAN.nose, 1.5),
  ];
}

export function lobbyColliders() {
  const h = 8, t = 0.5, W = LOBBY.w / 2, D = LOBBY.d / 2;
  return [
    { x0: -W - t, z0: -D - t, x1: W + t, z1: -D, h },
    { x0: -W - t, z0: D, x1: W + t, z1: D + t, h },
    { x0: -W - t, z0: -D, x1: -W, z1: D, h },
    { x0: W, z0: -D, x1: W + t, z1: D, h },
    ...vanColliders(),
    // lockers + wardrobe, vending machine
    { x0: -W, z0: LOBBY.wardrobe.z - 2.2, x1: -W + 1.5, z1: LOBBY.wardrobe.z + 2.2, h: 3 },
    { x0: -W, z0: LOBBY.shop.z - 1.1, x1: -W + 1.5, z1: LOBBY.shop.z + 1.1, h: 3 },
    // lounge: sofas and coffee table
    { x0: -14.2, z0: -11.6, x1: -7.8, z1: -10.0, h: 1.0 },
    { x0: -15.6, z0: -10.0, x1: -14.0, z1: -5.8, h: 1.0 },
    { x0: -12.0, z0: -8.4, x1: -9.6, z1: -7.0, h: 0.55 },
    // workbench and tool wall, tyres and crates, oil drums
    { x0: W - 1.3, z0: -11.5, x1: W, z1: -5.5, h: 1.1 },
    { x0: 12.3, z0: 8.2, x1: 17.2, z1: 12.4, h: 2 },
    { x0: -17.6, z0: 9.4, x1: -13.4, z1: 12.6, h: 1.4 },
    // arcade cabinet and the bat rack
    { x0: 4.2, z0: -12.6, x1: 5.6, z1: -11.4, h: 2.2 },
    { x0: BAT_RACK.x - 0.6, z0: BAT_RACK.z - 0.45, x1: BAT_RACK.x + 0.6, z1: BAT_RACK.z + 0.35, h: 1.3 },
  ];
}

/** Camera-only boxes: the van roof seen from inside. */
export function lobbyCameraBoxes() {
  const S = LOBBY.van.s;
  const a = vanToWorld(-VAN.halfW, 0, VAN.rear), b = vanToWorld(VAN.halfW, 0, VAN.front);
  return [{ x0: Math.min(a[0], b[0]), z0: Math.min(a[2], b[2]), x1: Math.max(a[0], b[0]), z1: Math.max(a[2], b[2]), y0: (VAN.roofY - 0.08) * S, h: VAN.roofY * S + 1 }];
}
