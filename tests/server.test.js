import { describe, it, expect } from 'vitest';
import { GameServer, TICK } from '../src/sim/server.js';
import { NET_VERSION, VAN_COUNTDOWN, RIDE_SECONDS, START_MONEY, PICKUP_SECONDS } from '../src/config.js';
import { quotaFor } from '../src/sim/economy.js';
import { plotToWorld, BIZ } from '../src/sim/citygen.js';

function setup({ bots = 2, dayLength = 40 } = {}) {
  let saved = null;
  const srv = new GameServer({ seed: 7, dayLength, onSave: (s) => { saved = s; } });
  // these tests are about shops: a dealer (wanted from the start) or a taxi would change the flow
  const assign = srv.assignBusiness.bind(srv);
  srv.assignBusiness = (p) => { const b = assign(p); if (b && ['dealer', 'taxi'].includes(b.type)) b.type = 'farmer'; return b; };
  const inbox = [];
  srv.connect('local', (m) => inbox.push(m), { host: true });
  srv.receive('local', { t: 'hello', v: NET_VERSION, profile: { id: 'prof-host', name: 'Host' } });
  for (let i = 0; i < bots; i++) srv.addBot();
  const run = (sec) => { for (let i = 0; i < Math.round(sec / TICK); i++) srv.tick(TICK); };
  const me = () => [...srv.players.values()].find((p) => p.profileId === 'prof-host');
  return { srv, inbox, run, me, getSaved: () => saved };
}

describe('game flow', () => {
  it('lobby -> van countdown -> ride -> day, with a random business for everyone', () => {
    const { srv, inbox, run, me } = setup();
    expect(inbox.find((m) => m.t === 'welcome')).toBeTruthy();
    expect(srv.phase).toBe('lobby');
    srv.receive('local', { t: 'a', k: 'van', in: true });
    run(VAN_COUNTDOWN + 0.2);
    expect(srv.phase).toBe('ride');
    run(RIDE_SECONDS + 0.2);
    expect(srv.phase).toBe('day');
    for (const p of srv.players.values()) expect(p.bizId).toBeTruthy();
    expect(me().money).toBe(START_MONEY);
    expect(srv.npcs.size).toBeGreaterThan(20);
    expect(srv.police.length).toBeGreaterThanOrEqual(6);
  });

  it('bot businesses get customers, reviews and money over a day; the day ends with a save', () => {
    const { srv, run, getSaved } = setup({ bots: 3, dayLength: 120 });
    srv.receive('local', { t: 'a', k: 'van', in: true });
    run(VAN_COUNTDOWN + RIDE_SECONDS + 0.5);
    const bots = [...srv.players.values()].filter((p) => p.bot);
    run(121);
    // 20:00: the van comes to pick everyone up in front of their shop
    expect(srv.phase).toBe('pickup');
    const reviews = bots.reduce((s, p) => s + (srv.bizOf(p)?.reviews.length || 0), 0);
    expect(reviews).toBeGreaterThan(3);
    expect(bots.some((p) => p.money > START_MONEY)).toBe(true);
    run(PICKUP_SECONDS + 0.5);
    expect(srv.phase).toBe('lobby');
    expect(srv.day).toBe(2);
    expect(getSaved()).toBeTruthy();
    expect(getSaved().day).toBe(2);
  });

  it('unpaid bills on day 5 mean bankruptcy and elimination', () => {
    const { srv, inbox, run, me } = setup({ bots: 0, dayLength: 20 });
    srv.day = 5;
    srv.receive('local', { t: 'a', k: 'van', in: true });
    run(VAN_COUNTDOWN + RIDE_SECONDS + 0.5);
    me().money = 10;
    run(21);
    const sum = inbox.filter((m) => m.t === 'summary').pop();
    expect(sum.reason).toBe('bankrupt');
    run(PICKUP_SECONDS + 0.5);
    expect(me().eliminated).toBe(true);
    expect(me().bizId).toBe(null);
    srv.receive('local', { t: 'a', k: 'newBiz' });
    expect(me().eliminated).toBe(false);
    expect(me().money).toBe(START_MONEY);
  });

  it('a robbery takes 50% of the register and makes the thief wanted', () => {
    const { srv, run, me } = setup({ bots: 1, dayLength: 400 });
    srv.receive('local', { t: 'a', k: 'van', in: true });
    run(VAN_COUNTDOWN + RIDE_SECONDS + 0.5);
    const bot = [...srv.players.values()].find((p) => p.bot);
    const target = srv.bizOf(bot);
    target.register = 800;
    const plot = srv.city.plots[target.plot];
    const [rx, rz] = plotToWorld(plot, BIZ.register[0] + 0.6, BIZ.register[1] - 1.2);
    const p = me();
    p.x = rx; p.z = rz;
    srv.receive('local', { t: 'a', k: 'chStart', kind: 'rob', target: target.id });
    expect(p.channel?.kind).toBe('rob');
    run(5);
    // the money goes straight to the wallet; while the police chase you it can be confiscated
    expect(p.money).toBe(START_MONEY + 400);
    expect(p.loot).toBe(400);
    expect(target.register).toBe(400);
    expect(target.robbedToday).toBe(true);
    expect(p.wanted).toBeGreaterThanOrEqual(2);
    // only one robbery per business per day
    srv.receive('local', { t: 'a', k: 'chStart', kind: 'rob', target: target.id });
    expect(p.channel).toBe(null);
  });

  it('answering customers kindly earns money and good reviews', () => {
    const { srv, run, me } = setup({ bots: 0, dayLength: 400 });
    srv.receive('local', { t: 'a', k: 'van', in: true });
    run(VAN_COUNTDOWN + RIDE_SECONDS + 0.5);
    const p = me();
    const b = srv.bizOf(p);
    b.type = 'beauty';
    const plot = srv.city.plots[b.plot];
    [p.x, p.z] = plotToWorld(plot, ...BIZ.owner);
    srv.spawnCustomer(b);
    let served = 0;
    for (let i = 0; i < 1200 && served === 0; i++) {
      srv.tick(TICK);
      const front = srv.frontCustomer(b);
      if (front) { srv.receive('local', { t: 'a', k: 'answer', npc: front.id, tone: 'kind' }); served = b.reviews.length; }
    }
    expect(served).toBe(1);
    expect(b.register).toBeGreaterThan(0);
    expect(b.reviews[0].s).toBeGreaterThanOrEqual(3);
  });

  it('saves and reloads businesses and money', () => {
    const { srv, run, getSaved, me } = setup({ bots: 2, dayLength: 15 });
    srv.receive('local', { t: 'a', k: 'van', in: true });
    run(VAN_COUNTDOWN + RIDE_SECONDS + 5);
    me().today.sales = 1000; // made the quota
    run(11 + PICKUP_SECONDS);
    const save = getSaved();
    const srv2 = new GameServer({ save });
    expect(srv2.day).toBe(2);
    expect(srv2.biz.size).toBe(srv.biz.size);
    const inbox = [];
    srv2.connect('x', (m) => inbox.push(m), { host: true });
    srv2.receive('x', { t: 'hello', v: NET_VERSION, profile: { id: 'prof-host', name: 'Host' } });
    const host = [...srv2.players.values()].find((p) => p.profileId === 'prof-host');
    expect(host.bizId).toBeTruthy();
    expect(srv2.biz.get(host.bizId).ownerOnline).toBe(true);
  });

  it('missing the daily quota is game over, making it keeps you in', () => {
    const { srv, inbox, run, me } = setup({ bots: 0, dayLength: 20 });
    srv.receive('local', { t: 'a', k: 'van', in: true });
    run(VAN_COUNTDOWN + RIDE_SECONDS + 0.5);
    me().today.sales = quotaFor(1) - 10;
    run(21);
    let sum = inbox.filter((m) => m.t === 'summary').pop();
    expect(sum.quota).toBe(150);
    expect(sum.reason).toBe('quota');
    run(PICKUP_SECONDS + 0.5);
    expect(me().eliminated).toBe(true);
    // a new businessman, day 2: this time the quota is made
    srv.receive('local', { t: 'a', k: 'newBiz' });
    srv.receive('local', { t: 'a', k: 'van', in: true });
    run(VAN_COUNTDOWN + RIDE_SECONDS + 0.5);
    me().today.sales = quotaFor(2);
    run(21);
    sum = inbox.filter((m) => m.t === 'summary').pop();
    expect(sum.quota).toBe(190);
    expect(sum.reason).toBe(null);
    expect(sum.dayBoard[0].name).toBe('Host');
  });

  it('pickpocketing pays at once; reviews about crime only come with an arrest', () => {
    const { srv, run, me } = setup({ bots: 0, dayLength: 400 });
    srv.receive('local', { t: 'a', k: 'van', in: true });
    run(VAN_COUNTDOWN + RIDE_SECONDS + 0.5);
    const p = me();
    const b = srv.bizOf(p);
    b.type = 'beauty';
    srv.police = []; // nobody watching
    srv.rng.chance = () => true; // ...but the victim notices
    const n = [...srv.npcs.values()].find((x) => x.kind === 'ped');
    n.items = [{ id: 'wallet', v: 60 }];
    n.path = null; p.x = n.x + 1; p.z = n.z;
    srv.receive('local', { t: 'a', k: 'chStart', kind: 'pick', target: n.id });
    srv.tick(TICK);
    for (let i = 0; i < 20; i++) { n.x = p.x - 1; n.z = p.z; srv.updateChannels(TICK); }
    expect(p.money).toBe(START_MONEY + 60);
    expect(p.wanted).toBe(1);
    expect(b.reviews.length).toBe(0);
    expect(srv.police.some((o) => o.target === p.id)).toBe(true);
    srv.arrest(p);
    expect(b.reviews.map((r) => r.k)).toEqual(['r.arrested']);
    expect(p.money).toBe(START_MONEY + 60 - 60 - 200); // money seized + fine
  });

  it('rejects a different network version and an 11th player', () => {
    const srv = new GameServer({ seed: 3 });
    const inbox = [];
    srv.connect('a', (m) => inbox.push(m));
    srv.receive('a', { t: 'hello', v: 999, profile: { id: 'x' } });
    expect(inbox[0]).toEqual({ t: 'reject', reason: 'version' });
    for (let i = 0; i < 10; i++) {
      srv.connect('c' + i, () => {});
      srv.receive('c' + i, { t: 'hello', v: NET_VERSION, profile: { id: 'pp' + i, name: 'P' + i } });
    }
    const out = [];
    srv.connect('late', (m) => out.push(m));
    srv.receive('late', { t: 'hello', v: NET_VERSION, profile: { id: 'late', name: 'Late' } });
    expect(out[0]).toEqual({ t: 'reject', reason: 'full' });
  });
});
