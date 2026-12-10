import { describe, it, expect } from 'vitest';
import { GameServer, TICK } from '../src/sim/server.js';
import { NET_VERSION, VAN_COUNTDOWN, RIDE_SECONDS, CAR, CAR_TUNE, CAR_MODELS, CAR_TRADE_IN, UNLOCK, EXHAUST, ENGINE } from '../src/config.js';
import { carStats, tuneCost, zeroTo50, brakeFrom60, kmh } from '../src/sim/carstats.js';
import { VehicleController } from '../src/game/vehicle.js';

function setup() {
  const srv = new GameServer({ seed: 3, dayLength: 400 });
  // a taxi driver would get the taxi instead of their own car
  const assign = srv.assignBusiness.bind(srv);
  srv.assignBusiness = (p) => { const b = assign(p); if (b) b.type = 'gym'; return b; };
  srv.connect('c0', () => {}, { host: true });
  srv.receive('c0', { t: 'hello', v: NET_VERSION, profile: { id: 'prof-0', name: 'P0' } });
  const p = [...srv.players.values()][0];
  const act = (k, data = {}) => srv.receive('c0', { t: 'a', k, ...data });
  srv.receive('c0', { t: 'a', k: 'van', in: true });
  for (let i = 0; i < Math.round((VAN_COUNTDOWN + RIDE_SECONDS + 0.3) / TICK); i++) srv.tick(TICK);
  return { srv, p, act };
}

/** Drives a car for `sec` seconds with the given keys held. */
function drive(stats, keys, sec, v0 = 0) {
  const input = { isDown: (k) => keys.includes(k) };
  const car = new VehicleController(input, null);
  car.enter({ id: 'x', x: 0, z: 0, ry: 0, hp: 100 });
  car.stats = stats;
  car.v = v0;
  let maxLat = 0;
  for (let i = 0; i < Math.round(sec * 60); i++) { car.update(1 / 60, () => []); maxLat = Math.max(maxLat, Math.abs(car.lat)); }
  return { car, maxLat };
}

describe('car tuning', () => {
  it('every stat has 5 levels bought with money, and the car keeps them', () => {
    const { srv, p, act } = setup();
    p.money = 100000;
    act('tuneCar', { stat: 'speed' });
    expect(p.money).toBe(100000); // no car yet
    act('buyCar', { color: CAR.colors[1] });
    const after = p.money;
    act('tuneCar', { stat: 'speed' });
    expect(p.car.tune.speed).toBe(1);
    expect(p.money).toBe(after - CAR_TUNE.cost[0]);
    for (let i = 0; i < 8; i++) act('tuneCar', { stat: 'speed' });
    expect(p.car.tune.speed).toBe(CAR_TUNE.max);
    expect(p.money).toBe(after - CAR_TUNE.cost.reduce((s, c) => s + c, 0));
    act('tuneCar', { stat: 'drift' });
    act('tuneCar', { stat: 'turbo' }); // not a stat
    expect(p.car.tune).toEqual({ speed: 5, accel: 0, brake: 0, drift: 1, nitro: 0 });
    expect(srv.meState(p).carTune.speed).toBe(5);
    expect(srv.publicState().cars[0].tune.speed).toBe(5);
    // saved and loaded with the player
    const back = new GameServer({ save: srv.serialize() });
    expect([...back.players.values()][0].car.tune.speed).toBe(5);
  });

  it('a new paint job costs money and changes the parked car', () => {
    const { srv, p, act } = setup();
    p.money = 10000;
    act('buyCar', { color: CAR.colors[0] });
    const m = p.money;
    act('paintCar', { color: CAR.colors[4] });
    expect(p.car.color).toBe(CAR.colors[4]);
    expect(srv.carOf(p).color).toBe(CAR.colors[4]);
    expect(p.money).toBe(m - CAR_TUNE.paint);
    act('paintCar', { color: '#123456' }); // not a paint we sell
    expect(p.car.color).toBe(CAR.colors[4]);
  });

  it('better parts make better numbers', () => {
    const base = carStats({}), full = carStats({ speed: 5, accel: 5, brake: 5, drift: 5 });
    expect(full.maxSpeed).toBeGreaterThan(base.maxSpeed * 1.35);
    expect(zeroTo50(full)).toBeLessThan(zeroTo50(base));
    expect(brakeFrom60(full)).toBeLessThan(brakeFrom60(base));
    expect(full.driftSteer).toBeGreaterThan(base.driftSteer);
    expect(tuneCost(0)).toBe(CAR_TUNE.cost[0]);
    expect(tuneCost(CAR_TUNE.max)).toBe(null);
    expect(kmh(CAR.maxSpeed)).toBe(68);
  });
});

describe('car physics', () => {
  it('top speed and acceleration follow the tuning', () => {
    const stock = drive(carStats({}), ['KeyW'], 12).car;
    const fast = drive(carStats({ speed: 5 }), ['KeyW'], 12).car;
    expect(stock.v).toBeGreaterThan(CAR.maxSpeed * 0.9);
    expect(stock.v).toBeLessThanOrEqual(CAR.maxSpeed + 0.01);
    expect(fast.v).toBeGreaterThan(stock.v * 1.3);
    const slow = drive(carStats({}), ['KeyW'], 1.5).car.v, quick = drive(carStats({ accel: 5 }), ['KeyW'], 1.5).car.v;
    expect(quick).toBeGreaterThan(slow * 1.3);
  });

  it('turning normally keeps the car in line; with the handbrake it slides sideways', () => {
    const grip = drive(carStats({}), ['KeyA'], 1.2, 15).maxLat;
    const slide = drive(carStats({}), ['KeyA', 'Space'], 1.2, 15).maxLat;
    expect(grip).toBeLessThan(2);
    expect(slide).toBeGreaterThan(grip * 2.5);
    // a better drift level turns the car further in the same slide
    const turnStock = drive(carStats({}), ['KeyA', 'Space'], 1.2, 15).car.ry;
    const turnTuned = drive(carStats({ drift: 5 }), ['KeyA', 'Space'], 1.2, 15).car.ry;
    expect(turnTuned).toBeGreaterThan(turnStock * 1.4);
  });

  it('better brakes stop the car sooner', () => {
    const stock = drive(carStats({}), ['KeyS'], 0.4, 16).car.v;
    const tuned = drive(carStats({ brake: 5 }), ['KeyS'], 0.4, 16).car.v;
    expect(tuned).toBeLessThan(stock);
  });
});

describe('car models and nitro', () => {
  it('six models, dearer when faster; the best one tuned does 170 km/h', () => {
    for (let i = 1; i < CAR_MODELS.length; i++) {
      expect(CAR_MODELS[i].price).toBeGreaterThan(CAR_MODELS[i - 1].price);
      expect(carStats({}, CAR_MODELS[i].id).maxSpeed).toBeGreaterThan(carStats({}, CAR_MODELS[i - 1].id).maxSpeed);
    }
    expect(CAR_MODELS.length).toBe(6);
    expect(kmh(carStats({ speed: 5 }, 'hyper').maxSpeed)).toBe(170);
  });

  it('a new model trades the old one in and keeps the tuning parts', () => {
    const { p, act } = setup();
    p.money = 100000;
    act('buyCar', { model: 'city', color: CAR.colors[0] });
    act('tuneCar', { stat: 'nitro' });
    const m = p.money;
    act('buyCar', { model: 'gt' });
    expect(p.car.model).toBe('gt');
    expect(p.car.tune.nitro).toBe(1);
    expect(p.money).toBe(m - (CAR_MODELS.find((x) => x.id === 'gt').price - Math.round(CAR_MODELS[0].price * CAR_TRADE_IN)));
  });

  it('nitro: a burst of speed for a few seconds, then it has to recharge', () => {
    const s = carStats({});
    const input = { held: new Set(['KeyW']), pressed: new Set(), isDown(k) { return this.held.has(k); }, wasPressed(k) { return this.pressed.has(k); } };
    const car = new VehicleController(input, null);
    car.enter({ id: 'x', x: 0, z: 0, ry: 0, hp: 100 });
    car.stats = s;
    for (let i = 0; i < 600; i++) car.update(1 / 60, () => []);
    const cruise = car.v;
    input.pressed.add('ShiftLeft');
    car.update(1 / 60, () => []);
    input.pressed.clear();
    expect(car.nitroOn).toBe(true);
    for (let i = 0; i < 4 * 60; i++) car.update(1 / 60, () => []);
    expect(car.v).toBeGreaterThan(cruise * 1.15);
    for (let i = 0; i < 2 * 60; i++) car.update(1 / 60, () => []);
    expect(car.nitroOn).toBe(false);
    // recharging: pressing Shift does nothing
    input.pressed.add('ShiftLeft');
    car.update(1 / 60, () => []);
    input.pressed.clear();
    expect(car.nitroOn).toBe(false);
    for (let i = 0; i < s.nitroRecharge * 60; i++) car.update(1 / 60, () => []);
    expect(car.nitroReady).toBe(true);
  });
});

describe('limiter unlock and odometer', () => {
  it('at the garage, $20,000 unlocks +120 km/h (+150 on the hypercar); far away it is refused', () => {
    const { srv, p, act } = setup();
    p.money = 100000;
    act('buyCar', { model: 'city' });
    const g = srv.city.garage;
    p.x = g.x + 40; p.z = g.z;
    act('unlockCar');
    expect(p.car.unlocked).toBeFalsy();
    p.x = g.x + 2; p.z = g.z;
    const m = p.money;
    act('unlockCar');
    expect(p.car.unlocked).toBe(true);
    expect(p.money).toBe(m - UNLOCK.cost);
    expect(kmh(carStats({}, 'city', true).maxSpeed)).toBe(68 + 120);
    expect(kmh(carStats({ speed: 5 }, 'hyper', true).maxSpeed)).toBe(170 + 150);
    // a second unlock is not charged
    act('unlockCar');
    expect(p.money).toBe(m - UNLOCK.cost);
  });

  it('the odometer counts what the car covers', () => {
    const { srv, p, act } = setup();
    p.money = 10000;
    act('buyCar', {});
    const car = srv.carOf(p);
    p.x = car.x + 1; p.z = car.z;
    act('carIn', { id: car.id });
    let x = car.x;
    for (let i = 0; i < 30; i++) { x += 10; srv.receive('c0', { t: 'p', x, y: 0, z: car.z, ry: 0, a: 3, car: [x, car.z, 0, 15, 100] }); }
    expect(p.car.km).toBeGreaterThan(0.29);
    expect(srv.meState(p).carKm).toBeCloseTo(0.3, 1);
    // a jump (teleport) is not driving
    srv.receive('c0', { t: 'p', x: x + 500, y: 0, z: car.z, ry: 0, a: 3, car: [x + 500, car.z, 0, 0, 100] });
    expect(p.car.km).toBeLessThan(0.31);
  });
});

describe('exhaust, gearbox and rev limiter', () => {
  it('muffler $500, full exhaust $2,000; they stay on when you change car', () => {
    const { p, act } = setup();
    p.money = 100000;
    act('buyCar', { model: 'city' });
    let m = p.money;
    act('exhaust', { level: 1 });
    expect(p.car.exhaust).toBe(1);
    expect(p.money).toBe(m - EXHAUST.cost[1]);
    m = p.money;
    act('exhaust', { level: 1 }); // already fitted
    expect(p.money).toBe(m);
    act('exhaust', { level: 2 });
    expect(p.car.exhaust).toBe(2);
    expect(p.money).toBe(m - EXHAUST.cost[2]);
    act('buyCar', { model: 'sport' });
    expect(p.car.exhaust).toBe(2);
  });

  it('the revs and the gear follow the speed; full throttle at top speed hits the limiter', () => {
    const input = { isDown: (k) => k === 'KeyW' };
    const car = new VehicleController(input, null);
    car.enter({ id: 'x', x: 0, z: 0, ry: 0, hp: 100 });
    car.stats = carStats({}, 'sport');
    car.model = 'sport';
    const seen = [];
    for (let i = 0; i < 60 * 14; i++) { car.update(1 / 60, () => []); if (i % 30 === 0) seen.push(car.gear); }
    expect(Math.max(...seen.filter((g) => typeof g === 'number'))).toBe(6);
    expect(seen[1]).toBeLessThan(seen[seen.length - 1]);
    expect(car.limiter).toBe(true);
    expect(car.rpm).toBeGreaterThan(ENGINE.sport.redline * 0.85);
  });
});
