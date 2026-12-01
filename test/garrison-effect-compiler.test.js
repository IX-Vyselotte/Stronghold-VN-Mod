// test/garrison-effect-compiler.test.js — [FORGE] closed Vietnamese compiler for Operator Forge garrison text.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compileGarrisonEffects } from '../shared/garrison-effect-compiler.js';

const ALLIES = Object.freeze([
  { id: 'yanShip', name: '炎', type: 'SEASON', core: true, desc: null },
  { id: 'victoriaShip', name: '维多利亚', type: 'SEASON', core: true, desc: null },
  { id: 'investShip', name: '投资人', type: 'REGULAR', core: false, desc: null },
]);
const YAN = Object.freeze({ id: 'yanShip', name: '炎' });
const compile = (opts) => compileGarrisonEffects({ allies: ALLIES, ...opts });

test('[FORGE] gain line with "không cần kích hoạt" emits one SERVER_ADD_BOND prep record', () => {
  const line = 'Khi đạt được, Yan层数 +5 không cần kích hoạt';
  const r = compile({ text: line, alliance: YAN, label: 'Yan' });

  assert.equal(r.ok, true);
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(r.unknown, []);
  assert.deepEqual(r.effects, [{
    effectKey: 'SERVER_ADD_BOND', eventType: 'SERVER_GAIN',
    bb: { count: 5 }, bbStr: { bond: 'yanShip' },
    descCanonical: '<获得时>【炎】层数+5（无需激活）',
    source: line, trigger: 'gain',
  }]);
  assert.deepEqual(r.dsl, [{ when: 'on gain', do: ['<获得时>【炎】层数+5（无需激活）'] }]);
});

test('[FORGE] "đã kích hoạt" maps to 已激活 and matches the author-provided Chinese name', () => {
  const line = 'khi dat duoc, 维多利亚层数 +3 da kich hoat';
  const r = compile({ text: line, alliance: { id: 'victoriaShip', name: '维多利亚' }, label: '' });

  assert.equal(r.ok, true);
  assert.equal(r.effects.length, 1);
  assert.equal(r.effects[0].bbStr.bond, 'victoriaShip');
  assert.equal(r.effects[0].descCanonical, '<获得时>【维多利亚】层数+3（已激活）');
  assert.deepEqual(r.unknown, []);
});

test('[FORGE] in-battle ATK / HP / DEF percentages become 1 + authored%/100', () => {
  const text = ['Khi vào trận, ATK +20%', 'Khi vào trận, HP +7%', 'Khi vào trận, DEF +5%'].join('\n');
  const r = compileGarrisonEffects({ text });

  assert.equal(r.ok, true);
  assert.deepEqual(r.effects.map((e) => e.bb), [{ atk: 1.2 }, { max_hp: 1.07 }, { def: 1.05 }]);
  assert.ok(r.effects.every((e) => e.effectKey === 'GAIN_BUFF' && e.eventType === 'IN_BATTLE'
    && e.trigger === 'battle'));
  assert.deepEqual(r.effects.map((e) => e.bbStr), [{}, {}, {}]);
  assert.equal(r.dsl.length, 3);
  assert.deepEqual(r.dsl[0], { when: 'in battle', do: ['ATK +20%'] });
  assert.equal(r.effects[0].descCanonical, '<战斗中>攻击力+20%');
});

test('[FORGE] per-bond line stores authored layers and percent ratio with the authoritative bond id', () => {
  const line = 'Khi vào trận, mỗi 3 tầng Yan, ATK +1%';
  const r = compile({ text: line, alliance: YAN, label: 'Yan' });

  assert.equal(r.ok, true);
  assert.deepEqual(r.effects, [{
    effectKey: 'act1autochess_gar_eff_attrByBond', eventType: 'IN_BATTLE',
    bb: { divide_num: 3, atk: 0.01 },
    bbStr: { key: 'act1autochess_gar_eff_attrByBond', bond_id: 'yanShip' },
    descCanonical: '<战斗中>【炎】每叠加3层，攻击力+1%',
    source: line, trigger: 'battle',
  }]);
  assert.deepEqual(r.dsl, [{ when: 'in battle', do: ['mỗi 3 tầng Yan, ATK +1%'] }]);
});

test('[FORGE] duplicate lines warn once and unknown lines are never guessed', () => {
  const line = 'Khi vào trận, ATK +20%';
  const r = compile({ text: `${line}\n${line}\nMột dòng không rõ` });

  assert.equal(r.ok, false);
  assert.equal(r.effects.length, 1);
  assert.deepEqual(r.warnings, [{ source: line, message: 'duplicate line ignored' }]);
  assert.deepEqual(r.unknown, [{ source: 'Một dòng không rõ', reason: 'unrecognized effect line' }]);
});

test('[FORGE] alliance id must exist verbatim in the authoritative option list', () => {
  const line = 'Khi đạt được, Yan层数 +5 không cần kích hoạt';
  const r = compile({ text: line, alliance: { id: 'fakeShip', name: '炎' }, label: 'Yan' });
  const cased = compile({ text: line, alliance: { id: 'YANShip', name: '炎' }, label: 'Yan' });

  for (const out of [r, cased]) {
    assert.equal(out.ok, false);
    assert.equal(out.effects.length, 0);
    assert.deepEqual(out.warnings, [{ source: null, message: 'selected alliance id is not in the authoritative option list' }]);
    assert.deepEqual(out.unknown, [{ source: line, reason: 'alliance is required for this effect' }]);
  }
});

test('[FORGE] a hand-typed bond id in the text is never accepted as the alliance', () => {
  const line = 'Khi đạt được, yanShip层数 +5 không cần kích hoạt';
  const r = compile({ text: line, alliance: YAN, label: 'Yan' });

  assert.equal(r.ok, false);
  assert.equal(r.effects.length, 0);
  assert.deepEqual(r.unknown, [{ source: line, reason: 'alliance name or label is not present in the line' }]);
});

test('[FORGE] label or authoritative name matches case- and diacritics-insensitively', () => {
  const byLabel = compile({
    text: 'KHI DAT DUOC, yan层数 +5 KHONG CAN KICH HOAT',
    alliance: YAN, label: 'YAN',
  });
  assert.equal(byLabel.ok, true);
  assert.equal(byLabel.effects[0].bbStr.bond, 'yanShip');

  const byName = compile({
    text: 'Khi đạt được, 炎层数 +2 đã kích hoạt',
    alliance: YAN, label: 'wrong label',
  });
  assert.equal(byName.ok, true);
  assert.equal(byName.effects[0].bbStr.bond, 'yanShip');
});

test('[FORGE] activation phrase is required, and two conflicting phrases are not guessed', () => {
  const line = 'Khi đạt được, Yan层数 +5';
  const none = compile({ text: line, alliance: YAN, label: 'Yan' });
  assert.deepEqual(none.unknown, [{ source: line, reason: 'an activation phrase is required' }]);

  const both = 'Khi đạt được, Yan层数 +5 không cần kích hoạt đã kích hoạt';
  const ambiguous = compile({ text: both, alliance: YAN, label: 'Yan' });
  assert.deepEqual(ambiguous.unknown, [{ source: both, reason: 'an activation phrase is required' }]);
  assert.equal(ambiguous.effects.length, 0);
});

test('[FORGE] zero and oversized authored numbers are rejected instead of invented', () => {
  const zeroPercent = 'Khi vào trận, ATK +0%';
  const zeroLayers = 'Khi đạt được, Yan层数 +0 không cần kích hoạt';
  const hugeLayers = 'Khi vào trận, mỗi 999999999999999999999999 tầng Yan, DEF +1%';
  const r = compile({ text: [zeroPercent, zeroLayers, hugeLayers].join('\n'), alliance: YAN, label: 'Yan' });

  assert.equal(r.effects.length, 0);
  assert.deepEqual(r.unknown.map((u) => u.reason), [
    'percentage must be a positive integer from the text',
    'layer count must be a positive integer from the text',
    'counts and percentages must be positive integers from the text',
  ]);
});

test('[FORGE] multiple authored lines compile to multiple records in order', () => {
  const lines = [
    'Khi đạt được, Yan层数 +5 không cần kích hoạt',
    'Khi vào trận, HP +10%',
    'Khi vào trận, mỗi 3 tầng Yan, DEF +2%',
  ];
  const r = compile({ text: `${lines.join('\n')}.`, alliance: YAN, label: 'Yan' });

  assert.equal(r.ok, true);
  assert.deepEqual(r.effects.map((e) => e.trigger), ['gain', 'battle', 'battle']);
  assert.deepEqual(r.effects.map((e) => e.effectKey),
    ['SERVER_ADD_BOND', 'GAIN_BUFF', 'act1autochess_gar_eff_attrByBond']);
  assert.equal(r.dsl.length, 3);
  assert.deepEqual(r.effects[2].bb, { divide_num: 3, def: 0.02 });
});

test('empty text compiles to empty output', () => {
  assert.deepEqual(compile({ text: '' }), { ok: true, warnings: [], unknown: [], effects: [], dsl: [] });
});

test('ESM import is browser-safe (no Node APIs, clocks or randomness)', async () => {
  const mod = await import('../shared/garrison-effect-compiler.js');
  assert.equal(mod.compileGarrisonEffects, compileGarrisonEffects);
  const src = readFileSync(new URL('../shared/garrison-effect-compiler.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /from\s+['"]node:/);
  assert.doesNotMatch(src, /\brequire\s*\(/);
  assert.doesNotMatch(src, /\bMath\.random\b|\bDate\.|\bprocess\./);
});
