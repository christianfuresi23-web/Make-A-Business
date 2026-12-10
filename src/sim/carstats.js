// Car performance from the tuning levels (shared by the host, the driver's client and the phone).
import { CAR, CAR_TUNE } from '../config.js';

export const TUNE_STATS = ['speed', 'accel', 'brake', 'drift'];

/** Clean tuning levels: every stat 0..CAR_TUNE.max. */
export function normTune(t) {
  const out = {};
  for (const k of TUNE_STATS) out[k] = Math.max(0, Math.min(CAR_TUNE.max, (t && t[k]) | 0));
  return out;
}

/** Price of the next level of a stat that is at `level` now, or null at the top. */
export function tuneCost(level) { return CAR_TUNE.cost[level] ?? null; }

export function carStats(tune) {
  const t = normTune(tune);
  return {
    maxSpeed: CAR.maxSpeed * (1 + 0.08 * t.speed),   // +8% top speed per level
    accel: CAR.accel * (1 + 0.16 * t.accel),         // +16% acceleration per level
    brake: CAR.brake * (1 + 0.15 * t.brake),         // +15% braking per level
    steer: CAR.steer * (1 + 0.04 * t.drift),
    driftSteer: 1.5 + 0.14 * t.drift,                // turning with the handbrake
    driftLoss: 1.6 * (1 - 0.13 * t.drift),           // speed lost per second while sliding
    driftGrip: 2.4,                                  // sideways grip with the handbrake (low: the car slides)
    grip: 12,                                        // sideways grip normally
  };
}

export const kmh = (ms) => Math.round(ms * 3.6);

/** Seconds from 0 to 50 km/h (the throttle fades towards top speed). */
export function zeroTo50(s) {
  const v = 50 / 3.6;
  return (-s.maxSpeed / s.accel) * Math.log(1 - v / s.maxSpeed);
}

/** Metres to stop from 60 km/h. */
export function brakeFrom60(s) { const v = 60 / 3.6; return (v * v) / (2 * s.brake); }
