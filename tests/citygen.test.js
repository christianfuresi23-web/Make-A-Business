import { describe, it, expect } from 'vitest';
import { generateCity, findPath, nearestNode, plotToWorld, BIZ, resolveCircle, collidersNear, insideBusiness, worldToPlot } from '../src/sim/citygen.js';

const city = generateCity(42);

describe('city generation', () => {
  it('is deterministic', () => {
    const again = generateCity(42);
    expect(again.plots.map((p) => [p.x, p.z])).toEqual(city.plots.map((p) => [p.x, p.z]));
    expect(again.colliders.length).toBe(city.colliders.length);
  });
  it('has 12 business plots, a police station and drop-off points', () => {
    expect(city.plots.length).toBe(12);
    expect(city.station.node).toBeGreaterThanOrEqual(0);
    expect(city.drops.length).toBeGreaterThanOrEqual(6);
  });
  it('every plot is reachable on foot from the police station', () => {
    for (const p of city.plots) {
      const path = findPath(city, city.station.node, p.node);
      expect(path, `plot ${p.index}`).not.toBe(null);
    }
  });
  it('sidewalk nodes are not inside tall colliders', () => {
    let bad = 0;
    city.nodes.forEach(([x, z]) => {
      for (const c of collidersNear(city, x, z, 1)) {
        if (c.h > 1.5 && x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1) bad++;
      }
    });
    expect(bad).toBe(0);
  });
  it('the customer walkway into each business is free', () => {
    for (const p of city.plots) {
      for (const pt of [BIZ.lotFront, BIZ.doorOut, BIZ.doorIn, ...BIZ.queue]) {
        const [x, z] = plotToWorld(p, pt[0], pt[1]);
        const [rx, rz] = resolveCircle(collidersNear(city, x, z, 2), x, z, 0.3);
        expect(Math.hypot(rx - x, rz - z), `plot ${p.index} point ${pt}`).toBeLessThan(0.01);
      }
    }
  });
  it('plot-local transforms round-trip', () => {
    const p = city.plots[3];
    const [x, z] = plotToWorld(p, 2, -3);
    const [lx, lz] = worldToPlot(p, x, z);
    expect(lx).toBeCloseTo(2);
    expect(lz).toBeCloseTo(-3);
    expect(insideBusiness(p, ...plotToWorld(p, 0, -2))).toBe(true);
    expect(insideBusiness(p, ...plotToWorld(p, 0, 8))).toBe(false);
  });
  it('nearestNode finds something close', () => {
    const [x, z] = city.nodes[100];
    expect(nearestNode(city, x + 0.5, z + 0.5)).toBe(100);
  });
});
