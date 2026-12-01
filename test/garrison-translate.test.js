// test/garrison-translate.test.js — [FORGE] Vietnamese-only Attribute translation: one input, exact records out.
// The alliance id always comes from the authoritative /api/operator-forge/meta list; no id, number or handler is guessed.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveAllianceFromText, translateGarrisonText } from '../shared/garrison-effect-compiler.js';

/** The shape the Forge page builds from `meta.bonds` with its own localizer. */
const ALLIES = Object.freeze([
  { id: 'yanShip', name: '炎', label: 'Yan', desc: null, core: true },
  { id: 'victoriaShip', name: '维多利亚', label: 'Victoria', desc: null, core: true },
  { id: 'kjeragShip', name: '谢拉格', label: 'Kjerag', desc: null, core: true },
  { id: 'arcaneShip', name: '奥术', label: 'Arcane', desc: null, core: false },
  { id: 'lateranoShip', name: '拉特兰', label: 'Laterano', desc: null, core: true },
  { id: 'egirShip', name: '阿戈尔', label: 'Ægir', desc: null, core: true },
  { id: 'sargonShip', name: '萨尔贡', label: 'Sargon', desc: null, core: true },
]);
const translate = (text, allies = ALLIES, selectedAlliances = []) =>
  translateGarrisonText({ text, allies, selectedAlliances });

test('[FORGE] the alliance is resolved from Vietnamese text against the authoritative list only', () => {
  const r = resolveAllianceFromText('Khi đạt được, Yan层数 +5, không cần kích hoạt', ALLIES);
  assert.deepEqual(r.alliance, { id: 'yanShip', name: '炎', matched: 'Yan' });
  assert.deepEqual(r.candidates, [r.alliance]);

  const canonical = resolveAllianceFromText('Khi đạt được, 谢拉格层数 +5, đã kích hoạt', ALLIES);
  assert.equal(canonical.alliance.id, 'kjeragShip');

  const typedId = resolveAllianceFromText('Khi đạt được, yanShip层数 +5, đã kích hoạt', ALLIES);
  assert.equal(typedId.alliance, null, 'a hand-typed id is never treated as an authored name');
});

test('[FORGE] every supported sentence pattern translates from Vietnamese alone', () => {
  const text = [
    'Khi đạt được, Yan层数 +5, không cần kích hoạt',
    'Khi đạt được, Yan层数 +2, đã kích hoạt',
    'Khi vào trận, ATK +20%',
    'Khi vào trận, HP +7%',
    'Khi vào trận, DEF +5%',
    'Khi vào trận, mỗi 3 tầng Yan, ATK +1%',
    'Khi vào trận, mỗi 4 tầng Victoria, DEF +2%',
  ].join('\n');
  const r = translate(text);
  assert.equal(r.ok, true, JSON.stringify(r.unknown));
  assert.deepEqual(r.unknown, []);
  assert.deepEqual(r.alliances.map((a) => a.id).sort(), ['victoriaShip', 'yanShip']);
  assert.equal(r.resolved, null, 'two alliances in one paste cannot fill the single-alliance form');
  assert.deepEqual(r.effects.map((e) => e.effectKey), [
    'SERVER_ADD_BOND', 'SERVER_ADD_BOND', 'GAIN_BUFF', 'GAIN_BUFF', 'GAIN_BUFF',
    'act1autochess_gar_eff_attrByBond', 'act1autochess_gar_eff_attrByBond',
  ]);
  assert.deepEqual(r.effects.map((e) => e.bbStr.bond || e.bbStr.bond_id || null), [
    'yanShip', 'yanShip', null, null, null, 'yanShip', 'victoriaShip',
  ]);
  // All numbers below are the ones written in the sentences above; none is inferred from game data.
  assert.deepEqual(r.effects.map((e) => e.bb), [
    { count: 5 }, { count: 2 }, { atk: 1.2 }, { max_hp: 1.07 }, { def: 1.05 },
    { divide_num: 3, atk: 0.01 }, { divide_num: 4, def: 0.02 },
  ]);
  assert.equal(r.dsl.length, r.effects.length);
});

test('[FORGE] diacritics, capitalisation and sentence-ending dots do not change the translation', () => {
  const plain = translate('Khi vào trận, mỗi 3 tầng Yan, ATK +1%');
  const folded = translate('KHI VAO TRAN, MOI 3 TANG YAN, ATK +1%.');
  assert.equal(folded.ok, true, JSON.stringify(folded.unknown));
  const shape = (e) => ({ effectKey: e.effectKey, bb: e.bb, bbStr: e.bbStr, descCanonical: e.descCanonical });
  assert.deepEqual(folded.effects.map(shape), plain.effects.map(shape));
});

test('[FORGE] a name shared by two alliances is reported, never guessed', () => {
  const twins = [{ id: 'aShip', name: 'Same', label: 'Same' }, { id: 'bShip', name: 'Same', label: 'Same' }];
  const r = translate('Khi đạt được, Same层数 +5, đã kích hoạt', twins);
  assert.equal(r.ok, false);
  assert.equal(r.effects.length, 0);
  assert.deepEqual(r.candidates.map((c) => c.id), ['aShip', 'bShip']);
  assert.equal(r.resolved, null);
});

test('[FORGE] the dropdown can resolve a duplicate name, but never guesses without a choice', () => {
  const twins = [
    { id: 'aShip', name: 'Same', label: 'Same' },
    { id: 'bShip', name: 'Same', label: 'Same' },
  ];
  const line = 'Khi đạt được, Same层数 +5, đã kích hoạt';
  assert.equal(translate(line, twins).ok, false);
  const r = translate(line, twins, ['bShip']);
  assert.equal(r.ok, true, JSON.stringify(r.unknown));
  assert.deepEqual(r.allianceLines, [['bShip']]);
  assert.deepEqual(r.effects.map((e) => e.bbStr), [{ bond: 'bShip' }]);
});

test('[FORGE] the dropdown also resolves a bracketed duplicate in an active shipped-style line', () => {
  const twins = [
    { id: 'aShip', name: 'Same', label: 'Same' },
    { id: 'bShip', name: 'Same', label: 'Same' },
  ];
  const line = '<When obtained> +5 Tầng cho Liên minh [Same] đang hoạt động';
  assert.equal(translate(line, twins).ok, false);
  const r = translate(line, twins, ['bShip']);
  assert.equal(r.ok, true, JSON.stringify(r.unknown));
  assert.deepEqual(r.allianceLines, [['bShip']]);
  assert.deepEqual(r.effects.map((e) => [e.effectKey, e.bb, e.bbStr]), [
    ['SERVER_ADD_BOND', { count: 5 }, { bond: 'bShip' }],
  ]);
});

test('[FORGE] a sentence outside the four authored patterns stays untranslated', () => {
  const r = translate('Khi bán quân, nhận 2 tiền');
  assert.equal(r.ok, false);
  assert.deepEqual(r.effects, []);
  assert.deepEqual(r.unknown, [{ source: 'Khi bán quân, nhận 2 tiền', reason: 'unrecognized effect line' }]);
  assert.equal(r.resolved, null, 'a sale handler is not inferred from the word tiền');
});

test('[FORGE] duplicate Vietnamese lines warn once and are not written twice', () => {
  const line = 'Khi vào trận, ATK +20%';
  const r = translate(`${line}\n${line}`);
  assert.equal(r.ok, false);
  assert.equal(r.effects.length, 1);
  assert.deepEqual(r.warnings, [{ source: line, message: 'duplicate line ignored' }]);
});

test('[FORGE] sentences written like shipped Vietnamese attributes compile to the same record shapes', () => {
  const r = translate([
    '+20% ATK và HP',
    '<In battle> ATK và HP +25%',
    'Cứ mỗi 3 Tầng được cộng vào Liên minh [Kjerag] hoặc [Arcane], Đặc vụ này nhận +1% ATK',
    '<When obtained> +5 Tầng cho Liên minh [Yan] và [Victoria] (không cần các Liên minh đang hoạt động)',
    'Cứ mỗi 3 Tầng được cộng vào Liên minh [Laterano], Đặc vụ này nhận +1 ASPD',
  ].join('\n'));
  assert.equal(r.ok, true, JSON.stringify(r.unknown));
  assert.deepEqual(r.effects.map((e) => [e.effectKey, e.bb, e.bbStr]), [
    ['GAIN_BUFF', { atk: 1.2, max_hp: 1.2 }, {}],
    ['GAIN_BUFF', { atk: 1.25, max_hp: 1.25 }, {}],
    ['act1autochess_gar_eff_attrByBond', { divide_num: 3, atk: 0.01 },
      { key: 'act1autochess_gar_eff_attrByBond', bond_id: 'kjeragShip,arcaneShip' }],
    ['SERVER_ADD_BOND', { count: 5 }, { bond: 'yanShip,victoriaShip' }],
    ['act1autochess_gar_eff_attrByBond', { divide_num: 3, attack_speed: 1 },
      { key: 'act1autochess_gar_eff_attrByBond', bond_id: 'lateranoShip' }],
  ]);
  assert.deepEqual(r.alliances.map((a) => a.id), ['kjeragShip', 'arcaneShip', 'yanShip', 'victoriaShip', 'lateranoShip']);
  assert.deepEqual(r.allianceLines, [
    [], [], ['kjeragShip', 'arcaneShip'], ['yanShip', 'victoriaShip'], ['lateranoShip'],
  ], 'each shipped-style line keeps the ids written in that line');
});

test('[FORGE] sourced consumed-metric lines compile to the shipped record shapes', () => {
  const r = translate([
    '<When Rest Phase ends> +2 Tầng cho Liên minh [Yan] đang hoạt động với mỗi 3 Tiền đã tiêu trong vòng này',
    '<When Rest Phase ends> +4 Tầng cho Liên minh [Yan] đang hoạt động với mỗi lần làm mới đã thực hiện trong vòng này (tối đa 12 Tầng)',
    '<In battle> Cứ mỗi 2 đơn vị bị đánh bại, +1 Tầng cho mỗi Liên minh [Yan] đang hoạt động',
    'Cứ mỗi 10 Tầng được cộng vào Liên minh [Ægir], Đặc vụ này hồi 50 HP/giây và nhận +0.15/giây tốc độ hồi SP tự nhiên',
  ].join('\n'));
  assert.equal(r.ok, true, JSON.stringify(r.unknown));
  assert.deepEqual(r.unknown, []);
  assert.deepEqual(r.effects.map((e) => [e.effectKey, e.eventType, e.bb, e.bbStr]), [
    ['SERVER_ADD_BOND_ROUND_COIN_COST', 'SERVER_PREP_FIN', { layer: 2, count: 3 },
      { bond: 'yanShip', conditionkey: 'character_target_inboard' }],
    ['SERVER_ADD_REFRESH_CNT_MULTIPLIER_BOND_LAYER', 'SERVER_PREP_FIN', { multiplier: 4, max_layer: 12 },
      { bond: 'yanShip', conditionkey: 'character_target_inboard' }],
    ['act1autochess_gar_event_selfkillenemy', 'IN_BATTLE', { check_cnt: 2, bond_add_count: 1 },
      { key: 'act1autochess_gar_event_selfkillenemy', bond_type: 'bond_by_id', bond_id: 'yanShip', bond_add_type: 'by_count' }],
    ['act1autochess_gar_eff_attrByBond', 'IN_BATTLE', { divide_num: 10, hp_recovery_per_sec: 50, sp_recovery_per_sec: 0.15 },
      { key: 'act1autochess_gar_eff_attrByBond', bond_id: 'egirShip' }],
  ]);
  assert.deepEqual(r.allianceLines, [
    ['yanShip'], ['yanShip'], ['yanShip'], ['egirShip'],
  ], 'the consumed-metric variables keep one resolved id set per authored line');
});

test('[FORGE] more shipped attribute families compile without inventing fields or numbers', () => {
  const r = translate([
    '<In battle> Khi kích hoạt kỹ năng, +6 Tầng cho Liên minh [Sargon] đang hoạt động',
    '<In battle> Khi kích hoạt kỹ năng lần đầu, +5 Tầng cho Liên minh [Sargon] đang hoạt động',
    'Tốc độ hồi SP +0.15/giây',
    '<When sold> Nhận 1 lần Làm mới miễn phí',
    '<When sold> Nhận thêm 2 Tiền vào Giai đoạn nghỉ ngơi tiếp theo',
  ].join('\n'));
  assert.equal(r.ok, true, JSON.stringify(r.unknown));
  assert.deepEqual(r.unknown, []);
  assert.deepEqual(r.effects.map((e) => [e.effectKey, e.eventType, e.bb, e.bbStr]), [
    ['act1autochess_gar_event_useskill', 'IN_BATTLE', { bond_add_count: 6 }, {
      key: 'act1autochess_gar_event_useskill', bond_type: 'bond_by_id',
      bond_id: 'sargonShip', bond_add_type: 'by_count',
    }],
    ['act1autochess_gar_event_useskill', 'IN_BATTLE', { bond_add_count: 5, max_add_count_per_battle: 5 }, {
      key: 'act1autochess_gar_event_useskill', bond_type: 'bond_by_id',
      bond_id: 'sargonShip', bond_add_type: 'by_count',
    }],
    ['attr_common_global_buff', 'IN_BATTLE', { sp_recovery_per_sec: 0.15 }, { key: 'attr_common_global_buff' }],
    ['SERVER_GAIN_FREE_REFRESH_COUNT', 'SERVER_CHESS_SOLD', { count: 1 }, {}],
    ['SERVER_ONCE_GOLD', 'SERVER_CHESS_SOLD', { count: 2 }, {}],
  ]);
  assert.deepEqual(r.allianceLines, [['sargonShip'], ['sargonShip'], [], [], []]);
});

test('[FORGE] authored skill wording without an active alliance is rejected', () => {
  const r = translate('<In battle> Khi kích hoạt kỹ năng, +5 Tầng cho Liên minh [Sargon]');
  assert.equal(r.ok, false);
  assert.deepEqual(r.effects, []);
  assert.equal(r.unknown[0].reason, 'unrecognized effect line');
});

test('[FORGE] authored kill wording uses the shipped kill-to-layer handler', () => {
  const r = translate([
    'Cứ mỗi 2 kẻ địch đã tiêu diệt, +1 Tầng cho Liên minh [Yan] đang hoạt động',
    'Khi vào trận, cứ mỗi 3 đơn vị bị tiêu diệt, +2 Tầng cho Liên minh [Ægir] đang hoạt động',
  ].join('\n'));
  assert.equal(r.ok, true, JSON.stringify(r.unknown));
  assert.deepEqual(r.effects.map((e) => [e.effectKey, e.eventType, e.bb]), [
    ['act1autochess_gar_event_selfkillenemy', 'IN_BATTLE', { check_cnt: 2, bond_add_count: 1 }],
    ['act1autochess_gar_event_selfkillenemy', 'IN_BATTLE', { check_cnt: 3, bond_add_count: 2 }],
  ]);
  assert.deepEqual(r.allianceLines, [['yanShip'], ['egirShip']]);
});

test('[FORGE] HP loss and kills add stats through the approved Forge-only counter handler', () => {
  const r = translate([
    'Khi vào trận, mỗi 3 HP đã mất, Đặc vụ này nhận +1% ATK',
    'Khi vào trận, cứ mỗi 2 kẻ địch bị tiêu diệt, Đặc vụ này nhận +5% HP',
    'Cứ mỗi 4 đơn vị bị đánh bại, Đặc vụ này nhận +2 ASPD, tạm thời, huỷ bỏ sau khi không ở trạng thái giao tranh trong 5 giây',
  ].join('\n'));
  assert.equal(r.ok, true, JSON.stringify(r.unknown));
  assert.deepEqual(r.unknown, []);
  assert.deepEqual(r.effects.map((e) => [e.effectKey, e.eventType, e.bb, e.bbStr]), [
    ['forge_gar_event_counter_gain', 'IN_BATTLE', { metric_count: 3, atk: 0.01 },
      { key: 'forge_gar_event_counter_gain', metric: 'hp_lost', target: 'stat' }],
    ['forge_gar_event_counter_gain', 'IN_BATTLE', { metric_count: 2, max_hp: 0.05 },
      { key: 'forge_gar_event_counter_gain', metric: 'kill', target: 'stat' }],
    ['forge_gar_event_counter_gain', 'IN_BATTLE', { metric_count: 4, attack_speed: 2, idle_expire: 5 },
      { key: 'forge_gar_event_counter_gain', metric: 'kill', target: 'stat' }],
  ]);
  assert.match(r.effects[2].descCanonical, /脱离战斗5秒后移除/);
  assert.deepEqual(r.allianceLines, [[], [], []]);
});

test('[FORGE] HP loss adds Alliance layers without borrowing the kill handler', () => {
  const r = translate('Khi vào trận, mỗi 3 HP đã mất, +1 Tầng cho Liên minh [Yan] đang hoạt động');
  assert.equal(r.ok, true, JSON.stringify(r.unknown));
  assert.deepEqual(r.effects.map((e) => [e.effectKey, e.bb, e.bbStr]), [[
    'forge_gar_event_counter_gain', { metric_count: 3, bond_add_count: 1 },
    { key: 'forge_gar_event_counter_gain', metric: 'hp_lost', target: 'layer',
      bond_type: 'bond_by_id', bond_id: 'yanShip', bond_add_type: 'by_count' },
  ]]);
  assert.deepEqual(r.allianceLines, [['yanShip']]);
});

test('[FORGE] Alliance-layer stats use the shipped reader for totals and Forge readers for gained layers', () => {
  const text = [
    'Cứ mỗi 3 tầng Liên minh [Yan], Đặc vụ này nhận +2% ATK',
    'Sau mỗi vòng, mỗi 3 tầng Liên minh [Yan] được cộng thêm trong vòng này, ATK +2%',
    'Sau mỗi vòng, mỗi 3 tầng Liên minh [Yan] được cộng thêm vĩnh viễn, ATK +2%',
    'Khi vào trận, mỗi 3 tầng Liên minh [Yan] được cộng thêm trong trận, ATK +2%',
  ].join('\n');
  const r = translate(text);
  assert.equal(r.ok, true, JSON.stringify(r.unknown));
  assert.deepEqual(r.unknown, []);
  assert.deepEqual(r.effects.map((e) => [e.effectKey, e.eventType, e.bb, e.bbStr]), [
    ['act1autochess_gar_eff_attrByBond', 'IN_BATTLE', { divide_num: 3, atk: 0.02 },
      { key: 'act1autochess_gar_eff_attrByBond', bond_id: 'yanShip' }],
    ['forge_gar_event_round_layer_stat', 'IN_BATTLE', { divide_num: 3, atk: 0.02 },
      { key: 'forge_gar_event_round_layer_stat', mode: 'round', bond_id: 'yanShip' }],
    ['forge_gar_event_round_layer_stat', 'IN_BATTLE', { divide_num: 3, atk: 0.02 },
      { key: 'forge_gar_event_round_layer_stat', mode: 'permanent', bond_id: 'yanShip' }],
    ['forge_gar_event_battle_layer_stat', 'IN_BATTLE', { divide_num: 3, atk: 0.02 },
      { key: 'forge_gar_event_battle_layer_stat', mode: 'battle', bond_id: 'yanShip' }],
  ]);
  assert.deepEqual(r.allianceLines, [['yanShip'], ['yanShip'], ['yanShip'], ['yanShip']]);
  assert.equal(r.effects.length, text.split('\n').length, 'one sentence makes one record');
});

test('[FORGE] a round layer-gain line without an authored duration is rejected, as is a hand-typed id', () => {
  for (const line of [
    'Sau mỗi vòng, mỗi 3 tầng Liên minh [Yan] được cộng thêm, ATK +2%',
    'Cứ mỗi 3 tầng Liên minh yanShip, ATK +2%',
  ]) {
    const r = translate(line);
    assert.equal(r.ok, false, line);
    assert.deepEqual(r.effects, [], line);
    assert.equal(r.unknown.length, 1, line);
  }
});

test('[FORGE] malformed counter lines are rejected instead of inventing a field or delay', () => {
  for (const [line, reason] of [
    ['Khi vào trận, mỗi 3 HP đã mất, Đặc vụ này hồi 5 HP', /healing from a counter/],
    ['Khi vào trận, mỗi 3 HP đã mất, Đặc vụ này nhận +1 ATK', /only ATK \/ HP \/ DEF % and ASPD/],
    ['Khi vào trận, mỗi 3 HP đã mất, Đặc vụ này nhận +1% ATK, tạm thời', /needs an out-of-combat cancellation delay/],
    ['Khi vào trận, mỗi 3 HP đã mất, +1 Tầng cho Liên minh [Yan] đang hoạt động, huỷ bỏ sau 5 giây không giao tranh', /applies to stat increases/],
    ['Khi vào trận, mỗi 3 HP đã mất, Đặc vụ này nhận +1% ATK và +1 Tầng cho Liên minh [Yan] đang hoạt động', /cannot add a stat and Alliance layers/],
    ['<When Rest Phase ends> +2 Tầng cho Liên minh [Yan] đang hoạt động với mỗi 3 HP đã mất trong vòng này', /needs a shipped garrison record/],
  ]) {
    const r = translate(line);
    assert.equal(r.ok, false, line);
    assert.deepEqual(r.effects, [], line);
    assert.match(r.unknown[0].reason, reason, line);
  }
});

test('[FORGE] a plain rest-phase layer grant uses the shipped active-alliance record shape', () => {
  const r = translate('<When Rest Phase ends> +4 Tầng cho Liên minh [Laterano] đang hoạt động');
  assert.equal(r.ok, true, JSON.stringify(r.unknown));
  assert.deepEqual(r.unknown, []);
  assert.deepEqual(r.effects.map((e) => [e.effectKey, e.eventType, e.bb, e.bbStr]), [[
    'SERVER_ADD_BOND', 'SERVER_PREP_FIN', { count: 4 },
    { bond: 'lateranoShip', conditionkey: 'character_target_inboard' },
  ]]);
});

test('[FORGE] a multi-clause shipped line is not split into guessed records', () => {
  const r = translate('+20% ATK và HP; cứ mỗi 3 Tầng được cộng vào Liên minh [Yan], Đặc vụ này nhận +1% ATK');
  assert.equal(r.ok, false);
  assert.deepEqual(r.effects, []);
  assert.equal(r.unknown[0].reason, 'multiple clauses in one line are not supported; write one effect per line');
});

test('[FORGE] the translation helpers stay browser-safe (no Node APIs, clocks or randomness)', async () => {
  const mod = await import('../shared/garrison-effect-compiler.js');
  assert.equal(mod.translateGarrisonText, translateGarrisonText);
  assert.equal(mod.resolveAllianceFromText, resolveAllianceFromText);
  const src = readFileSync(new URL('../shared/garrison-effect-compiler.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /from\s+['"]node:/);
  assert.doesNotMatch(src, /\bMath\.random\b|\bDate\.|\bprocess\./);
});
