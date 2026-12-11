// Client side of the v0.8 big jobs: the house's front door in the city, the rooms and the vault inside,
// the alarm countdown. The host decides everything; this only offers the right key at the right place.
import { HEIST, DARK_WEB } from '../config.js';
import { houseOrigin, houseIdAt, nearExit, nearVault, nearLoot } from '../sim/houselayout.js';
import { t } from '../i18n.js';
import { formatMoney } from '../util.js';

export const houseOfC = (c, id) => (id && c.city?.houses?.[id - 1]) || null;

/** The house of my big job, if I still have to get in there. */
export function myHeistHouse(c) {
  const ct = c.mine?.contract;
  if (!ct?.big || ct.hacked) return null;
  return houseOfC(c, ct.house);
}

/** In the street, by the front door: pick the lock, or walk back in through the door you opened. */
export function heistCityAction(c, pos) {
  const me = c.mine, ct = me?.contract;
  const hs = myHeistHouse(c);
  if (!hs || me.pick || c.lockpick.open) return null;
  if (Math.hypot(pos.x - hs.x, pos.z - hs.z) > HEIST.doorRange + 0.3) return null;
  if (ct.doorOpen) return { text: t('heist.enter'), icon: 'door', run: () => c.action('houseEnter') };
  if ((me.dark?.picks || 0) <= 0) return { info: t('heist.needPick', { p: formatMoney(DARK_WEB.pick) }) };
  return { text: t('heist.pick', { n: me.dark.picks }), icon: 'lockpick', run: () => c.action('pickStart') };
}

/** Which house interior I'm standing in (null outside), and my position in its own frame. */
export function houseLocalPos(c, pos) {
  const id = c.mine?.house ?? houseIdAt(pos.x, pos.z);
  if (id == null) return null;
  const [ox, oz] = houseOrigin(id);
  return { id, lx: pos.x - ox, lz: pos.z - oz };
}

/** Inside: the way out, the vault (phone or supercomputer), the loot. Returns { eAct, fAct, infos }. */
export function heistHouseActions(c, pos) {
  const me = c.mine, ct = me?.contract, out = { eAct: null, fAct: null, infos: [] };
  const hp = houseLocalPos(c, pos);
  if (!hp || !ct?.big) return out;
  const { lx, lz } = hp;
  const cracking = me.channel?.kind === 'crack';
  if (nearExit(lx, lz)) out.eAct = { text: t(ct.hacked ? 'heist.exitLoot' : 'heist.exit'), icon: 'door', run: () => c.action('houseExit') };
  else if (!ct.vaultOpen && nearVault(lx, lz)) {
    if (cracking) out.infos.push({ icon: me.channel.target === 'pc' ? 'gamingpc' : 'phone', text: t('heist.cracking') });
    else {
      out.eAct = { text: t('heist.crackPhone', { s: HEIST.crackPhone }), icon: 'phone', run: () => c.action('chStart', { kind: 'crack', method: 'phone' }) };
      if (me.dark?.pc) out.fAct = { text: t('heist.crackPc', { s: HEIST.crackPc }), icon: 'gamingpc', run: () => c.action('chStart', { kind: 'crack', method: 'pc' }) };
      else out.infos.push({ icon: 'gamingpc', text: t('heist.noPc', { p: formatMoney(DARK_WEB.pc) }) });
    }
  } else if (ct.vaultOpen && !ct.hacked && nearLoot(lx, lz, 1.9)) {
    out.eAct = { text: t(`heist.take.${ct.kind}`), icon: ct.kind === 'jewels' ? 'jewelry' : 'loot', run: () => c.action('loot') };
  }
  if (ct.hacked && !out.eAct) out.infos.push({ icon: 'package', text: t('heist.getOut') });
  else if (!ct.vaultOpen && !nearVault(lx, lz) && !out.eAct) out.infos.push({ icon: 'lock', text: t('heist.findVault') });
  return out;
}

/** The red line at the top while the clock runs: alarm about to ring, police about to come in. */
export function heistBanner(c) {
  const me = c.mine, hs = me?.heist;
  if (!hs || c.myScene !== 'house') return null;
  // the host sends the seconds left when something changes; count down locally in between
  const el = (performance.now() - (c.meAt || performance.now())) / 1000;
  if (hs.raidIn != null) return { text: t('heist.raidIn', { s: Math.max(0, Math.ceil(hs.raidIn - el)) }), alert: true };
  if (hs.alarmIn != null && !me.contract?.alarm) {
    const s = Math.max(0, hs.alarmIn - el);
    return { text: t('heist.alarmIn', { s: Math.ceil(s) }), alert: s < 3 };
  }
  return null;
}
