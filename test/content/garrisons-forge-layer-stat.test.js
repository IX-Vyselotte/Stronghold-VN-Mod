// [FORGE] Runtime for the Forge-only Alliance-layer stat garrison readers: current layers use the shipped
// attrByBond handler; round / permanent use the prep-side contentInfo counters; battle uses layers gained after setup.
// [ASSUMED] user OK 2026-11-28 — the last three variables have no shipped garrison record.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { install } from '../../server/sim/content/garrisons/battle.js';
import { setGameData } from '../../server/sim/content/support/index.js';

const ROUND = 'forge_gar_event_round_layer_stat';
const BATTLE = 'forge_gar_event_battle_layer_stat';
const approx = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≈ ${b}`);

function setup(effectKey, mode, { contentInfo = {}, layers = 0 } = {}) {
  const gid = 'garrison_x_bf_layer_stat_test';
  setGameData({
    garrisons: { [gid]: {
      garrisonId: gid, eventType: 'IN_BATTLE', effectKey,
      bb: { divide_num: 3, atk: 0.02 },
      bbStr: { key: effectKey, mode, bond_id: 'yanShip' }, owners: [],
    } },
    bonds: { yanShip: { bondId: 'yanShip', isCore: true } },
  });
  const unit = {
    id: 'u1', kind: 'op', ownerId: 'p1', side: 'ally', alive: true, deployed: true,
    x: 0, y: 0, tileR: 10, tileC: 5, dir: 'RIGHT', def: { raw: { garrisonIds: [gid] } }, buffs: [],
  };
  const state = { bonds: { yanShip: { active: true, tier: 1, layers } }, input: { contentInfo } };
  const hooks = new Map();
  const battle = {
    time: 0, flags: { layerGainsEnabled: true }, allyUnits: [unit], getPlayer: () => state,
    addBuff(u, spec) {
      const buff = { key: spec.key, mods: spec.mods || {}, refresh: spec.refresh, timeLeft: Infinity };
      const i = u.buffs.findIndex((b) => b.key === buff.key);
      if (i >= 0) u.buffs[i] = buff; else u.buffs.push(buff);
      return buff;
    },
    removeBuff(u, key) { u.buffs = u.buffs.filter((b) => b.key !== key); },
    on(name, fn) { if (!hooks.has(name)) hooks.set(name, []); hooks.get(name).push(fn); },
    after(_delay, fn) { fn(); },
    emit(name, ev) { for (const fn of hooks.get(name) || []) fn(ev); },
    fx() {}, rng: () => 0,
  };
  install(battle);
  return { battle, unit, state, buff: () => unit.buffs.find((b) => b.key === `gar:${gid}`) };
}

test('Forge layer stat: round reads this round’s gains and permanent reads the match total', () => {
  const contentInfo = { roundLayerGains: { yanShip: 6 }, totalLayerGains: { yanShip: 12 } };
  for (const [mode, key, expected] of [
    ['round', ROUND, 0.04], ['permanent', ROUND, 0.08],
  ]) {
    const h = setup(key, mode, { contentInfo });
    try {
      approx(h.buff().mods.atkPct, expected, mode);
    } finally { setGameData(null); }
  }
});

test('Forge layer stat: battle counts only layers gained after setup', () => {
  const h = setup(BATTLE, 'battle', { layers: 2 });
  try {
    assert.equal(h.buff()?.mods.atkPct, undefined, 'layers held at setup are not a new gain');
    h.state.bonds.yanShip.layers = 6;
    h.battle.emit('layerGain', { playerId: 'p1', bondId: 'yanShip' });
    approx(h.buff().mods.atkPct, 0.02, 'floor((6 - 2) / 3) × authored 2%');
    h.state.bonds.yanShip.layers = 9;
    h.battle.emit('layerGain', { playerId: 'p1', bondId: 'yanShip' });
    approx(h.buff().mods.atkPct, 0.04);
  } finally { setGameData(null); }
});
