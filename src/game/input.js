// Keyboard and mouse. Mouse look uses pointer lock; sensitivity and invert-Y come from the settings.
export class Input {
  constructor(canvas, settings) {
    this.canvas = canvas;
    this.settings = settings;
    this.down = new Set();
    this.pressed = new Set();
    this.released = new Set();
    this.dx = 0; this.dy = 0; this.wheel = 0;
    this.locked = false;
    this.enabled = true; // false while a menu/phone has focus
    this.wantLock = false;
    addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      if (e.code === 'Tab') e.preventDefault();
      if (!this.down.has(e.code)) this.pressed.add(e.code);
      this.down.add(e.code);
    });
    addEventListener('keyup', (e) => { this.down.delete(e.code); this.released.add(e.code); });
    addEventListener('blur', () => { for (const k of this.down) this.released.add(k); this.down.clear(); });
    addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.dx += e.movementX || 0;
      this.dy += e.movementY || 0;
    });
    addEventListener('wheel', (e) => { if (this.locked) this.wheel += Math.sign(e.deltaY); }, { passive: true });
    canvas.addEventListener('mousedown', (e) => {
      if (this.wantLock && !this.locked) this.lock();
      if (this.locked) this.down.add(`Mouse${e.button}`), this.pressed.add(`Mouse${e.button}`);
    });
    addEventListener('mouseup', (e) => { this.down.delete(`Mouse${e.button}`); this.released.add(`Mouse${e.button}`); });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      this.onLockChange?.(this.locked);
    });
  }

  lock() {
    if (this.locked) return;
    try {
      const p = this.canvas.requestPointerLock?.({ unadjustedMovement: false });
      if (p && p.catch) p.catch(() => { try { this.canvas.requestPointerLock()?.catch?.(() => {}); } catch { /* ignore */ } });
    } catch { /* ignore */ }
  }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }

  isDown(code) { return this.enabled && this.down.has(code); }
  wasPressed(code) { return this.enabled && this.pressed.has(code); }
  /** Pressed regardless of UI focus (Esc, Tab...) */
  hit(code) { return this.pressed.has(code); }
  wasReleased(code) { return this.released.has(code); }

  look() {
    const s = 0.0022 * (this.settings.sensitivity || 1);
    const out = { x: this.dx * s, y: this.dy * s * (this.settings.invertY ? -1 : 1) };
    this.dx = 0; this.dy = 0;
    return this.enabled ? out : { x: 0, y: 0 };
  }

  takeWheel() { const w = this.wheel; this.wheel = 0; return this.enabled ? w : 0; }

  endFrame() { this.pressed.clear(); this.released.clear(); }
}
