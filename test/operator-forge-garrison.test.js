// test/operator-forge-garrison.test.js — [FORGE] authored Vietnamese Garrison / Attribute text is compiled from the
// author's own numbers and linked only to alliance ids supplied by /api/operator-forge/meta.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FORGE_LANGS } from '../tools/operator-forge-i18n.mjs';
import { buildAuthoredGarrisons, buildAuthoredTranslations, prepareAuthoredGarrisons } from '../tools/operator-forge.mjs';
import { buildForgeDataOverlay } from '../tools/operator-forge-i18n.mjs';
import { mergeCustomOperators } from '../tools/build-data.mjs';
import { applyFileOverlay, textHash2 } from '../shared/i18nData.js';

const ALLIES = Object.freeze([
  { bondId: 'yanShip', name: '炎', bondType: 'SEASON', isCore: true },
  { bondId: 'kjeragShip', name: '谢拉格', bondType: 'SEASON', isCore: true },
  { bondId: 'investShip', name: '投资人', bondType: 'REGULAR', isCore: false },
  { bondId: 'sargonShip', name: '萨尔贡', bondType: 'REGULAR', isCore: false },
]);
const TEXT = [
  'Khi đạt được, Yan层数 +5, không cần kích hoạt',
  'Khi vào trận, ATK +20%',
  'Khi vào trận, mỗi 3 tầng Yan, ATK +1%',
].join('\n');

const prepare = (options = {}) => prepareAuthoredGarrisons({
  garrisonText: TEXT, garrisonAlliance: 'yanShip', garrisonLabel: 'Yan', ...options,
}, { alliances: ALLIES, charId: 'char_test_x', garrisonsNow: {} });

test('[FORGE] the authored sentence supplies every gameplay number; the alliance id comes from the option list', () => {
  const r = prepare();
  assert.equal(r.garrisonIds.length, 3);
  const [gain, buff, perBond] = r.garrisonIds.map((id) => r.records[id]);

  assert.deepEqual(gain.bb, { count: 5 });
  assert.deepEqual(gain.bbStr, { bond: 'yanShip' });
  assert.equal(gain.eventType, 'SERVER_GAIN');
  assert.equal(gain.effectKey, 'SERVER_ADD_BOND');
  assert.match(gain.desc, /无需激活/, 'the canonical Chinese marker drives requireActiveOf()');

  assert.deepEqual(buff.bb, { atk: 1.2 });
  assert.equal(buff.effectKey, 'GAIN_BUFF');
  assert.equal(buff.eventType, 'IN_BATTLE');

  assert.deepEqual(perBond.bb, { divide_num: 3, atk: 0.01 });
  assert.deepEqual(perBond.bbStr, { key: 'act1autochess_gar_eff_attrByBond', bond_id: 'yanShip' });
  assert.equal(perBond.effectKey, 'act1autochess_gar_eff_attrByBond');
  assert.deepEqual(Object.values(r.records).map((g) => g.forgeText), TEXT.split('\n'));
});

test('[FORGE] shipped-style sentences compile server-side with every resolved alliance id', () => {
  const text = [
    '+20% ATK và HP',
    'Cứ mỗi 3 Tầng được cộng vào Liên minh [Yan] hoặc [Kjerag], Đặc vụ này nhận +1% ATK',
  ].join('\n');
  const r = prepareAuthoredGarrisons({
    garrisonSpec: {
      text, alliances: ['yanShip', 'kjeragShip'], allianceLines: [[], ['yanShip', 'kjeragShip']],
    },
  }, { alliances: ALLIES, charId: 'char_shipped_style', garrisonsNow: {} });
  const [buff, perBond] = r.garrisonIds.map((id) => r.records[id]);

  assert.deepEqual(buff.bb, { atk: 1.2, max_hp: 1.2 });
  assert.deepEqual(perBond.bb, { divide_num: 3, atk: 0.01 });
  assert.deepEqual(perBond.bbStr, {
    key: 'act1autochess_gar_eff_attrByBond', bond_id: 'yanShip,kjeragShip',
  });
  assert.deepEqual(Object.values(r.records).map((g) => g.forgeText), text.split('\n'));
});

test('[FORGE] sourced trigger families keep their shipped record metadata', () => {
  const text = [
    '<When Rest Phase ends> +4 Tầng cho Liên minh [Yan] đang hoạt động',
    '<In battle> Khi kích hoạt kỹ năng lần đầu, +5 Tầng cho Liên minh [Sargon] đang hoạt động',
    'Tốc độ hồi SP +0.15/giây',
    '<When sold> Nhận 1 lần Làm mới miễn phí',
    '<When sold> Nhận thêm 2 Tiền vào Giai đoạn nghỉ ngơi tiếp theo',
  ].join('\n');
  const r = prepareAuthoredGarrisons({
    garrisonSpec: {
      text,
      allianceLines: [['yanShip'], ['sargonShip'], [], [], []],
    },
  }, { alliances: ALLIES, charId: 'char_shipped_triggers', garrisonsNow: {} });
  const records = r.garrisonIds.map((id) => r.records[id]);

  assert.deepEqual(records.map((g) => [g.effectKey, g.eventType, g.eventTypeDesc, g.eventTypeIcon, g.battleRuneKey]), [
    ['SERVER_ADD_BOND', 'SERVER_PREP_FIN', '持续叠加', 'icon_bond', null],
    ['act1autochess_gar_event_useskill', 'IN_BATTLE', '持续叠加', 'icon_bond', 'env_gbuff_new_with_verify'],
    ['attr_common_global_buff', 'IN_BATTLE', '作战能力', 'icon_battle', 'env_gbuff_new_with_verify'],
    ['SERVER_GAIN_FREE_REFRESH_COUNT', 'SERVER_CHESS_SOLD', '整备能力', 'icon_gold', null],
    ['SERVER_ONCE_GOLD', 'SERVER_CHESS_SOLD', '整备能力', 'icon_gold', null],
  ]);
  assert.deepEqual(records.map((g) => g.bb), [
    { count: 4 }, { bond_add_count: 5, max_add_count_per_battle: 5 },
    { sp_recovery_per_sec: 0.15 }, { count: 1 }, { count: 2 },
  ]);
  assert.deepEqual(Object.values(r.records).map((g) => g.forgeText), text.split('\n'));
});

test('[FORGE] counter effects become real authored records with target-specific metadata', () => {
  const text = [
    'Khi vào trận, mỗi 3 HP đã mất, Đặc vụ này nhận +1% ATK',
    'Khi vào trận, mỗi 3 HP đã mất, +1 Tầng cho Liên minh [Yan] đang hoạt động',
  ].join('\n');
  const r = prepareAuthoredGarrisons({
    garrisonSpec: { text, allianceLines: [[], ['yanShip']] },
  }, { alliances: ALLIES, charId: 'char_counter', garrisonsNow: {} });
  const [stat, layer] = r.garrisonIds.map((id) => r.records[id]);

  assert.equal(stat.effectKey, 'forge_gar_event_counter_gain');
  assert.equal(stat.eventType, 'IN_BATTLE');
  assert.deepEqual(stat.bb, { metric_count: 3, atk: 0.01 });
  assert.deepEqual(stat.bbStr, { key: 'forge_gar_event_counter_gain', metric: 'hp_lost', target: 'stat' });
  assert.equal(stat.eventTypeDesc, '作战能力');
  assert.equal(stat.eventTypeIcon, 'icon_battle');

  assert.equal(layer.effectKey, 'forge_gar_event_counter_gain');
  assert.deepEqual(layer.bb, { metric_count: 3, bond_add_count: 1 });
  assert.equal(layer.bbStr.bond_id, 'yanShip');
  assert.equal(layer.eventTypeDesc, '持续叠加');
  assert.equal(layer.eventTypeIcon, 'icon_bond');
  assert.deepEqual(Object.values(r.records).map((g) => g.forgeText), text.split('\n'));
});

test('[FORGE] all four layer-stat modes become real records and survive a data rebuild', () => {
  const text = [
    'Cứ mỗi 3 tầng Liên minh [Yan], Đặc vụ này nhận +2% ATK',
    'Sau mỗi vòng, mỗi 3 tầng Liên minh [Yan] được cộng thêm trong vòng này, ATK +2%',
    'Sau mỗi vòng, mỗi 3 tầng Liên minh [Yan] được cộng thêm vĩnh viễn, ATK +2%',
    'Khi vào trận, mỗi 3 tầng Liên minh [Yan] được cộng thêm trong trận, ATK +2%',
  ].join('\n');
  const r = prepareAuthoredGarrisons({
    garrisonSpec: { text, allianceLines: text.split('\n').map(() => ['yanShip']) },
  }, { alliances: ALLIES, charId: 'char_layer_stat', garrisonsNow: {} });
  const records = r.garrisonIds.map((id) => r.records[id]);
  assert.deepEqual(records.map((g) => g.effectKey), [
    'act1autochess_gar_eff_attrByBond',
    'forge_gar_event_round_layer_stat', 'forge_gar_event_round_layer_stat',
    'forge_gar_event_battle_layer_stat',
  ]);
  assert.deepEqual(records.map((g) => g.bbStr.mode ?? null), [null, 'round', 'permanent', 'battle']);
  assert.deepEqual(records.map((g) => g.bb), text.split('\n').map(() => ({ divide_num: 3, atk: 0.02 })));
  assert.equal(records.length, text.split('\n').length, 'one authored sentence makes one record');

  const custom = {
    garrisonRecords: r.records,
    garrisons: Object.fromEntries(r.garrisonIds.map((id) => [id, { owners: ['chess_char_layer_stat_01_a'] }])),
  };
  const out = { chess: {}, tokens: {}, bonds: {}, garrisons: {} };
  mergeCustomOperators(out, custom);
  for (const id of r.garrisonIds) assert.equal(out.garrisons[id].effectKey, r.records[id].effectKey);
});

test('[FORGE] a malformed Forge layer-stat record is rejected before it is stored', () => {
  const bad = {
    effectKey: 'forge_gar_event_round_layer_stat', eventType: 'IN_BATTLE',
    bb: { divide_num: 3, atk: 0.02 },
    bbStr: { key: 'forge_gar_event_round_layer_stat', mode: 'bogus', bond_id: 'yanShip' },
    descCanonical: 'x', source: 'x',
  };
  assert.throws(() => buildAuthoredGarrisons([bad], 'char_bad', {}), /mode does not match effectKey/);
});

test('[FORGE] each authored line keeps its own alliance instead of one flattened guess', () => {
  const text = [
    '<When obtained> +2 Tầng cho Liên minh [Yan] (không cần các Liên minh đang hoạt động)',
    '<When obtained> +3 Tầng cho Liên minh [Kjerag] (không cần các Liên minh đang hoạt động)',
  ].join('\n');
  const r = prepareAuthoredGarrisons({
    garrisonSpec: { text, alliances: ['yanShip', 'kjeragShip'], allianceLines: [['yanShip'], ['kjeragShip']] },
  }, { alliances: ALLIES, charId: 'char_mixed_allies', garrisonsNow: {} });
  assert.deepEqual(r.garrisonIds.map((id) => r.records[id].bbStr.bond), ['yanShip', 'kjeragShip']);
  assert.deepEqual(r.garrisonIds.map((id) => r.records[id].bb.count), [2, 3]);
});

test('[FORGE] an id outside /meta is rejected instead of being invented from the sentence', () => {
  assert.throws(() => prepare({ garrisonAlliance: 'yanShipTyped' }), /selected alliance id is not in the authoritative option list/);
});

test('[FORGE] an edit may replace this operator\'s own ids but not another operator\'s record', () => {
  const { effects } = prepare();
  const id = 'garrison_x_bf_char_test_x_01';
  const own = { [id]: { garrisonId: id, forgeCharId: 'char_test_x' } };
  const foreign = { [id]: { garrisonId: id, forgeCharId: 'char_other' } };
  assert.doesNotThrow(() => buildAuthoredGarrisons(effects, 'char_test_x', own));
  assert.throws(() => buildAuthoredGarrisons(effects, 'char_test_x', foreign), /already exists/);
});

test('[FORGE] the Vietnamese author line, not a guessed translation, is the visible garrison text', () => {
  const built = prepare();
  const vi = Object.fromEntries(Object.values(built.records).map((g) => [g.desc, g.forgeText]));
  const overlay = buildForgeDataOverlay({ authoredGarrisons: built.records }, vi, 'vi');
  const id = built.garrisonIds[1];
  const canonical = built.records[id].desc;
  assert.equal(overlay.files.garrisons[id].desc, 'Khi vào trận, ATK +20%');
  assert.equal(overlay.files.garrisons[id]._h, textHash2(canonical) + textHash2(canonical));
  assert.equal(applyFileOverlay(built.records, overlay.files.garrisons).value[id].desc,
    'Khi vào trận, ATK +20%');
});

test('[FORGE] a rebuild adds authored records without replacing official garrisons', () => {
  const built = prepare();
  const custom = {
    garrisonRecords: built.records,
    garrisons: Object.fromEntries(built.garrisonIds.map((id) => [id, { owners: ['chess_test_x_01_a'] }])),
  };
  const out = { chess: {}, tokens: {}, bonds: {}, garrisons: { garrison_01_a: { garrisonId: 'garrison_01_a', owners: [] } } };
  mergeCustomOperators(out, custom);
  assert.equal(out.garrisons.garrison_01_a.garrisonId, 'garrison_01_a', 'official record untouched');
  for (const id of built.garrisonIds) {
    assert.equal(out.garrisons[id].effectKey, built.records[id].effectKey);
    assert.deepEqual(out.garrisons[id].owners, ['chess_test_x_01_a']);
  }
});

test('[FORGE] shipped previews carry only authored Attribute labels in all five languages', async () => {
  const root = mkdtempSync(join(tmpdir(), 'forge-authored-i18n-'));
  try {
    mkdirSync(join(root, 'public', 'i18n'), { recursive: true });
    const built = prepare();
    const records = Object.values(built.records);
    const strings = [...new Set(records.map((r) => r.desc))];
    for (const lang of FORGE_LANGS) {
      const dict = Object.fromEntries(strings.map((s) => [s, `${lang}: ${s}`]));
      dict['界面字符串'] = `${lang}: unrelated pack entry`;
      writeFileSync(join(root, 'public', 'i18n', `${lang}.json`), JSON.stringify(dict));
    }
    const translations = await buildAuthoredTranslations(built.records, { root, log: () => {} });
    for (const lang of FORGE_LANGS) {
      assert.deepEqual(Object.keys(translations[lang]).sort(), [...strings].sort(), lang);
      for (const s of strings) {
        assert.equal(translations[lang][s], lang === 'vi'
          ? records.find((r) => r.desc === s).forgeText : `${lang}: ${s}`, lang);
      }
      assert.equal(translations[lang]['界面字符串'], undefined, lang);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
