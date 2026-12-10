// Local driving: arcade car physics for the car you are driving (the host only receives the result).
import * as THREE from 'three';
import { CAR, ENGINE } from '../config.js';
import { clamp, damp } from '../util.js';
import { carStats } from '../sim/carstats.js';

const CIRCLES = [-1.45, 0, 1.45]; // collision circles along the car (rear, middle, front)
const R = 0.98;

export class VehicleController {
  constructor(input, camera) {
    this.input = input;
    this.camera = camera;
    this.active = false;
    this.id = null;
    this.x = 0; this.z = 0; this.ry = 0; this.v = 0; this.hp = 100;
    this.lat = 0; // sideways speed (drifting)
    this.stats = carStats();
    this.rpm = 900; this.gear = 1; this.limiter = false; this.throttle = 0; this.model = 'city';
    this.nitroT = 0;  // nitro left (seconds)
    this.nitroCd = 0; // recharge left (seconds)
    this.steerVis = 0;
    this.camYaw = 0;
    this.camPos = new THREE.Vector3();
    this.crash = 0; // impact speed of the last crash (for sounds)
  }

  enter(car) {
    this.active = true;
    this.id = car.id;
    this.x = car.x; this.z = car.z; this.ry = car.ry; this.v = 0; this.lat = 0; this.hp = car.hp ?? 100;
    this.camYaw = 0;
    this.snap = true;
  }

  exit() { this.active = false; this.id = null; this.v = 0; this.lat = 0; }

  get nitroOn() { return this.nitroT > 0; }
  get nitroReady() { return this.nitroT <= 0 && this.nitroCd <= 0; }
  /** 0..1 for the HUD: what is left while burning, how charged while recharging. */
  get nitroFill() {
    if (this.nitroT > 0) return this.nitroT / this.stats.nitroTime;
    return this.nitroCd > 0 ? 1 - this.nitroCd / this.stats.nitroRecharge : 1;
  }

  /** colliders(x, z, r) -> boxes; frozen: no input (dialogs, stun). */
  update(dt, colliders, frozen = false) {
    const inp = this.input;
    const fw = !frozen && (inp.isDown('KeyW') || inp.isDown('ArrowUp'));
    const bw = !frozen && (inp.isDown('KeyS') || inp.isDown('ArrowDown'));
    const left = !frozen && (inp.isDown('KeyA') || inp.isDown('ArrowLeft'));
    const right = !frozen && (inp.isDown('KeyD') || inp.isDown('ArrowRight'));
    const hand = !frozen && inp.isDown('Space');
    const broken = this.hp <= 0;
    const S = this.stats;
    // nitro: Shift fires a burst when it is charged; then it has to recharge
    const shift = inp.wasPressed?.('ShiftLeft') || inp.wasPressed?.('ShiftRight');
    if (shift && !frozen && !broken && this.nitroReady) { this.nitroT = S.nitroTime; this.nitroStarted = true; }
    if (this.nitroT > 0) { this.nitroT -= dt; if (this.nitroT <= 0) { this.nitroT = 0; this.nitroCd = S.nitroRecharge; } }
    else if (this.nitroCd > 0) this.nitroCd = Math.max(0, this.nitroCd - dt);
    const nitro = this.nitroT > 0;
    const top = S.maxSpeed * (this.boost || 1) * (this.hp < 30 ? 0.6 : 1) * (nitro ? S.nitroBoost : 1);
    let a = 0;
    // the push fades near top speed (and the car really gets there)
    const push = 1 - (Math.max(0, this.v) / top) ** 2;
    if (!broken && fw) a = this.v < -0.3 ? S.brake : S.accel * (nitro ? S.nitroAccel : 1) * push;
    else if (!broken && nitro && this.v >= 0) a = S.accel * S.nitroAccel * push;
    if (!broken && bw) a = this.v > 0.3 ? -S.brake : -S.accel * 0.6 * (1 - Math.max(0, -this.v) / CAR.reverse);
    this.v += a * dt;
    if (!fw && !bw && !nitro) this.v = damp(this.v, 0, 0.9, dt);
    if (hand) this.v = damp(this.v, 0, S.driftLoss, dt);
    if (!fw) this.v -= this.v * 0.04 * dt; // rolling resistance when you lift off
    this.v = clamp(this.v, -CAR.reverse, top);
    // steering: needs some speed, softer at high speed, sharper with the handbrake
    const steerIn = (left ? 1 : 0) - (right ? 1 : 0);
    this.steerVis = damp(this.steerVis, steerIn, 10, dt);
    let sp = Math.abs(this.v);
    const turn = Math.min(1, sp / 5) * (1 - 0.4 * Math.min(1, sp / S.maxSpeed)) * (hand ? S.driftSteer : 1);
    const oldRy = this.ry;
    this.ry += this.steerVis * S.steer * turn * Math.sign(this.v) * dt;
    // the body turns but the car keeps going the old way for a moment: grip brings it back in line
    // (quickly when driving normally, slowly with the handbrake: that's the drift)
    const vx = Math.sin(oldRy) * this.v + Math.cos(oldRy) * this.lat, vz = Math.cos(oldRy) * this.v - Math.sin(oldRy) * this.lat;
    const fx = Math.sin(this.ry), fz = Math.cos(this.ry), rx = Math.cos(this.ry), rz = -Math.sin(this.ry);
    const fwd = vx * fx + vz * fz, side = vx * rx + vz * rz;
    const keep = Math.exp(-(hand ? S.driftGrip : S.grip) * dt);
    this.lat = side * keep;
    // what the tyres take from the slide goes back into forward speed (a drift does not stop the car)
    const back = (side * side - this.lat * this.lat) * (hand ? 0.5 : 1);
    this.v = (fwd < 0 ? -1 : 1) * Math.sqrt(Math.max(0, fwd * fwd + back));
    if (Math.abs(this.lat) < 0.02) this.lat = 0;
    sp = Math.hypot(this.v, this.lat);
    this.updateEngine(dt, fw && !broken, top);
    // move with collisions (three circles along the body)
    const steps = Math.max(1, Math.ceil((sp * dt) / 0.4));
    let hitSpeed = 0;
    for (let s = 0; s < steps; s++) {
      this.x += ((fx * this.v + rx * this.lat) * dt) / steps;
      this.z += ((fz * this.v + rz * this.lat) * dt) / steps;
      const cols = colliders(this.x, this.z, 4);
      let pushX = 0, pushZ = 0, hits = 0;
      for (const off of CIRCLES) {
        const cx = this.x + fx * off, cz = this.z + fz * off;
        for (const c of cols) {
          if ((c.h ?? 9) < 0.5 || c.y0 > 1.2) continue;
          const px = Math.max(c.x0, Math.min(cx, c.x1)), pz = Math.max(c.z0, Math.min(cz, c.z1));
          const dx = cx - px, dz = cz - pz, d2 = dx * dx + dz * dz;
          if (d2 >= R * R) continue;
          const d = Math.sqrt(d2) || 0.0001;
          const push = R - d;
          pushX += d2 > 1e-8 ? (dx / d) * push : 0;
          pushZ += d2 > 1e-8 ? (dz / d) * push : 0;
          if (d2 <= 1e-8) { pushX -= fx * push; pushZ -= fz * push; }
          hits++;
        }
      }
      if (hits) {
        this.x += pushX / Math.max(1, hits / 2);
        this.z += pushZ / Math.max(1, hits / 2);
        // head-on: bounce back a little; scraping along a wall keeps some speed
        const n = Math.hypot(pushX, pushZ) || 1;
        const along = Math.abs((pushX / n) * fx + (pushZ / n) * fz);
        if (along > 0.5 && Math.abs(this.v) > 2) { hitSpeed = Math.max(hitSpeed, Math.abs(this.v)); this.v *= -0.25; } else this.v *= 0.96;
        this.lat *= 0.5;
      }
    }
    if (hitSpeed > 6) this.hp = Math.max(0, this.hp - (hitSpeed - 5) * 2.2);
    this.crash = hitSpeed;
    return { moving: sp > 0.3 };
  }

  /** Six-speed gearbox: rpm and gear follow the speed; full throttle at top speed hits the rev limiter. */
  updateEngine(dt, gas, top) {
    const voice = ENGINE[this.model] || ENGINE.city;
    const red = voice.redline, sp = Math.abs(this.v);
    const frac = sp / this.stats.maxSpeed;
    const gear = Math.max(1, Math.min(6, Math.floor(frac * 6) + 1));
    const inGear = Math.min(1, frac * 6 - (gear - 1));
    let rpm = (gear === 1 ? 950 : red * 0.5) + inGear * (red - (gear === 1 ? 950 : red * 0.5));
    if (sp < 0.6) rpm = gas ? 2600 : 900;
    this.limiter = gas && sp >= top * 0.985;
    if (this.limiter) rpm = red - Math.random() * 450;
    this.rpm += (Math.min(red, rpm) - this.rpm) * Math.min(1, dt * 12);
    this.gear = this.v < -0.3 ? 'R' : gear;
    const wasGas = this.throttle > 0.5;
    this.throttle += ((gas ? 1 : 0) - this.throttle) * Math.min(1, dt * 8);
    // lifting off at high revs: the exhaust pops
    this.lifted = wasGas && !gas && this.rpm > red * 0.6;
  }

  /** Chase camera behind the car; the mouse can look around and it drifts back behind. */
  updateCamera(dt, look, rayHit) {
    this.camYaw = (this.camYaw - look.x) * Math.exp(-dt * (Math.abs(this.v) > 3 ? 1.6 : 0.2));
    this.camYaw = clamp(this.camYaw, -2.6, 2.6);
    const yaw = this.ry + Math.PI + this.camYaw;
    const dist = 7.4, h = 2.9;
    const target = new THREE.Vector3(this.x, 1.3, this.z);
    const dir = new THREE.Vector3(Math.sin(yaw), 0.36, Math.cos(yaw)).normalize();
    let want = dist;
    const hit = rayHit ? rayHit(target, dir, dist) : null;
    if (hit != null) want = Math.max(1.6, hit - 0.3);
    const desired = target.clone().addScaledVector(dir, want);
    desired.y = Math.max(desired.y, h * (want / dist));
    if (this.snap) { this.camPos.copy(desired); this.snap = false; } else this.camPos.lerp(desired, 1 - Math.exp(-dt * 8));
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.x + Math.sin(this.ry) * 2, 1.2, this.z + Math.cos(this.ry) * 2);
  }
}
