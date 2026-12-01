// [FORGE] Alliance-layer stat sentences in Bond Forge: the four authored modes compile to one effect each, the
// validator refuses invented values/ids, and the runtime reads the variable named by the sentence.
// [ASSUMED] user OK 2026-11-28 — round / permanent / battle layer stats are Forge-only author rules.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compileEffect } from '../public/tools/bond-effect-compiler.js';
import { validateSpec } from '../tools/bond-forge.mjs';
import { install } from '../server/sim/content/bonds/custom.js';
import { setGameData } from '../server/sim/content/support/index.js';

const ALLIES = Object.freeze([{ id: 'yanShip', name: 'Yan', label: 'Yan' }]);
const ID = 'bond_x_bf_layer_stat_one';
const approx = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≈ ${b}`);

const LINES = Object.freeze({
  current: 'Cứ mỗi 3 tầng Liên minh [Yan], Đặc vụ này nhận +2% ATK',
  round: 'Sau mỗi vòng, mỗi 3 tầng Liên minh [Yan] được cộng thêm trong vòng này, ATK +2%',
  permanent: 'Sau mỗi vòng, mỗi 3 tầng Liên minh [Yan] được cộng thêm vĩnh viễn, ATK +2%',
  battle: 'Khi vào trận, mỗi 3 tầng Liên minh [Yan] được cộng thêm trong trận, ATK +2%',
});

const effectFor = (mode, opts = {}) => {
  const out = compileEffect(LINES[mode], { allies: ALLIES, ...opts });
  assert.deepEqual(out.unknown, [], JSON.stringify(out.warnings));
  assert.equal(out.bond.customForgeEffects.effects.length, 1, 'one sentence makes one effect');
  return out.bond.customForgeEffects.effects[0];
};

test('[FORGE] Bond Forge compiles all four layer-stat modes with only authored numbers and ids', () => {
  for (const mode of Object.keys(LINES)) {
    const effect = effectFor(mode);
    assert.deepEqual({
      kind: effect.kind, mode: effect.mode, step: effect.step, stats: effect.stats,
      amount: effect.amount, percent: effect.percent, bondIds: effect.bondIds,
    }, {
      kind: 'layerStat', mode, step: 3, stats: ['atk'], amount: 0.02, percent: true, bondIds: ['yanShip'],
    }, mode);
  }
  // An ASPD value is flat; a written % on ASPD is rejected rather than silently converted.
  const aspd = compileEffect('Sau mỗi vòng, mỗi 3 tầng Liên minh [Yan] được cộng thêm vĩnh viễn, ATK +2 ASPD', { allies: ALLIES });
  assert.equal(aspd.unknown.length, 1, 'ASPD is not ATK');
  const typedId = compileEffect('Cứ mỗi 3 tầng Liên minh yanShip, ATK +2%', { allies: ALLIES });
  assert.equal(typedId.unknown.length, 1, 'a hand-typed id is never an alliance name');
});

test('[FORGE] duplicate bracketed names need one explicit picker choice; the unsaved bond can be a target', () => {
  const twins = [{ id: 'yanShip', name: 'Yan', label: 'Yan' }, { id: 'yanOtherShip', name: 'Yan', label: 'Yan' }];
  const ambiguous = compileEffect(LINES.current, { allies: twins });
  assert.equal(ambiguous.unknown.length, 1);
  assert.match(ambiguous.warnings.join(' '), /trùng nhau chưa chọn/);

  const settled = effectFor('current', { allies: twins, selectedAlliances: ['yanOtherShip'] });
  assert.deepEqual(settled.bondIds, ['yanOtherShip']);

  const self = effectFor('round', {
    allies: [], selfBond: { id: 'bond_x_bf_new_one', name: 'Yan' },
  });
  assert.deepEqual(self.bondIds, ['bond_x_bf_new_one']);
  // The public sentence still has to name the bond; an id typed into the sentence is not a name.
  const typed = compileEffect('Cứ mỗi 3 tầng Liên minh bond_x_bf_new_one, ATK +2%', {
    allies: [], selfBond: { id: 'bond_x_bf_new_one', name: 'Yan' },
  });
  assert.equal(typed.unknown.length, 1);
});

/** One authored effect in a minimal battle; `contentInfo` is the prep-side snapshot read by round/permanent lines. */
function setup(effect, { layers = 0, contentInfo = {} } = {}) {
  setGameData({ bonds: {
    [ID]: {
      bondId: ID, isCore: false, customForge: true,
      buffs: [{ key: 'bondforge:effect' }], bb: {}, customForgeEffects: { effects: [effect] },
    },
    yanShip: { bondId: 'yanShip', isCore: true },
  } });
  const unit = {
    kind: 'op', ownerId: 1, alive: true, deployed: true, id: 'u1', def: { bonds: [ID] }, items: [], mem: {},
    buffs: [], s: { atk: 100, maxHp: 1000 },
  };
  const state = {
    playerId: 1, input: { contentInfo },
    bonds: { [ID]: { active: true, tier: 1, layers: 0 }, yanShip: { active: true, tier: 1, layers } },
  };
  const hooks = new Map();
  const battle = {
    time: 0, players: [state], allyUnits: [unit], getPlayer: () => state,
    flags: { layerGainsEnabled: true },
    grid: { inRect: () => true, tile: () => ({ build: 'NONE' }) }, unitAt: () => null,
    addBuff(u, spec) {
      const buff = { key: spec.key, mods: spec.mods || {}, refresh: spec.refresh };
      const i = u.buffs.findIndex((b) => b.key === buff.key);
      if (i >= 0) u.buffs[i] = buff; else u.buffs.push(buff);
      return buff;
    },
    removeBuff(u, key) { u.buffs = u.buffs.filter((b) => b.key !== key); },
    addLayers(pid, bond, n) { state.bonds[bond].layers += n; return n; },
    on(name, fn) { if (!hooks.has(name)) hooks.set(name, []); hooks.get(name).push(fn); },
    after(_delay, fn) { fn(); }, rng: () => 0, fx() {},
    emit(name, ev) { for (const fn of hooks.get(name) || []) fn(ev); },
  };
  install(battle);
  return {
    battle, unit, state,
    buff: () => unit.buffs.find((b) => b.key === `bondforge:${ID}`),
  };
}

test('[FORGE] current reads live active Alliance layers and refreshes when that Alliance gains one', () => {
  const h = setup(effectFor('current'), { layers: 6 });
  try {
    approx(h.buff().mods.atkPct, 0.04, 'floor(6 / 3) × authored 2%');
    h.state.bonds.yanShip.layers = 8;
    h.battle.emit('layerGain', { playerId: 1, bondId: 'yanShip' });
    approx(h.buff().mods.atkPct, 0.04, 'a partial step changes nothing');
    h.state.bonds.yanShip.layers = 9;
    h.battle.emit('layerGain', { playerId: 1, bondId: 'yanShip' });
    approx(h.buff().mods.atkPct, 0.06);
  } finally { setGameData(null); }
});

test('[FORGE] round and permanent read the authored per-round counter and the match-long total', () => {
  const contentInfo = { roundLayerGains: { yanShip: 6 }, totalLayerGains: { yanShip: 12 } };
  for (const [mode, expected] of [['round', 0.04], ['permanent', 0.08]]) {
    const h = setup(effectFor(mode), { layers: 100, contentInfo });
    try {
      approx(h.buff().mods.atkPct, expected, mode);
      // A snapshot variable does not follow an in-battle layer gain.
      h.state.bonds.yanShip.layers = 200;
      h.battle.emit('layerGain', { playerId: 1, bondId: 'yanShip' });
      approx(h.buff().mods.atkPct, expected, mode);
    } finally { setGameData(null); }
  }
});

test('[FORGE] battle only counts layers gained after battle setup', () => {
  const h = setup(effectFor('battle'), { layers: 2 });
  try {
    assert.equal(h.buff()?.mods.atkPct, undefined, 'layers held at setup are not a new gain');
    h.state.bonds.yanShip.layers = 6;
    h.battle.emit('layerGain', { playerId: 1, bondId: 'yanShip' });
    approx(h.buff().mods.atkPct, 0.02, 'floor((6 - 2) / 3) × authored 2%');
    h.state.bonds.yanShip.layers = 9;
    h.battle.emit('layerGain', { playerId: 1, bondId: 'yanShip' });
    approx(h.buff().mods.atkPct, 0.04);
  } finally { setGameData(null); }
});

test('[FORGE] the writer rejects malformed layer-stat records instead of filling a value in', () => {
  const bond = compileEffect(LINES.round, { allies: ALLIES }).bond;
  const form = (effect) => ({
    slug: 'layer-stat-test', thresholds: [1, 2], effect,
    i18n: {
      vi: { name: 'Layer stat', desc: 'Layer stat' },
      en: { name: 'Layer stat', desc: 'Layer stat' },
    },
  });
  assert.doesNotThrow(() => validateSpec(form(bond)));
  const bad = structuredClone(bond);
  bad.customForgeEffects.effects[0].mode = 'bogus';
  assert.throws(() => validateSpec(form(bad)), /invalid layer stat mode/);
});
