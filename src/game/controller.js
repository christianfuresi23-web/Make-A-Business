// Local player movement (client-side, sent to the host) and the third/first-person camera with collisions.
import * as THREE from 'three';
import { MOVE } from '../config.js';
import { clamp, damp, angleLerp } from '../util.js';
import { ANIM } from '../render/character.js';

const RADIUS = 0.38;
const HEAD = 1.55;
const STEP = 0.45; // low boxes (steps, the van floor) are walked onto instead of blocking
const BODY = 1.75; // how tall the player is (for floors above the head)

export class Controller {
  constructor(input, camera) {
    this.input = input;
    this.camera = camera;
    this.pos = new THREE.Vector3();
    this.vy = 0;
    this.vx = 0; this.vz = 0; // ground velocity: it builds up and dies down instead of jumping to full speed
    this.ry = 0;           // body facing
    this.airT = 0;         // time since we left the ground (a jump still works just after walking off an edge)
    this.jumpBuf = 0;      // a jump pressed just before landing still happens
    this.yaw = Math.PI;    // camera yaw
    this.pitch = 0.32;
    this.dist = 4.6;
    this.first = false;
    this.grounded = true;
    this.anim = ANIM.idle;
    this.speedMult = 1;
    this.frozen = false;
    this.camPos = new THREE.Vector3();
    this.camLook = new THREE.Vector3();
    this.camDist = this.dist;
  }

  teleport(x, y, z, ry) {
    this.pos.set(x, y, z);
    this.vy = 0; this.vx = 0; this.vz = 0;
    this.ry = ry;
    this.yaw = ry + Math.PI;
    this.camDist = this.dist;
    this.snapCamera = true;
  }

  /**
   * colliders(x, z) -> list of AABBs {x0,z0,x1,z1,h}; ground(x, z) -> floor height.
   */
  update(dt, { colliders, ground }) {
    const inp = this.input;
    const look = inp.look();
    this.yaw -= look.x;
    this.pitch = clamp(this.pitch + look.y, -0.9, 1.25);
    const wheel = inp.takeWheel();
    if (wheel) this.dist = clamp(this.dist + wheel * 0.6, 2.2, 9);
    if (inp.wasPressed('KeyV')) this.first = !this.first;

    let mx = 0, mz = 0;
    if (!this.frozen) {
      if (inp.isDown('KeyW') || inp.isDown('ArrowUp')) mz += 1;
      if (inp.isDown('KeyS') || inp.isDown('ArrowDown')) mz -= 1;
      if (inp.isDown('KeyA') || inp.isDown('ArrowLeft')) mx += 1;
      if (inp.isDown('KeyD') || inp.isDown('ArrowRight')) mx -= 1;
    }
    const moving = mx !== 0 || mz !== 0;
    const run = moving && (inp.isDown('ShiftLeft') || inp.isDown('ShiftRight'));
    const speed = (run ? MOVE.run : MOVE.walk) * this.speedMult;
    let wx = 0, wz = 0; // the velocity the stick asks for
    if (moving) {
      const l = Math.hypot(mx, mz);
      mx /= l; mz /= l;
      // camera-relative: forward is where the camera looks
      const fx = Math.sin(this.yaw + Math.PI), fz = Math.cos(this.yaw + Math.PI);
      const rx = Math.sin(this.yaw + Math.PI / 2 + Math.PI), rz = Math.cos(this.yaw + Math.PI / 2 + Math.PI);
      wx = (fx * mz + rx * mx) * speed;
      wz = (fz * mz + rz * mx) * speed;
      const target = Math.atan2(wx, wz);
      this.ry = this.first ? this.yaw + Math.PI : angleLerp(this.ry, target, 1 - Math.exp(-(this.grounded ? 12 : 4) * dt));
    } else if (this.first) this.ry = this.yaw + Math.PI;
    // speed up and slow down over a few tenths of a second; in the air you keep the momentum you jumped with
    if (this.frozen) { this.vx = 0; this.vz = 0; } else {
      const a = this.grounded ? (moving ? MOVE.accel : MOVE.decel) : MOVE.air;
      const dx = wx - this.vx, dz = wz - this.vz, d = Math.hypot(dx, dz), st = a * dt;
      if (d <= st) { this.vx = wx; this.vz = wz; } else { this.vx += (dx / d) * st; this.vz += (dz / d) * st; }
    }
    const vx = this.vx, vz = this.vz;

    // jump (a moment of grace after walking off an edge, and for a press just before landing) and gravity:
    // heavier on the way down, so a jump pops up and drops instead of floating
    this.airT = this.grounded ? 0 : this.airT + dt;
    this.jumpBuf = !this.frozen && inp.wasPressed('Space') ? 0.12 : Math.max(0, this.jumpBuf - dt);
    if (!this.frozen && this.jumpBuf > 0 && this.vy <= 0.01 && (this.grounded || this.airT < 0.1)) {
      this.vy = MOVE.jump; this.grounded = false; this.jumped = true; this.jumpBuf = 0; this.airT = 1;
    }
    this.vy -= (this.vy > 0 ? MOVE.gravity : MOVE.fall) * dt;

    // move with sub-steps so fast players don't tunnel through thin walls
    const steps = Math.max(1, Math.ceil((Math.hypot(vx, vz) * dt) / 0.25));
    let { x, y, z } = this.pos;
    for (let s = 0; s < steps; s++) {
      x += (vx * dt) / steps;
      z += (vz * dt) / steps;
      const cols = colliders(x, z);
      for (let iter = 0; iter < 3; iter++) {
        let moved = false;
        for (const c of cols) {
          if (y >= c.h - 0.05 || c.h - y <= STEP) continue; // standing on top of it, or a step we climb
          if (c.y0 != null && y + BODY <= c.y0) continue; // a floor above our head (second floors)
          const cx = Math.max(c.x0, Math.min(x, c.x1)), cz = Math.max(c.z0, Math.min(z, c.z1));
          const dx = x - cx, dz = z - cz, d2 = dx * dx + dz * dz;
          if (d2 >= RADIUS * RADIUS) continue;
          if (d2 > 1e-8) { const d = Math.sqrt(d2); x = cx + (dx / d) * RADIUS; z = cz + (dz / d) * RADIUS; }
          else {
            const pl = x - c.x0, pr = c.x1 - x, pt = z - c.z0, pb = c.z1 - z, m = Math.min(pl, pr, pt, pb);
            if (m === pl) x = c.x0 - RADIUS; else if (m === pr) x = c.x1 + RADIUS; else if (m === pt) z = c.z0 - RADIUS; else z = c.z1 + RADIUS;
          }
          moved = true;
        }
        if (!moved) break;
      }
    }
    // floor: ground or the top of a box we're above (walls are too tall to stand on, stairs and floors are marked walk)
    let floor = ground(x, z), ceil = Infinity;
    for (const c of colliders(x, z)) {
      const over = x > c.x0 - RADIUS * 0.6 && x < c.x1 + RADIUS * 0.6 && z > c.z0 - RADIUS * 0.6 && z < c.z1 + RADIUS * 0.6;
      if (!over) continue;
      if (y >= c.h - STEP - 0.02 && (c.h < 3.2 || c.walk)) floor = Math.max(floor, c.h);
      else if (c.y0 != null && c.y0 >= y + 0.5) ceil = Math.min(ceil, c.y0);
    }
    y += this.vy * dt;
    // bump your head on a floor above
    if (y + BODY > ceil) { y = Math.max(floor, ceil - BODY); if (this.vy > 0) this.vy = 0; }
    if (y <= floor) {
      if (!this.grounded && this.vy < -9) this.landed = true;
      y = floor; this.vy = 0; this.grounded = true;
    } else if (y > floor + 0.05) this.grounded = false;
    // pushing into a wall doesn't store speed: keep only what the body really did
    if (dt > 0) {
      const ax = (x - this.pos.x) / dt, az = (z - this.pos.z) / dt;
      if (Math.hypot(ax, az) < Math.hypot(vx, vz) - 0.3) { this.vx = ax; this.vz = az; }
    }
    this.pos.set(x, y, z);

    const sp = Math.hypot(this.vx, this.vz);
    if (!this.grounded) this.anim = ANIM.air;
    else this.anim = moving || sp > 0.5 ? (run || sp > MOVE.walk * this.speedMult + 0.4 ? ANIM.run : ANIM.walk) : ANIM.idle;
    return { moving: moving || sp > 0.5, run };
  }

  /** Places the camera behind the player, pulled in when a wall is in the way. */
  updateCamera(dt, rayHit) {
    const head = this.camLook.set(this.pos.x, this.pos.y + HEAD, this.pos.z);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    if (this.first) {
      const eye = new THREE.Vector3(this.pos.x, this.pos.y + 1.6, this.pos.z);
      this.camera.position.copy(eye);
      const dir = new THREE.Vector3(Math.sin(this.yaw + Math.PI) * cp, -sp, Math.cos(this.yaw + Math.PI) * cp);
      this.camera.lookAt(eye.clone().add(dir));
      this.snapCamera = false;
      return;
    }
    const dir = new THREE.Vector3(Math.sin(this.yaw) * cp, sp, Math.cos(this.yaw) * cp);
    let want = this.dist;
    const hit = rayHit ? rayHit(head, dir, want) : null;
    if (hit != null) want = Math.max(0.6, hit - 0.25);
    this.camDist = this.snapCamera || want < this.camDist ? want : damp(this.camDist, want, 6, dt);
    this.camera.position.copy(head).addScaledVector(dir, this.camDist);
    this.camera.lookAt(head);
    this.snapCamera = false;
  }
}

/** Ray vs boxes (y from y0, default the ground, up to h). Returns the nearest hit distance or null. */
export function rayBoxes(origin, dir, maxDist, boxes) {
  let best = null;
  for (const b of boxes) {
    let t0 = 0, t1 = maxDist;
    const lo = [b.x0, b.y0 || 0, b.z0], hi = [b.x1, b.h, b.z1];
    const o = [origin.x, origin.y, origin.z], d = [dir.x, dir.y, dir.z];
    let ok = true;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < 1e-9) { if (o[i] < lo[i] || o[i] > hi[i]) { ok = false; break; } continue; }
      let a = (lo[i] - o[i]) / d[i], c = (hi[i] - o[i]) / d[i];
      if (a > c) [a, c] = [c, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, c);
      if (t0 > t1) { ok = false; break; }
    }
    if (ok && t0 > 0.05 && (best == null || t0 < best)) best = t0;
  }
  return best;
}
