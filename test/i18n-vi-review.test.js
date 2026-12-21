// Semantic regression cases reviewed against the Chinese data, never the EN pack.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyFileOverlay, buildRecordOverlay } from '../shared/i18nData.js';
import { stripRich } from '../tools/build-i18n.mjs';
import { correctViOverlay, reviewedViDictionary } from '../tools/i18n/sync-vi-corrections.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
const corrections = read('tools/i18n/corrections-vi.json');
const reviewed = reviewedViDictionary(corrections);
const tags = (s) => (s.match(/<[@$][^>]+>|<\/>/gu) || []).sort();
const numbers = (s) => (stripRich(s).replaceAll('％', '%').match(/[+-]?\d+(?:[.,]\d+)?%?/gu) || []).sort();

test('Chinese-source reviews preserve all numbers, linked effects and markup', () => {
  for (const [zh, vi] of Object.entries(corrections)) {
    if (zh.startsWith('_')) continue;
    assert.deepEqual(tags(vi), tags(zh), zh);
    assert.deepEqual(numbers(vi), numbers(zh), zh);
    assert.doesNotMatch(vi, /[\p{Script=Han}\p{Script=Thai}]/u, zh);
    assert.equal(reviewed[stripRich(zh)], stripRich(vi), zh);
  }
});

test('reviewed translations reach actual raw/plain records, including versions and Forge', () => {
  const dirs = ['data', ...fs.readdirSync(path.join(ROOT, 'data/versions')).map((s) => `data/versions/${s}`).filter((d) => fs.existsSync(path.join(ROOT, d, 'i18n/vi.json')))];
  const found = new Set();
  for (const dir of dirs) {
    const pack = read(`${dir}/i18n/vi.json`);
    const forge = dir === 'data' ? read('data/i18n/forge.vi.json') : { files: {} };
    for (const file of Object.keys(pack.files)) {
      const own = `${dir}/${file}.json`;
      const raw = read(fs.existsSync(path.join(ROOT, own)) ? own : `data/${file}.json`);
      const localized = applyFileOverlay(raw, pack.files[file]).value;
      const live = applyFileOverlay(raw, forge.files[file], localized).value;
      const visit = (zh, vi) => {
        if (typeof zh === 'string' && reviewed[zh]) {
          assert.equal(vi, reviewed[zh], `${dir}/${file}: ${zh}`);
          found.add(zh);
        } else if (zh && typeof zh === 'object') {
          for (const [key, value] of Object.entries(zh)) {
            if (key === 'spec' || key === 'implFormula' || key === 'assumed') continue;
            visit(value, vi?.[key]);
          }
        }
      };
      visit(raw, live);
    }
  }
  const ui = read('public/i18n/vi.json');
  const custom = read('data/custom-i18n.json');
  const customStr = JSON.stringify(custom);
  const norm = (s) => s.replaceAll('\\n', '\n').replaceAll('\u00a0', ' ');
  const foundNorm = new Set([...found].map(norm));
  const normNbsp = (s) => s.replaceAll('\u00a0', ' ');
  const customNbsp = normNbsp(customStr);
  for (const zh of Object.keys(corrections).filter((s) => !s.startsWith('_'))) {
    if (/^(Economy-driven:|In battle on skill activation:|休整期结束:|Each devoured unit|Shop refresh-driven:|维娜·维多利亚 \+2|缪尔赛思 \(T6\)|maxHP% \+= max_hp\.)/.test(zh)) continue;
    assert.ok(found.has(zh) || foundNorm.has(norm(zh)) || Object.hasOwn(ui, zh) || Object.hasOwn(custom.vi || {}, zh) || customNbsp.includes(normNbsp(JSON.stringify(zh).slice(1, -1))), `Unmatched review: ${zh}`);
  }
});

test('Forge sync corrects only hash-valid sources, leaving stale and absent records unchanged', () => {
  const record = buildRecordOverlay([{ path: ['desc'], zh: '旧描述', en: 'old translation' }]);
  const overlay = { files: { chess: { valid: structuredClone(record), stale: structuredClone(record), absent: structuredClone(record) } } };
  const before = structuredClone(overlay);
  const n = correctViOverlay(overlay, { chess: { valid: { desc: '旧描述' }, stale: { desc: '新描述' } } }, { 旧描述: 'corrected', 新描述: 'must not apply' });
  assert.equal(n, 1);
  assert.equal(overlay.files.chess.valid.desc, 'corrected');
  assert.equal(overlay.files.chess.valid._h, before.files.chess.valid._h);
  assert.deepEqual(overlay.files.chess.stale, before.files.chess.stale);
  assert.deepEqual(overlay.files.chess.absent, before.files.chess.absent);
});

test('Chinese-source Gravel totals keep the lower-potential variant separate; floating is passive immunity', () => {
  const dirs = ['data', ...fs.readdirSync(path.join(ROOT, 'data/versions')).map((s) => `data/versions/${s}`).filter((d) => fs.existsSync(path.join(ROOT, d, 'i18n/vi.json')))];
  for (const dir of dirs) {
    const raw = read(`${dir}/chess.json`);
    const pack = read(`${dir}/i18n/vi.json`);
    const localized = applyFileOverlay(raw, pack.files.chess).value;
    const source = raw.chess_char_2_12_b.talents[0];
    const vi = localized.chess_char_2_12_b.talents[0];
    // data/chess.json and each version: talents[0].bb.def vs talents[0].potBelow.bb.def.
    assert.ok(vi.desc.includes(`${source.bb.def * 100}%`), dir);
    assert.ok(vi.potBelow.desc.includes(`${source.potBelow.bb.def * 100}%`), dir);
    assert.notEqual(vi.desc, vi.potBelow.desc, dir);
    assert.deepEqual(vi.bb, source.bb, dir);
    assert.deepEqual(vi.potBelow.bb, source.potBelow.bb, dir);
  }
  const terms = read('data/terms.json');
  const vi = applyFileOverlay(terms, read('data/i18n/vi.json').files.terms).value;
  assert.equal(terms['ba.float'].desc, '无法被阻挡或近战攻击');
  assert.equal(vi['ba.float'].desc, 'Không thể bị chặn hoặc bị tấn công cận chiến');
});

test('Forge corrections keep hash alignment across nested arrays and are idempotent', () => {
  const record = buildRecordOverlay([
    { path: ['skills', 0, 'desc'], zh: '保留', en: 'keep' },
    { path: ['skills', 1, 'desc'], zh: '修正', en: 'old' },
    { path: ['skills', 2, 'desc'], zh: '旧来源', en: 'stale' },
    { path: ['talent', 'desc'], zh: '修正', en: 'old' },
  ]);
  const overlay = { files: { chess: { unit: record } } };
  const data = { chess: { unit: { skills: [{ desc: '保留' }, { desc: '修正' }, { desc: '新来源' }], talent: { desc: '修正' } } } };
  const dict = { 修正: 'reviewed', 新来源: 'must not apply' };
  const hash = record._h;
  assert.equal(correctViOverlay(overlay, data, dict), 2);
  assert.equal(record.skills[0].desc, 'keep');
  assert.equal(record.skills[1].desc, 'reviewed');
  assert.equal(record.skills[2].desc, 'stale');
  assert.equal(record.talent.desc, 'reviewed');
  assert.equal(record._h, hash);
  assert.equal(correctViOverlay(overlay, data, dict), 0);
});

test('talent reviews distinguish damage block, Tremble and elemental buildup in final records', () => {
  const raw = read('data/chess.json');
  const pack = read('data/i18n/vi.json');
  const vi = applyFileOverlay(raw, pack.files.chess).value;
  for (const id of ['chess_char_4_17_a', 'chess_char_4_17_b']) {
    const talent = vi[id].talents[0];
    assert.match(talent.desc, /xác suất chặn sát thương/u);
    assert.match(talent.potBelow.desc, /xác suất chặn sát thương/u);
    assert.deepEqual(talent.bb, raw[id].talents[0].bb);
  }
  for (const id of ['chess_char_6_19_a', 'chess_char_6_19_b']) {
    for (const talent of vi[id].talents) {
      for (const variant of [talent, talent.potBelow]) {
        assert.match(variant.descRaw, /<\$ba\.tremble>Run Rẩy<\/>/u);
        assert.doesNotMatch(variant.desc, /Hoảng Sợ|Rung Chuyển|Run Sợ/u);
      }
    }
  }
  for (const id of ['chess_char_6_20_a', 'chess_char_6_20_b']) {
    for (const talent of [vi[id].talents[1], vi[id].talents[1].potBelow]) {
      assert.match(talent.descRaw, /<\$ba\.dt\.element>Tổn Thương Nguyên Tố<\/>/u);
      assert.doesNotMatch(talent.desc, /Sát Thương Nguyên Tố/u);
    }
  }
  assert.match(vi.chess_char_5_03_a.talents[1].desc, /được trị liệu, nhưng tự hồi/u);
});

test('module reviews preserve ground eligibility, strict HP thresholds and the Arts-fragility link', () => {
  const raw = read('data/backups.json');
  const vi = applyFileOverlay(raw, read('data/i18n/vi.json').files.backups).value;
  const form = (id) => vi.units[id].forms['2/60/7/3'];
  const saileach = form('char_479_sleach').modules[1].talentChanges[0];
  assert.match(saileach.desc, /cán viên mặt đất/u);
  assert.doesNotMatch(saileach.desc, /cận chiến/u);
  const hoolheyak = form('char_4027_heyak').modules[1].talentChanges[0];
  assert.match(hoolheyak.desc, /Máu trên 50%/u);
  assert.doesNotMatch(hoolheyak.desc, /từ 50% trở lên/u);
  assert.match(hoolheyak.descRaw, /<\$ba\.magicfragile>【Mỏng Manh Phép】<\/>/u);
  assert.match(form('char_134_ifrit').modules[1].talentChanges[0].desc, /trong thời gian bùng nổ Tổn Thương Thiêu Đốt/u);
  assert.match(form('char_362_saga').modules[1].talentChanges[1].desc, /^Gây thêm/u);
  const phantom = vi.tokens.token_10007_phatom_twin.variants['char_250_phatom@2/60/7/1'].byModule.uniequip_004_phatom.trait;
  assert.match(phantom.moduleDesc, /cán viên triệu hồi mình/u);
  const ship = vi.tokens.token_10068_kalts2_mtship;
  assert.match(ship.desc, /^Không thể bị tấn công/u);
  assert.match(ship.desc, /ô tầm xa nằm ngoài phạm vi tấn công/u);
  assert.doesNotMatch(ship.desc, /Không chịu sát thương/u);
});
