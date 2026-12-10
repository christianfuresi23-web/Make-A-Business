// Car performance from the model and the tuning levels (shared by the host, the driver's client and the phone).
import { CAR, CAR_TUNE, CAR_MODELS, NITRO, UNLOCK } from '../config.js';

export const TUNE_STATS = ['speed', 'accel', 'brake', 'drift', 'nitro'];

/** Clean tuning levels: every stat 0..CAR_TUNE.max. */
export function normTune(t) {
  const out = {};
  for (const k of TUNE_STATS) out[k] = Math.max(0, Math.min(CAR_TUNE.max, (t && t[k]) | 0));
  return out;
}

export function carModel(id) { return CAR_MODELS.find((m) => m.id === id) || CAR_MODELS[0]; }

/** Price of the next level of a stat that is at `level` now, or null at the top. */
export function tuneCost(level) { return CAR_TUNE.cost[level] ?? null; }

/** Extra top speed (m/s) once the mechanic has unlocked the limiter. */
export function unlockBonus(model) { return (model === 'hyper' ? UNLOCK.hyperKmh : UNLOCK.kmh) / 3.6; }

export function carStats(tune, model = 'city', unlocked = false) {
  const t = normTune(tune), m = carModel(model);
  return {
    maxSpeed: m.speed * (1 + 0.08 * t.speed) + (unlocked ? unlockBonus(m.id) : 0), // +8% per level, + the unlock
    accel: m.accel * (1 + 0.16 * t.accel),           // +16% acceleration per level
    brake: m.brake * (1 + 0.15 * t.brake),           // +15% braking per level
    steer: m.steer * (1 + 0.04 * t.drift),
    reverse: CAR.reverse,
    driftSteer: 1.5 + 0.14 * t.drift,                // turning with the handbrake
    driftLoss: 1.6 * (1 - 0.13 * t.drift),           // speed lost per second while sliding
    driftGrip: 2.4,                                  // sideways grip with the handbrake (low: the car slides)
    grip: 12,                                        // sideways grip normally
    nitroBoost: NITRO.boost + NITRO.perLevel * t.nitro,
    nitroAccel: NITRO.accel,
    nitroTime: NITRO.time + NITRO.timePerLevel * t.nitro,
    nitroRecharge: NITRO.recharge - NITRO.rechargePerLevel * t.nitro,
  };
}

export const kmh = (ms) => Math.round(ms * 3.6);

/** Seconds from 0 to 50 km/h, with the same push curve as the driving (it fades near top speed). */
export function zeroTo50(s) {
  const goal = 50 / 3.6, dt = 1 / 120;
  let v = 0, t = 0;
  while (v < goal && t < 30) { v += s.accel * (1 - (v / s.maxSpeed) ** 2) * dt; t += dt; }
  return t;
}

/** Metres to stop from 60 km/h. */
export function brakeFrom60(s) { const v = 60 / 3.6; return (v * v) / (2 * s.brake); }
