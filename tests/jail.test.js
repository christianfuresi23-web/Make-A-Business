import { describe, it, expect } from 'vitest';
import { JAIL, ROOMS, cellCenter, jailColliders, jailSeats, jailCameraBoxes, nearGate, insideJail } from '../src/sim/jaillayout.js';

// Flood fill over a 20 cm grid with the player's radius: what can you reach on foot from a cell?
// (Boxes up to the step height can be walked over; seats and beds don't block.)
const R = 0.38, STEP = 0.45, GRID = 0.2;
const blocking = jailColliders().filter((c) => c.h > STEP && c.y0 == null);
const free = (x, z) => !blocking.some((c) => x > c.x0 - R && x < c.x1 + R && z > c.z0 - R && z < c.z1 + R);

function reachable(fromX, fromZ) {
  const nx = Math.round((JAIL.maxX - JAIL.minX) / GRID), nz = Math.round((JAIL.maxZ - JAIL.minZ) / GRID);
  const seen = new Uint8Array(nx * nz);
  const idx = (x, z) => Math.round((z - JAIL.minZ) / GRID) * nx + Math.round((x - JAIL.minX) / GRID);
  const stack = [[Math.round((fromX - JAIL.minX) / GRID), Math.round((fromZ - JAIL.minZ) / GRID)]];
  seen[stack[0][1] * nx + stack[0][0]] = 1;
  while (stack.length) {
    const [i, j] = stack.pop();
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a >= nx || b >= nz || seen[b * nx + a]) continue;
      if (!free(JAIL.minX + a * GRID, JAIL.minZ + b * GRID)) continue;
      seen[b * nx + a] = 1;
      stack.push([a, b]);
    }
  }
  return (x, z) => seen[idx(x, z)] === 1;
}

describe('police station', () => {
  it('every cell centre is free floor', () => {
    for (let k = 0; k < JAIL.cells; k++) expect(free(...cellCenter(k)), `cell ${k}`).toBe(true);
  });

  it('from any cell you can walk to every room inside', () => {
    for (let k = 0; k < JAIL.cells; k++) {
      const can = reachable(...cellCenter(k));
      for (const r of ROOMS.filter((rr) => rr.id !== 'exit')) {
        // some free spot of the room must be reachable
        let ok = false;
        for (let x = r.x0 + 0.6; x < r.x1 - 0.6 && !ok; x += 0.4) for (let z = r.z0 + 0.6; z < r.z1 - 0.6 && !ok; z += 0.4) ok = free(x, z) && can(x, z);
        expect(ok, `cell ${k} -> ${r.id}`).toBe(true);
      }
    }
  });

  it('nobody reaches the exit: the gate is locked', () => {
    const can = reachable(...cellCenter(0));
    const exit = ROOMS.find((r) => r.id === 'exit');
    for (let x = exit.x0 + 0.5; x < exit.x1 - 0.5; x += 0.4) for (let z = exit.z0 + 0.5; z < exit.z1 - 0.5; z += 0.4) expect(can(x, z)).toBe(false);
    expect(insideJail(10, 13)).toBe(false);
    expect(insideJail(...cellCenter(2))).toBe(true);
  });

  it('the bars and walls are too tall to stand on or jump over', () => {
    for (const c of jailColliders().filter((cc) => cc.wall || cc.bars)) {
      if (c.door) continue; // the open cell doors are swung panels, not part of the boundary
      expect(c.h).toBeGreaterThanOrEqual(3.2);
    }
  });

  it('every seat is reachable and not inside furniture', () => {
    const can = reachable(...cellCenter(0));
    for (const s of jailSeats()) {
      // you sit down from the free floor next to the seat
      let ok = false;
      for (let a = 0; a < Math.PI * 2 && !ok; a += Math.PI / 8) for (const d of [0.5, 0.7, 0.9, 1.1]) {
        const x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d;
        if (free(x, z) && can(x, z)) { ok = true; break; }
      }
      expect(ok, `seat at ${s.x},${s.z}`).toBe(true);
    }
  });

  it('the camera has a ceiling everywhere and the gate warning only fires near the gate', () => {
    const cam = jailCameraBoxes();
    for (const r of ROOMS) expect(cam.some((b) => b.y0 != null && b.x0 <= r.x0 && b.x1 >= r.x1 && b.z0 <= r.z0 && b.z1 >= r.z1)).toBe(true);
    expect(nearGate(10, JAIL.gateZ - 1)).toBe(true);
    expect(nearGate(10, -5)).toBe(false);
  });
});
