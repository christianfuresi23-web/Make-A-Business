import { describe, it, expect } from 'vitest';
import { GameServer, TICK } from '../src/sim/server.js';
import { NET_VERSION, VAN_COUNTDOWN, RIDE_SECONDS, HEIST, DARK_WEB, MOVE } from '../src/config.js';
import { generateCity, plotToWorld, BIZ } from '../src/sim/citygen.js';
import {
  HOUSE, HOUSE_ROOMS, HOUSE_SPAWN, HOUSE_SPOTS, houseColliders, houseCameraBoxes, houseOrigin, houseIdAt, insideHouse,
} from '../src/sim/houselayout.js';

function setup() {
  const srv = new GameServer({ seed: 11, dayLength: 400 });
  const inbox = [];
  srv.connect('c0', (m) => inbox.push(m), { host: true });
  srv.receive('c0', { t: 'hello', v: NET_VERSION, profile: { id: 'prof-0', name: 'P0' } });
  const run = (sec) => { for (let i = 0; i < Math.round(sec / TICK); i++) srv.tick(TICK); };
  const act = (k, data = {}) => srv.receive('c0', { t: 'a', k, ...data });
  const p = [...srv.players.values()].find((x) => x.profileId === 'prof-0');
  act('van', { in: true });
  run(VAN_COUNTDOWN + RIDE_SECONDS + 0.3);
  expect(srv.phase).toBe('day');
  srv.police = []; // the tests that need officers add them
  p.dealerAlertT = 0; // if the dice made us a dealer, its own stars at the start of the day don't belong here
  return { srv, inbox, run, act, p };
}

/** Accepts today's big job and stands in front of the house door. */
function atTheDoor(env, { money = 100000 } = {}) {
  const { srv, act, p } = env;
  p.money = money;
  act('acceptBig');
  expect(p.contract?.big).toBe(true);
  const h = srv.houseOf(p.contract.house);
  p.x = h.fx; p.z = h.fz;
  return h;
}

function inside(env, h, spot) {
  const [ox, oz] = houseOrigin(h.id);
  env.p.x = ox + HOUSE_SPOTS[spot][0]; env.p.z = oz + HOUSE_SPOTS[spot][1];
}

function pickTheLock(env) {
  env.act('pickStart');
  for (let i = 0; i < HEIST.pins; i++) env.act('pickPin', { ok: true });
}

// --- a small flood fill over the floor plan (a circle of the player's size, 20 cm grid)
function reachable(cols, from, R = 0.36) {
  const step = 0.2, H = HOUSE;
  const free = (x, z) => insideHouse(x, z) && !cols.some((c) => (c.h ?? 9) > 0.4 && x > c.x0 - R && x < c.x1 + R && z > c.z0 - R && z < c.z1 + R);
  const key = (i, j) => `${i},${j}`;
  const seen = new Set();
  const toIJ = ([x, z]) => [Math.round((x - H.minX) / step), Math.round((z - H.minZ) / step)];
  const q = [toIJ(from)];
  seen.add(key(...q[0]));
  while (q.length) {
    const [i, j] = q.pop();
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = i + di, nj = j + dj;
      const k = key(ni, nj);
      if (seen.has(k)) continue;
      if (!free(H.minX + ni * step, H.minZ + nj * step)) continue;
      seen.add(k); q.push([ni, nj]);
    }
  }
  return ([x, z]) => seen.has(key(...toIJ([x, z])));
}

describe('houses in the city', () => {
  it('every house has its front door on the street side, with free ground in front of it', () => {
    const city = generateCity(1234);
    expect(city.houses.length).toBeGreaterThan(100);
    for (const h of city.houses) {
      // the point in front of the door is not inside any building, wall or tree
      const blocked = city.colliders.some((c) => (c.h ?? 9) > 0.5 && h.fx > c.x0 - 0.3 && h.fx < c.x1 + 0.3 && h.fz > c.z0 - 0.3 && h.fz < c.z1 + 0.3);
      expect(blocked).toBe(false);
      // and the sidewalk is a few steps away
      const [nx, nz] = city.nodes[h.node];
      expect(Math.hypot(nx - h.fx, nz - h.fz)).toBeLessThan(22);
      // the door is on the wall of a house (one collider touches it)
      const wall = city.colliders.some((c) => h.x >= c.x0 - 0.01 && h.x <= c.x1 + 0.01 && h.z >= c.z0 - 0.01 && h.z <= c.z1 + 0.01);
      expect(wall).toBe(true);
    }
  });

  it('house interiors sit far from the city and from each other', () => {
    for (const id of [1, 2, 15, 16, 17, 140, 275]) {
      const [x, z] = houseOrigin(id);
      expect(Math.min(x, z)).toBeGreaterThan(1000);
      expect(houseIdAt(x, z)).toBe(id);
      expect(houseIdAt(x + HOUSE.minX + 0.5, z + HOUSE.minZ + 0.5)).toBe(id);
      expect(houseIdAt(x + HOUSE.maxX - 0.5, z - 0.3)).toBe(id);
    }
    expect(houseIdAt(0, 0)).toBe(null);
  });
});

describe('house floor plan', () => {
  it('from the front door you reach every room, the exit and the vault door', () => {
    const can = reachable(houseColliders(false), [HOUSE_SPAWN[0], HOUSE_SPAWN[1]]);
    // a free spot in every room (not on the bed or under the table)
    const spots = { hall: [0, -5.5], living: [-4.3, -2.5], bedroom: [-4.3, -7.5], kitchen: [4.3, -1.5], study: [5.0, -7.0] };
    for (const r of HOUSE_ROOMS.filter((x) => x.id !== 'vault')) {
      const [x, z] = spots[r.id];
      expect(x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1).toBe(true);
      expect(can([x, z])).toBe(true);
    }
    expect(can(HOUSE_SPOTS.exit)).toBe(true);
    expect(can(HOUSE_SPOTS.vault)).toBe(true);
    // a closed vault keeps you out
    expect(can(HOUSE_SPOTS.loot)).toBe(false);
  });

  it('once the vault is open you can walk in to the loot', () => {
    const can = reachable(houseColliders(true), [HOUSE_SPAWN[0], HOUSE_SPAWN[1]]);
    expect(can(HOUSE_SPOTS.loot)).toBe(true);
  });

  it('the camera stays under the ceiling', () => {
    const boxes = houseCameraBoxes();
    expect(boxes.some((b) => b.y0 >= HOUSE.wallH - 0.3 && b.x0 <= HOUSE.minX && b.x1 >= HOUSE.maxX)).toBe(true);
  });
});

describe('dark web', () => {
  it('sells lockpicks, the supercomputer and the alarm disabler', () => {
    const env = setup();
    const { act, p } = env;
    p.money = DARK_WEB.pick - 1;
    act('darkBuy', { item: 'pick' });
    expect(p.dark.picks).toBe(0); // not enough money
    p.money = 100000;
    act('darkBuy', { item: 'pick' });
    act('darkBuy', { item: 'pick' });
    expect(p.dark.picks).toBe(2);
    act('darkBuy', { item: 'pc' });
    act('darkBuy', { item: 'pc' }); // only once
    act('darkBuy', { item: 'disabler' });
    expect(p.dark.pc).toBe(true);
    expect(p.dark.disabler).toBe(true);
    expect(p.money).toBe(100000 - 2 * DARK_WEB.pick - DARK_WEB.pc - DARK_WEB.disabler);
  });

  it('the disabler works 3 times a day, then again the next day; it can be switched off', () => {
    const env = setup();
    const { srv, act, p } = env;
    p.money = 100000;
    act('darkBuy', { item: 'disabler' });
    for (let i = 0; i < DARK_WEB.disablerUses; i++) expect(srv.useDisabler(p)).toBe(true);
    expect(srv.useDisabler(p)).toBe(false);
    srv.day += 1;
    expect(srv.disablerLeft(p)).toBe(DARK_WEB.disablerUses);
    act('darkToggle', { on: false });
    expect(srv.useDisabler(p)).toBe(false);
    expect(srv.disablerLeft(p)).toBe(DARK_WEB.disablerUses);
  });

  it('what you bought is kept in the save', () => {
    const env = setup();
    const { srv, act, p } = env;
    p.money = 100000;
    act('darkBuy', { item: 'pc' });
    act('darkBuy', { item: 'pick' });
    const save = srv.serialize();
    const srv2 = new GameServer({ save });
    const p2 = [...srv2.players.values()].find((x) => x.profileId === 'prof-0');
    expect(p2.dark.pc).toBe(true);
    expect(p2.dark.picks).toBe(1);
  });

  it('a robbery with the disabler on brings no police', () => {
    const env = setup();
    const { srv, act, run, p } = env;
    p.money = 100000;
    act('darkBuy', { item: 'disabler' });
    // somebody else's shop with an alarm
    const other = srv.makePlayer({ bot: true, name: 'Bot' });
    other.connected = true;
    const b = srv.assignBusiness(other);
    b.alarm = true; b.register = 600;
    const [rx, rz] = plotToWorld(srv.city.plots[b.plot], BIZ.register[0] + 0.6, BIZ.register[1] - 1.2);
    p.x = rx; p.z = rz;
    act('chStart', { kind: 'rob', target: b.id });
    expect(p.channel?.kind).toBe('rob');
    run(8);
    expect(b.robbedToday).toBe(true);
    expect(p.wanted).toBe(0);
    expect(srv.disablerLeft(p)).toBe(DARK_WEB.disablerUses - 1);
  });
});

describe('house break-in', () => {
  it('no lockpick, no break-in; an untouched lockpick goes back in the pocket', () => {
    const env = setup();
    const { act, p } = env;
    atTheDoor(env);
    act('pickStart');
    expect(p.pick).toBe(null);
    act('darkBuy', { item: 'pick' });
    act('pickStart');
    expect(p.pick).toBeTruthy();
    expect(p.dark.picks).toBe(0);
    act('pickStop');
    expect(p.pick).toBe(null);
    expect(p.dark.picks).toBe(1);
  });

  it('you have to be at the right front door', () => {
    const env = setup();
    const { act, p } = env;
    const h = atTheDoor(env);
    act('darkBuy', { item: 'pick' });
    p.x = h.fx + h.nx * 8; p.z = h.fz + h.nz * 8;
    act('pickStart');
    expect(p.pick).toBe(null);
  });

  it('five slips: the lockpick breaks and the alarm calls the police; you can try again later', () => {
    const env = setup();
    const { act, p } = env;
    atTheDoor(env);
    act('darkBuy', { item: 'pick' });
    act('pickStart');
    act('pickPin', { ok: true });
    for (let i = 0; i < HEIST.maxErrors; i++) act('pickPin', { ok: false });
    expect(p.pick).toBe(null);
    expect(p.wanted).toBe(3);
    expect(p.dark.picks).toBe(0);
    expect(p.contract.doorOpen).toBeFalsy();
    expect(p.contract.big).toBe(true);
  });

  it('an officer who sees you at the door stops you', () => {
    const env = setup();
    const { srv, act, run, p } = env;
    const h = atTheDoor(env);
    act('darkBuy', { item: 'pick' });
    act('pickStart');
    srv.police.push(srv.makeOfficer(h.fx + h.nx * 5, h.fz + h.nz * 5, h.node));
    run(0.6);
    expect(p.pick).toBe(null);
    expect(p.wanted).toBeGreaterThanOrEqual(2);
  });

  it('door open: inside the house; the vault opens with the phone in 20 s, nobody sees you meanwhile', () => {
    const env = setup();
    const { srv, act, run, p } = env;
    const h = atTheDoor(env);
    act('darkBuy', { item: 'pick' });
    pickTheLock(env);
    expect(p.scene).toBe('house');
    expect(p.contract.doorOpen).toBe(true);
    expect(houseIdAt(p.x, p.z)).toBe(h.id);
    // an officer standing right at the door can't see into the house
    srv.police.push(srv.makeOfficer(h.fx, h.fz, h.node));
    inside(env, h, 'vault');
    act('chStart', { kind: 'crack', method: 'phone' });
    expect(p.channel?.total).toBe(HEIST.crackPhone);
    run(HEIST.crackPhone - 1);
    expect(p.contract.vaultOpen).toBeFalsy();
    expect(p.wanted).toBe(0);
    run(1.3);
    expect(p.contract.vaultOpen).toBe(true);
    // the alarm goes off 5 seconds after the vault opens
    run(HEIST.alarmPhone - 1);
    expect(p.wanted).toBe(0);
    inside(env, h, 'loot');
    act('loot');
    expect(p.hasPackage).toBe(true);
    run(1.3);
    expect(p.wanted).toBe(3);
    // officers are on their way to the front door
    expect(srv.police.some((o) => o.state === 'stakeout')).toBe(true);
  });

  it('after the alarm the officers wait out front, a few steps back from the door', () => {
    const env = setup();
    const { srv, act, run, p } = env;
    const h = atTheDoor(env);
    act('darkBuy', { item: 'pick' });
    pickTheLock(env);
    inside(env, h, 'vault');
    act('chStart', { kind: 'crack', method: 'phone' });
    run(HEIST.crackPhone + 0.3);
    inside(env, h, 'loot');
    act('loot');
    run(HEIST.alarmPhone + 0.3);
    expect(p.wanted).toBe(3);
    const cops = () => srv.police.filter((o) => o.state === 'stakeout');
    expect(cops().length).toBeGreaterThanOrEqual(1);
    // they jog over and then stand still, facing the door, never right on the doorstep
    run(20);
    expect(cops().length).toBeGreaterThanOrEqual(1);
    for (const o of cops()) {
      const d = Math.hypot(o.x - h.fx, o.z - h.fz);
      expect(d).toBeGreaterThan(HEIST.stakeBack - 0.5);
      expect(d).toBeLessThan(HEIST.stakeBack + 5);
      expect(o.anim).toBe(0);
      const face = Math.atan2(h.x - o.x, h.z - o.z);
      expect(Math.abs(Math.atan2(Math.sin(o.ry - face), Math.cos(o.ry - face)))).toBeLessThan(0.05);
    }
    // walking out with the loot: they need a moment before they come for you
    inside(env, h, 'exit');
    act('houseExit');
    expect(p.scene).toBe('city');
    run(HEIST.react - 0.3);
    expect(srv.police.some((o) => o.target === p.id)).toBe(false);
    expect(p.jailT || 0).toBe(0);
    expect(p.hasPackage).toBe(true);
  });

  it('sprinting off as soon as you walk out gets you away from the officers at the door', () => {
    const env = setup();
    const { srv, act, run, p } = env;
    const h = atTheDoor(env);
    act('darkBuy', { item: 'pick' });
    pickTheLock(env);
    inside(env, h, 'vault');
    act('chStart', { kind: 'crack', method: 'phone' });
    run(HEIST.crackPhone + 0.3);
    inside(env, h, 'loot');
    act('loot');
    run(HEIST.alarmPhone + 0.3);
    // wait until everyone called to the alarm is standing out front (nobody still walking up the street)
    const cops = () => srv.police.filter((o) => o.state === 'stakeout');
    for (let t = 0; t < HEIST.raid - 3 && cops().some((o) => o.anim !== 0); t += 0.5) run(0.5);
    expect(cops().length).toBeGreaterThanOrEqual(1);
    expect(cops().every((o) => o.anim === 0)).toBe(true);
    srv.spawnResponder = () => null; // no reinforcements from around the corner: this is about the officers at the door
    inside(env, h, 'exit');
    act('houseExit');
    // run along the front of the houses, away from the door
    const lx = h.nz, lz = -h.nx;
    for (let i = 0; i < Math.round(4 / TICK); i++) {
      p.x -= lx * MOVE.run * TICK; p.z -= lz * MOVE.run * TICK;
      srv.tick(TICK);
    }
    expect(srv.police.some((o) => o.target === p.id)).toBe(true); // they did come after you
    expect(p.stunUntil || 0).toBeLessThan(srv.time - 3.9);
    expect(p.jailT || 0).toBe(0);
    expect(p.hasPackage).toBe(true);
  });

  it('the supercomputer is quicker and holds the alarm back longer', () => {
    const env = setup();
    const { act, run, p } = env;
    const h = atTheDoor(env);
    act('chStart', { kind: 'crack', method: 'pc' }); // not inside yet: nothing happens
    act('darkBuy', { item: 'pick' });
    pickTheLock(env);
    inside(env, h, 'vault');
    act('chStart', { kind: 'crack', method: 'pc' });
    expect(p.channel).toBe(null); // you don't own one
    act('darkBuy', { item: 'pc' });
    act('chStart', { kind: 'crack', method: 'pc' });
    expect(p.channel?.total).toBe(HEIST.crackPc);
    run(HEIST.crackPc + 0.3);
    expect(p.contract.vaultOpen).toBe(true);
    run(HEIST.alarmPhone + 1);
    expect(p.wanted).toBe(0);
    run(HEIST.alarmPc - HEIST.alarmPhone);
    expect(p.wanted).toBe(3);
  });

  it('walking away from the vault stops the password finder', () => {
    const env = setup();
    const { act, run, p } = env;
    const h = atTheDoor(env);
    act('darkBuy', { item: 'pick' });
    pickTheLock(env);
    inside(env, h, 'vault');
    act('chStart', { kind: 'crack', method: 'phone' });
    run(2);
    inside(env, h, 'exit');
    run(0.3);
    expect(p.channel).toBe(null);
    expect(p.contract.vaultOpen).toBeFalsy();
  });

  it('with the disabler the alarm stays quiet: walk out and deliver without the police', () => {
    const env = setup();
    const { srv, act, run, p } = env;
    const h = atTheDoor(env);
    act('darkBuy', { item: 'pick' });
    act('darkBuy', { item: 'disabler' });
    pickTheLock(env);
    inside(env, h, 'vault');
    act('chStart', { kind: 'crack', method: 'phone' });
    run(HEIST.crackPhone + 0.3);
    inside(env, h, 'loot');
    act('loot');
    run(HEIST.alarmPhone + 1);
    expect(p.wanted).toBe(0);
    expect(srv.disablerLeft(p)).toBe(DARK_WEB.disablerUses - 1);
    inside(env, h, 'exit');
    act('houseExit');
    expect(p.scene).toBe('city');
    expect(Math.hypot(p.x - h.fx, p.z - h.fz)).toBeLessThan(1);
    const drop = srv.city.drops.find((d) => d.id === p.contract.drop);
    const money = p.money, reward = p.contract.reward;
    p.x = drop.x; p.z = drop.z;
    act('deliver');
    expect(p.money).toBe(money + reward);
    expect(p.contract).toBe(null);
  });

  it('stay inside after the alarm and the police come in', () => {
    const env = setup();
    const { act, run, p } = env;
    const h = atTheDoor(env);
    act('darkBuy', { item: 'pick' });
    pickTheLock(env);
    inside(env, h, 'vault');
    act('chStart', { kind: 'crack', method: 'phone' });
    run(HEIST.crackPhone + 0.3);
    inside(env, h, 'loot');
    act('loot');
    run(HEIST.alarmPhone + 1);
    expect(p.wanted).toBe(3);
    run(HEIST.raid + 0.5);
    expect(p.scene).toBe('jail');
    expect(p.house).toBe(null);
  });

  it('abandoning the job inside puts you back in the street; so does the end of the day', () => {
    const env = setup();
    const { srv, act, p } = env;
    const h = atTheDoor(env);
    act('darkBuy', { item: 'pick' });
    pickTheLock(env);
    expect(p.scene).toBe('house');
    act('abandon');
    expect(p.scene).toBe('city');
    expect(p.contract).toBe(null);
    // a new job, inside again, then 20:00
    p.bigOffer = srv.makeBigJob(p);
    p.bigOffer.house = h.id;
    act('acceptBig');
    p.x = h.fx; p.z = h.fz;
    act('darkBuy', { item: 'pick' });
    pickTheLock(env);
    expect(p.scene).toBe('house');
    srv.endDay();
    expect(p.scene).toBe('city');
  });

  it('the snapshot tells the clients who is inside a house', () => {
    const env = setup();
    const { srv, act, inbox } = env;
    atTheDoor(env);
    act('darkBuy', { item: 'pick' });
    pickTheLock(env);
    inbox.length = 0;
    srv.broadcastSnap();
    const snap = inbox.find((m) => m.t === 'snap');
    expect(snap.p.find((x) => x[0] === env.p.id)[6]).toBe(3);
    const tp = [...srv.players.values()];
    expect(tp.length).toBeGreaterThan(0);
  });
});
