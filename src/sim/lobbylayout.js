// Layout of the lobby garage (shared by the host simulation and the client renderer).
export const LOBBY = {
  w: 36, d: 26,
  spawn: [[-6, 5], [-3, 5], [0, 5], [3, 5], [6, 5], [-6, 8], [-3, 8], [0, 8], [3, 8], [6, 8]],
  van: { x: 10.5, z: -2, ry: 0 },
  vanDoor: [7.6, -2.2],
  wardrobe: { x: -16.2, z: -5, ry: Math.PI / 2 },
  mirror: { x: -16.6, z: -1.2 },
  shop: { x: -16.2, z: 5, ry: Math.PI / 2 },
  board: { x: -2, z: -12.6, ry: 0 },
};

export function lobbyColliders() {
  const h = 6, t = 0.5, W = LOBBY.w / 2, D = LOBBY.d / 2;
  return [
    { x0: -W - t, z0: -D - t, x1: W + t, z1: -D, h },
    { x0: -W - t, z0: D, x1: W + t, z1: D + t, h },
    { x0: -W - t, z0: -D, x1: -W, z1: D, h },
    { x0: W, z0: -D, x1: W + t, z1: D, h },
    // van body
    { x0: LOBBY.van.x - 1.6, z0: LOBBY.van.z - 3.6, x1: LOBBY.van.x + 1.6, z1: LOBBY.van.z + 3.6, h: 3 },
    // wardrobe and vending machine
    { x0: -W, z0: LOBBY.wardrobe.z - 1.6, x1: -W + 1.4, z1: LOBBY.wardrobe.z + 1.6, h: 3 },
    { x0: -W, z0: LOBBY.shop.z - 1.2, x1: -W + 1.4, z1: LOBBY.shop.z + 1.2, h: 3 },
    // crates
    { x0: 12, z0: 8, x1: 17, z1: 12, h: 2 },
    { x0: -17.5, z0: 9.5, x1: -13.5, z1: 12.5, h: 1.5 },
  ];
}
