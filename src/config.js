// Game data and balance. Every number that shapes the economy lives here so it can be tuned in one place.

export const GAME_VERSION = '0.1.0';
export const NET_VERSION = 1;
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
export const VAN_COUNTDOWN = 10;
export const RIDE_SECONDS = 6;
export const SUMMARY_SECONDS = 25;
export const REVIEW_WINDOW = 30; // rating = average of the last N reviews
export const ROBBERY_SHARE = 0.5; // a thief steals 50% of the register
export const MAX_ROBBERIES_PER_BUSINESS_PER_DAY = 1;
export const PRICE_MIN = 0.5;
export const PRICE_MAX = 2.0;

// Each business type. price = base price per customer, demand = customers per day
// at rating 4.0 and level 1 with no rivals. rent/products/cashier are paid every BILL_PERIOD_DAYS.
export const BUSINESS_TYPES = {
  carwash:   { icon: '🚗', color: '#3aa7ff', price: 30,  demand: 14, rent: 250, products: 120, cashier: 400, kind: 'shop', buff: 'shine' },
  telephony: { icon: '📱', color: '#7b61ff', price: 45,  demand: 10, rent: 300, products: 200, cashier: 450, kind: 'shop', buff: 'radar' },
  computer:  { icon: '💻', color: '#2ec4b6', price: 60,  demand: 8,  rent: 350, products: 250, cashier: 450, kind: 'shop', buff: 'gamingpc' },
  hacking:   { icon: '🕶️', color: '#39ff6a', price: 0,   demand: 0,  rent: 200, products: 100, cashier: 0,   kind: 'hacker', illegal: true, buff: 'cleanrecord' },
  cyber:     { icon: '🛡️', color: '#00b4d8', price: 80,  demand: 6,  rent: 400, products: 100, cashier: 500, kind: 'shop', buff: 'antivirus' },
  cardealer: { icon: '🚙', color: '#ff7a1a', price: 120, demand: 4,  rent: 500, products: 300, cashier: 500, kind: 'shop', buff: 'usedcar' },
  thief:     { icon: '🦹', color: '#6b6b7b', price: 0,   demand: 0,  rent: 150, products: 0,   cashier: 0,   kind: 'thief', illegal: true, buff: 'lockpick' },
  farmer:    { icon: '🌽', color: '#e63946', price: 20,  demand: 20, rent: 150, products: 150, cashier: 350, kind: 'shop', buff: 'healthyfood' },
  lawyer:    { icon: '⚖️', color: '#8d6e63', price: 90,  demand: 5,  rent: 400, products: 80,  cashier: 500, kind: 'shop', buff: 'legal' },
  beauty:    { icon: '💅', color: '#ff6fb5', price: 40,  demand: 11, rent: 300, products: 150, cashier: 500, kind: 'shop', buff: 'charm' },
  gym:       { icon: '🏋️', color: '#ffbe0b', price: 35,  demand: 13, rent: 350, products: 120, cashier: 450, kind: 'shop', buff: 'fitness' },
  scam:      { icon: '☎️', color: '#9e9e9e', price: 70,  demand: 9,  rent: 250, products: 80,  cashier: 400, kind: 'shop', illegal: true, buff: 'contacts' },
};
export const BUSINESS_IDS = Object.keys(BUSINESS_TYPES);
// Bots never get businesses that only work through crimes.
export const BOT_BUSINESS_IDS = BUSINESS_IDS.filter((id) => !['hacking', 'thief'].includes(id));

// Building levels: venue score (1..5) and other effects. cost = price to reach that level.
export const LEVELS = [
  { cost: 0,     venue: 2.4, quality: 0.0, demand: 1.0,  capacity: 3 },
  { cost: 1200,  venue: 3.1, quality: 0.3, demand: 1.15, capacity: 4 },
  { cost: 3000,  venue: 3.8, quality: 0.6, demand: 1.3,  capacity: 5 },
  { cost: 7000,  venue: 4.4, quality: 0.9, demand: 1.5,  capacity: 6 },
  { cost: 15000, venue: 5.0, quality: 1.2, demand: 1.75, capacity: 6 },
];

// Single upgrades bought from the phone's Building app (Roblox-tycoon style, but from the phone).
export const DECOR = [
  { id: 'plants',    icon: '🪴', cost: 250,  venue: 0.15 },
  { id: 'speakers',  icon: '🎵', cost: 400,  venue: 0.15, kindness: 0.3 },
  { id: 'neon',      icon: '💡', cost: 600,  demand: 0.10 },
  { id: 'tv',        icon: '📺', cost: 700,  venue: 0.15, demand: 0.05 },
  { id: 'waiting',   icon: '🛋️', cost: 800,  venue: 0.2, patience: 0.5 },
  { id: 'ac',        icon: '❄️', cost: 1000, venue: 0.25 },
  { id: 'parking',   icon: '🅿️', cost: 1500, demand: 0.15 },
  { id: 'equipment', icon: '🧰', cost: 2000, quality: 0.8 },
];

// Gold-token shop in the lobby. Effects are applied by the server when the item is used.
export const SHOP_ITEMS = [
  { id: 'flyers',     icon: '📣', cost: 15 },
  { id: 'influencer', icon: '🤳', cost: 25 },
  { id: 'cash',       icon: '💵', cost: 20 },
  { id: 'premium',    icon: '🧴', cost: 15 },
  { id: 'shoes',      icon: '👟', cost: 10 },
  { id: 'lawyer',     icon: '📜', cost: 30 },
  { id: 'mask',       icon: '🎭', cost: 12 },
  { id: 'alarmkit',   icon: '🚨', cost: 12 },
];

// What a player gets when buying from another player's business (players can't leave reviews).
export const PLAYER_BUFFS = {
  shine:       { icon: '✨', days: 1 },
  radar:       { icon: '📡', days: 2 },
  gamingpc:    { icon: '🖥️', days: 1 },
  cleanrecord: { icon: '🧽', days: 0 },
  antivirus:   { icon: '🦠', days: 2 },
  usedcar:     { icon: '🚙', days: 3 },
  lockpick:    { icon: '🗝️', days: 1 },
  healthyfood: { icon: '🥕', days: 1 },
  legal:       { icon: '⚖️', days: 3 },
  charm:       { icon: '💄', days: 1 },
  fitness:     { icon: '💪', days: 3 },
  contacts:    { icon: '📇', days: 1 },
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
export const ARREST_DAYS = { pickpocket: 1, robbery: 3 };

export const CRIME = {
  pickpocketTime: 1.2,
  robTime: 4,
  robTimeAlarm: 6.5,
  hackTimeBase: 8,
  hackTimePhone: 14,
  noticeChance: 0.35,
  noticeChanceThief: 0.15,
  thiefLootMult: 1.5,
  hackerRewardMult: 2,
  scamRaidHeatPerDay: 0.07,
};

export const POLICE = {
  baseOfficers: 6,
  perTwoPlayers: 1,
  patrolSpeed: 1.5,
  chaseSpeed: 5.3,
  arrestRange: 1.4,
  arrestTime: 1.0,
  sightRange: 32,
  escapeBase: 14,
  escapePerStar: 8,
};

export const MOVE = { walk: 2.6, run: 6.0, jump: 6.2, gravity: 18 };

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
