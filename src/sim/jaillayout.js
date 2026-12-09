// The cells inside the police station (a scene of its own: you are taken inside when arrested).
export const JAIL = { cells: 4, cellW: 4.2, cellD: 4.6, wallH: 3.6, corridor: 3.4 };

/** Centre of cell k (cells side by side along x, bars on the +z side). */
export function cellCenter(k) {
  const x = (k - (JAIL.cells - 1) / 2) * JAIL.cellW;
  return [x, -JAIL.cellD / 2];
}

/** Walls of every cell (bars included): you cannot leave, but you can see the others. */
export function jailColliders() {
  const out = [];
  const W = (JAIL.cells * JAIL.cellW) / 2, D = JAIL.cellD, h = JAIL.wallH, t = 0.2;
  out.push({ x0: -W - t, z0: -D - t, x1: W + t, z1: -D, h });                 // back wall
  out.push({ x0: -W - t, z0: -D, x1: -W, z1: JAIL.corridor, h });            // ends
  out.push({ x0: W, z0: -D, x1: W + t, z1: JAIL.corridor, h });
  out.push({ x0: -W - t, z0: JAIL.corridor, x1: W + t, z1: JAIL.corridor + t, h });
  for (let k = 0; k <= JAIL.cells; k++) {
    const x = -W + k * JAIL.cellW;
    out.push({ x0: x - 0.1, z0: -D, x1: x + 0.1, z1: 0, h });                 // walls between cells
  }
  out.push({ x0: -W, z0: -0.08, x1: W, z1: 0.08, h });                        // the bars
  return out;
}
