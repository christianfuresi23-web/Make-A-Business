// Pure economy rules (unit tested). No randomness inside unless a rand() is passed in.
import {
  BUSINESS_TYPES, LEVELS, DECOR, REVIEW_WINDOW, BILL_PERIOD_DAYS, GUARD_COST_PER_DAY,
  ROBBERY_SHARE, HACK_PACKAGES, HACK_CLIENTS, PRICE_MIN, PRICE_MAX, QUOTA, SCORE, DELIVERY, FLOOR2, XP, LUXURY, DEMAND_BOOST, JOB_LEVEL_BONUS,
} from '../config.js';
import { clamp } from '../util.js';

const decorById = Object.fromEntries(DECOR.map((d) => [d.id, d]));

/** Average of the last REVIEW_WINDOW reviews, rounded to 0.1. null when there are no reviews. */
export function ratingOf(reviews) {
  if (!reviews || reviews.length === 0) return null;
  const last = reviews.slice(-REVIEW_WINDOW);
  const avg = last.reduce((s, r) => s + r.s, 0) / last.length;
  return Math.round(avg * 10) / 10;
}

/** Chance that a customer is a businessman (gives gold tokens). Table from the game design. */
export function businessmanChance(rating) {
  const r = rating == null ? 4.0 : Math.round(rating * 10) / 10;
  if (r >= 5.0) return 0.12;
  if (r >= 4.9) return 0.10;
  if (r >= 4.8) return 0.08;
  if (r >= 4.6) return 0.05;
  if (r >= 4.4) return 0.02;
  if (r >= 4.0) return 0.01;
  return 0.001;
}

/** More stars -> more customers. 3.0 = x0.5, 4.0 = x1, 4.5 = x1.45, 5.0 = x1.9. */
export function ratingDemandMult(rating) {
  const r = rating == null ? 4.0 : rating;
  return r >= 4 ? 1 + (r - 4) * 0.9 : Math.max(0.15, 0.5 * r - 1);
}

/** Luxury customers expect to pay double: the price feels like half of it. */
const feltPrice = (priceMult, luxury) => (luxury ? Math.max(0.5, priceMult / 2) : priceMult);

/** How fair the price feels to a customer (1..5). Normal price = 4.5 stars. */
export function priceScore(priceMult) {
  return clamp(4.5 - (priceMult - 1) * 4, 1, 5);
}

/** Cheaper shops attract more customers. */
export function priceAttract(priceMult) {
  return clamp(1 / Math.pow(priceMult, 0.8), 0.4, 1.6);
}

export function clampPrice(m, luxury = false) {
  return clamp(Math.round(m * 20) / 20, PRICE_MIN, luxury ? LUXURY.priceMax : PRICE_MAX);
}

/** Side jobs pay more at higher business levels: x1 at level 1, x1.9 at level 10. */
export function jobLevelMult(level = 1) { return 1 + JOB_LEVEL_BONUS * Math.max(0, level - 1); }

/** Business experience: level from total XP (level n -> n+1 needs XP.perLevel * n). */
export function xpLevel(xp = 0) {
  let level = 1, left = Math.max(0, xp);
  while (left >= XP.perLevel * level) { left -= XP.perLevel * level; level++; }
  return { level, into: Math.floor(left), need: XP.perLevel * level };
}

export function levelInfo(level) {
  return LEVELS[clamp(level, 1, LEVELS.length) - 1];
}

export function decorSum(biz, key) {
  return (biz.decor || []).reduce((s, id) => s + (decorById[id]?.[key] || 0), 0);
}

/** Venue score 1..5 (how nice the place looks). */
export function venueScore(biz) {
  return clamp(levelInfo(biz.level).venue + decorSum(biz, 'venue') + ((biz.floors || 1) >= 2 ? FLOOR2.venue : 0), 1, 5);
}

/** Quality score 1..5. */
export function qualityScore(biz, day = 1) {
  let q = 3 + levelInfo(biz.level).quality + decorSum(biz, 'quality');
  if (biz.boosts?.premiumUntil >= day) q += 1;
  if (biz.boosts?.antivirusUntil >= day) q += 0.5;
  return clamp(q, 1, 5);
}

export function patienceSeconds(biz) {
  return 26 * (1 + decorSum(biz, 'patience'));
}

export function queueCapacity(biz) {
  return Math.min(8, levelInfo(biz.level).capacity + ((biz.floors || 1) >= 2 ? 1 : 0) + (biz.luxury ? 1 : 0));
}

export function unitPrice(biz) {
  return Math.round(BUSINESS_TYPES[biz.type].price * (biz.priceMult || 1));
}

/** Is the business able to receive customers today? */
export function isOpen(biz, day) {
  const t = BUSINESS_TYPES[biz.type];
  if (t.kind !== 'shop' && t.kind !== 'taxi') return false;
  if (!biz.ownerOnline) return false;
  if (biz.closed) return false;
  if (biz.pausedUntil && biz.pausedUntil >= day) return false;
  return true;
}

/** Attractiveness used both for demand and to split customers between rivals. */
export function attractiveness(biz, day = 1) {
  let a = levelInfo(biz.level).demand;
  a *= 1 + decorSum(biz, 'demand');
  if ((biz.floors || 1) >= 2) a *= 1 + FLOOR2.demand;
  a *= ratingDemandMult(ratingOf(biz.reviews));
  a *= priceAttract(feltPrice(biz.priceMult || 1, biz.luxury));
  if (biz.luxury) a *= LUXURY.demand;
  a *= 1 + XP.demandPerLevel * (xpLevel(biz.xp).level - 1);
  if (biz.boosts?.flyersDay === day) a *= 1.5;
  if (biz.boosts?.contactsDay === day) a *= 1.25;
  if (biz.boosts?.shineDay === day) a *= 1.05;
  return a;
}

/**
 * Customers per day for every open business. Businesses of the same type are rivals:
 * the market grows a little with more shops but is split by attractiveness (reviews,
 * level, price and everything the owner did).
 */
export function customerRates(businesses, day = 1) {
  const byType = {};
  for (const b of businesses) {
    if (!isOpen(b, day)) continue;
    (byType[b.type] ||= []).push(b);
  }
  const out = {};
  for (const [type, list] of Object.entries(byType)) {
    const demand = BUSINESS_TYPES[type].demand;
    const k = list.length;
    const attr = list.map((b) => attractiveness(b, day));
    // Market size grows with the number of shops and their average appeal...
    const mean = attr.reduce((s, v) => s + v, 0) / k;
    const market = DEMAND_BOOST * demand * (1 + 0.4 * (k - 1)) * mean;
    // ...but the best-reviewed shop takes a bigger slice (squared weights).
    const sq = attr.map((a) => a * a);
    const sqSum = sq.reduce((s, v) => s + v, 0) || 1;
    list.forEach((b, i) => { out[b.id] = market * (sq[i] / sqSum); });
  }
  return out;
}

/**
 * Stars a customer gives (1..5). kindness: 1 (rude) .. 5 (very kind).
 * Weights: kindness 35%, price 20%, quality 25%, venue 20%; waiting too long costs stars.
 */
export function reviewStars({ kindness, priceMult, quality, venue, waited = 0, luxury = false }, rand = Math.random) {
  // a kind answer at a fair price and no long wait is a 5-star visit, even in a simple shop
  let raw = 0.5 * kindness + 0.2 * priceScore(feltPrice(priceMult, luxury)) + 0.15 * quality + 0.15 * venue + 0.3;
  if (waited > 40) raw -= 1;
  else if (waited > 20) raw -= 0.5;
  else raw += 0.25;
  raw += (rand() - 0.5) * 0.5;
  return clamp(Math.round(raw), 1, 5);
}

export const KINDNESS = { kind: 5, neutral: 3, rude: 1, cashier: 3.6 };

/** Bills for a business at the end of `day`, or null if nothing is due today. */
export function billsDue(biz, day, branch = null) {
  if (day % BILL_PERIOD_DAYS !== 0) return null;
  return upcomingBills(biz, branch);
}

export function daysUntilBills(day) {
  const r = day % BILL_PERIOD_DAYS;
  return r === 0 ? 0 : BILL_PERIOD_DAYS - r;
}

/** Every BILL_PERIOD_DAYS: rent, products, staff, plus the courier, the second floor and a branch (rent + its clerk). */
export function upcomingBills(biz, branch = null) {
  const t = BUSINESS_TYPES[biz.type];
  const out = {
    rent: t.rent, products: t.products, cashier: biz.cashier ? t.cashier : 0,
    courier: biz.courier ? DELIVERY.courierCost : 0,
    floor: ((biz.floors || 1) >= 2 ? FLOOR2.bills : 0) + ((branch?.floors || 1) >= 2 ? FLOOR2.bills : 0),
    branch: biz.branchId ? t.rent + t.cashier : 0,
  };
  out.total = out.rent + out.products + out.cashier + out.courier + out.floor + out.branch;
  return out;
}

export function guardCost(biz) {
  return biz.guard ? GUARD_COST_PER_DAY : 0;
}

/** Thieves take 50% of what is in the register. */
export function robberyAmount(register) {
  return Math.floor(Math.max(0, register) * ROBBERY_SHARE);
}

/** Pause after a hacking arrest: 1, 3 or 5 days depending on what and to whom. */
export function hackPauseDays(pkgId, clientId) {
  const p = HACK_PACKAGES.find((x) => x.id === pkgId);
  const c = HACK_CLIENTS.find((x) => x.id === clientId);
  const risk = (p?.risk || 0) + (c?.risk || 0);
  if (risk <= 1) return 1;
  if (risk === 2) return 3;
  return 5;
}

export function hackReward(pkgId, clientId, isHacker, rand = Math.random) {
  const p = HACK_PACKAGES.find((x) => x.id === pkgId);
  const c = HACK_CLIENTS.find((x) => x.id === clientId);
  const base = p.reward[0] + (p.reward[1] - p.reward[0]) * rand();
  return Math.round((base * c.mult * (isHacker ? 2 : 1)) / 10) * 10;
}

/** Next building level purchase cost, or null at max level. */
export function nextLevelCost(level) {
  if (level >= LEVELS.length) return null;
  return LEVELS[level].cost;
}

export function netWorth(player, biz) {
  let w = player.money;
  if (biz) {
    for (let l = 2; l <= biz.level; l++) w += LEVELS[l - 1].cost * 0.5;
    w += decorSum(biz, 'cost') * 0.5;
  }
  return Math.round(w);
}

/** The minimum a business must earn on `day`: $150 on day 1, +$40 a day, never more than $600. */
export function quotaFor(day) {
  return Math.min(QUOTA.max, QUOTA.base + QUOTA.perDay * Math.max(0, day - 1));
}

/** What counts for the quota: sales and side jobs, minus what thieves took from the register. */
export function dayEarnings(today) {
  return Math.max(0, Math.round((today?.sales || 0) + (today?.crime || 0) - (today?.stolen || 0)));
}

/**
 * Leaderboard points from money, stars and gold tokens. Stars only count fully after a few reviews.
 * Day board: money = earned today, stars = today's reviews. Overall: money = balance, stars = rating.
 */
export function scoreOf({ money = 0, stars = null, nStars = 0, tokens = 0 }) {
  const starPts = stars == null ? 0 : stars * SCORE.perStar * Math.min(1, nStars / SCORE.fullStarsAt);
  return Math.round(Math.max(0, money) * SCORE.perDollar + starPts + tokens * SCORE.perToken);
}
