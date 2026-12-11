import { describe, it, expect } from 'vitest';
import { GameServer, TICK } from '../src/sim/server.js';
import { NET_VERSION, VAN_COUNTDOWN, RIDE_SECONDS, CAR, DELIVERY, BRANCH, FLOOR2, STUN, DEAL, TAX, POLICE, CAR_MODELS, HEIST } from '../src/config.js';
import { houseOrigin, HOUSE_SPOTS } from '../src/sim/houselayout.js';
const net = (v) => v - Math.round(v * TAX.rate); // receipts are on by default
import { plotToWorld, BIZ } from '../src/sim/citygen.js';
import { BAT_RACK } from '../src/sim/lobbylayout.js';
import * as E from '../src/sim/economy.js';

function setup({ bots = 0, dayLength = 400, players = 1 } = {}) {
  const srv = new GameServer({ seed: 11, dayLength });
  const inboxes = [];
  for (let i = 0; i < players; i++) {
    const inbox = [];
    inboxes.push(inbox);
    srv.connect(`c${i}`, (m) => inbox.push(m), { host: i === 0 });
    srv.receive(`c${i}`, { t: 'hello', v: NET_VERSION, profile: { id: `prof-${i}`, name: `P${i}` } });
  }
  for (let i = 0; i < bots; i++) srv.addBot();
  const run = (sec) => { for (let i = 0; i < Math.round(sec / TICK); i++) srv.tick(TICK); };
  const pl = (i = 0) => [...srv.players.values()].find((p) => p.profileId === `prof-${i}`);
  const act = (i, k, data = {}) => srv.receive(`c${i}`, { t: 'a', k, ...data });
  const startDay = () => {
    for (let i = 0; i < players; i++) act(i, 'van', { in: true });
    run(VAN_COUNTDOWN + RIDE_SECONDS + 0.3);
    expect(srv.phase).toBe('day');
  };
  /** Gives player i a business of `type` and restarts its day jobs. */
  const make = (i, type) => {
    const b = srv.bizOf(pl(i));
    b.type = type;
    srv.resetJobs();
    srv.rateT = 0;
    return b;
  };
  const moveTo = (p, x, z) => { p.x = x; p.z = z; };
  return { srv, inboxes, run, pl, act, startDay, make, moveTo };
}

describe('cars', () => {
  it('buy a car, find it next to your shop, drive it and get out', () => {
    const { srv, run, pl, act, startDay } = setup();
    startDay();
    const p = pl();
    p.money = 5000;
    act(0, 'buyCar', { color: CAR.colors[2] });
    expect(p.car.color).toBe(CAR.colors[2]);
    expect(p.money).toBe(5000 - CAR.price);
    const car = srv.carOf(p);
    expect(car).toBeTruthy();
    const [px, pz] = plotToWorld(srv.plotOf(srv.bizOf(p)), ...CAR.parkLocal);
    expect(Math.hypot(car.x - px, car.z - pz)).toBeLessThan(0.01);
    // too far to get in
    p.x = car.x + 10; p.z = car.z;
    act(0, 'carIn', { id: car.id });
    expect(p.inCar).toBe(null);
    p.x = car.x + 2; p.z = car.z;
    act(0, 'carIn', { id: car.id });
    expect(p.inCar).toBe(car.id);
    // the client drives and reports the car
    srv.receive('c0', { t: 'p', x: 50, y: 0.1, z: 60, ry: 1, a: 3, car: [50, 60, 1, 12, 80] });
    expect(car.x).toBe(50); expect(car.z).toBe(60); expect(car.hp).toBe(80);
    expect(p.x).toBe(50);
    act(0, 'carOut', { x: 51.5, z: 60 });
    expect(p.inCar).toBe(null);
    expect(car.driver).toBe(null);
    run(1);
    // a wrecked car can be towed (repaired) from the phone
    car.hp = 0;
    act(0, 'repairCar');
    expect(car.hp).toBe(100);
  });

  it('someone else cannot drive your car', () => {
    const { srv, pl, act, startDay } = setup({ players: 2 });
    startDay();
    pl(0).money = 5000;
    act(0, 'buyCar', {});
    const car = srv.carOf(pl(0));
    pl(1).x = car.x + 1; pl(1).z = car.z;
    act(1, 'carIn', { id: car.id });
    expect(pl(1).inCar).toBe(null);
  });
});

describe('lobby bats', () => {
  it('a bat hit stuns for 2 seconds and a stunned player can be grabbed while E is held', () => {
    const { srv, run, pl, act } = setup({ players: 2 });
    const a = pl(0), b = pl(1);
    a.x = BAT_RACK.x; a.z = BAT_RACK.z + 1.5;
    act(0, 'takeBat');
    expect(a.bat).toBe(true);
    // b stands right in front of a
    a.ry = 0; b.x = a.x; b.z = a.z + 1.2;
    act(0, 'swing');
    expect(srv.time < b.stunUntil).toBe(true);
    expect(b.stunUntil - srv.time).toBeCloseTo(STUN.seconds, 1);
    act(0, 'grab', { target: b.id });
    expect(a.grabbing).toBe(b.id);
    expect(b.grabbedBy).toBe(a.id);
    act(0, 'grabStop');
    expect(b.grabbedBy).toBe(null);
    run(STUN.seconds + 0.2);
    expect(srv.time >= b.stunUntil).toBe(true);
    // not stunned anymore: no grab
    act(0, 'grab', { target: b.id });
    expect(a.grabbing).toBe(null);
  });

  it('a swing at someone behind you misses', () => {
    const { srv, pl, act } = setup({ players: 2 });
    const a = pl(0), b = pl(1);
    a.x = BAT_RACK.x; a.z = BAT_RACK.z + 1.5;
    act(0, 'takeBat');
    a.ry = 0; b.x = a.x; b.z = a.z - 1.2;
    act(0, 'swing');
    expect(srv.time < b.stunUntil).toBe(false);
  });
});

describe('jail', () => {
  it('an arrest puts you in a cell in the station until your sentence is over', () => {
    const { srv, run, pl, startDay, inboxes, make } = setup();
    startDay();
    const p = pl();
    make(0, 'gym'); // a dealer would be out of the game instead
    p.wanted = 3; p.crimeDays = 3;
    srv.arrest(p);
    expect(p.scene).toBe('jail');
    expect(p.jailUntil).toBe(srv.day + 2);
    expect(inboxes[0].some((m) => m.t === 'jail')).toBe(true);
    // in a cell you can't do anything but wait
    const before = p.money;
    srv.receive('c0', { t: 'a', k: 'buyCar' });
    expect(p.money).toBe(before);
    // the next days go by behind bars (fast, since nobody else is playing)
    expect(srv.allJailed()).toBe(true);
    const day = srv.day;
    while (srv.phase === 'day') srv.tick(TICK);
    expect(srv.time).toBeLessThan(100);
    while (srv.phase !== 'lobby') srv.tick(TICK);
    expect(p.scene).toBe('jail');
    while (srv.phase !== 'day') srv.tick(TICK);
    expect(srv.day).toBe(day + 1);
    expect(p.scene).toBe('jail');
    // out after the last day of the sentence
    while (srv.day <= day + 2) srv.tick(TICK);
    expect(p.scene).toBe('lobby');
    expect(p.jailUntil).toBe(0);
    void run;
  });

  it('a dealer caught by the police is out of the game', () => {
    const { srv, pl, startDay, make, inboxes } = setup();
    startDay();
    const p = pl();
    make(0, 'dealer');
    p.wanted = 2;
    srv.arrest(p);
    expect(p.eliminated).toBe(true);
    expect(p.bizId).toBe(null);
    expect(inboxes[0].some((m) => m.t === 'eliminated' && m.reason === 'arrested')).toBe(true);
  });
});

describe('chat', () => {
  it('messages go to everyone, cleaned and rate limited', () => {
    const { srv, inboxes, run } = setup({ players: 2 });
    srv.receive('c0', { t: 'chat', text: '  ciao <b>a tutti</b>  ' });
    srv.receive('c0', { t: 'chat', text: 'spam' });
    const got = inboxes[1].filter((m) => m.t === 'chat');
    expect(got.length).toBe(1);
    expect(got[0].x).toBe('ciao ba tutti/b');
    run(1);
    srv.receive('c0', { t: 'chat', text: 'x'.repeat(500) });
    expect(inboxes[1].filter((m) => m.t === 'chat').pop().x.length).toBe(140);
  });
});

describe('home deliveries', () => {
  it('an order arrives, the owner takes it at the till and brings it to the house', () => {
    const { srv, run, pl, act, startDay, make } = setup();
    startDay();
    const p = pl();
    const b = make(0, 'farmer');
    run(60);
    expect(b.orders.length).toBeGreaterThan(0);
    const o = b.orders[0];
    const [rx, rz] = plotToWorld(srv.plotOf(b), ...BIZ.register);
    p.x = rx; p.z = rz;
    act(0, 'takeOrder');
    expect(p.order).toBe(o.id);
    const drop = srv.city.drops.find((d) => d.id === o.drop);
    const money = p.money, sales = p.today.sales;
    p.x = drop.x; p.z = drop.z;
    act(0, 'deliverOrder');
    expect(p.order).toBe(null);
    expect(p.money).toBe(money + net(o.value));
    expect(p.today.sales).toBe(sales + net(o.value));
    expect(b.reviews.at(-1).k).toBe('r.delivery');
  });

  it('orders nobody brings expire with a bad review', () => {
    const { srv, run, startDay, make } = setup();
    startDay();
    const b = make(0, 'gym');
    run(60);
    expect(b.orders.length).toBeGreaterThan(0);
    run(DELIVERY.time + 5);
    expect(b.reviews.some((r) => r.k === 'r.lateDelivery')).toBe(true);
  });

  it('a courier delivers by himself and the money goes to the till, but not for illegal shops', () => {
    const { srv, run, pl, act, startDay, make } = setup();
    startDay();
    const b = make(0, 'scam');
    act(0, 'hire', { role: 'courier' });
    expect(b.courier).toBeFalsy();
    b.type = 'carwash';
    act(0, 'hire', { role: 'courier' });
    expect(b.courier).toBe(true);
    run(240);
    expect(b.register).toBeGreaterThan(0);
    expect(b.reviews.some((r) => r.k === 'r.delivery')).toBe(true);
    expect(E.upcomingBills(b).courier).toBe(DELIVERY.courierCost);
    void pl;
  });
});

describe('taxi', () => {
  it('a phone call, pick up with the taxi, drive to the destination, get paid', () => {
    const { srv, run, pl, act, startDay, make } = setup();
    startDay();
    const p = pl();
    const b = make(0, 'taxi');
    // the taxi is parked by the office
    srv.cars.clear();
    const taxi = srv.spawnCarFor(p);
    expect(taxi.kind).toBe('taxi');
    run(30);
    const r = b.rides.find((x) => x.state === 'wait');
    expect(r).toBeTruthy();
    // on foot: no
    act(0, 'taxiPick', { ride: r.id });
    expect(r.state).toBe('wait');
    p.x = taxi.x + 1; p.z = taxi.z;
    act(0, 'carIn', { id: taxi.id });
    expect(p.inCar).toBe(taxi.id);
    const n = srv.npcs.get(r.npc);
    srv.receive('c0', { t: 'p', x: n.x + 2, y: 0, z: n.z, ry: 0, a: 3, car: [n.x + 2, n.z, 0, 0, 100] });
    act(0, 'taxiPick', { ride: r.id });
    expect(r.state).toBe('aboard');
    expect(srv.npcs.has(r.npc)).toBe(false);
    const money = p.money;
    srv.receive('c0', { t: 'p', x: r.tx, y: 0, z: r.tz, ry: 0, a: 3, car: [r.tx, r.tz, 0, 0, 100] });
    act(0, 'taxiDrop');
    expect(b.rides.includes(r)).toBe(false);
    expect(p.money).toBeGreaterThanOrEqual(money + net(r.fare));
    expect(p.today.sales).toBeGreaterThan(0);
  });

  it('customers at the office counter book a ride and wait by the taxi', () => {
    const { srv, run, pl, startDay, make } = setup();
    startDay();
    const b = make(0, 'taxi');
    b.cashier = true;
    b.boosts.flyersDay = srv.day;
    for (let t = 0; t < 380 && !b.rides.some((r) => r.via === 'office'); t += 5) run(5);
    expect(b.rides.some((r) => r.via === 'office')).toBe(true);
    void pl;
  });
});

describe('mechanic', () => {
  it('a car breaks down in town; holding E next to it fixes it for money', () => {
    const { srv, run, pl, act, startDay, make } = setup();
    startDay();
    const p = pl();
    const b = make(0, 'mechanic');
    run(40);
    const k = b.breakdown;
    expect(k).toBeTruthy();
    expect(srv.publicState().breakdowns.length).toBe(1);
    p.x = k.x + 1.5; p.z = k.z;
    const money = p.money;
    act(0, 'chStart', { kind: 'fix', target: k.id });
    expect(p.channel?.kind).toBe('fix');
    run(5);
    expect(b.breakdown).toBe(null);
    expect(p.money).toBe(money + net(k.reward));
  });

  it('buying a tune-up from a mechanic repairs your car', () => {
    const { srv, pl, act, startDay, make } = setup({ players: 2 });
    startDay();
    const b = make(0, 'mechanic');
    const c = pl(1);
    c.money = 9000;
    act(1, 'buyCar', {});
    srv.carOf(c).hp = 20;
    const [qx, qz] = plotToWorld(srv.plotOf(b), ...BIZ.queue[0]);
    c.x = qx; c.z = qz;
    act(1, 'buyFrom', { biz: b.id });
    expect(srv.carOf(c).hp).toBe(100);
    expect(c.buffs.tuneup).toBe(srv.day);
  });
});

describe('dealer', () => {
  it('starts the day wanted, finds buyers around town and earns a lot per deal', () => {
    const { srv, run, pl, act, startDay, make } = setup();
    startDay();
    const p = pl();
    make(0, 'dealer');
    run(DEAL.startDelay + 1);
    expect(p.wanted).toBeGreaterThanOrEqual(2);
    // keep the police away for the test
    srv.police = [];
    srv.dispatchPolice = () => {};
    run(12);
    expect(p.deals.length).toBeGreaterThan(0);
    const d = p.deals[0];
    const n = srv.npcs.get(d.id);
    p.x = n.x + 1; p.z = n.z;
    const money = p.money;
    act(0, 'chStart', { kind: 'deal', target: n.id });
    run(DEAL.time + 0.3);
    expect(p.money).toBe(money + d.reward);
    expect(p.today.crime).toBe(d.reward);
  });
});

describe('branch and second floor', () => {
  it('a contract buys a second building with its own customers and bills', () => {
    const { srv, run, pl, act, startDay, make } = setup();
    startDay();
    const p = pl();
    const b = make(0, 'farmer');
    p.money = 10000;
    const used = new Set([...srv.biz.values()].map((x) => x.plot));
    const free = srv.city.plots.find((x) => !used.has(x.index));
    act(0, 'buyBranch', { plot: free.index });
    expect(p.money).toBe(10000 - BRANCH.price);
    const br = srv.biz.get(b.branchId);
    expect(br.branchOf).toBe(b.id);
    expect(br.cashier).toBe(true);
    expect(br.reviews).toBe(b.reviews);
    expect(E.upcomingBills(b).branch).toBeGreaterThan(0);
    // a second buy is refused
    act(0, 'buyBranch', { plot: free.index });
    expect(p.money).toBe(10000 - BRANCH.price);
    run(200);
    expect(br.register).toBeGreaterThan(0);
    // the branch is saved with its main shop
    const back = new GameServer({ save: srv.serialize() });
    expect(back.biz.get(br.id).branchOf).toBe(b.id);
    expect(back.biz.get(br.id).reviews).toBe(back.biz.get(b.id).reviews);
    expect(back.biz.get(b.id).branchId).toBe(br.id);
    // the branch takings are banked at the end of the day
    let money = 0;
    while (srv.phase === 'day') { money = p.money + br.register + b.register; srv.tick(TICK); }
    expect(srv.phase).toBe('pickup');
    expect(p.money).toBe(money - (p.today.bills || 0));
  });

  it('the second floor needs level 2 and adds room, customers and bills', () => {
    const { srv, pl, act, startDay, make } = setup();
    startDay();
    const p = pl();
    const b = make(0, 'gym');
    p.money = 20000;
    act(0, 'floor2');
    expect(b.floors || 1).toBe(1);
    act(0, 'level');
    expect(b.level).toBe(2);
    const cap = E.queueCapacity(b), attr = E.attractiveness(b, srv.day);
    act(0, 'floor2');
    expect(b.floors).toBe(2);
    expect(E.queueCapacity(b)).toBe(cap + 1);
    expect(E.attractiveness(b, srv.day)).toBeGreaterThan(attr);
    expect(E.upcomingBills(b).floor).toBe(FLOOR2.bills);
  });
});

describe('receipts, taxes and tax checks', () => {
  it('a sale with a receipt pays 24% tax; without, nothing, but the sale is counted', () => {
    const { srv, pl, startDay, make } = setup();
    startDay();
    const p = pl();
    const b = make(0, 'gym');
    const n = srv.addNpc('cust', 0);
    b.queue.push(n.id);
    srv.serve(b, n, 'kind');
    const gross = E.unitPrice(b);
    expect(b.register).toBe(net(gross));
    expect(p.today.taxes).toBe(Math.round(gross * TAX.rate));
    srv.receive('c0', { t: 'a', k: 'receipts', on: false });
    const n2 = srv.addNpc('cust', 0);
    b.queue.push(n2.id);
    srv.serve(b, n2, 'kind');
    expect(b.register).toBe(net(gross) + gross);
    expect(b.unprinted).toBe(1);
  });

  it('a tax check with more than 10 sales without receipt costs a fine', () => {
    const { srv, pl, startDay, make } = setup();
    startDay();
    const p = pl();
    const b = make(0, 'gym');
    b.unprinted = 11;
    b.inspectAt = srv.clock;
    const money = p.money;
    srv.tick(TICK);
    expect(p.money).toBe(money - TAX.fine);
    b.unprinted = 10;
    b.inspectAt = srv.clock;
    srv.tick(TICK);
    expect(p.money).toBe(money - TAX.fine);
  });
});

describe('business levels and luxury', () => {
  it('sales give experience; at level 10 the luxury upgrade brings customers and higher prices', () => {
    const { srv, pl, act, startDay, make } = setup();
    startDay();
    const p = pl();
    const b = make(0, 'gym');
    p.money = 50000;
    act(0, 'luxury');
    expect(b.luxury).toBeFalsy();
    act(0, 'price', { m: 3 });
    expect(b.priceMult).toBe(2);
    while (E.xpLevel(b.xp).level < 10) srv.addXp(b, 50);
    const attr = E.attractiveness(b, srv.day);
    act(0, 'luxury');
    expect(b.luxury).toBe(true);
    expect(E.attractiveness(b, srv.day)).toBeGreaterThan(attr * 1.9);
    act(0, 'price', { m: 3 });
    expect(b.priceMult).toBe(3);
    // luxury customers do not mind paying double
    expect(E.reviewStars({ kindness: 5, priceMult: 2, quality: 4, venue: 4, luxury: true }, () => 0.5)).toBe(5);
  });

  it('a kind answer at a fair price is a 5-star review even in a simple shop', () => {
    expect(E.reviewStars({ kindness: 5, priceMult: 1, quality: 3, venue: 2.4 }, () => 0.5)).toBe(5);
    expect(E.reviewStars({ kindness: 3, priceMult: 1, quality: 3, venue: 2.4 }, () => 0.5)).toBe(4);
  });
});

describe('branch upgrades', () => {
  it('the branch can be upgraded on its own: level, decor, second floor, alarm, guard', () => {
    const { srv, pl, act, startDay, make } = setup();
    startDay();
    const p = pl();
    const b = make(0, 'gym');
    p.money = 100000;
    const used = new Set([...srv.biz.values()].map((x) => x.plot));
    act(0, 'buyBranch', { plot: srv.city.plots.find((x) => !used.has(x.index)).index });
    const br = srv.biz.get(b.branchId);
    act(0, 'level', { site: 'branch' });
    act(0, 'decor', { id: 'plants', site: 'branch' });
    act(0, 'floor2', { site: 'branch' });
    act(0, 'alarm', { site: 'branch' });
    act(0, 'hire', { role: 'guard', site: 'branch' });
    expect(br.level).toBe(2);
    expect(br.decor).toContain('plants');
    expect(br.floors).toBe(2);
    expect(br.alarm).toBe(true);
    expect(br.guard).toBe(true);
    // the main shop is untouched
    expect(b.level).toBe(1);
    expect(b.decor).not.toContain('plants');
    expect(b.floors || 1).toBe(1);
    expect(b.alarm).toBeFalsy();
    expect(E.upcomingBills(b, br).floor).toBe(FLOOR2.bills);
  });
});

describe('police only chase what they see', () => {
  const hackSetup = (withCop) => {
    const env = setup();
    const { srv, pl, act, startDay, make } = env;
    startDay();
    const p = pl();
    make(0, 'gym');
    srv.police = [];
    srv.dispatchPolice = () => {};
    p.offers = [srv.makeOffer(p)];
    act(0, 'accept', { id: p.offers[0].id });
    if (withCop) srv.police.push(srv.makeOfficer(p.x + 6, p.z, 0));
    act(0, 'chStart', { kind: 'hack', target: 'phone' });
    return env;
  };

  it('hacking where no officer can see you: nobody comes', () => {
    const { srv, pl } = hackSetup(false);
    for (let i = 0; i < 20; i++) srv.tick(TICK);
    expect(pl().wanted).toBe(0);
  });

  it('hacking in front of an officer: you are wanted', () => {
    const { srv, pl } = hackSetup(true);
    for (let i = 0; i < 10; i++) srv.tick(TICK);
    expect(pl().wanted).toBeGreaterThanOrEqual(2);
  });

  it('out of sight, officers go where they saw you last, not where you are', () => {
    const { srv, pl, startDay, make } = setup();
    startDay();
    const p = pl();
    make(0, 'gym');
    srv.police = [];
    srv.dispatchPolice = () => {};
    const o = srv.makeOfficer(p.x + 8, p.z, 0);
    srv.police.push(o);
    srv.setWanted(p, 2, 'robbery');
    o.target = p.id; o.state = 'chase';
    srv.tick(TICK);
    const seenAt = [o.lastX, o.lastZ];
    // the suspect is suddenly far away behind the buildings
    p.x += 200; p.z += 200;
    for (let i = 0; i < 10; i++) srv.tick(TICK);
    expect(o.sees).toBe(false);
    expect(Math.hypot(o.lastX - p.x, o.lastZ - p.z)).toBeGreaterThan(150);
    void seenAt;
  });

  it('police cars are slower than any car a player can buy', () => {
    const fastestCop = POLICE.carSpeed + POLICE.carPerStar;
    for (const m of CAR_MODELS) expect(m.speed).toBeGreaterThan(fastestCop);
  });
});

describe('big jobs', () => {
  /** Accepts the big job and goes all the way to the loot: lockpick, inside, vault cracked with the phone. */
  const bigSetup = ({ branch }) => {
    const env = setup();
    const { srv, pl, act, startDay, make, run } = env;
    startDay();
    const p = pl();
    const b = make(0, 'gym');
    p.money = 20000;
    if (branch) {
      const used = new Set([...srv.biz.values()].map((x) => x.plot));
      act(0, 'buyBranch', { plot: srv.city.plots.find((x) => !used.has(x.index)).index });
    }
    srv.police = [];
    expect(p.bigOffer.reward).toBeGreaterThanOrEqual(5000);
    act(0, 'acceptBig');
    act(0, 'darkBuy', { item: 'pick' });
    const h = srv.houseOf(p.contract.house);
    p.x = h.fx; p.z = h.fz;
    act(0, 'pickStart');
    for (let i = 0; i < HEIST.pins; i++) act(0, 'pickPin', { ok: true });
    expect(p.scene).toBe('house');
    const [ox, oz] = houseOrigin(h.id);
    p.x = ox + HOUSE_SPOTS.vault[0]; p.z = oz + HOUSE_SPOTS.vault[1];
    act(0, 'chStart', { kind: 'crack', method: 'phone' });
    run(HEIST.crackPhone + 0.3);
    expect(p.contract.vaultOpen).toBe(true);
    p.x = ox + HOUSE_SPOTS.loot[0]; p.z = oz + HOUSE_SPOTS.loot[1];
    act(0, 'loot');
    expect(p.hasPackage).toBe(true);
    return { ...env, p, b, h, ox, oz };
  };

  it('done: the alarm goes off (3 stars) and the buyer pays $5,000 or more', () => {
    const { srv, p, act, run, ox, oz } = bigSetup({ branch: false });
    run(HEIST.alarmPhone + 0.3);
    expect(p.wanted).toBe(3);
    p.x = ox + HOUSE_SPOTS.exit[0]; p.z = oz + HOUSE_SPOTS.exit[1];
    act(0, 'houseExit');
    expect(p.scene).toBe('city');
    const reward = p.contract.reward, money = p.money;
    const drop = srv.city.drops.find((d) => d.id === p.contract.drop);
    p.x = drop.x; p.z = drop.z;
    act(0, 'deliver');
    expect(p.money).toBeGreaterThanOrEqual(money + reward);
    expect(reward).toBeGreaterThanOrEqual(5000);
  });

  it('caught with the loot and a branch: the branch is closed for good', () => {
    const { srv, p, b } = bigSetup({ branch: true });
    const brId = b.branchId;
    srv.arrest(p);
    expect(srv.biz.has(brId)).toBe(false);
    expect(b.branchId).toBe(null);
    expect(srv.biz.has(b.id)).toBe(true);
    expect(p.eliminated).toBeFalsy();
  });

  it('caught with the loot and only one building: the business is closed for good', () => {
    const { srv, p, b, inboxes } = bigSetup({ branch: false });
    srv.arrest(p);
    expect(srv.biz.has(b.id)).toBe(false);
    expect(p.eliminated).toBe(true);
    expect(inboxes[0].some((m) => m.t === 'eliminated' && m.reason === 'seized')).toBe(true);
  });
});

describe('side jobs pay more at higher levels', () => {
  it('+10% per business level, only for this game', () => {
    expect(E.jobLevelMult(1)).toBe(1);
    expect(E.jobLevelMult(10)).toBeCloseTo(1.9);
    const { srv, pl, startDay, make } = setup();
    startDay();
    const p = pl();
    const b = make(0, 'gym');
    while (E.xpLevel(b.xp).level < 10) srv.addXp(b, 50);
    expect(srv.jobMult(p)).toBeCloseTo(1.9);
    for (let i = 0; i < 5; i++) expect(srv.makeBigJob(p).reward).toBeGreaterThanOrEqual(5000 * 1.9);
    // a new game: a new business, level 1 again
    const fresh = setup();
    fresh.startDay();
    expect(fresh.srv.jobMult(fresh.pl())).toBe(1);
  });
});
