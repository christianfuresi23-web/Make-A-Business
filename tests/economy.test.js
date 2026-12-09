import { describe, it, expect } from 'vitest';
import {
  ratingOf, businessmanChance, ratingDemandMult, priceScore, reviewStars, billsDue,
  daysUntilBills, robberyAmount, hackPauseDays, customerRates, venueScore, qualityScore,
  isOpen, clampPrice, nextLevelCost, guardCost, quotaFor, dayEarnings, scoreOf,
} from '../src/sim/economy.js';

const biz = (o = {}) => ({ id: 'b1', type: 'beauty', level: 1, decor: [], priceMult: 1, reviews: [], ownerOnline: true, ...o });
const reviews = (...stars) => stars.map((s) => ({ s }));

describe('rating', () => {
  it('is null without reviews and averages to one decimal', () => {
    expect(ratingOf([])).toBe(null);
    expect(ratingOf(reviews(5, 4, 4))).toBe(4.3);
  });
  it('only counts the last 30 reviews', () => {
    const r = [...reviews(...Array(40).fill(1)), ...reviews(...Array(30).fill(5))];
    expect(ratingOf(r)).toBe(5);
  });
});

describe('businessman spawn chance (design table)', () => {
  it.each([
    [5.0, 0.12], [4.9, 0.10], [4.8, 0.08], [4.7, 0.05], [4.6, 0.05],
    [4.5, 0.02], [4.4, 0.02], [4.2, 0.01], [4.0, 0.01], [3.9, 0.001], [1.0, 0.001],
  ])('rating %s -> %s', (r, p) => expect(businessmanChance(r)).toBe(p));
  it('treats no reviews as 4 stars', () => expect(businessmanChance(null)).toBe(0.01));
});

describe('customers follow reviews', () => {
  it('more stars bring more customers', () => {
    expect(ratingDemandMult(5)).toBeGreaterThan(ratingDemandMult(4));
    expect(ratingDemandMult(4)).toBeGreaterThan(ratingDemandMult(3));
  });
  it('rivals of the same type split customers by reputation', () => {
    const good = biz({ id: 'good', reviews: reviews(5, 5, 5) });
    const bad = biz({ id: 'bad', reviews: reviews(2, 2, 3) });
    const rates = customerRates([good, bad], 1);
    expect(rates.good).toBeGreaterThan(rates.bad * 2);
    const alone = customerRates([biz({ id: 'good', reviews: reviews(5, 5, 5) })], 1);
    expect(alone.good).toBeGreaterThan(rates.good);
  });
  it('closed or paused businesses get no customers', () => {
    const rates = customerRates([biz({ id: 'p', pausedUntil: 3 }), biz({ id: 'o', ownerOnline: false })], 2);
    expect(rates.p).toBeUndefined();
    expect(rates.o).toBeUndefined();
    expect(isOpen(biz({ pausedUntil: 3 }), 4)).toBe(true);
  });
});

describe('reviews', () => {
  it('kind, cheap, high quality, nice venue -> 5 stars', () => {
    expect(reviewStars({ kindness: 5, priceMult: 0.8, quality: 5, venue: 5 }, () => 0.5)).toBe(5);
  });
  it('rude and expensive -> bad review', () => {
    expect(reviewStars({ kindness: 1, priceMult: 2, quality: 3, venue: 2.4 }, () => 0.5)).toBeLessThanOrEqual(2);
  });
  it('waiting too long costs stars', () => {
    const base = { kindness: 5, priceMult: 1, quality: 4, venue: 4 };
    expect(reviewStars({ ...base, waited: 60 }, () => 0.5)).toBeLessThan(reviewStars(base, () => 0.5));
  });
  it('price score: normal 4.5, cheap 5, very expensive 1', () => {
    expect(priceScore(1)).toBe(4.5);
    expect(priceScore(0.5)).toBe(5);
    expect(priceScore(2)).toBe(1);
  });
  it('upgrades raise venue and quality', () => {
    expect(venueScore(biz({ level: 3, decor: ['plants', 'ac'] }))).toBeGreaterThan(venueScore(biz()));
    expect(qualityScore(biz({ decor: ['equipment'] }))).toBeGreaterThan(qualityScore(biz()));
  });
});

describe('bills', () => {
  it('beauty pays cashier 500, products 150 and rent 300 every 5 days', () => {
    expect(billsDue(biz({ cashier: true }), 4)).toBe(null);
    expect(billsDue(biz({ cashier: true }), 5)).toEqual({ rent: 300, products: 150, cashier: 500, courier: 0, floor: 0, branch: 0, total: 950 });
    expect(billsDue(biz(), 10).total).toBe(450);
  });

  it('a courier, a second floor and a branch add to the bills', () => {
    const b = biz({ courier: true, floors: 2, branchId: 'B9' });
    const bills = billsDue(b, 5);
    expect(bills.courier).toBe(350);
    expect(bills.floor).toBe(150);
    expect(bills.branch).toBe(300 + 500); // rent + the clerk of the branch
    expect(bills.total).toBe(300 + 150 + 350 + 150 + 800);
  });
  it('days until bills', () => {
    expect(daysUntilBills(1)).toBe(4);
    expect(daysUntilBills(5)).toBe(0);
    expect(daysUntilBills(6)).toBe(4);
  });
  it('guards cost 300 per day', () => {
    expect(guardCost(biz({ guard: true }))).toBe(300);
    expect(guardCost(biz())).toBe(0);
  });
});

describe('crime', () => {
  it('a robbery takes 50% of the register', () => {
    expect(robberyAmount(1000)).toBe(500);
    expect(robberyAmount(0)).toBe(0);
  });
  it('hacking arrests pause the business 1, 3 or 5 days', () => {
    expect(hackPauseDays('data', 'kid')).toBe(1);
    expect(hackPauseDays('bank', 'kid')).toBe(1);
    expect(hackPauseDays('bank', 'mafia')).toBe(3);
    expect(hackPauseDays('gov', 'spy')).toBe(5);
  });
});

describe('misc', () => {
  it('prices are clamped between 50% and 200%', () => {
    expect(clampPrice(3)).toBe(2);
    expect(clampPrice(0.1)).toBe(0.5);
  });
  it('level costs', () => {
    expect(nextLevelCost(1)).toBe(1200);
    expect(nextLevelCost(5)).toBe(null);
  });
});

describe('daily quota and leaderboard', () => {
  it('starts at 150, grows by 40 a day and stops at 600', () => {
    expect(quotaFor(1)).toBe(150);
    expect(quotaFor(2)).toBe(190);
    expect(quotaFor(5)).toBe(310);
    expect(quotaFor(40)).toBe(600);
  });
  it('earnings are sales + side jobs - stolen', () => {
    expect(dayEarnings({ sales: 300, crime: 80, stolen: 100 })).toBe(280);
    expect(dayEarnings({ sales: 0, crime: 0, stolen: 50 })).toBe(0);
  });
  it('points mix money, stars and tokens; stars count fully after 3 reviews', () => {
    expect(scoreOf({ money: 450, stars: 4.5, nStars: 10, tokens: 10 })).toBe(45 + 90 + 50);
    expect(scoreOf({ money: 450, stars: 4.5, nStars: 1, tokens: 0 })).toBe(45 + 30);
    expect(scoreOf({ money: 100 })).toBe(10);
  });
});
