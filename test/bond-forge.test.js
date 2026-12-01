// test/bond-forge.test.js — the Bond Forge compiler, overlay writer and rebuild merge.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import os from 'node:os';
import path from 'node:path';

import { compileEffect, compileBond, compileNonCombat, compileLeveledBond } from '../public/tools/bond-effect-compiler.js';
import { applyBond, buildRecord, deleteBond, validateSpec, bondId } from '../tools/bond-forge.mjs';
import { mergeCustomBonds } from '../tools/build-data.mjs';
import { forgeMods, install, registerMeta } from '../server/sim/content/bonds/custom.js';
import { setGameData } from '../server/sim/content/support/index.js';
import { createBondForgeRoutes } from '../server/bond-forge.js';
import { tierFor } from '../server/match/bondsMeta.js';
import { drawDisabledBonds } from '../server/match/pool.js';
import { formatBondEffect } from '../public/js/ui/richText.js';

const json = async (p) => JSON.parse(await readFile(p, 'utf8'));

/** Minimal req/res pair for the read-only preview / meta endpoints. */
function mockHttp(method, url, body = null) {
  const res = { status: 0, payload: null, writeHead(status) { this.status = status; }, end(chunk) { this.payload = chunk ? JSON.parse(chunk.toString()) : null; } };
  const req = Readable.from(body == null ? [] : [Buffer.from(JSON.stringify(body))]);
  req.method = method;
  req.url = url;
  req.headers = {};
  req.socket = { remoteAddress: '127.0.0.1' };
  return { req, res };
}

test('Vietnamese effect text compiles to bond bb/buffs without inventing numbers', () => {
  const out = compileEffect('Tăng 30% ATK. Mỗi lớp tăng 0.9% ATK.');
  assert.equal(out.ok, true);
  assert.equal(out.unknown.length, 0);
  assert.deepEqual(out.bond.bb, { base_atk: 0.3, atk_per_stack: 0.009 });
  assert.equal(out.bond.buffs[0].key, 'bondforge:effect');
  assert.equal(out.dsl[0].do[0].buff.mods.atkPct, 0.3);
});

test('attack speed is not mistaken for attack', () => {
  const out = compileEffect('Tăng 12% attack speed.');
  assert.equal(out.ok, true);
  assert.deepEqual(out.bond.bb, { base_attack_speed: 0.12 });
});

test('lifesteal compiles healing from damage dealt with an auto-filled per-layer index', () => {
  const out = compileEffect('Hút máu 20% theo sát thương gây ra. Mỗi lớp +1%.');
  assert.equal(out.ok, true);
  assert.equal(out.unknown.length, 0);
  assert.deepEqual(out.bond.customForgeEffects.effects, [{
    kind: 'lifesteal', ratio: 0.2, perLayer: 0.01, source: 'hut mau 20% theo sat thuong gay ra',
  }]);
  // The number the author wrote is stored once; `{i:0%}` on the card fills from bb + live layers.
  assert.deepEqual(out.bond.effectDescParams, [
    { index: 0, format: '0%', base: 'lifesteal', perStack: 'lifesteal_per_stack' },
  ]);
  assert.equal(formatBondEffect({ ...out.bond, effectDesc: 'Hút máu {0:0%}.' }, 5), 'Hút máu 25%.');
  // A one-line spell is legal too; without a per-layer clause it simply has no per-stack number.
  const oneLine = compileEffect('Hút máu 15% theo đòn đánh.');
  assert.equal(oneLine.ok, true);
  assert.equal(oneLine.bond.customForgeEffects.effects[0].perLayer, 0);
});

test('a per-layer probability attaches only to chance effects, never lifesteal or plain stats', () => {
  const out = compileEffect('Hút máu 20% theo sát thương gây ra. Có 10% xác suất ra đòn tất sát, '
    + 'gây 300% sát thương. Mỗi lớp +0,1% xác suất.');
  assert.equal(out.ok, true);
  assert.equal(out.unknown.length, 0);
  assert.deepEqual(out.bond.customForgeEffects.effects.map((e) => ({
    kind: e.kind, ratio: e.ratio, perLayer: e.perLayer, chance: e.chance, perLayerChance: e.perLayerChance,
  })), [
    { kind: 'lifesteal', ratio: 0.2, perLayer: 0, chance: undefined, perLayerChance: undefined },
    { kind: 'crit', ratio: undefined, perLayer: undefined, chance: 0.1, perLayerChance: 0.001 },
  ]);
  assert.equal(out.bond.bb.lifesteal, 0.2);
  assert.equal(out.bond.bb.lifesteal_per_stack, undefined);

  const stat = compileEffect('Tăng 20% ATK. Mỗi lớp +0,1% xác suất.');
  assert.deepEqual(stat.bond.bb, { base_atk: 0.2 });
  assert.equal(stat.bond.customForgeEffects.effects[0].perLayer, 0);
  assert.equal(stat.bond.customForgeEffects.effects[0].perLayerChance, undefined);
});

test('unrecognised sentences are reported, not guessed', () => {
  const out = compileEffect('Tăng 20% DEF. Gọi một con quái vật.');
  assert.equal(out.ok, true);
  assert.equal(out.unknown.length, 1);
  assert.deepEqual(out.bond.bb, { base_def: 0.2 });
});

test('an empty or unsupported effect never produces a record', () => {
  assert.equal(compileEffect('').ok, false);
  assert.equal(compileEffect('Gọi một con quái vật.').ok, false);
});

test('forgeMods reads bb and live layers', () => {
  const mods = forgeMods({ base_atk: 0.3, atk_per_stack: 0.01 }, 5);
  assert.equal(mods.atkPct, 0.35);
});

test('the Bond Forge accepts the shared HP-loss / kill counter sentences natively', () => {
  const allies = [{ id: 'yanShip', name: 'Yan', label: 'Yan' }, { id: 'coreShip', name: 'Core', label: 'Core' }];
  const stat = compileEffect('Khi vào trận, mỗi 3 HP đã mất, Đặc vụ này nhận +2% ATK và HP.', { allies });
  assert.equal(stat.ok, true);
  assert.equal(stat.unknown.length, 0);
  assert.deepEqual(stat.forge.effects, [{
    kind: 'counter', metric: 'hp_lost', count: 3, target: 'stat',
    source: 'khi vao tran, moi 3 hp da mat, dac vu nay nhan +2% atk va hp',
    stats: ['atk', 'hp'], amount: 0.02, percent: true,
  }]);

  const temporary = compileEffect('Khi vào trận, mỗi 2 kẻ địch bị đánh bại, Đặc vụ này nhận +0.5 ASPD, '
    + 'tạm thời, huỷ bỏ sau khi không ở trạng thái giao tranh trong 5 giây.', { allies });
  assert.equal(temporary.ok, true);
  assert.deepEqual(temporary.forge.effects[0], {
    kind: 'counter', metric: 'kill', count: 2, target: 'stat',
    source: 'khi vao tran, moi 2 ke dich bi danh bai, dac vu nay nhan +0.5 aspd, tam thoi, '
      + 'huy bo sau khi khong o trang thai giao tranh trong 5 giay',
    stats: ['aspd'], amount: 0.5, percent: false, idleExpire: 5,
  });

  const layer = compileEffect('Cứ mỗi 4 HP đã mất, +2 Tầng cho Liên minh [Yan] đang hoạt động.', { allies });
  assert.equal(layer.ok, true);
  assert.deepEqual(layer.forge.effects[0], {
    kind: 'counter', metric: 'hp_lost', count: 4, target: 'layer',
    source: 'cu moi 4 hp da mat, +2 tang cho lien minh [yan] dang hoat dong',
    layerCount: 2, bondIds: ['yanShip'],
  });
});

test('counter-to-layer alliance names use only authoritative ids and an explicit duplicate choice', () => {
  const line = 'Cứ mỗi 4 HP đã mất, +2 Tầng cho Liên minh [Same] đang hoạt động.';
  const duplicates = [{ id: 'bond_x_bf_a_one', name: 'Same', label: 'Same' }, { id: 'bond_x_bf_b_one', name: 'Same', label: 'Same' }];
  const ambiguous = compileEffect(line, { allies: duplicates });
  assert.equal(ambiguous.ok, false);
  assert.equal(ambiguous.unknown.length, 1);
  assert.match(ambiguous.warnings.join(' '), /trùng/);
  assert.equal(compileEffect(line, { allies: duplicates, selectedAlliances: ['bond_x_bf_b_one'] })
    .forge.effects[0].bondIds[0], 'bond_x_bf_b_one');
  // A hand-typed id in the sentence is not a name from /meta and is rejected.
  assert.equal(compileEffect('Cứ mỗi 4 HP đã mất, +2 Tầng cho Liên minh [bond_x_bf_b_one] đang hoạt động.',
    { allies: duplicates, selectedAlliances: ['bond_x_bf_b_one'] }).ok, false);
});

test('counter-to-layer can target the unsaved bond by its authored name and generated id', () => {
  const selfBond = { id: 'bond_x_bf_my_bond_one', name: 'Liên minh Mới', label: 'New Bond' };
  const out = compileEffect('Cứ mỗi 4 HP đã mất, +1 Tầng cho Liên minh [New Bond] đang hoạt động.', { selfBond });
  assert.equal(out.ok, true);
  assert.deepEqual(out.forge.effects[0].bondIds, [selfBond.id]);
});

test('applyBond writes an overlay survive-able by build-data and deleteBond removes it', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'bond-forge-'));
  await mkdir(path.join(root, 'data'));
  await writeFile(path.join(root, 'data', 'bonds.json'), '{}');
  await writeFile(path.join(root, 'data', 'custom-bonds.json'), '{"version":1,"bonds":{},"entries":{}}');
  await writeFile(path.join(root, 'data', 'assets.json'), '{"version":1,"stats":{"bonds":0},"bonds":{}}');
  const effect = compileEffect('Tăng 25% ATK. Mỗi lớp tăng 1% ATK.').bond;
  const spec = {
    slug: 'test-bond', thresholds: [3, 6], countMode: 'BOARD', isCore: false,
    i18n: { vi: { name: 'Liên minh thử', desc: 'Tăng ATK' }, en: { name: 'Test bond', desc: 'ATK up' } },
    effect,
  };
  assert.equal(validateSpec(spec).id, bondId('test-bond'));
  const applied = await applyBond(spec, null, { root });
  assert.equal(applied.id, 'bond_x_bf_test_bond_one');
  const bonds = await json(path.join(root, 'data', 'bonds.json'));
  assert.equal(bonds[applied.id].thresholds[1], 6);
  assert.equal(bonds[applied.id].customForge, true);
  const custom = await json(path.join(root, 'data', 'custom-bonds.json'));
  assert.ok(custom.bonds[applied.id]);
  const enOverlay = await json(path.join(root, 'data', 'i18n', 'forge.en.json'));
  assert.equal(enOverlay.files.bonds[applied.id].name, 'Test bond');
  // A rebuild keeps the custom record.
  const out = { bonds: {} };
  mergeCustomBonds(out, custom.bonds);
  assert.ok(out.bonds[applied.id]);
  await deleteBond(applied.id, { root });
  const after = await json(path.join(root, 'data', 'bonds.json'));
  assert.equal(after[applied.id], undefined);
  const enAfter = await json(path.join(root, 'data', 'i18n', 'forge.en.json'));
  assert.equal(enAfter.files.bonds[applied.id], undefined);
});

test('HTTP API serves meta and previews a bond without touching data files', async () => {
  const handle = createBondForgeRoutes({ log: { error() {} }, trustProxy: false });
  const meta = mockHttp('GET', '/api/bond-forge/meta');
  assert.equal(await handle(meta.req, meta.res, { rawPath: '/api/bond-forge/meta', query: '' }), true);
  assert.equal(meta.res.status, 200);
  assert.ok(meta.res.payload.languages.includes('vi'));
  assert.ok(meta.res.payload.bonds.length > 0);

  const spec = {
    slug: 'api-dry-run', thresholds: [2, 4], countMode: 'BOARD', isCore: false,
    i18n: { vi: { name: 'Thử API', desc: '' }, en: { name: 'API test', desc: '' } },
    effect: compileEffect('Tăng 10% HP.').bond,
  };
  const preview = mockHttp('POST', '/api/bond-forge/preview', { spec });
  assert.equal(await handle(preview.req, preview.res, { rawPath: '/api/bond-forge/preview', query: '' }), true);
  assert.equal(preview.res.status, 200, JSON.stringify(preview.res.payload));
  assert.equal(preview.res.payload.record.bondType, 'REGULAR');
  assert.equal(preview.res.payload.record.bb.base_max_hp, 0.1);

  const unknown = mockHttp('GET', '/api/bond-forge/nope');
  assert.equal(await handle(unknown.req, unknown.res, { rawPath: '/api/bond-forge/nope', query: '' }), true);
  assert.equal(unknown.res.status, 404);
});

test('RES, DEF/RES ignore and damage multipliers compile without guessed values', () => {
  const out = compileEffect('Tăng 20% RES. RES +30. Bỏ qua 30% DEF và 30% RES. Nhận sát thương -20%. Gây sát thương +15%.');
  assert.equal(out.ok, true);
  assert.equal(out.unknown.length, 0);
  assert.deepEqual(out.bond.bb, { base_res_pct: 0.2, base_res: 30, base_def_ignore: 0.3, base_res_ignore: 0.3 });
  const kinds = out.forge.effects.map((e) => e.stat);
  assert.deepEqual(kinds, ['resPct', 'resFlat', 'defIgnore', 'resIgnore', 'damageTaken', 'damageDealt']);
  const mods = forgeMods(out.bond.bb, 0, out.forge.effects);
  assert.equal(mods.resFlat, 30);
  assert.equal(mods.resMul, 1.2);
  assert.equal(mods.defIgnorePct, 0.3);
  assert.equal(mods.resIgnorePct, 0.3);
  assert.equal(mods.physTakenMul, 0.8);
  assert.equal(mods.artsTakenMul, 0.8);
  assert.equal(mods.dmgDealtMul, 1.15);
});

test('an author-written minus or plus sign is preserved, not flipped', () => {
  const out = compileEffect('Giảm 10% ATK. Nhận sát thương +20%. Gây sát thương -15%.');
  assert.equal(out.ok, true);
  assert.equal(out.unknown.length, 0);
  assert.equal(out.bond.bb.base_atk, -0.1);
  const mods = forgeMods(out.bond.bb, 0, out.forge.effects);
  assert.equal(mods.atkPct, -0.1);
  assert.equal(mods.physTakenMul, 1.2);
  assert.equal(mods.artsTakenMul, 1.2);
  assert.equal(mods.dmgDealtMul, 0.85);
});

test('SP gifts and SP cost are explicit actions, not stats', () => {
  const out = compileEffect('Khi kết thúc kỹ năng, có 20% xác suất hồi 12 SP. Khi triển khai hồi 15 SP. Chi phí SP -30%.');
  assert.equal(out.ok, true);
  assert.equal(out.unknown.length, 0);
  assert.deepEqual(out.forge.effects, [
    { kind: 'spEnd', amount: 12, chance: 0.2 },
    { kind: 'spDeploy', amount: 15, chance: 1 },
    { kind: 'spCost', reduction: 0.3 },
  ]);
  // An SP gift with no stated trigger or chance is not invented.
  const guessed = compileEffect('Hồi 12 SP.');
  assert.equal(guessed.unknown.length, 1);
  assert.equal(guessed.ok, false);
});

test('a summon only compiles with a token id chosen from the data', () => {
  const text = 'Triệu hồi token_10000_silent_healrb, số lượng 2, ATK/HP 30%.';
  assert.equal(compileEffect(text).ok, true);
  assert.deepEqual(compileEffect(text).forge.summon, {
    tokenId: 'token_10000_silent_healrb', count: 2, share: 0.3,
  });
  assert.equal(compileEffect('Triệu hồi một con quái vật, số lượng 2.').ok, false);
  const effect = compileEffect(text).bond;
  const base = {
    slug: 'summon-check', thresholds: [3, 6],
    i18n: { vi: { name: 'Triệu hồi', desc: '' }, en: { name: 'Summon', desc: '' } },
    effect,
  };
  assert.doesNotThrow(() => validateSpec(base));
  assert.throws(() => validateSpec({ ...base, effect: { ...effect, customForgeEffects: { summon: { tokenId: 'token_not_real', count: 1, share: 0 } } } }), /unknown summon token/);
  assert.throws(() => validateSpec({ ...base, effect: { ...effect, customForgeEffects: { summon: { tokenId: 'token_10000_silent_healrb', count: 0, share: 0 } } } }), /count must be 1\.\.16/);
});

test('the writer rejects forged counter values and unverified alliance ids', () => {
  const effect = compileEffect('Khi vào trận, mỗi 3 HP đã mất, Đặc vụ này nhận +2% ATK.').bond;
  const spec = {
    slug: 'counter-validation', thresholds: [3, 6],
    i18n: { vi: { name: 'Đếm', desc: '' }, en: { name: 'Counter', desc: '' } },
    effect,
  };
  assert.equal(validateSpec(spec).id, bondId('counter-validation'));
  const withEffect = (patch) => ({
    ...spec,
    effect: { ...effect, customForgeEffects: { ...effect.customForgeEffects, effects: [{ ...patch }] } },
  });
  assert.throws(() => validateSpec(withEffect({ kind: 'counter', metric: 'gold', count: 3, target: 'stat',
    stats: ['atk'], amount: 0.02, percent: true })), /invalid counter metric/);
  assert.throws(() => validateSpec(withEffect({ kind: 'counter', metric: 'hp_lost', count: 0, target: 'stat',
    stats: ['atk'], amount: 0.02, percent: true })), /positive integer/);
  assert.throws(() => validateSpec(withEffect({ kind: 'counter', metric: 'hp_lost', count: 3, target: 'layer',
    layerCount: 1, bondIds: ['bond_x_bf_not_in_data_one'] })), /unknown alliance id/);
});

test('the installer applies custom mods, SP hooks and a data-backed summon', () => {
  const bondIdForge = 'bond_x_bf_runtime_one';
  const text = 'Tăng 20% ATK. Mỗi lớp tăng 1% ATK. Bỏ qua 30% RES. Chi phí SP -30%. '
    + 'Khi kết thúc kỹ năng, có 20% xác suất hồi 12 SP. Khi triển khai hồi 15 SP. '
    + 'Triệu hồi token_10000_silent_healrb, số lượng 2, ATK/HP 30%.';
  const effect = compileEffect(text).bond;
  setGameData({
    bonds: {
      [bondIdForge]: {
        bondId: bondIdForge, isCore: false, customForge: true,
        buffs: effect.buffs, bb: effect.bb, customForgeEffects: effect.customForgeEffects,
      },
    },
    tokens: { token_10000_silent_healrb: { stats: { atk: 85, maxHp: 1000, deployLimit: 2 } } },
  });
  try {
    const hooks = new Map();
    const after = [];
    const summons = [];
    const unit = {
      kind: 'op', ownerId: 1, alive: true, id: 'u1', x: 0, y: 0, tileR: 0, tileC: 0, dir: 'RIGHT',
      def: { bonds: [bondIdForge] }, items: [], mem: {}, buffs: [], s: { atk: 100, maxHp: 1000 },
      skill: { spCostMul: 1, gains: [], gainSp(n, reason) { this.gains.push([n, reason]); return n; } },
    };
    const playerState = { playerId: 1, bonds: { [bondIdForge]: { active: true, tier: 1, layers: 1 } } };
    const battle = {
      players: [playerState], allyUnits: [unit], rect: { r0: 0, r1: 1, c0: 0, c1: 1 },
      getPlayer: (pid) => (pid === 1 ? playerState : null),
      grid: { inRect: () => true, tile: () => ({ build: 'NONE', pass: 'ALL' }) },
      unitAt: () => null,
      addBuff(u, spec) { u.buffs.push(spec); return spec; },
      on(name, fn) { if (!hooks.has(name)) hooks.set(name, []); hooks.get(name).push(fn); },
      after(t, fn) { after.push(fn); },
      rng: () => 0, fx() {},
      spawnToken(owner, tokenId, r, c, opts) { summons.push({ owner, tokenId, r, c, opts }); return { kind: 'token' }; },
      flush() { while (after.length) after.shift()(); },
      emit(name, ctx) { for (const fn of hooks.get(name) || []) fn(ctx); },
    };
    install(battle);
    assert.equal(unit.buffs.at(-1).mods.resIgnorePct, 0.3);
    assert.ok(Math.abs(unit.buffs.at(-1).mods.atkPct - 0.21) < 1e-9);
    assert.equal(unit.skill.spCostMul, 0.7);

    battle.emit('skillEnd', { unit, skill: unit.skill, reason: 'duration' });
    battle.emit('deploy', { unit });
    assert.deepEqual(unit.skill.gains, [[12, 'bond'], [15, 'init']]);
    // A layer change refreshes the standing buff but must not multiply spCostMul a second time.
    playerState.bonds[bondIdForge].layers = 5;
    battle.emit('layerGain', { playerId: 1, bondId: bondIdForge, n: 1 });
    battle.flush();
    assert.ok(Math.abs(unit.buffs.at(-1).mods.atkPct - 0.25) < 1e-9);
    assert.equal(unit.skill.spCostMul, 0.7);

    battle.emit('battleStart', {});
    assert.equal(summons.length, 2);
    assert.equal(summons[0].tokenId, 'token_10000_silent_healrb');
    assert.deepEqual(summons[0].opts.stats, { atk: 115, maxHp: 1300 });
  } finally {
    setGameData(null);
  }
});

test('lifesteal heals the damage dealer from live layers', () => {
  const id = 'bond_x_bf_life_one';
  const effect = compileEffect('Hút máu 20% theo sát thương gây ra. Mỗi lớp +1%.').bond;
  setGameData({ bonds: { [id]: {
    bondId: id, isCore: false, customForge: true,
    buffs: effect.buffs, bb: effect.bb, customForgeEffects: effect.customForgeEffects,
  } } });
  try {
    const hooks = new Map();
    const heals = [];
    const unit = {
      kind: 'op', ownerId: 1, alive: true, id: 'u1', def: { bonds: [id] }, items: [], mem: {},
      buffs: [], s: { atk: 100, maxHp: 1000 }, skill: { spCostMul: 1 },
    };
    const playerState = { playerId: 1, bonds: { [id]: { active: true, tier: 1, layers: 5 } } };
    const battle = {
      players: [playerState], allyUnits: [unit], getPlayer: (pid) => (pid === 1 ? playerState : null),
      rect: { r0: 0, r1: 1, c0: 0, c1: 1 },
      grid: { inRect: () => true, tile: () => ({ build: 'NONE' }) }, unitAt: () => null,
      addBuff(u, spec) { u.buffs.push(spec); return spec; },
      on(name, fn) { if (!hooks.has(name)) hooks.set(name, []); hooks.get(name).push(fn); },
      after() {}, rng: () => 0, fx() {},
      heal(source, target, amount, opts) { heals.push([source, target, amount, opts]); return amount; },
      emit(name, ctx) { for (const fn of hooks.get(name) || []) fn(ctx); },
    };
    install(battle);
    // 0.2 + 0.01 × 5 layers = 0.25 → 25 HP back from 100 damage.
    battle.emit('damageApplied', { source: unit, target: { side: 'enemy' }, amount: 100 });
    assert.equal(heals.length, 1);
    assert.equal(heals[0][0], unit);
    assert.equal(heals[0][2], 25);
    // An ally target and a non-member source never trigger this union's lifesteal.
    battle.emit('damageApplied', { source: unit, target: { side: 'ally' }, amount: 100 });
    battle.emit('damageApplied', { source: { ownerId: 2 }, target: { side: 'enemy' }, amount: 100 });
    assert.equal(heals.length, 1);
    // Healing is not a probability: no invented 100% cap, so the author's layer sum can exceed it.
    playerState.bonds[id].layers = 100;
    battle.emit('damageApplied', { source: unit, target: { side: 'enemy' }, amount: 100 });
    assert.equal(heals[1][2], 120); // 0.2 + 0.01 × 100 = 1.2
  } finally {
    setGameData(null);
  }
});

test('validateSpec keeps the author in charge of every number', () => {
  const base = {
    slug: 'numbers', name: 'Numbers', thresholds: [3, 6],
    i18n: { vi: { name: 'Numbers', desc: '' }, en: { name: 'Numbers', desc: '' } },
    effect: { buffs: [{ key: 'bondforge:effect' }] },
  };
  assert.throws(() => validateSpec({ ...base, thresholds: [6, 3] }), /increase/);
  assert.throws(() => validateSpec({ ...base, thresholds: [3] }), /2\.\.16/);
  assert.throws(() => validateSpec({ ...base, slug: 'Bad Slug' }), /invalid id/);
});

test('validateSpec accepts authored lifesteal and sale chances, bounds every number', () => {
  const effect = compileBond({
    combat: 'Hút máu 20% theo sát thương gây ra. Mỗi lớp +1%.',
    nonCombat: 'Bán nhân vật có 10% xác suất nhận thêm 2 tiền. Mỗi lớp +1% xác suất.',
  }).bond;
  const base = {
    slug: 'life-sale', thresholds: [3, 6],
    i18n: { vi: { name: 'A', desc: '' }, en: { name: 'A', desc: '' } }, effect,
  };
  assert.doesNotThrow(() => validateSpec(base));
  const badEffect = (kind, patch) => validateSpec({ ...base, effect: {
    ...effect, customForgeEffects: {
      ...effect.customForgeEffects,
      [kind]: [{ ...effect.customForgeEffects[kind][0], ...patch }],
    },
  } });
  assert.throws(() => badEffect('meta', { baseChance: 2 }), /sale chance must be 0\.\.1/);
  assert.throws(() => badEffect('meta', { perLayerChance: -0.1 }), /per layer/);
  assert.throws(() => badEffect('meta', { count: 0 }), /count must be 1/);
  assert.throws(() => badEffect('effects', { ratio: 1.5 }), /lifesteal ratio/);
  assert.throws(() => badEffect('effects', { perLayer: -1 }), /lifesteal perLayer/);
});

test('non-combat text compiles only authored layer milestones', () => {
  const out = compileNonCombat('Mỗi 10 lớp nhận 2 tiền. Mỗi 20 lớp nhận ngẫu nhiên 1 vật phẩm cùng cấp cửa hàng. '
    + 'Mỗi 30 lớp nhận ngẫu nhiên 2 nhân vật cùng cấp cửa hàng.');
  assert.equal(out.ok, true);
  assert.equal(out.unknown.length, 0);
  assert.deepEqual(out.effects.map(({ kind, layer, count }) => ({ kind, layer, count })), [
    { kind: 'coin', layer: 10, count: 2 },
    { kind: 'randomItem', layer: 20, count: 1 },
    { kind: 'randomChess', layer: 30, count: 2 },
  ]);

  // A missing number or the wrong reward pool is listed, never filled in with a guessed value.
  const bad = compileNonCombat('Mỗi 10 lớp nhận tiền. Nhận 5 tiền. Mỗi 20 lớp nhận một vật phẩm.');
  assert.equal(bad.ok, false);
  assert.equal(bad.unknown.length, 3);

  const combined = compileBond({ combat: 'Tăng 10% ATK.', nonCombat: 'Mỗi 10 lớp nhận 2 tiền' });
  assert.equal(combined.ok, true);
  assert.equal(combined.bond.bb.base_atk, 0.1);
  assert.deepEqual(combined.bond.customForgeEffects.meta, [out.effects[0]]);
  assert.equal(combined.dsl.at(-1).when, 'every 10 layers');

  // A bond may be authored with non-combat text alone; the empty combat buff is still a valid record.
  const metaOnly = compileBond({ nonCombat: 'Mỗi 10 lớp nhận 2 tiền' });
  assert.equal(metaOnly.ok, true);
  assert.deepEqual(metaOnly.bond.bb, {});
  assert.deepEqual(metaOnly.bond.customForgeEffects.meta, [out.effects[0]]);
});

test('sale chance text compiles both authored percentages without inventing a number', () => {
  const out = compileNonCombat('Bán nhân vật có 10% xác suất nhận thêm 2 tiền. Mỗi lớp +1% xác suất.');
  assert.equal(out.ok, true);
  assert.equal(out.unknown.length, 0);
  assert.deepEqual(out.effects.map(({ kind, baseChance, perLayerChance, count }) =>
    ({ kind, baseChance, perLayerChance, count })), [
    { kind: 'sellCoinChance', baseChance: 0.1, perLayerChance: 0.01, count: 2 },
  ]);
  assert.equal(out.dsl[0].when, 'on chess sold');
  // Both percentages in one sentence work too; a missing per-layer clause is reported, never filled with 0.
  assert.equal(compileNonCombat('Bán nhân vật có 10% xác suất nhận thêm 2 tiền, mỗi lớp +1% xác suất.').ok, true);
  const missing = compileNonCombat('Bán nhân vật có 10% xác suất nhận thêm 2 tiền.');
  assert.equal(missing.ok, false);
  assert.equal(missing.unknown.length, 1);
});

test('one per-layer clause attaches to every authored sale chance, including operator rewards', () => {
  const tier3 = 'Bán nhân vật có 100% xác suất nhận thêm 1 tiền, 50% xác suất nhận 1 vật phẩm cùng cấp cửa hàng. '
    + 'Mỗi lớp +0,1% xác suất.';
  const three = compileNonCombat(tier3);
  assert.equal(three.ok, true);
  assert.deepEqual(three.unknown, []);
  assert.deepEqual(three.effects.map(({ kind, baseChance, perLayerChance, count }) =>
    ({ kind, baseChance, perLayerChance, count })), [
    { kind: 'sellCoinChance', baseChance: 1, perLayerChance: 0.001, count: 1 },
    { kind: 'sellItemChance', baseChance: 0.5, perLayerChance: 0.001, count: 1 },
  ]);

  const tier5 = 'Bán nhân vật có 100% xác suất nhận thêm 1 tiền, 50% xác suất nhận 1 vật phẩm cùng cấp cửa hàng, '
    + '50% xác suất nhận 1 nhân vật cùng cấp cửa hàng, 1% nhận 1 nhân vật cấp 6 ngẫu nhiên. '
    + 'Mỗi lớp +0,1% xác suất.';
  const five = compileNonCombat(tier5);
  assert.equal(five.ok, true);
  assert.deepEqual(five.unknown, []);
  assert.deepEqual(five.effects.map(({ kind, baseChance, perLayerChance, count, tier }) =>
    ({ kind, baseChance, perLayerChance, count, tier })), [
    { kind: 'sellCoinChance', baseChance: 1, perLayerChance: 0.001, count: 1, tier: undefined },
    { kind: 'sellItemChance', baseChance: 0.5, perLayerChance: 0.001, count: 1, tier: undefined },
    { kind: 'sellChessChance', baseChance: 0.5, perLayerChance: 0.001, count: 1, tier: undefined },
    { kind: 'sellFixedTierChance', baseChance: 0.01, perLayerChance: 0.001, count: 1, tier: 6 },
  ]);
  assert.ok(five.effects.every((e) => e.perLayerChance === 0.001));
});

test('exact activation is the Solo-shaped ceiling; upward tiers are freely chosen', () => {
  const base = {
    slug: 'exact', thresholds: [4], activationMode: 'exact', countMode: 'BOARD', isCore: false,
    i18n: { vi: { name: 'Đúng', desc: '' }, en: { name: 'Exact', desc: '' } },
    effect: { buffs: [{ key: 'bondforge:effect' }], customForgeEffects: {} },
  };
  const exact = validateSpec(base);
  assert.deepEqual(exact.thresholds, [4]);
  assert.equal(exact.thresholdTemplate, 'count_threshold_downward');
  assert.equal(exact.maxCount, 4);
  const record = buildRecord(base, exact, {});
  assert.equal(tierFor(record, 3), 0);
  assert.equal(tierFor(record, 4), 1);
  assert.equal(tierFor(record, 5), 0); // above the ceiling it stops, like 独行

  const many = { ...base, slug: 'many', activationMode: 'upward', thresholds: [2, 3, 5, 7, 11] };
  const up = validateSpec(many);
  assert.deepEqual(up.thresholds, [2, 3, 5, 7, 11]);
  assert.equal(up.thresholdTemplate, 'count_threshold_upward');
  assert.equal(up.maxCount, null);
  assert.equal(tierFor(buildRecord(many, up, {}), 8), 4);
  assert.throws(() => validateSpec({ ...base, thresholds: [2, 4] }), /exactly one/);
  assert.throws(() => validateSpec({ ...many, thresholds: [2, 2] }), /increase/);
});

test('non-combat milestones accept only authored, bounded numbers', () => {
  const base = {
    slug: 'meta-bounds', thresholds: [2, 4],
    i18n: { vi: { name: 'Meta', desc: '' }, en: { name: 'Meta', desc: '' } },
    effect: {
      buffs: [{ key: 'bondforge:effect' }],
      customForgeEffects: { meta: [{ kind: 'coin', layer: 10, count: 2 }] },
    },
  };
  assert.doesNotThrow(() => validateSpec(base));
  assert.throws(() => validateSpec({ ...base, effect: { ...base.effect, customForgeEffects: { meta: [{ kind: 'coin', layer: 0, count: 2 }] } } }), /layer must be 1\.\.999/);
  assert.throws(() => validateSpec({ ...base, effect: { ...base.effect, customForgeEffects: { meta: [{ kind: 'randomItem', layer: 10, count: 9999 }] } } }), /count must be 1\.\./);
  assert.throws(() => validateSpec({ ...base, effect: { ...base.effect, customForgeEffects: { meta: [{ kind: 'lifesteal', layer: 10, count: 1 }] } } }), /effect kind/);
});

test('forge bonds enter the same weight and core/add-on ban buckets as shipped bonds', () => {
  const record = (bondId, isCore, weight = 10) => ({ bondId, isCore, weight, thresholds: [2] });
  const bonds = {
    yanShip: record('yanShip', true),
    customCore: record('customCore', true),
    customAddon: record('customAddon', false),
    noWeight: record('noWeight', false, 0),
  };
  const gd = {
    difficulty: 'NORMAL',
    bondIds: Object.keys(bonds),
    bond: (id) => bonds[id],
    bans: () => ({ core: 1, addon: 1 }),
    modeInactiveBonds: new Set(),
    visibleChess: [],
    chess: () => null,
    tierOf: () => 1,
  };
  // Reversing each bucket picks the forge member of both, proving neither is excluded from the draw.
  const drawn = drawDisabledBonds(gd, { shuffle: (a) => a.reverse() }).drawn;
  assert.deepEqual(drawn, ['customAddon', 'customCore']);
  assert.ok(!drawn.includes('noWeight'));

  const spec = {
    slug: 'ban-parity', thresholds: [2, 4], isCore: true,
    i18n: { vi: { name: 'Ban', desc: '' }, en: { name: 'Ban', desc: '' } },
    effect: { buffs: [{ key: 'bondforge:effect' }], customForgeEffects: {} },
  };
  const built = buildRecord(spec, validateSpec(spec), {});
  assert.equal(built.weight, 10);
  assert.equal(built.bondType, 'SEASON');
  assert.equal(built.isCore, true);
});

test('non-combat meta pays layer milestones without a board operator', () => {
  const id = 'bond_x_bf_meta_one';
  const handlers = new Map();
  registerMeta({ global(name, handler) { handlers.set(name, handler); } });
  const handler = handlers.get('bondforge_meta');
  assert.ok(handler?.onLayers && handler?.onRoundStart);

  const counters = {};
  const calls = { funds: [], pending: [], items: [], chess: [], itemTiers: [], chessTiers: [] };
  const ctx = {
    data: { bonds: { [id]: {
      name: 'Meta', customForge: true, customForgeEffects: { meta: [
        { kind: 'coin', layer: 10, count: 2 },
        { kind: 'randomItem', layer: 20, count: 1 },
        { kind: 'randomChess', layer: 30, count: 1 },
      ] },
    } } },
    layers: () => 45,
    phase: 'PREP', round: 3,
    counter: (k) => counters[k] || 0,
    setCounter: (k, v) => { counters[k] = v; return v; },
    bondActive: () => false, // deliberately: the author asked for no board presence requirement
    shopLevel: () => 4,
    addFunds: (n, reason) => calls.funds.push([n, reason]),
    addPendingFunds: (n) => calls.pending.push(n),
    rollItem: (opts) => { calls.itemTiers.push(opts.tier); return 'item_test'; },
    grantItem: (itemId, opts) => calls.items.push([itemId, opts.source]),
    rollChess: (opts) => { calls.chessTiers.push(opts.tier); return 'char_test'; },
    grantChess: (chessId, opts) => calls.chess.push([chessId, opts.source]),
    toast() {},
  };
  handler.onLayers(ctx, { bondId: id });
  assert.deepEqual(calls.funds, [[8, `bond:${id}`]]); // 45/10 milestones × 2
  assert.equal(calls.items.length, 2); // 45/20 milestones
  assert.deepEqual(calls.itemTiers, [4, 4]);
  assert.equal(calls.chess.length, 1); // 45/30 milestones
  assert.deepEqual(calls.chessTiers, [4]);
  assert.equal(counters[`bondforge:${id}:meta:0`], 4);

  // Re-running a hook must not pay the same milestone twice.
  handler.onRoundStart(ctx);
  assert.deepEqual(calls.funds, [[8, `bond:${id}`]]);
  assert.equal(calls.chess.length, 1);

  // After prep ends, the shipped analogue credits funds at the next round start instead.
  counters[`bondforge:${id}:meta:0`] = 0;
  counters['bondaddon:prepEndedRound'] = 3;
  ctx.layers = () => 10;
  handler.onRoundStart(ctx);
  assert.deepEqual(calls.pending, [2]);
  assert.equal(calls.funds.length, 1);
});

test('sale chance rolls live layers on every sale, pays immediately or next round', () => {
  const id = 'bond_x_bf_sale_one';
  const handlers = new Map();
  registerMeta({ global(name, handler) { handlers.set(name, handler); } });
  const handler = handlers.get('bondforge_meta');
  assert.ok(typeof handler.onSold === 'function');

  const funds = [];
  const pending = [];
  let roll = 0;
  const ctx = {
    data: { bonds: { [id]: {
      name: 'Sale', customForge: true, customForgeEffects: { meta: [
        { kind: 'sellCoinChance', baseChance: 0.1, perLayerChance: 0.01, count: 2 },
      ] },
    } } },
    layers: () => 5,
    phase: 'BATTLE', round: 3,
    counter: () => 0,
    rng: () => { const r = roll; roll = 1; return r; }, // first sale hits, later sales miss
    addFunds: (n, reason) => funds.push([n, reason]),
    addPendingFunds: (n) => pending.push(n),
    toast() {},
  };
  // 0.1 + 0.01 × 5 = 0.15: a 0.10 roll wins, a 0.90 roll loses.
  roll = 0.10;
  handler.onSold(ctx, { piece: { id: 'c1' } });
  assert.deepEqual(funds, [[2, `bond:${id}`]]);
  roll = 0.90;
  handler.onSold(ctx, { piece: { id: 'c2' } });
  assert.equal(funds.length, 1);
  // After prep ends the payout is stowed for the next round, like the shipped add-on bonds.
  ctx.phase = 'PREP';
  ctx.counter = (k) => (k === 'bondaddon:prepEndedRound' ? 3 : 0);
  roll = 0.10;
  handler.onSold(ctx, { piece: { id: 'c3' } });
  assert.deepEqual(pending, [2]);
  assert.equal(funds.length, 1);
});

test('item sale chance compiles with an auto-filled index and a written same-tier pool', () => {
  const text = 'Bán nhân vật có 15% xác suất nhận thêm 1 vật phẩm cùng cấp cửa hàng. Mỗi lớp +2% xác suất.';
  const out = compileNonCombat(text);
  assert.equal(out.ok, true);
  assert.equal(out.unknown.length, 0);
  assert.deepEqual(out.effects.map(({ kind, baseChance, perLayerChance, count }) =>
    ({ kind, baseChance, perLayerChance, count })), [
    { kind: 'sellItemChance', baseChance: 0.15, perLayerChance: 0.02, count: 1 },
  ]);
  assert.equal(out.dsl[0].when, 'on chess sold');
  const bond = compileBond({ nonCombat: text }).bond;
  assert.deepEqual(bond.effectDescParams, [
    { index: 0, format: '0%', base: 'sell_item_prob', perStack: 'sell_item_prob_per_stack' },
  ]);
  assert.equal(formatBondEffect({ ...bond, effectDesc: '{0:0%}' }, 5), '25%');
  // No pool phrase, or a missing per-layer percentage, is reported — never filled in.
  assert.equal(compileNonCombat('Bán nhân vật có 15% xác suất nhận thêm 1 vật phẩm. Mỗi lớp +2% xác suất.').ok, false);
  assert.equal(compileNonCombat('Bán nhân vật có 15% xác suất nhận thêm 1 vật phẩm cùng cấp cửa hàng.').ok, false);
});

test('per-layer stat chance and crit compile with authored numbers and auto-filled indices', () => {
  const out = compileEffect('Mỗi lớp có 20% xác suất tăng 5% ATK. Có 25% xác suất ra đòn tất sát, gây 3 lần sát thương.');
  assert.equal(out.ok, true);
  assert.equal(out.unknown.length, 0);
  assert.deepEqual(out.forge.effects.map(({ kind, stat, chance, amount, mul }) => ({ kind, stat, chance, amount, mul })), [
    { kind: 'statChance', stat: 'atk', chance: 0.2, amount: 0.05, mul: undefined },
    { kind: 'crit', stat: undefined, chance: 0.25, amount: undefined, mul: 3 },
  ]);
  assert.deepEqual(out.bond.effectDescParams, [
    { index: 0, format: '0%', base: 'atk_prob' },
    { index: 1, format: '0%', base: 'atk_chance_amount' },
    { index: 2, format: '0%', base: 'crit_prob' },
    { index: 3, format: '0', base: 'crit_mul' },
  ]);
  assert.equal(formatBondEffect({ ...out.bond, effectDesc: '{0:0%}/{1:0%}/{2:0%}×{3}' }, 9), '20%/5%/25%×3');
  // A crit needs an authored multiplier; a plain chance sentence is not silently given one.
  assert.equal(compileEffect('Có 25% xác suất ra đòn tất sát.').unknown.length, 1);
});

test('per-layer chance attaches to authored chance effects, not lifesteal or plain stats', () => {
  const crit = compileEffect('Hút máu 20% theo sát thương gây ra. Có 25% xác suất ra đòn tất sát ×3. Mỗi tầng tăng 0,1% tỉ lệ.');
  assert.equal(crit.ok, true);
  assert.deepEqual(crit.unknown, []);
  const lifesteal = crit.forge.effects.find((e) => e.kind === 'lifesteal');
  const c = crit.forge.effects.find((e) => e.kind === 'crit');
  assert.equal(lifesteal.perLayer, 0, 'lifesteal ratio must not get per-layer chance');
  assert.equal(c.perLayerChance, 0.001, 'crit chance gets the per-layer chance');
  assert.deepEqual(crit.bond.effectDescParams.find((p) => p.base === 'lifesteal'), { index: 0, format: '0%', base: 'lifesteal' });
  assert.deepEqual(crit.bond.effectDescParams.find((p) => p.base === 'crit_prob'), { index: 1, format: '0%', base: 'crit_prob', perStack: 'crit_prob_per_stack' });

  const sale = compileBond({
    combat: '',
    nonCombat: 'Bán nhân vật có 10% xác suất nhận thêm 2 tiền. Mỗi lớp +1% xác suất.',
  }).bond;
  assert.deepEqual(sale.customForgeEffects.meta[0], { kind: 'sellCoinChance', baseChance: 0.1, perLayerChance: 0.01, count: 2, source: sale.customForgeEffects.meta[0].source });
});

test('shipped forge bonds keep per-layer growth on probabilities, not lifesteal or plain stats', async () => {
  const [built, overlay] = await Promise.all([
    readFile(new URL('../data/bonds.json', import.meta.url), 'utf8'),
    readFile(new URL('../data/custom-bonds.json', import.meta.url), 'utf8'),
  ]).then(([a, b]) => [JSON.parse(a), JSON.parse(b)]);
  const reunionId = 'bond_x_bf_bond_reunion_one';
  const traderId = 'bond_x_bf_bond_trader_one';
  const authoredKeys = ['bb', 'buffs', 'effectDescParams', 'desc', 'effectDesc', 'customForgeEffects'];

  // The generated runtime record must match the author overlay: a stale data/bonds.json used to show 25% / 40%
  // crit and put the per-layer step on lifesteal even though the overlay's structured effects were already correct.
  for (const id of [reunionId, traderId]) {
    for (const key of authoredKeys) assert.deepEqual(built[id][key], overlay.bonds[id][key], `${id}.${key} is stale`);
  }
  const reunion = built[reunionId];
  assert.deepEqual(reunion.customForgeEffects.levelTexts.map((t) => t.combat), [
    'Hút máu 20% theo sát thương gây ra. Có 10% xác suất ra đòn tất sát, gây 3 lần sát thương. '
      + 'Mỗi tầng +0,1% xác suất ra đòn tất sát.',
    'Hút máu 40% theo sát thương gây ra. Có 30% xác suất ra đòn tất sát, gây 4 lần sát thương. '
      + 'Mỗi tầng +0,1% xác suất ra đòn tất sát.',
  ]);
  assert.equal(JSON.stringify(reunion).includes('lifesteal_per_stack'), false);
  assert.deepEqual(reunion.customForgeEffects.effects.map(({ kind, ratio, chance, perLayer, perLayerChance }) =>
    ({ kind, ratio, chance, perLayer, perLayerChance })), [
    { kind: 'lifesteal', ratio: 0.2, chance: undefined, perLayer: 0, perLayerChance: undefined },
    { kind: 'crit', ratio: undefined, chance: 0.1, perLayer: undefined, perLayerChance: 0.001 },
    { kind: 'lifesteal', ratio: 0.4, chance: undefined, perLayer: 0, perLayerChance: undefined },
    { kind: 'crit', ratio: undefined, chance: 0.3, perLayer: undefined, perLayerChance: 0.001 },
  ]);
  assert.deepEqual(reunion.customForgeEffects.tierEffects.map((t) => t.bb), [
    { lifesteal: 0.2, crit_prob: 0.1, crit_prob_per_stack: 0.001, crit_mul: 3 },
    { lifesteal: 0.4, crit_prob: 0.3, crit_prob_per_stack: 0.001, crit_mul: 4 },
  ]);

  const trader = built[traderId];
  assert.equal(trader.customForgeEffects.levelTexts[1].nonCombat.includes('1% nhận 1 nhân vật cấp 6'), true);
  assert.deepEqual(trader.customForgeEffects.tierEffects[0].meta.map((e) => e.kind), [
    'sellCoinChance', 'sellItemChance',
  ]);
  assert.deepEqual(trader.customForgeEffects.tierEffects[1].meta.map(
    ({ kind, baseChance, perLayerChance, count, tier }) => ({ kind, baseChance, perLayerChance, count, tier }),
  ), [
    { kind: 'sellCoinChance', baseChance: 1, perLayerChance: 0.001, count: 1, tier: undefined },
    { kind: 'sellItemChance', baseChance: 0.5, perLayerChance: 0.001, count: 1, tier: undefined },
    { kind: 'sellChessChance', baseChance: 0.5, perLayerChance: 0.001, count: 1, tier: undefined },
    { kind: 'sellFixedTierChance', baseChance: 0.01, perLayerChance: 0.001, count: 1, tier: 6 },
  ]);
  assert.deepEqual(trader.effectDescParams.map((p) => p.base), [
    'sell_coin_prob_t1', 'sell_item_prob_t1',
    'sell_coin_prob_t2', 'sell_item_prob_t2', 'sell_chess_prob_t2', 'sell_tier6_prob_t2',
  ]);
});

test('validateSpec bounds the new chance and multiplier numbers', () => {
  const effect = compileBond({
    combat: 'Mỗi lớp có 20% xác suất tăng 5% ATK. Có 25% xác suất ra đòn tất sát ×3.',
    nonCombat: 'Bán nhân vật có 15% xác suất nhận thêm 1 vật phẩm cùng cấp cửa hàng. Mỗi lớp +2% xác suất.',
  }).bond;
  const base = {
    slug: 'chance-bounds', thresholds: [3, 6],
    i18n: { vi: { name: 'A', desc: '' }, en: { name: 'A', desc: '' } }, effect,
  };
  assert.doesNotThrow(() => validateSpec(base));
  const bad = (field, i, patch) => validateSpec({ ...base, effect: {
    ...effect, customForgeEffects: {
      ...effect.customForgeEffects,
      [field]: [{ ...effect.customForgeEffects[field][i], ...patch }],
    },
  } });
  assert.throws(() => bad('effects', 0, { amount: 0 }), /stat chance amount/);
  assert.throws(() => bad('effects', 0, { stat: '' }), /stat chance needs a stat/);
  assert.throws(() => bad('effects', 1, { mul: 0 }), /crit multiplier/);
  assert.throws(() => bad('meta', 0, { baseChance: 2 }), /sale chance must be 0\.\.1/);
  assert.throws(() => bad('meta', 0, { count: 0 }), /count must be 1/);
});

test('crit multiplies attack damage from a union member only', () => {
  const id = 'bond_x_bf_crit_one';
  const effect = compileEffect('Có 25% xác suất ra đòn tất sát ×3.').bond;
  setGameData({ bonds: { [id]: {
    bondId: id, isCore: false, customForge: true,
    buffs: effect.buffs, bb: effect.bb, customForgeEffects: effect.customForgeEffects,
  } } });
  try {
    const hooks = new Map();
    const unit = {
      kind: 'op', ownerId: 1, alive: true, id: 'u1', def: { bonds: [id] }, items: [], mem: {},
      buffs: [], s: { atk: 100, maxHp: 1000 },
    };
    const playerState = { playerId: 1, bonds: { [id]: { active: true, tier: 1, layers: 1 } } };
    let roll = 0;
    const battle = {
      players: [playerState], allyUnits: [unit], getPlayer: () => playerState,
      rect: { r0: 0, r1: 1, c0: 0, c1: 1 },
      grid: { inRect: () => true, tile: () => ({ build: 'NONE' }) }, unitAt: () => null,
      addBuff(u, spec) { u.buffs.push(spec); return spec; },
      on(name, fn) { if (!hooks.has(name)) hooks.set(name, []); hooks.get(name).push(fn); },
      after() {}, rng: () => roll, fx() {},
      emit(name, ctx) { for (const fn of hooks.get(name) || []) fn(ctx); },
    };
    install(battle);
    const hit = (dmg, source = unit, side = 'enemy') => {
      const c = { source, target: { side }, dmg: { isAttack: true, mul: 1, ...dmg } };
      battle.emit('hit', c);
      return c.dmg.mul;
    };
    roll = 0.10; // 10% < 25%: a hit
    assert.equal(hit({}), 3);
    roll = 0.90; // miss
    assert.equal(hit({}), 1);
    assert.equal(hit({ mul: 2 }), 2); // a miss keeps an existing multiplier
    assert.equal(hit({}, { ownerId: 2 }, 'enemy'), 1); // a foreign source is not a member
    assert.equal(hit({}, unit, 'ally'), 1); // friendly damage is not an attack on an enemy
    assert.equal(hit({ isAttack: false, mul: 2 }), 2); // elemental / non-attacks are excluded
  } finally {
    setGameData(null);
  }
});

test('per-layer stat chance rolls once per layer and keeps the tally across refreshes', () => {
  const id = 'bond_x_bf_statchance_one';
  const effect = compileEffect('Mỗi lớp có 50% xác suất tăng 10% ATK.').bond;
  setGameData({ bonds: { [id]: {
    bondId: id, isCore: false, customForge: true,
    buffs: effect.buffs, bb: effect.bb, customForgeEffects: effect.customForgeEffects,
  } } });
  try {
    const hooks = new Map();
    const after = [];
    let rolls = 0;
    const seq = [0.1, 0.9, 0.1, 0.9]; // one hit and one miss per two-layer step
    const unit = {
      kind: 'op', ownerId: 1, alive: true, id: 'u1', def: { bonds: [id] }, items: [], mem: {},
      buffs: [], s: { atk: 100, maxHp: 1000 },
    };
    const playerState = { playerId: 1, bonds: { [id]: { active: true, tier: 1, layers: 2 } } };
    const battle = {
      players: [playerState], allyUnits: [unit], getPlayer: () => playerState,
      rect: { r0: 0, r1: 1, c0: 0, c1: 1 },
      grid: { inRect: () => true, tile: () => ({ build: 'NONE' }) }, unitAt: () => null,
      addBuff(u, spec) { u.buffs.push(spec); return spec; },
      on(name, fn) { if (!hooks.has(name)) hooks.set(name, []); hooks.get(name).push(fn); },
      after(t, fn) { after.push(fn); },
      rng: () => { rolls++; return seq.length ? seq.shift() : 0.9; }, fx() {},
      flush() { while (after.length) after.shift()(); },
      emit(name, ctx) { for (const fn of hooks.get(name) || []) fn(ctx); },
    };
    install(battle);
    assert.equal(rolls, 2); // two layers at battle start
    assert.ok(Math.abs(unit.buffs.at(-1).mods.atkPct - 0.1) < 1e-9);
    playerState.bonds[id].layers = 4;
    battle.emit('layerGain', { playerId: 1, bondId: id, n: 2 });
    battle.flush();
    assert.equal(rolls, 4); // only the two new layers are rolled
    assert.ok(Math.abs(unit.buffs.at(-1).mods.atkPct - 0.2) < 1e-9);
    // A refresh with no new layers must not roll again or add a bonus.
    battle.emit('layerGain', { playerId: 1, bondId: id, n: 0 });
    battle.flush();
    assert.equal(rolls, 4);
    assert.ok(Math.abs(unit.buffs.at(-1).mods.atkPct - 0.2) < 1e-9);
  } finally {
    setGameData(null);
  }
});

test('per-level text compiles into cumulative, tier-gated payloads', () => {
  const out = compileLeveledBond({
    levels: [
      { threshold: 3, combat: 'Tăng 20% ATK. Mỗi lớp +1% ATK.', nonCombat: 'Mỗi 10 lớp nhận 2 tiền.' },
      { threshold: 6, combat: 'Tăng 10% ATK.', nonCombat: '' },
      { threshold: 9, combat: '', nonCombat: '' },
    ],
  });
  assert.equal(out.ok, true);
  assert.deepEqual(out.unknown, []);
  // Display keys carry the level suffix; runtime payloads stay unsuffixed so tiers can be summed.
  assert.deepEqual(out.bond.bb, { base_atk_t1: 0.2, atk_per_stack_t1: 0.01, base_atk_t2: 0.1 });
  assert.deepEqual(out.forge.tierEffects.map((t) => t.bb), [{ base_atk: 0.2, atk_per_stack: 0.01 }, { base_atk: 0.1 }, {}]);
  assert.deepEqual(out.forge.tierEffects.map((t) => t.minTier), [1, 2, 3]);
  assert.deepEqual(out.bond.effectDescParams.map((p) => p.index), [0, 1]);
  assert.deepEqual(out.bond.effectDescParams.map((p) => p.base), ['base_atk_t1', 'base_atk_t2']);
  assert.equal(out.forge.tierEffects[2].effects.length, 0); // blank level is a deliberate no-op

  const spec = {
    slug: 'leveled', name: 'Theo cấp', thresholds: [3, 6, 9], levelClass: 3,
    countMode: 'BOARD', isCore: false,
    i18n: { vi: { name: 'Theo cấp', desc: '' }, en: { name: 'Leveled', desc: '' } },
    effect: out.bond, levelTexts: out.forge.levelTexts,
  };
  assert.doesNotThrow(() => validateSpec(spec));
  const record = buildRecord(spec, validateSpec(spec), {});
  assert.equal(record.levelClass, 3);
  assert.equal(record.customForgeEffects.tierEffects.length, 3);
  assert.deepEqual(record.customForgeEffects.tierEffects[1].bb, { base_atk: 0.1 });
  assert.throws(() => validateSpec({ ...spec, levelClass: 2 }), /level classification/);
  assert.throws(() => validateSpec({ ...spec, effect: { ...out.bond, customForgeEffects: { ...out.forge, tierEffects: out.forge.tierEffects.slice(0, 2) } } }), /level effect count/);
});

test('the author can choose highest-reached-level mode without changing legacy records', () => {
  const levels = [
    { threshold: 3, combat: 'Tăng 20% ATK.' },
    { threshold: 6, combat: 'Tăng 10% ATK.' },
  ];
  const cumulative = compileLeveledBond({ levels });
  const highest = compileLeveledBond({ levels, tierEffectMode: 'highest' });
  assert.equal(cumulative.forge.tierEffectMode, 'cumulative');
  assert.equal(highest.forge.tierEffectMode, 'highest');
  assert.equal(highest.bond.customForgeEffects.tierEffectMode, 'highest');
  assert.deepEqual(cumulative.forge.tierEffects.map((t) => t.bb), highest.forge.tierEffects.map((t) => t.bb));

  const base = {
    slug: 'tier-mode', name: 'Cấp', thresholds: [3, 6], levelClass: 2,
    countMode: 'BOARD', isCore: false,
    i18n: { vi: { name: 'Cấp', desc: '' }, en: { name: 'Tier', desc: '' } },
    levelTexts: highest.forge.levelTexts,
  };
  const spec = { ...base, effect: highest.bond };
  assert.doesNotThrow(() => validateSpec(spec));
  const record = buildRecord(spec, validateSpec(spec), {});
  assert.equal(record.customForgeEffects.tierEffectMode, 'highest');
  const legacyForge = { ...cumulative.forge };
  delete legacyForge.tierEffectMode;
  const legacy = { ...base, effect: { ...cumulative.bond, customForgeEffects: legacyForge } };
  assert.doesNotThrow(() => validateSpec(legacy));
  assert.equal(buildRecord(legacy, validateSpec(legacy), {}).customForgeEffects.tierEffectMode, undefined);
  assert.throws(() => validateSpec({ ...spec, effect: { ...highest.bond, customForgeEffects: { ...highest.forge, tierEffectMode: 'top' } } }), /tier effect mode/);
});

test('the battle installer merges only tiers already reached', () => {
  const out = compileLeveledBond({
    levels: [
      { threshold: 3, combat: 'Tăng 20% ATK.' },
      { threshold: 6, combat: 'Tăng 10% ATK.' },
      { threshold: 9, combat: '' },
    ],
  });
  const id = 'bond_x_bf_tiers_one';
  setGameData({ bonds: { [id]: {
    bondId: id, isCore: false, customForge: true,
    buffs: out.bond.buffs, bb: out.bond.bb, customForgeEffects: out.forge,
  } } });
  try {
    const atkAt = (tier) => {
      const hooks = new Map();
      const unit = {
        kind: 'op', ownerId: 1, alive: true, id: 'u1', def: { bonds: [id] }, items: [], mem: {},
        buffs: [], s: { atk: 100, maxHp: 1000 }, skill: { spCostMul: 1 },
      };
      const playerState = { playerId: 1, bonds: { [id]: { active: true, tier, layers: 1 } } };
      const battle = {
        players: [playerState], allyUnits: [unit], getPlayer: (pid) => (pid === 1 ? playerState : null),
        rect: { r0: 0, r1: 1, c0: 0, c1: 1 },
        grid: { inRect: () => true, tile: () => ({ build: 'NONE' }) }, unitAt: () => null,
        addBuff(u, spec) { u.buffs.push(spec); return spec; },
        on(name, fn) { if (!hooks.has(name)) hooks.set(name, []); hooks.get(name).push(fn); },
        after() {}, rng: () => 0, fx() {}, emit() {},
      };
      install(battle);
      return unit.buffs.at(-1).mods.atkPct;
    };
    assert.ok(Math.abs(atkAt(1) - 0.2) < 1e-9);
    assert.ok(Math.abs(atkAt(2) - 0.3) < 1e-9);
    assert.ok(Math.abs(atkAt(3) - 0.3) < 1e-9);
  } finally {
    setGameData(null);
  }
});

test('highest-level mode uses only the reached tier’s own payload', () => {
  const out = compileLeveledBond({
    levels: [
      { threshold: 3, combat: 'Tăng 20% ATK.' },
      { threshold: 6, combat: 'Tăng 10% ATK.' },
    ],
    tierEffectMode: 'highest',
  });
  const id = 'bond_x_bf_highest_one';
  setGameData({ bonds: { [id]: {
    bondId: id, isCore: false, customForge: true,
    buffs: out.bond.buffs, bb: out.bond.bb, customForgeEffects: out.forge,
  } } });
  try {
    const atkAt = (tier) => {
      const hooks = new Map();
      const unit = {
        kind: 'op', ownerId: 1, alive: true, id: 'u1', def: { bonds: [id] }, items: [], mem: {},
        buffs: [], s: { atk: 100, maxHp: 1000 }, skill: { spCostMul: 1 },
      };
      const playerState = { playerId: 1, bonds: { [id]: { active: true, tier, layers: 1 } } };
      const battle = {
        players: [playerState], allyUnits: [unit], getPlayer: (pid) => (pid === 1 ? playerState : null),
        rect: { r0: 0, r1: 1, c0: 0, c1: 1 },
        grid: { inRect: () => true, tile: () => ({ build: 'NONE' }) }, unitAt: () => null,
        addBuff(u, spec) { u.buffs.push(spec); return spec; },
        on(name, fn) { if (!hooks.has(name)) hooks.set(name, []); hooks.get(name).push(fn); },
        after() {}, rng: () => 0, fx() {}, emit() {},
      };
      install(battle);
      return unit.buffs.at(-1).mods.atkPct;
    };
    assert.ok(Math.abs(atkAt(1) - 0.2) < 1e-9);
    assert.ok(Math.abs(atkAt(2) - 0.1) < 1e-9, 'tier 2 replaces tier 1 instead of adding to it');
  } finally {
    setGameData(null);
  }
});

test('tiered non-combat effects wait for their level and keep stable counters', () => {
  const id = 'bond_x_bf_tiers_meta';
  const handlers = new Map();
  registerMeta({ global(name, handler) { handlers.set(name, handler); } });
  const handler = handlers.get('bondforge_meta');
  const counters = {};
  const funds = [];
  let tier = 1;
  const ctx = {
    data: { bonds: { [id]: {
      name: 'Tiered meta', customForge: true, customForgeEffects: { tierEffects: [
        { minTier: 1, threshold: 3, meta: [{ kind: 'coin', layer: 10, count: 1 }] },
        { minTier: 2, threshold: 6, meta: [{ kind: 'coin', layer: 10, count: 2 }] },
      ] },
    } } },
    bond: () => ({ active: tier > 0, tier }),
    layers: () => 10, phase: 'BATTLE', round: 3,
    counter: (k) => counters[k] || 0,
    setCounter: (k, v) => { counters[k] = v; return v; },
    addFunds: (n, reason) => funds.push([n, reason]),
    toast() {},
  };
  handler.onLayers(ctx, { bondId: id });
  assert.deepEqual(funds, [[1, `bond:${id}`]]);
  tier = 2;
  handler.onLayers(ctx, { bondId: id });
  assert.deepEqual(funds, [[1, `bond:${id}`], [2, `bond:${id}`]]);
  assert.equal(counters[`bondforge:${id}:meta:0`], 1);
  assert.equal(counters[`bondforge:${id}:meta:1`], 1);
  tier = 0;
  handler.onRoundStart(ctx);
  assert.equal(funds.length, 2);
});

test('highest-level mode keeps each tier’s non-combat milestone separate', () => {
  const id = 'bond_x_bf_highest_meta';
  const handlers = new Map();
  registerMeta({ global(name, handler) { handlers.set(name, handler); } });
  const handler = handlers.get('bondforge_meta');
  const counters = {};
  const funds = [];
  let tier = 1;
  const ctx = {
    data: { bonds: { [id]: {
      name: 'Highest meta', customForge: true, customForgeEffects: {
        tierEffectMode: 'highest',
        tierEffects: [
          { minTier: 1, threshold: 3, meta: [{ kind: 'coin', layer: 10, count: 1 }] },
          { minTier: 2, threshold: 6, meta: [{ kind: 'coin', layer: 10, count: 2 }] },
        ],
      },
    } } },
    bond: () => ({ active: tier > 0, tier }),
    layers: () => 10, phase: 'PREP', round: 3,
    counter: (k) => counters[k] || 0,
    setCounter: (k, v) => { counters[k] = v; return v; },
    addFunds: (n, reason) => funds.push([n, reason]),
    toast() {},
  };
  handler.onLayers(ctx, { bondId: id });
  assert.deepEqual(funds, [[1, `bond:${id}`]]);
  assert.equal(counters[`bondforge:${id}:meta:1:0`], 1);
  tier = 2;
  handler.onLayers(ctx, { bondId: id });
  assert.deepEqual(funds, [[1, `bond:${id}`], [2, `bond:${id}`]]);
  assert.equal(counters[`bondforge:${id}:meta:2:0`], 1);
});

test('Bond Forge periodic firestorm compiles with authored duration, interval, ATK%, damage type and direction', () => {
  const out = compileEffect('Bão lửa, kéo dài 36 giây, tái triệu hồi mỗi 2.67 giây, gây sát thương bằng 175% ATK của các đặc vụ thuộc Liên minh này, sát thương pháp, hướng triển khai.');
  assert.equal(out.ok, true, out.warnings.join(' | '));
  assert.deepEqual(out.unknown, []);
  assert.deepEqual(out.bond.customForgeEffects.effects[0], {
    kind: 'firestorm', duration: 36, interval: 2.67, atkScale: 1.75,
    damageType: 'arts', element: null, direction: 'deploy',
    source: 'bao lua, keo dai 36 giay, tai trieu hoi moi 2.67 giay, gay sat thuong bang 175% atk cua cac dac vu thuoc lien minh nay, sat thuong phap, huong trien khai',
  });
});

test('Bond Forge firestorm runtime moves in captured direction and scales by deployed alliance ATK', async () => {
  const { install } = await import('../server/sim/content/bonds/custom.js');
  setGameData({
    bonds: {
      bfFire: {
        customForge: true,
        buffs: [{ key: 'bondforge:effect', bb: {} }],
        customForgeEffects: {
          effects: [{
            kind: 'firestorm', duration: 1, interval: 0.5, atkScale: 1.75,
            damageType: 'arts', element: null, direction: 'deploy',
          }],
        },
      },
    },
  });
  try {
    const hooks = new Map();
    const fx = [];
    const dealt = [];
    const member = {
      id: 11, alive: true, deployed: true, kind: 'op', dir: 'RIGHT',
      ownerId: 1, tileR: 1, tileC: 1, x: 1, y: 1, spawnSeq: 1,
      def: { bonds: ['bfFire'] }, items: [], buffs: [], mem: {},
      s: { atk: 100, maxHp: 1000 }, stats: { damageDone: 0 },
    };
    const enemy = {
      id: 21, alive: true, deployed: true, side: 'enemy', hidden: false, isFlying: false,
      x: 5, y: 1, spawnSeq: 2, s: { flags: {} }, buffs: [], findBuff() { return null; },
    };
    const playerState = { playerId: 1, bonds: { bfFire: { active: true, tier: 1, layers: 1 } } };
    const battle = {
      time: 0, dt: 0.1, rect: { r0: 0, r1: 2, c0: 0, c1: 10 },
      players: [playerState], enemies: [enemy], allyUnits: [member],
      getPlayer: () => playerState,
      fx(kind, p) { fx.push({ kind, ...p }); },
      foesInColliderRadius() { return [enemy]; },
      foesInRadius() { return [enemy]; },
      dealDamage(req) { dealt.push(req); return req.amount; },
      addBuff(u, spec) { u.buffs.push({ ...spec }); return spec; },
      removeBuff() {},
      on(name, fn) { if (!hooks.has(name)) hooks.set(name, []); hooks.get(name).push(fn); },
      emit(name, ctx) { for (const fn of hooks.get(name) || []) fn(ctx); },
    };
    install(battle);
    battle.emit('battleStart');
    battle.emit('tick', { dt: 0.1 });
    assert.ok(fx.filter((e) => e.kind === 'heatwave').length >= 1, 'first volley');
    assert.ok(dealt.length >= 1, 'firestorm deals damage on hit');
    assert.equal(dealt[0].amount, 175, '175% of deployed alliance ATK');
    member.dir = 'LEFT';
    battle.emit('tick', { dt: 0.5 });
    const waves = fx.filter((e) => e.kind === 'heatwave');
    assert.ok(waves.length >= 2, 'resummon after interval');
    assert.deepEqual(waves.slice(0, 2).map((w) => w.dir), ['RIGHT', 'RIGHT'], 'deployment direction captured at storm start');
  } finally {
    setGameData(null);
  }
});

test('per-level descriptions show only the levels already reached', () => {
  const out = compileLeveledBond({
    levels: [
      { threshold: 3, combat: 'Tăng 20% ATK.' },
      { threshold: 6, combat: 'Tăng 10% ATK.' },
    ],
  });
  const bond = structuredClone(out.bond);
  bond.customForgeEffects.tierEffects[0].effectDesc = 'ATK {0:0%}.';
  bond.customForgeEffects.tierEffects[1].effectDesc = 'ATK {0:0%}.';
  assert.equal(formatBondEffect(bond, 0, 1), 'ATK 20%.');
  assert.equal(formatBondEffect(bond, 0, 2), 'ATK 20%.\nATK 30%.');
  bond.customForgeEffects.tierEffectMode = 'highest';
  assert.equal(formatBondEffect(bond, 0, 1), 'ATK 20%.');
  assert.equal(formatBondEffect(bond, 0, 2), 'ATK 10%.', 'the card matches the highest-only runtime payload');
});

test('item sale chance grants same-tier items on a winning roll', () => {
  const id = 'bond_x_bf_saleitem_one';
  const handlers = new Map();
  registerMeta({ global(name, handler) { handlers.set(name, handler); } });
  const handler = handlers.get('bondforge_meta');
  const items = [];
  const tiers = [];
  let roll = 0;
  const ctx = {
    data: { bonds: { [id]: {
      name: 'Item sale', customForge: true, customForgeEffects: { meta: [
        { kind: 'sellItemChance', baseChance: 0.1, perLayerChance: 0.01, count: 2 },
      ] },
    } } },
    layers: () => 5, phase: 'PREP', round: 3,
    counter: (k) => (k === 'bondaddon:prepEndedRound' ? 3 : 0),
    rng: () => { const r = roll; roll = 1; return r; },
    shopLevel: () => 4,
    rollItem: (opts) => { tiers.push(opts.tier); return 'item_test'; },
    grantItem: (itemId, opts) => items.push([itemId, opts.source]),
    toast() {},
  };
  roll = 0.10; // 0.1 + 0.01 × 5 = 0.15: a hit
  handler.onSold(ctx, { piece: { id: 'c1' } });
  assert.deepEqual(items, [['item_test', `bond:${id}`], ['item_test', `bond:${id}`]]);
  assert.deepEqual(tiers, [4, 4]);
  // Items are granted at once even after prep ends; only funds are stowed for next round.
  roll = 0.90;
  handler.onSold(ctx, { piece: { id: 'c2' } });
  assert.equal(items.length, 2);
});

test('operator sale chances grant same-tier and fixed-tier operators on winning rolls', () => {
  const id = 'bond_x_bf_salechess_one';
  const handlers = new Map();
  registerMeta({ global(name, handler) { handlers.set(name, handler); } });
  const handler = handlers.get('bondforge_meta');
  const funds = [];
  const granted = [];
  const tierCalls = [];
  const rolls = [0.4, 0.5, 0.01, 0.99, 0.99, 0.99];
  const ctx = {
    data: { bonds: { [id]: {
      name: 'Trader', customForge: true, customForgeEffects: { meta: [
        { kind: 'sellCoinChance', baseChance: 1, perLayerChance: 0.001, count: 1 },
        { kind: 'sellChessChance', baseChance: 0.5, perLayerChance: 0.001, count: 1 },
        { kind: 'sellFixedTierChance', baseChance: 0.01, perLayerChance: 0.001, count: 1, tier: 6 },
      ] },
    } } },
    layers: () => 5,
    phase: 'BATTLE', round: 3,
    counter: () => 0,
    rng: () => rolls.shift(),
    addFunds: (n, reason) => funds.push([n, reason]),
    addPendingFunds() {},
    shopLevel: () => 4,
    // Same-tier operators fall back to lower pools; a written "cấp 6" rolls only tier 6.
    rollChess: (opts) => { tierCalls.push(opts.tier); return opts.tier === 4 ? null : `chess_${opts.tier}`; },
    grantChess: (chessId, opts) => granted.push([chessId, opts.source]),
    toast() {},
  };
  handler.onSold(ctx, { piece: { id: 'c1' } });
  assert.deepEqual(funds, [[1, `bond:${id}`]]);
  assert.deepEqual(tierCalls, [4, 3, 6]);
  assert.deepEqual(granted, [['chess_3', `bond:${id}`], ['chess_6', `bond:${id}`]]);

  handler.onSold(ctx, { piece: { id: 'c2' } });
  assert.equal(funds.length, 2, 'the authored 100% coin chance stays clamped at 100%');
  assert.equal(tierCalls.length, 3);
  assert.equal(granted.length, 2);
});

test('bond counters stack stats, track combat and add Alliance layers from authored values', () => {
  const id = 'bond_x_bf_counter_one';
  const allies = [{ id: 'yanShip', name: 'Yan', label: 'Yan' }];
  const statEffect = compileEffect('Khi vào trận, mỗi 3 HP đã mất, Đặc vụ này nhận +2% ATK.', { allies }).bond;
  setGameData({ bonds: { [id]: {
    bondId: id, isCore: false, customForge: true,
    buffs: statEffect.buffs, bb: statEffect.bb, customForgeEffects: statEffect.customForgeEffects,
  } } });
  try {
    const hooks = new Map();
    const unit = {
      kind: 'op', ownerId: 1, alive: true, deployed: true, id: 'u1', def: { bonds: [id] }, items: [], mem: {},
      buffs: [], s: { atk: 100, maxHp: 1000 },
    };
    const playerState = { playerId: 1, bonds: { [id]: { active: true, tier: 1, layers: 0 } } };
    const battle = {
      time: 0, players: [playerState], allyUnits: [unit], getPlayer: () => playerState,
      flags: { layerGainsEnabled: true },
      grid: { inRect: () => true, tile: () => ({ build: 'NONE' }) }, unitAt: () => null,
      addBuff(u, spec) {
        const buff = { key: spec.key, mods: spec.mods || {}, refresh: spec.refresh };
        const i = u.buffs.findIndex((b) => b.key === buff.key);
        if (i >= 0) u.buffs[i] = buff; else u.buffs.push(buff);
        return buff;
      },
      removeBuff(u, key) { u.buffs = u.buffs.filter((b) => b.key !== key); },
      addLayers(pid, bond, n) { playerState.bonds[bond].layers += n; return n; },
      on(name, fn) { if (!hooks.has(name)) hooks.set(name, []); hooks.get(name).push(fn); },
      after() {}, rng: () => 0, fx() {},
      emit(name, ctx) { for (const fn of hooks.get(name) || []) fn(ctx); },
    };
    const counterBuff = () => unit.buffs.find((b) => b.key.startsWith(`bondforge:${id}:counter:`));
    install(battle);
    battle.emit('hpChanged', { target: unit, delta: -2 });
    assert.equal(counterBuff(), undefined, 'a partial step changes nothing');
    battle.emit('hpChanged', { target: unit, delta: -1 });
    assert.ok(Math.abs(counterBuff().mods.atkPct - 0.02) < 1e-9);
    battle.emit('hpChanged', { target: unit, delta: -3 });
    assert.ok(Math.abs(counterBuff().mods.atkPct - 0.04) < 1e-9);
    battle.emit('hpChanged', { target: unit, delta: 3 });
    assert.ok(Math.abs(counterBuff().mods.atkPct - 0.04) < 1e-9, 'healing does not advance the counter');
  } finally {
    setGameData(null);
  }

  const tempEffect = compileEffect('Khi vào trận, mỗi 2 kẻ địch bị đánh bại, Đặc vụ này nhận +0.5 ASPD, '
    + 'tạm thời, huỷ bỏ sau khi không ở trạng thái giao tranh trong 5 giây.', { allies }).bond;
  setGameData({ bonds: { [id]: {
    bondId: id, isCore: false, customForge: true,
    buffs: tempEffect.buffs, bb: tempEffect.bb, customForgeEffects: tempEffect.customForgeEffects,
  } } });
  try {
    const hooks = new Map();
    const unit = {
      kind: 'op', ownerId: 1, alive: true, deployed: true, id: 'u1', def: { bonds: [id] }, items: [], mem: {},
      buffs: [], s: { atk: 100, maxHp: 1000 },
    };
    const playerState = { playerId: 1, bonds: { [id]: { active: true, tier: 1, layers: 0 } } };
    const battle = {
      time: 0, players: [playerState], allyUnits: [unit], getPlayer: () => playerState,
      flags: { layerGainsEnabled: true },
      grid: { inRect: () => true, tile: () => ({ build: 'NONE' }) }, unitAt: () => null,
      addBuff(u, spec) {
        const buff = { key: spec.key, mods: spec.mods || {}, refresh: spec.refresh };
        const i = u.buffs.findIndex((b) => b.key === buff.key);
        if (i >= 0) u.buffs[i] = buff; else u.buffs.push(buff);
        return buff;
      },
      removeBuff(u, key) { u.buffs = u.buffs.filter((b) => b.key !== key); },
      addLayers(pid, bond, n) { playerState.bonds[bond].layers += n; return n; },
      on(name, fn) { if (!hooks.has(name)) hooks.set(name, []); hooks.get(name).push(fn); },
      after() {}, rng: () => 0, fx() {},
      emit(name, ctx) { for (const fn of hooks.get(name) || []) fn(ctx); },
    };
    const counterBuff = () => unit.buffs.find((b) => b.key.startsWith(`bondforge:${id}:counter:`));
    install(battle);
    const enemy = { side: 'enemy' };
    battle.emit('kill', { killer: unit, victim: { side: 'ally', kind: 'op' } });
    assert.equal(counterBuff(), undefined, 'killing an ally is not a defeated enemy');
    battle.emit('kill', { killer: unit, victim: enemy });
    battle.emit('kill', { killer: unit, victim: enemy });
    assert.ok(Math.abs(counterBuff().mods.aspd - 0.5) < 1e-9);
    battle.time = 4;
    battle.emit('damaged', { source: null, credit: unit, target: enemy, type: 'phys' });
    battle.time = 6;
    battle.emit('damaged', { source: unit, target: enemy, type: 'element' });
    battle.emit('tick', {});
    assert.ok(counterBuff(), 'credited hits refresh; gauge damage does not expire the gain');
    battle.time = 9.1;
    battle.emit('tick', {});
    assert.equal(counterBuff(), undefined, 'no combat for five seconds removes the gain');
  } finally {
    setGameData(null);
  }

  const layerEffect = compileEffect('Cứ mỗi 4 HP đã mất, +2 Tầng cho Liên minh [Yan] đang hoạt động.', { allies }).bond;
  setGameData({ bonds: { [id]: {
    bondId: id, isCore: false, customForge: true,
    buffs: layerEffect.buffs, bb: layerEffect.bb, customForgeEffects: layerEffect.customForgeEffects,
  } } });
  try {
    const hooks = new Map();
    const unit = {
      kind: 'op', ownerId: 1, alive: true, deployed: true, id: 'u1', def: { bonds: [id] }, items: [], mem: {},
      buffs: [], s: { atk: 100, maxHp: 1000 },
    };
    const playerState = { playerId: 1, bonds: {
      [id]: { active: true, tier: 1, layers: 0 }, yanShip: { active: true, tier: 1, layers: 0 },
    } };
    const battle = {
      time: 0, players: [playerState], allyUnits: [unit], getPlayer: () => playerState,
      flags: { layerGainsEnabled: true },
      grid: { inRect: () => true, tile: () => ({ build: 'NONE' }) }, unitAt: () => null,
      addBuff(u, spec) { u.buffs.push(spec); return spec; },
      removeBuff() {},
      addLayers(pid, bond, n) { playerState.bonds[bond].layers += n; return n; },
      on(name, fn) { if (!hooks.has(name)) hooks.set(name, []); hooks.get(name).push(fn); },
      after() {}, rng: () => 0, fx() {},
      emit(name, ctx) { for (const fn of hooks.get(name) || []) fn(ctx); },
    };
    install(battle);
    battle.emit('hpChanged', { target: unit, delta: -3 });
    assert.equal(playerState.bonds.yanShip.layers, 0);
    battle.emit('hpChanged', { target: unit, delta: -5 });
    assert.equal(playerState.bonds.yanShip.layers, 4, 'two authored steps × two layers each');
  } finally {
    setGameData(null);
  }
});
