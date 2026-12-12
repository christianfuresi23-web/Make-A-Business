// Game data and balance. Every number that shapes the economy lives here so it can be tuned in one place.

export const GAME_VERSION = '0.8.0';
export const NET_VERSION = 9;
export const MAX_PLAYERS = 10;
export const MAX_SLOTS = 3;
export const DEFAULT_BOTS = 3;

export const START_MONEY = 2500;
export const DAY_START_MIN = 8 * 60; // 08:00
export const DAY_END_MIN = 20 * 60; // 20:00
export const DAY_REAL_SECONDS = 420; // one game day lasts 7 real minutes
export const BILL_PERIOD_DAYS = 5; // rent, products and cashier are paid every 5 days
export const GUARD_COST_PER_DAY = 300;
export const ALARM_COST = 500;
export const TOKENS_PER_BUSINESSMAN = 10;
export const VAN_COUNTDOWN = 5; // starts when every player in the lobby is inside the van
export const RIDE_SECONDS = 7; // the van leaves the lobby (about 3 s), then drives up to your shop
export const PICKUP_SECONDS = 8; // at 20:00 the van picks everyone up in front of their shop

// Daily quota: every business must earn at least this much each day (sales + side jobs - what was stolen).
// Missing it means game over. Days the business is closed by the police don't count.
export const QUOTA = { base: 150, perDay: 40, max: 600, lateStartMin: 10 * 60 };
// Leaderboard points: money, reviews and gold tokens.
export const SCORE = { perDollar: 0.1, perStar: 20, perToken: 5, fullStarsAt: 3 };
export const REVIEW_WINDOW = 30; // rating = average of the last N reviews
export const ROBBERY_SHARE = 0.5; // a thief steals 50% of the register
export const MAX_ROBBERIES_PER_BUSINESS_PER_DAY = 1;
export const PRICE_MIN = 0.5;
export const PRICE_MAX = 2.0;

// Each business type. price = base price per customer, demand = customers per day
// at rating 4.0 and level 1 with no rivals. rent/products/cashier are paid every BILL_PERIOD_DAYS.
export const BUSINESS_TYPES = {
  carwash:   { icon: 'carwash', color: '#3aa7ff', price: 30,  demand: 14, rent: 250, products: 120, cashier: 400, kind: 'shop', buff: 'shine' },
  telephony: { icon: 'telephony', color: '#7b61ff', price: 45,  demand: 10, rent: 300, products: 200, cashier: 450, kind: 'shop', buff: 'radar' },
  computer:  { icon: 'computer', color: '#2ec4b6', price: 60,  demand: 8,  rent: 350, products: 250, cashier: 450, kind: 'shop', buff: 'gamingpc' },
  hacking:   { icon: 'hacking', color: '#39ff6a', price: 0,   demand: 0,  rent: 200, products: 100, cashier: 0,   kind: 'hacker', illegal: true, buff: 'cleanrecord' },
  cyber:     { icon: 'cyber', color: '#00b4d8', price: 80,  demand: 6,  rent: 400, products: 100, cashier: 500, kind: 'shop', buff: 'antivirus' },
  cardealer: { icon: 'cardealer', color: '#ff7a1a', price: 120, demand: 4,  rent: 500, products: 300, cashier: 500, kind: 'shop', buff: 'usedcar' },
  thief:     { icon: 'thief', color: '#6b6b7b', price: 0,   demand: 0,  rent: 150, products: 0,   cashier: 0,   kind: 'thief', illegal: true, buff: 'lockpick' },
  farmer:    { icon: 'farmer', color: '#e63946', price: 20,  demand: 20, rent: 150, products: 150, cashier: 350, kind: 'shop', buff: 'healthyfood' },
  lawyer:    { icon: 'lawyer', color: '#8d6e63', price: 90,  demand: 5,  rent: 400, products: 80,  cashier: 500, kind: 'shop', buff: 'legal' },
  beauty:    { icon: 'beauty', color: '#ff6fb5', price: 40,  demand: 11, rent: 300, products: 150, cashier: 500, kind: 'shop', buff: 'charm' },
  gym:       { icon: 'gym', color: '#ffbe0b', price: 35,  demand: 13, rent: 350, products: 120, cashier: 450, kind: 'shop', buff: 'fitness' },
  scam:      { icon: 'scam', color: '#9e9e9e', price: 70,  demand: 9,  rent: 250, products: 80,  cashier: 400, kind: 'shop', illegal: true, buff: 'contacts' },
  // v0.3
  mechanic:  { icon: 'mechanic', color: '#f77f00', price: 65,  demand: 8,  rent: 350, products: 200, cashier: 450, kind: 'shop', buff: 'tuneup' },
  taxi:      { icon: 'taxi', color: '#ffcc00', price: 0,   demand: 9,  rent: 250, products: 200, cashier: 400, kind: 'taxi', buff: 'ride' },
  dealer:    { icon: 'dealer', color: '#3d405b', price: 0,   demand: 0,  rent: 300, products: 250, cashier: 0,   kind: 'dealer', illegal: true, buff: null },
};
export const BUSINESS_IDS = Object.keys(BUSINESS_TYPES);
// Bots never get businesses that only work through crimes or driving.
export const BOT_BUSINESS_IDS = BUSINESS_IDS.filter((id) => !['hacking', 'thief', 'dealer', 'taxi'].includes(id));

// Home deliveries for shops: the owner takes the order at the till and drives/walks it to a house; a courier does it alone.
export const DELIVERY = { every: [70, 110], max: 2, time: 150, mult: 1.7, fee: 15, courierCost: 350, courierDelay: 4, courierSpeed: 7, courierCut: 0.85 };
// Taxi: bookings at the office counter and calls from the phone; the fare depends on the distance.
export const TAXI = { every: [45, 75], max: 3, wait: 150, base: 22, perMeter: 0.24, minTrip: 110, maxTrip: 320, pickRange: 6, dropRange: 9 };
// Mechanic: broken-down cars in town (hold E to fix them).
export const MECH = { every: [65, 95], fixTime: 4, reward: [110, 170], until: 170, ownFix: 3 };
// Drug dealer: buyers wait around town; 5x a normal job, 2 police stars at the start of every day.
export const DEAL = { every: [16, 28], max: 2, time: 2, reward: [190, 290], startStars: 2, startDelay: 6, notice: 0.3, until: 120 };
// A second location bought with a contract; and the second floor upgrade.
export const BRANCH = { price: 4000 };
export const FLOOR2 = { cost: 3000, bills: 150, minLevel: 2, demand: 0.12, venue: 0.3 };

// Building levels: venue score (1..5) and other effects. cost = price to reach that level.
export const LEVELS = [
  { cost: 0,     venue: 2.4, quality: 0.0, demand: 1.0,  capacity: 4 },
  { cost: 1200,  venue: 3.1, quality: 0.3, demand: 1.15, capacity: 5 },
  { cost: 3000,  venue: 3.8, quality: 0.6, demand: 1.3,  capacity: 6 },
  { cost: 7000,  venue: 4.4, quality: 0.9, demand: 1.5,  capacity: 7 },
  { cost: 15000, venue: 5.0, quality: 1.2, demand: 1.75, capacity: 8 },
];

// Single upgrades bought from the phone's Building app (Roblox-tycoon style, but from the phone).
export const DECOR = [
  { id: 'plants',    icon: 'plants', cost: 250,  venue: 0.15 },
  { id: 'speakers',  icon: 'speakers', cost: 400,  venue: 0.15, kindness: 0.3 },
  { id: 'neon',      icon: 'neon', cost: 600,  demand: 0.10 },
  { id: 'tv',        icon: 'tv', cost: 700,  venue: 0.15, demand: 0.05 },
  { id: 'waiting',   icon: 'waiting', cost: 800,  venue: 0.2, patience: 0.5 },
  { id: 'ac',        icon: 'ac', cost: 1000, venue: 0.25 },
  { id: 'parking',   icon: 'parking', cost: 1500, demand: 0.15 },
  { id: 'equipment', icon: 'equipment', cost: 2000, quality: 0.8 },
];

// Gold-token shop in the lobby. Effects are applied by the server when the item is used.
export const SHOP_ITEMS = [
  { id: 'flyers',     icon: 'flyers', cost: 15 },
  { id: 'influencer', icon: 'influencer', cost: 25 },
  { id: 'cash',       icon: 'cash', cost: 20 },
  { id: 'premium',    icon: 'premium', cost: 15 },
  { id: 'shoes',      icon: 'shoes', cost: 10 },
  { id: 'lawyer',     icon: 'lawyerItem', cost: 30 },
  { id: 'mask',       icon: 'mask', cost: 12 },
  { id: 'alarmkit',   icon: 'alarmkit', cost: 12 },
];

// What a player gets when buying from another player's business (players can't leave reviews).
export const PLAYER_BUFFS = {
  shine:       { icon: 'shine', days: 1 },
  radar:       { icon: 'radar', days: 2 },
  gamingpc:    { icon: 'gamingpc', days: 1 },
  cleanrecord: { icon: 'cleanrecord', days: 0 },
  antivirus:   { icon: 'antivirus', days: 2 },
  usedcar:     { icon: 'usedcar', days: 3 },
  lockpick:    { icon: 'lockpick', days: 1 },
  healthyfood: { icon: 'healthyfood', days: 1 },
  legal:       { icon: 'legal', days: 3 },
  charm:       { icon: 'charm', days: 1 },
  fitness:     { icon: 'fitness', days: 3 },
  contacts:    { icon: 'contacts', days: 1 },
  tuneup:      { icon: 'wrench', days: 1 },
  ride:        { icon: 'taxi', days: 1 },
};

// Items in pedestrians' pockets (thieves can steal them).
export const LOOT_TABLE = [
  { id: 'wallet',   w: 30, min: 15,  max: 90 },
  { id: 'cash',     w: 22, min: 5,   max: 45 },
  { id: 'phone',    w: 16, min: 60,  max: 180 },
  { id: 'watch',    w: 9,  min: 80,  max: 300 },
  { id: 'jewelry',  w: 5,  min: 120, max: 450 },
  { id: 'sandwich', w: 10, min: 1,   max: 3 },
  { id: 'keys',     w: 8,  min: 0,   max: 0 },
];

// Hacking contracts: what you deliver and to whom decides reward and the pause if you are arrested.
export const HACK_PACKAGES = [
  { id: 'data', reward: [250, 450], risk: 0 },
  { id: 'bank', reward: [500, 900], risk: 1 },
  { id: 'gov',  reward: [900, 1600], risk: 2 },
];
export const HACK_CLIENTS = [
  { id: 'kid',   mult: 0.8, risk: 0 },
  { id: 'mafia', mult: 1.2, risk: 1 },
  { id: 'spy',   mult: 1.6, risk: 2 },
];
export const ARREST_DAYS = { pickpocket: 1, robbery: 3, heist: 3 };
// Big jobs: $5,000+ but if the police catch you with the loot you lose a building for good
// (your branch; with only one building, your business).
export const BIG_JOB = { reward: [5000, 9000], stars: 3, kinds: ['vault', 'jewels', 'art'] };
// The big job is a house with a vault: pick the front door lock, crack the vault inside, take the loot to a buyer.
export const HEIST = {
  doorRange: 2.2,      // how close to the front door you must stand to work the lock
  pins: 4,             // pins to set, one press of Space each
  maxErrors: 5,        // mistakes before the alarm goes off
  crackPhone: 20,      // seconds for the password finder on the phone (free)
  crackPc: 6,          // seconds for the supercomputer from the Dark Web
  alarmPhone: 5,       // after the vault opens, the alarm goes off this many seconds later
  alarmPc: 15,         // the supercomputer also holds the alarm back for longer
  raid: 30,            // still inside this long after the alarm: the police storm the house
  seenRange: 18,       // an officer this close (with a clear view) sees you picking the lock
  stakeBack: 14,       // officers called to the alarm wait this far out, across the path (out of taser range)
  react: 1.5,          // walking out on them: the seconds they need before they come for you
};
// Dark Web (phone app): tools for break-ins. The supercomputer and the alarm disabler are yours for the game,
// lockpicks are used up (one per attempt). The disabler keeps up to 3 alarms a day from calling the police.
export const DARK_WEB = { pc: 10000, pick: 50, maxPicks: 20, disabler: 30000, disablerUses: 3 };

export const CRIME = {
  pickpocketTime: 1.2,
  robTime: 4,
  robTimeAlarm: 6.5,
  hackTimeBase: 8,
  hackTimePhone: 14,
  noticeChance: 0.5,        // the victim of a pickpocket notices you
  noticeChanceThief: 0.3,   // thieves are better at it
  witnessRange: 9,          // each pedestrian this close adds witnessBonus
  witnessBonus: 0.1,
  maskNoticeMult: 0.6,      // balaclava: harder to recognise
  fineBase: 100,            // fine when arrested: base + per star
  finePerStar: 100,
  thiefLootMult: 1.5,
  hackerRewardMult: 2,
  scamRaidHeatPerDay: 0.07,
};

export const POLICE = {
  baseOfficers: 8,
  perTwoPlayers: 1,
  maxOfficers: 18,
  patrolSpeed: 1.7,
  chaseSpeed: 6.0,          // + chasePerStar for each star: faster than jogging, slower than sprinting
  chasePerStar: 0.35,
  carSpeed: 15,             // from 2 stars, officers far away come by car: 54 km/h, slower than any player car
  carPerStar: 2,            // a little faster from 3 stars (61 km/h): you can always lose them
  arrestRange: 1.5,
  arrestTime: 0.9,
  sightRange: 36,
  respondMin: 26,           // patrol cars drop officers this far from a new suspect
  respondMax: 42,
  escapeBase: 10,           // seconds out of sight (after being spotted) to lose them
  escapePerStar: 5,
  giveUpSeconds: 55,        // nobody ever saw you: they give up
  beatEvery: [18, 32],      // a patrol is sent near a random player this often
};

// m/s and m/s²: a jump peaks at about 0.85 m and is over in half a second (heavier on the way down)
export const MOVE = { walk: 4.4, run: 7.8, jump: 6.4, gravity: 24, fall: 30, accel: 22, decel: 28, air: 5 };

// Cars: bought from the phone, parked next to your shop every morning.
export const CAR = {
  price: 1800, repairCost: 250, maxSpeed: 19, reverse: 6, accel: 9.5, brake: 26, steer: 2.4,
  colors: ['#ff6a00', '#7b2ff7', '#00b4a6', '#e63946', '#ffd000', '#2f6bff', '#ff3d9a', '#1b1b22', '#f1f1f1'],
  parkLocal: [9.1, 4.6], // plot-local parking spot beside the shop
};
// Car tuning: speed, acceleration, brakes, drift and nitro, 5 levels each (cost = price of the next level); repaint.
export const CAR_TUNE = { max: 5, cost: [400, 800, 1500, 2500, 4000], paint: 300 };
// Car models: better numbers cost more (speed in m/s: the hypercar with full speed tuning does 170 km/h).
export const CAR_MODELS = [
  { id: 'city',   price: 1800,  speed: 19,    accel: 9.5,  brake: 26, steer: 2.4 },
  { id: 'coupe',  price: 5000,  speed: 23,    accel: 11,   brake: 28, steer: 2.5 },
  { id: 'muscle', price: 9000,  speed: 26,    accel: 13.5, brake: 26, steer: 2.3 },
  { id: 'sport',  price: 15000, speed: 28.5,  accel: 13,   brake: 32, steer: 2.7 },
  { id: 'gt',     price: 24000, speed: 31,    accel: 14.5, brake: 34, steer: 2.7 },
  { id: 'hyper',  price: 40000, speed: 33.75, accel: 17,   brake: 38, steer: 2.9 },
];
export const CAR_TRADE_IN = 0.5; // what your old car is worth when you buy another model
// At the mechanic: unlock the speed limiter (+120 km/h, +150 km/h on the hypercar).
export const UNLOCK = { cost: 20000, kmh: 120, hyperKmh: 150, range: 12 };
// Exhaust: a sport muffler (+50% engine sound) or a full system (+150%, flames at the rev limiter).
export const EXHAUST = { cost: [0, 500, 2000], loud: [1, 1.5, 2.5] };
// Engine voices and rev ranges: sportier cars sound better (more cylinders, higher revs, more bite).
export const ENGINE = {
  city:   { cyl: 4,  redline: 6200, vol: 0.05,  cut: 900,  drive: 2, sub: 0.25 },
  coupe:  { cyl: 6,  redline: 6800, vol: 0.06,  cut: 1300, drive: 3, sub: 0.3 },
  muscle: { cyl: 8,  redline: 6000, vol: 0.085, cut: 1000, drive: 7, sub: 0.6 },
  sport:  { cyl: 6,  redline: 8200, vol: 0.075, cut: 2000, drive: 5, sub: 0.35 },
  gt:     { cyl: 8,  redline: 7800, vol: 0.085, cut: 1800, drive: 6, sub: 0.45 },
  hyper:  { cyl: 12, redline: 9200, vol: 0.095, cut: 2800, drive: 8, sub: 0.35 },
};
// Side jobs pay more the higher your business level (+10% per level, this game only).
export const JOB_LEVEL_BONUS = 0.1;
// Nitro (Shift while driving): 5 s of extra speed, 15 s to recharge; better with each tuning level.
export const NITRO = { boost: 1.25, perLevel: 0.05, accel: 1.6, time: 5, timePerLevel: 0.5, recharge: 15, rechargePerLevel: 1.2 };
// Receipts: 24% tax on every sale with a receipt; without, no tax but a check can fine you.
export const TAX = { rate: 0.24, fine: 500, maxUnprinted: 10, inspectChance: 0.55 };
// Business experience levels: at level 10 the Luxury upgrade unlocks (many more customers, prices up to +200%).
export const XP = { perLevel: 60, sale: 10, boss: 30, job: 20, deal: 15, demandPerLevel: 0.02 };
export const LUXURY = { level: 10, cost: 8000, demand: 2.0, priceMax: 3.0 };
export const DEMAND_BOOST = 1.5; // more customers everywhere
// Stun (bats in the lobby, police tasers) and grabbing a stunned person.
export const STUN = { seconds: 2, batRange: 2.1, batCooldown: 0.8, grabRange: 2.3, grabMax: 5, taserRange: 9, taserCooldown: 3.5 };

// Cosmetics. cost > 0 means it must be unlocked with gold tokens.
export const COSMETICS = {
  skin: ['#ffdfc4', '#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#5c3a21', '#b5e48c', '#a2d2ff'],
  hair: [{ id: 'none' }, { id: 'short' }, { id: 'spiky' }, { id: 'long' }, { id: 'afro' }, { id: 'bun' }, { id: 'mohawk' }, { id: 'curly' }],
  hairColor: ['#2b1b0e', '#5a3825', '#a0522d', '#e8c872', '#f4f1ea', '#d62828', '#3a86ff', '#ff70a6'],
  hat: [{ id: 'none' }, { id: 'cap' }, { id: 'beanie' }, { id: 'cowboy' }, { id: 'headphones' }, { id: 'chef' }, { id: 'tophat', cost: 20 }, { id: 'crown', cost: 60 }],
  glasses: [{ id: 'none' }, { id: 'round' }, { id: 'sun' }, { id: 'nerd' }, { id: 'star', cost: 15 }, { id: 'monocle', cost: 25 }],
  top: [{ id: 'tshirt' }, { id: 'hoodie' }, { id: 'tank' }, { id: 'jacket' }, { id: 'suit' }, { id: 'tux', cost: 30 }],
  topColor: ['#ef476f', '#ffd166', '#06d6a0', '#118ab2', '#073b4c', '#8338ec', '#fb5607', '#f8f9fa', '#222222', '#2a9d8f'],
  bottom: [{ id: 'pants' }, { id: 'shorts' }, { id: 'skirt' }],
  bottomColor: ['#264653', '#1d3557', '#3d405b', '#6d6875', '#8d99ae', '#bc6c25', '#222222', '#e9c46a'],
  shoes: ['#222222', '#f8f9fa', '#e63946', '#457b9d', '#8d5524', '#ffd166'],
  acc: [{ id: 'none' }, { id: 'tie' }, { id: 'scarf' }, { id: 'backpack' }, { id: 'mustache' }, { id: 'beard' }, { id: 'chain', cost: 30 }, { id: 'cape', cost: 40 }],
};

export const DEFAULT_APPEARANCE = {
  skin: '#f1c27d', hair: 'short', hairColor: '#5a3825', hat: 'cap', glasses: 'none',
  top: 'hoodie', topColor: '#ef476f', bottom: 'pants', bottomColor: '#1d3557', shoes: '#f8f9fa', acc: 'none',
};

export const NPC_NAMES = [
  'Giulia', 'Marco', 'Sofia', 'Luca', 'Emma', 'Mateo', 'Lucia', 'Noah', 'Chiara', 'Pablo', 'Olivia', 'Liam',
  'Aurora', 'Diego', 'Martina', 'Hugo', 'Valentina', 'Leo', 'Elena', 'Carlos', 'Alice', 'Tommaso', 'Mia', 'Javier',
  'Sara', 'Andrea', 'Lola', 'Davide', 'Nina', 'Pietro', 'Carmen', 'Oscar', 'Greta', 'Bruno', 'Irene', 'Samuel',
];

export const BOT_NAMES = ['Gino', 'Rita', 'Tony', 'Mara', 'Paco', 'Lia', 'Enzo', 'Bea', 'Ugo', 'Nora', 'Rocco', 'Ada'];

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const PEER_PREFIX = 'mab-v1-';
