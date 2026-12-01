// [FORGE] Runtime for the approved Forge-only counter handler: HP lost / kills add a stacked stat buff, optionally
// cancelled after an authored out-of-combat delay, or add Alliance layers through the existing layer-gain path.
// [ASSUMED] user OK 2026-11-28 — these are authored-tool rules, not official garrison records.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { install } from '../../server/sim/content/garrisons/battle.js';
import { setGameData } from '../../server/sim/content/support/index.js';

const KEY = 'forge_gar_event_counter_gain';
const approx = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≈ ${b}`);

function setup(bb, bbStr) {
  const gid = 'garrison_x_bf_counter_test';
  setGameData({ garrisons: { [gid]: {
    garrisonId: gid, eventType: 'IN_BATTLE', effectKey: KEY, bb, bbStr, owners: [],
  } } });
  const state = { bonds: { yanShip: { active: true, tier: 1, layers: 0 } } };
  const unit = {
    id: 'u1', kind: 'op', ownerId: 'p1', side: 'ally', alive: true, deployed: true,
    x: 0, y: 0, tileR: 10, tileC: 5, dir: 'RIGHT', def: { raw: { garrisonIds: [gid] } }, buffs: [],
  };
  const hooks = new Map();
  const battle = {
    time: 0, flags: { layerGainsEnabled: true }, allyUnits: [unit],
    getPlayer: () => state,
    addBuff(u, spec) {
      const buff = { key: spec.key, mods: spec.mods || {}, refresh: spec.refresh, timeLeft: Infinity };
      const i = u.buffs.findIndex((b) => b.key === buff.key);
      if (i >= 0) u.buffs[i] = buff; else u.buffs.push(buff);
      return buff;
    },
    removeBuff(u, key) {
      const before = u.buffs.length;
      u.buffs = u.buffs.filter((b) => b.key !== key);
      return before - u.buffs.length;
    },
    addLayers(pid, bond, n) { state.bonds[bond].layers += n; return n; },
    on(name, fn) { if (!hooks.has(name)) hooks.set(name, []); hooks.get(name).push(fn); },
    emit(name, ev) { for (const fn of hooks.get(name) || []) fn(ev); },
    fx() {}, rng: () => 0,
  };
  install(battle);
  return { battle, unit, state };
}

test('Forge counter: actual HP lost adds one stacked ATK buff per authored step', () => {
  try {
    const { battle, unit } = setup(
      { metric_count: 3, atk: 0.01 },
      { key: KEY, metric: 'hp_lost', target: 'stat' },
    );
    battle.emit('hpChanged', { target: unit, delta: -2 });
    assert.equal(unit.buffs.length, 0, 'a partial step changes nothing');
    battle.emit('hpChanged', { target: unit, delta: -1 });
    assert.equal(unit.buffs.length, 1);
    approx(unit.buffs[0].mods.atkPct, 0.01);
    battle.emit('hpChanged', { target: unit, delta: -3 });
    approx(unit.buffs[0].mods.atkPct, 0.02);
    battle.emit('hpChanged', { target: unit, delta: 5 });
    approx(unit.buffs[0].mods.atkPct, 0.02, 'healing does not advance the counter');
  } finally {
    setGameData(null);
  }
});

test('Forge counter: a temporary stat buff is refreshed by dealing or taking damage and expires after idle time', () => {
  try {
    const { battle, unit } = setup(
      { metric_count: 2, max_hp: 0.05, idle_expire: 5 },
      { key: KEY, metric: 'kill', target: 'stat' },
    );
    const enemy = { side: 'enemy' };
    battle.emit('kill', { killer: unit, victim: enemy });
    battle.emit('kill', { killer: unit, victim: enemy });
    assert.equal(unit.buffs.length, 1);
    approx(unit.buffs[0].mods.hpPct, 0.05);
    battle.time = 4;
    battle.emit('damaged', { source: unit, target: enemy, type: 'phys' });
    battle.emit('tick', { dt: 0.1 });
    assert.equal(unit.buffs.length, 1, 'the kill itself is combat; a later hit refreshes the idle timer');
    battle.time = 9.1;
    battle.emit('tick', { dt: 0.1 });
    assert.equal(unit.buffs.length, 0, 'no damage dealt or taken for five seconds removes the increase');
  } finally {
    setGameData(null);
  }
});

test('Forge counter: only enemy kills count; credited damage refreshes, gauge damage does not', () => {
  try {
    const { battle, unit } = setup(
      { metric_count: 2, attack_speed: 1, idle_expire: 5 },
      { key: KEY, metric: 'kill', target: 'stat' },
    );
    const enemy = { side: 'enemy' };
    battle.emit('kill', { killer: unit, victim: { side: 'ally', kind: 'op' } });
    battle.emit('kill', { killer: unit, victim: { side: 'ally', kind: 'op' } });
    assert.equal(unit.buffs.length, 0, 'killing an ally is not a defeated enemy');
    battle.emit('kill', { killer: unit, victim: enemy });
    battle.emit('kill', { killer: unit, victim: enemy });
    assert.equal(unit.buffs.length, 1);
    approx(unit.buffs[0].mods.aspd, 1);
    battle.time = 4;
    battle.emit('damaged', { source: null, credit: unit, target: enemy, type: 'phys' });
    battle.time = 6;
    battle.emit('damaged', { source: unit, target: enemy, type: 'element' });
    battle.emit('tick', { dt: 0.1 });
    assert.equal(unit.buffs.length, 1, 'element gauge damage does not extend the timer');
    battle.time = 9.1;
    battle.emit('tick', { dt: 0.1 });
    assert.equal(unit.buffs.length, 0);
  } finally {
    setGameData(null);
  }
});

test('Forge counter: HP lost adds Alliance layers through the shared layer-gain path', () => {
  try {
    const { battle, unit, state } = setup(
      { metric_count: 3, bond_add_count: 2 },
      { key: KEY, metric: 'hp_lost', target: 'layer', bond_type: 'bond_by_id', bond_id: 'yanShip', bond_add_type: 'by_count' },
    );
    battle.emit('hpChanged', { target: unit, delta: -2 });
    assert.equal(state.bonds.yanShip.layers, 0);
    battle.emit('hpChanged', { target: unit, delta: -4 });
    assert.equal(state.bonds.yanShip.layers, 4, 'two authored steps × two layers each');
  } finally {
    setGameData(null);
  }
});
