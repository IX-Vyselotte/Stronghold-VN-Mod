// [FORGE] Sub-layer / sub-effect sentences compile to a structurally valid `subLayer` effect.
// The numbers and names are author-written; nothing is inferred or guessed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compileLeveledBond } from '../public/tools/bond-effect-compiler.js';
import { validateSpec } from '../tools/bond-forge.mjs';

const NAME = 'Liên minh Thử';
const SELF = Object.freeze({ id: 'bond_x_bf_thu_one', name: NAME, label: NAME });
const baseSentence = (effectClause = '') =>
  `Liên minh [${NAME}] tích lũy số tầng Liên minh thông qua các hành động của Operator (kích hoạt kĩ năng, đánh được đòn, hạ được kẻ địch, mất HP), với mỗi ngưỡng 10 điểm cộng thêm sẽ tăng 1 "Tầng phụ"${effectClause}, sau đó đặt lại "Tầng phụ" về 0.`;

function compile(combat, allianceThreshold = 3) {
  return compileLeveledBond({
    levels: [{ threshold: allianceThreshold, combat, nonCombat: '', scope: 'members', description: '' }],
    allies: [SELF], selectedAlliances: [], selfBond: SELF, tierEffectMode: 'cumulative',
  });
}

test('sub-layer with sub-effect compiles to a valid subLayer effect', () => {
  const r = compile(baseSentence(' để kích hoạt "Hiệu ứng phụ" (Tăng sức mạnh) trong 5 giây'));
  assert.equal(r.ok, true);
  assert.equal(r.unknown.length, 0);
  const e = r.forge.effects.find((x) => x.kind === 'subLayer');
  assert.ok(e);
  assert.equal(e.threshold, 10); // points per conversion, not overwritten by the alliance tier
  assert.equal(e.allianceThreshold, 3);
  assert.equal(e.subCount, 1);
  assert.equal(e.duration, 5);
  assert.equal(e.subLayerName, 'tang phu'); // compiler folds diacritics in names, as it does for source
  assert.equal(e.effectName, 'hieu ung phu');
  assert.equal(e.effectDesc, 'tang suc manh');
  assert.deepEqual(e.bondIds, [SELF.id]);
  // structural: the server-side validator accepts it
  const spec = { slug: 'thu', name: NAME, i18n: { vi: { name: NAME, desc: '' }, en: { name: NAME, desc: '' } }, activationMode: 'exact', thresholds: [3], effect: r.bond };
  assert.doesNotThrow(() => validateSpec(spec));
});

test('sub-layer without sub-effect omits the timed clause and still validates', () => {
  const r = compile(baseSentence());
  assert.equal(r.ok, true);
  const e = r.forge.effects.find((x) => x.kind === 'subLayer');
  assert.ok(e);
  assert.equal(e.effectName, null);
  assert.equal(e.effectDesc, null);
  assert.equal(e.duration, null);
  assert.doesNotThrow(() => validateSpec({ slug: 'thu', name: NAME, i18n: { vi: { name: NAME, desc: '' }, en: { name: NAME, desc: '' } }, activationMode: 'exact', thresholds: [3], effect: r.bond }));
});

test('a malformed sub-layer sentence is reported, never guessed', () => {
  const r = compile(baseSentence(' để kích hoạt "Hiệu ứng phụ" trong 0 giây'));
  assert.equal(r.ok, false);
  assert.ok(r.unknown.length);
});





