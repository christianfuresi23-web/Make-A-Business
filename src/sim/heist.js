// v0.8 big jobs on the host: pick the lock of a house's front door, crack the vault inside, take the loot to a buyer.
// Plus the Dark Web (a phone app) that sells the tools. Mixed into GameServer (see the bottom of server.js).
import { HEIST, DARK_WEB, BIG_JOB, POLICE } from '../config.js';
import { HOUSE_SPAWN, houseOrigin, nearExit, nearVault, nearLoot } from './houselayout.js';
import { findPath, nearestNode } from './citygen.js';
import { dist } from '../util.js';

export function newDark() {
  return { pc: false, picks: 0, disabler: false, disablerOn: true, used: 0, usedDay: 0 };
}

export const HeistMixin = {
  houseOf(id) { return (id && this.city.houses[id - 1]) || null; },

  dark(p) {
    if (!p.dark) p.dark = newDark();
    return p.dark;
  },

  // ------------------------------------------------------------------ Dark Web
  actDarkBuy(p, item) {
    const d = this.dark(p);
    if (item === 'pc') {
      if (d.pc || !this.spend(p, DARK_WEB.pc)) return;
      d.pc = true;
    } else if (item === 'pick') {
      if (d.picks >= DARK_WEB.maxPicks || !this.spend(p, DARK_WEB.pick)) return;
      d.picks++;
    } else if (item === 'disabler') {
      if (d.disabler || !this.spend(p, DARK_WEB.disabler)) return;
      d.disabler = true; d.disablerOn = true;
    } else return;
    this.toast(p, 'dark.bought', { i: `#dark.${item}` }, 'good');
    this.sfx(p, 'upgrade');
    p.meDirty = true;
  },

  actDarkToggle(p, on) {
    const d = this.dark(p);
    if (!d.disabler) return;
    d.disablerOn = !!on;
    p.meDirty = true;
  },

  disablerLeft(p) {
    const d = this.dark(p);
    if (!d.disabler) return 0;
    if (d.usedDay !== this.day) { d.usedDay = this.day; d.used = 0; }
    return Math.max(0, DARK_WEB.disablerUses - d.used);
  },

  /** An alarm is about to call the police: the disabler (switched on, uses left today) keeps it quiet. */
  useDisabler(p) {
    const d = this.dark(p);
    if (!d.disabler || !d.disablerOn || this.disablerLeft(p) <= 0) return false;
    d.used++;
    this.toast(p, 'dark.disabled', { n: this.disablerLeft(p) }, 'good');
    p.meDirty = true;
    return true;
  },

  darkMe(p) {
    const d = this.dark(p);
    return { pc: d.pc, picks: d.picks, disabler: d.disabler, disablerOn: d.disablerOn, left: this.disablerLeft(p) };
  },

  // ------------------------------------------------------------------ the front door
  nearHouseDoor(p, h, extra = 0) {
    return !!h && p.scene === 'city' && dist(p.x, p.z, h.x, h.z) <= HEIST.doorRange + extra;
  },

  actPickStart(p) {
    const ct = p.contract;
    if (this.phase !== 'day' || !ct?.big || ct.doorOpen || ct.hacked || p.inCar || p.channel || p.pick || p.jailT > 0) return;
    const h = this.houseOf(ct.house);
    if (!this.nearHouseDoor(p, h, 0.4)) { this.toast(p, 'toast.tooFar', {}, 'bad'); return; }
    const d = this.dark(p);
    if (d.picks <= 0) { this.toast(p, 'heist.noPick', {}, 'bad'); this.sfx(p, 'error'); return; }
    d.picks--;
    p.pick = { pins: 0, errors: 0, need: HEIST.pins, seenT: 0 };
    p.meDirty = true;
  },

  /** One press of Space: the pin is set (ok) or the pick slipped. */
  actPickPin(p, ok) {
    const pk = p.pick, ct = p.contract;
    if (!pk || !ct?.big) return;
    if (ok) {
      pk.pins++;
      if (pk.pins >= pk.need) { p.pick = null; this.openHouseDoor(p); return; }
    } else {
      pk.errors++;
      if (pk.errors >= HEIST.maxErrors) {
        p.pick = null;
        this.toast(p, 'heist.pickBroke', {}, 'bad');
        this.houseAlarm(p, ct);
      }
    }
    p.meDirty = true;
  },

  /** Walking away (or Esc): an untouched lockpick goes back in your pocket. */
  actPickStop(p) {
    const pk = p.pick;
    if (!pk) return;
    if (!pk.pins && !pk.errors) this.dark(p).picks++;
    p.pick = null;
    p.meDirty = true;
  },

  openHouseDoor(p) {
    p.contract.doorOpen = true;
    this.toast(p, 'heist.doorOpen', {}, 'good');
    this.sfx(p, 'door');
    this.enterHouse(p);
  },

  enterHouse(p) {
    const h = this.houseOf(p.contract?.house);
    if (!h) return;
    const [ox, oz] = houseOrigin(h.id);
    p.house = h.id;
    this.teleport(p, ox + HOUSE_SPAWN[0], 0, oz + HOUSE_SPAWN[1], HOUSE_SPAWN[2], 'house');
    p.meDirty = true; this.stateDirty = true;
  },

  /** Back in through the door you already opened (you went out before taking everything). */
  actHouseEnter(p) {
    const ct = p.contract;
    if (this.phase !== 'day' || !ct?.big || !ct.doorOpen || p.inCar || p.channel || p.pick) return;
    if (!this.nearHouseDoor(p, this.houseOf(ct.house), 0.4)) return;
    this.enterHouse(p);
  },

  houseLocal(p) {
    const [ox, oz] = houseOrigin(p.house || 0);
    return [p.x - ox, p.z - oz];
  },

  actHouseExit(p) {
    if (p.scene !== 'house') return;
    const [lx, lz] = this.houseLocal(p);
    if (!nearExit(lx, lz, 2)) { this.toast(p, 'toast.tooFar', {}, 'bad'); return; }
    this.leaveHouse(p);
  },

  /** Out of the front door, onto the path in front of the house. */
  leaveHouse(p) {
    const h = this.houseOf(p.house);
    if (p.channel) this.cancelChannel(p);
    p.house = null;
    if (!h) { if (this.phase === 'day') this.placeAtBusiness(p); return; }
    this.teleport(p, h.fx + h.nx * 0.4, 0.12, h.fz + h.nz * 0.4, h.ry, 'city');
    // officers waiting out front need a moment when the door opens: run straight away and you get a head start
    for (const o of this.police) {
      if (o.state !== 'stakeout' || o.house !== h.id) continue;
      o.reactAt = this.time + HEIST.react;
      o.taserT = Math.max(o.taserT || 0, this.time + HEIST.react + 1);
    }
    p.meDirty = true; this.stateDirty = true;
  },

  // ------------------------------------------------------------------ the vault
  /** chStart kind 'crack': the password finder on the phone (free, slow) or the supercomputer. */
  crackStart(p, msg) {
    const ct = p.contract;
    if (!ct?.big || ct.vaultOpen || p.scene !== 'house') return false;
    const [lx, lz] = this.houseLocal(p);
    if (!nearVault(lx, lz)) { this.toast(p, 'toast.tooFar', {}, 'bad'); return false; }
    const pc = msg.method === 'pc';
    if (pc && !this.dark(p).pc) return false;
    p.channel = { kind: 'crack', target: pc ? 'pc' : 'phone', t: 0, total: pc ? HEIST.crackPc : HEIST.crackPhone };
    return true;
  },

  /** The channel keeps going while you stay by the vault (the phone is plugged into its keypad). */
  crackStillOk(p) {
    const ct = p.contract;
    if (!ct?.big || ct.vaultOpen || p.scene !== 'house') return false;
    const [lx, lz] = this.houseLocal(p);
    return nearVault(lx, lz, 2.6);
  },

  vaultOpened(p, pc) {
    const ct = p.contract;
    p.channel = null;
    ct.vaultOpen = true;
    const delay = pc ? HEIST.alarmPc : HEIST.alarmPhone;
    ct.alarmAt = this.time + delay;
    this.toast(p, 'heist.vaultOpen', { s: delay }, 'good');
    this.sfx(p, 'vault');
    p.meDirty = true;
  },

  actLoot(p) {
    const ct = p.contract;
    if (!ct?.big || !ct.vaultOpen || ct.hacked || p.scene !== 'house') return;
    const [lx, lz] = this.houseLocal(p);
    if (!nearLoot(lx, lz, 2.1)) { this.toast(p, 'toast.tooFar', {}, 'bad'); return; }
    ct.hacked = true; p.hasPackage = true;
    this.toast(p, 'heist.looted', {}, 'good');
    this.sfx(p, 'steal');
    p.meDirty = true;
  },

  // ------------------------------------------------------------------ alarm and police
  /** The house alarm goes off: the police come (3 stars) unless the disabler keeps it quiet. */
  houseAlarm(p, ct) {
    ct.alarm = true;
    ct.alarmAt = null;
    if (this.useDisabler(p)) return;
    this.sfx(p, 'alarm');
    this.toast(p, 'heist.alarm', {}, 'bad');
    this.setWanted(p, BIG_JOB.stars, 'heist', true);
    if (p.scene === 'house') {
      // they can't see you in there, but they are on their way to the door; stay too long and they come in
      ct.raidAt = this.time + HEIST.raid;
      this.stakeout(p, this.houseOf(ct.house));
    }
    p.meDirty = true;
  },

  /** A few officers come to the house and wait at the front door. */
  stakeout(p, h) {
    if (!h) return;
    const node = h.node ?? nearestNode(this.city, h.fx, h.fz);
    // a loose ring a few steps back from the door: walk out and you have a second or two to run
    const tx = (k) => h.fx + h.nx * (HEIST.stakeBack + (k % 2) * 1.8) + h.nz * (k - 1) * 4;
    const tz = (k) => h.fz + h.nz * (HEIST.stakeBack + (k % 2) * 1.8) - h.nx * (k - 1) * 4;
    let k = 0;
    // the closest free officers first, then new ones dropped off a little further away
    const free = this.police.filter((o) => !o.target && o.state !== 'stakeout').sort((a, c) => dist(a.x, a.z, h.fx, h.fz) - dist(c.x, c.z, h.fx, h.fz));
    for (const o of free) {
      if (k >= 3 || dist(o.x, o.z, h.fx, h.fz) > 90) break;
      this.sendToStakeout(o, h, tx(k), tz(k), node);
      k++;
    }
    while (k < 3 && this.police.length < POLICE.maxOfficers) {
      const start = this.pickNodeAround(node, 25, 45);
      const [x, z] = this.city.nodes[start];
      const o = this.makeOfficer(x, z, start);
      o.temp = true;
      this.police.push(o);
      this.sendToStakeout(o, h, tx(k), tz(k), node);
      k++;
    }
  },

  sendToStakeout(o, h, x, z, node) {
    const path = findPath(this.city, nearestNode(this.city, o.x, o.z), node);
    o.state = 'stakeout'; o.target = null; o.arrestT = 0;
    o.path = [[o.x, o.z], ...(path || []), [x, z]]; o.pi = 0;
    o.stakeUntil = this.time + HEIST.raid + 40;
    o.watch = [h.x, h.z];
    o.house = h.id;
  },

  tickHeist(dt) {
    for (const p of this.players.values()) {
      const ct = p.contract;
      if (p.pick) {
        const h = ct?.big && this.houseOf(ct.house);
        if (!this.nearHouseDoor(p, h, 1.2) || p.inCar) this.actPickStop(p);
        else {
          // working a lock in the street: an officer with a clear view sees you
          p.pick.seenT -= dt;
          if (p.pick.seenT <= 0) {
            p.pick.seenT = 0.5;
            if (this.policeSees(p, HEIST.seenRange)) {
              p.pick = null;
              this.toast(p, 'heist.seen', {}, 'bad');
              this.sfx(p, 'siren');
              this.setWanted(p, 2, 'heist', true);
              p.meDirty = true;
            }
          }
        }
      }
      // no job, no reason to be in there (abandoned, or the contract ended)
      if (p.scene === 'house' && (!ct?.big || !p.house)) { this.leaveHouse(p); continue; }
      if (!ct?.big) continue;
      if (ct.alarmAt != null && !ct.alarm && this.time >= ct.alarmAt) this.houseAlarm(p, ct);
      if (ct.raidAt != null && this.time >= ct.raidAt) {
        ct.raidAt = null;
        if (p.scene === 'house' && p.wanted > 0) {
          this.toast(p, 'heist.raid', {}, 'bad');
          this.arrest(p);
        }
      }
    }
  },

  /** Countdown info for the HUD: seconds to the alarm, seconds before the police come in. */
  heistMe(p) {
    const ct = p.contract;
    if (!ct?.big) return null;
    return {
      alarmIn: ct.alarmAt != null ? Math.max(0, ct.alarmAt - this.time) : null,
      raidIn: ct.raidAt != null && p.scene === 'house' ? Math.max(0, ct.raidAt - this.time) : null,
    };
  },
};
