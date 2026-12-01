// Unit tests for the Operator Forge display-translation helpers (no network, no shared data writes).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  HAN, FORGE_LANGS, buildTermMap, collectZhStrings, collectOverlayLeaves, displayStrings, displayNameStrings,
  buildForgeDataOverlay, mergeCustomI18n, mergeForgeDataOverlays, protectText, restoreText,
} from '../tools/operator-forge-i18n.mjs';
import { regenerateForgeI18n } from '../tools/operator-forge.mjs';
import { applyFileOverlay, textHash2 } from '../shared/i18nData.js';
import { setLang, setMessages, t } from '../shared/i18n.js';

// This fork's shared/i18n.js exposes the gettext-style t() over an installed { zh: text } dictionary rather than A's
// createTranslator/translateDeep pair. The forge's dictionary is the same shape, so use the real consumer here.
const createTranslator = () => (s) => (typeof s === 'string' ? t(s) : s);
function translateDeep(value, tr) {
  if (typeof value === 'string') return tr(value);
  if (!value || typeof value !== 'object') return value;
  const out = Array.isArray(value) ? [] : {};
  for (const [k, v] of Object.entries(value)) out[k] = translateDeep(v, tr);
  return out;
}

const SAMPLE = {
  records: {
    a: {
      name: '温蒂', skill: { name: '水炮模式', desc: '攻击力<@ba.vup>+170%</>，可以推开敌人' },
      tokens: [{ name: '蓄水炮' }], stats: { atk: 500, level: 80 },
    },
  },
  tokens: { t1: { name: '仿生海龙改型' } },
  skillOptions: [{ name: '炮管敲击' }],
  moduleOptions: [{ name: '工程蓄水炮', type: '战术' }],
  char: { name: '温蒂', appellation: 'Weedy' },
};

test('collectZhStrings walks nested values and ignores ids / numbers / plain ASCII', () => {
  const out = collectZhStrings(SAMPLE);
  assert.ok(out.has('温蒂'));
  assert.ok(out.has('水炮模式'));
  assert.ok(out.has('攻击力<@ba.vup>+170%</>，可以推开敌人'));
  assert.equal(out.has('a'), false);
  assert.equal(out.has('500'), false);
  assert.equal(out.has('Weedy'), false);
});

test('displayStrings covers the built records, tokens and option labels', () => {
  const all = displayStrings(SAMPLE);
  for (const s of ['温蒂', '水炮模式', '蓄水炮', '仿生海龙改型', '炮管敲击', '工程蓄水炮', '战术']) {
    assert.ok(all.includes(s), s);
  }
  assert.equal(all.includes('Weedy'), false);
  assert.deepEqual(all, [...new Set(all)].sort(), 'stable, deduplicated order');
});

test('displayNameStrings only picks name-like fields', () => {
  const names = displayNameStrings(SAMPLE);
  assert.ok(names.includes('温蒂'));
  assert.ok(names.includes('水炮模式'));
  assert.ok(names.includes('工程蓄水炮'));
  assert.equal(names.includes('战术'), false, 'the module type is not a name');
  assert.equal(names.includes('蓄水炮'), false, 'token names are descriptions, not proper names');
});

test('buildTermMap uses the project glossary terms, with per-language fallbacks', () => {
  const vi = buildTermMap({ 攻击力: 'ATK', 干员: 'Đặc vụ', 攻击: 'tấn công' }, { lang: 'vi' });
  assert.ok(vi.some(([zh, to]) => zh === '攻击力' && to === 'ATK'));
  assert.ok(vi.some(([zh, to]) => zh === '干员' && to === 'Đặc vụ'));
  assert.equal(vi.some(([zh]) => zh === '攻击'), false, 'generic verbs are not protected');
  assert.ok(vi.some(([zh, to]) => zh === '生命值' && to === 'HP'));
  assert.ok(buildTermMap({}, { lang: 'en' }).some(([zh, to]) => zh === '物理伤害' && to === 'Physical damage'));
});

test('protectText / restoreText round-trip game markup, slots, escaped newlines and terms', () => {
  const src = '同时攻击<@ba.kw>所有敌人</>\n攻击力<@ba.vup>+170%</>并令其晕眩{0}秒\\n下一行';
  const { text, slots } = protectText(src, buildTermMap({ 攻击力: 'ATK', 晕眩: 'Choáng' }, { lang: 'vi' }));
  assert.equal(HAN.test(text), true, 'free-form Chinese is left for the translator');
  assert.ok(text.includes('所有敌人'), 'free-form Chinese is left for the translator');
  assert.ok(!text.includes('攻击力'), 'the term was protected');
  assert.ok(!text.includes('<@ba.vup>'), 'the game tags were protected');
  const simulated = text
    .replace('所有敌人', 'mọi kẻ địch').replace('同时攻击', 'Đồng thời tấn công')
    .replace('并令其', 'và khiến').replace('秒', 'giây').replace('下一行', 'dòng tiếp theo');
  const restored = restoreText(simulated, slots);
  assert.equal(restored.includes('ATK'), true);
  assert.equal(restored.includes('<@ba.vup>'), true);
  assert.equal(restored.includes('</>'), true);
  assert.equal(restored.includes('{0}'), true);
  assert.equal(restored.includes('\\n'), true, 'escaped newline is preserved');
  assert.equal(HAN.test(restored), false, 'no source Chinese survives');
});

test('restoreText tolerates the spaces Google inserts inside a protection token', () => {
  assert.equal(restoreText('ZzP0 Zz ATK', ['<@ba.vup>']), '<@ba.vup>ATK');
  assert.equal(restoreText('<@ba.vup> mục tiêu </>', ['x']), '<@ba.vup>mục tiêu</>');
});

test('mergeCustomI18n keeps old entries, dedupes operators and stamps the overlay', () => {
  const merged = mergeCustomI18n(
    { operators: ['char_a'], en: { 旧: 'Old' }, vi: { 旧: 'Cũ' } },
    { en: { 新: 'New' }, vi: { 新: 'Mới' } },
    'char_b',
  );
  assert.deepEqual(merged.operators, ['char_a', 'char_b']);
  assert.deepEqual(merged.en, { 旧: 'Old', 新: 'New' });
  assert.deepEqual(merged.vi, { 旧: 'Cũ', 新: 'Mới' });
  assert.equal(merged.version, 1);
  assert.ok(merged.updatedAt);
});

test('buildForgeDataOverlay produces a ship-shaped, hash-checked game-data overlay', () => {
  const built = {
    records: { a: {
      name: '温蒂',
      trait: { desc: '攻击空中单位', descRaw: '攻击<@ba.vup>空中单位</>' },
      skill: { name: '水炮模式' },
    } },
    tokens: { t1: { name: '仿生海龙改型' } },
  };
  const dict = {
    温蒂: 'Weedy',
    '攻击<@ba.vup>空中单位</>': 'Attacks <@ba.vup>air units</>',
    攻击空中单位: 'This plain entry must not win',
    水炮模式: 'Water Cannon Mode',
    仿生海龙改型: 'Sea Dragon Clone',
  };
  const overlay = buildForgeDataOverlay(built, dict, 'vi');
  assert.equal(overlay.version, 1);
  assert.equal(overlay.lang, 'vi');
  assert.deepEqual(overlay.names, { 温蒂: 'Weedy', 仿生海龙改型: 'Sea Dragon Clone' });
  const chess = overlay.files.chess.a;
  assert.equal(chess.name, 'Weedy');
  assert.equal(chess.trait.descRaw, 'Attacks <@ba.vup>air units</>');
  assert.equal(chess.trait.desc, 'Attacks air units', 'the plain twin is the stripped raw translation');
  assert.equal(chess._h, [
    textHash2('温蒂'), textHash2('攻击<@ba.vup>空中单位</>'), textHash2('攻击空中单位'), textHash2('水炮模式'),
  ].join(''));
  assert.equal(applyFileOverlay(built.records, overlay.files.chess).value.a.skill.name, 'Water Cannon Mode');
  assert.equal(applyFileOverlay(built.tokens, overlay.files.tokens).value.t1.name, 'Sea Dragon Clone');
});

test('collectOverlayLeaves resolves raw/plain twins inside their own object', () => {
  const record = {
    a: { descRaw: '攻击<@ba.vup>空中单位</>', desc: '攻击空中单位' },
    b: { descRaw: '防御<@ba.vup>地面单位</>', desc: '防御地面单位' },
  };
  const dict = {
    '攻击<@ba.vup>空中单位</>': 'Attacks air units', 攻击空中单位: 'Wrong air',
    '防御<@ba.vup>地面单位</>': 'Defends ground units', 防御地面单位: 'Wrong ground',
  };
  const leaves = collectOverlayLeaves(record, dict);
  const at = (path) => leaves.find((l) => l.path.join('.') === path);
  assert.equal(at('a.desc').en, 'Attacks air units');
  assert.equal(at('b.desc').en, 'Defends ground units');
});

test('custom-i18n keeps per-operator overlays and merges them into one client overlay', () => {
  const enA = buildForgeDataOverlay({ records: { a: { name: '温蒂' } }, tokens: {} }, { 温蒂: 'Weedy' }, 'en');
  const enB = buildForgeDataOverlay({ records: { b: { name: '安德切尔' } }, tokens: {} }, { 安德切尔: 'Adacheal' }, 'en');
  const merged = mergeCustomI18n(
    { operators: ['char_a'], en: {}, vi: {}, dataOverlays: { char_a: { en: enA } } },
    { en: {}, vi: {}, dataOverlay: { en: enB, vi: { files: {}, names: {} } } },
    'char_b',
  );
  assert.deepEqual(merged.operators, ['char_a', 'char_b']);
  assert.equal(merged.dataOverlays.char_a.en, enA, 'an existing operator keeps its overlay');
  assert.equal(merged.dataOverlays.char_b.en, enB);
  assert.deepEqual(merged.dataOverlays.char_b.vi, { files: {}, names: {} });
  const aggregate = mergeForgeDataOverlays(merged, 'en');
  assert.deepEqual(Object.keys(aggregate.files.chess).sort(), ['a', 'b']);
  assert.deepEqual(aggregate.names, { 温蒂: 'Weedy', 安德切尔: 'Adacheal' });
  assert.deepEqual(Object.keys(mergeForgeDataOverlays(merged, 'vi').files), []);
});

test('a merged dictionary translates display values without touching ids or the source data', () => {
  const source = SAMPLE.records.a;
  const dict = {
    温蒂: 'Weedy', 水炮模式: 'Water Cannon Mode',
    '攻击力<@ba.vup>+170%</>，可以推开敌人': 'ATK <@ba.vup>+170%</> and pushes enemies away',
  };
  setMessages('en', dict);
  setLang('en');
  try {
    const tr = createTranslator();
    const shown = translateDeep(source, tr);
    assert.equal(shown.name, 'Weedy');
    assert.equal(shown.skill.name, 'Water Cannon Mode');
    assert.equal(shown.skill.desc, dict['攻击力<@ba.vup>+170%</>，可以推开敌人']);
    assert.equal(shown.stats.atk, 500, 'the engine fields stay numeric');
    assert.equal(source.name, '温蒂', 'the source object is untouched');
  } finally {
    setLang('zh');
  }
});

test('Hangul is not Han: Korean forge translations are accepted', () => {
  assert.equal(HAN.test('획득 시'), false);
  assert.equal(HAN.test('获得时'), true);
  assert.ok(buildTermMap({ 攻击力: '공격력' }, { lang: 'ko' }).some(([zh, ko]) => zh === '攻击力' && ko === '공격력'));
});

test('forge:i18n regenerates all five overlays from persisted dictionaries without touching gameplay data', async () => {
  const root = mkdtempSync(join(tmpdir(), 'forge-i18n-'));
  const zh = '<获得时>【Trader】层数+1（无需激活盟约）';
  const words = {
    en: '<When obtained>【Trader】layer +1 (no need to activate Alliance)',
    vi: '<When obtained> +1 Tầng cho Liên minh [Trader] (không cần liên minh hoạt động)',
    ja: '<入手時>[トレーダー]層+1(誓約発動不要)',
    ko: '<획득 시>[상인] 레이어 +1 (성약서 발동 필요 없음)',
    'zh-TW': '<獲得時>【Trader】層數+1（無須啟動盟約）',
  };
  try {
    for (const dir of ['data', 'data/i18n', 'public/i18n']) mkdirSync(join(root, dir), { recursive: true });
    const write = (p, v) => writeFileSync(join(root, p), JSON.stringify(v));
    write('data/custom-operators.json', { garrisonRecords: {
      garrison_x_bf_char_x_01: { garrisonId: 'garrison_x_bf_char_x_01', desc: zh, descRaw: zh, forgeText: words.vi, forgeCharId: 'char_x' },
    } });
    write('data/custom-i18n.json', {
      version: 1, operators: ['char_x'],
      ...Object.fromEntries(FORGE_LANGS.map((lang) => [lang, { [zh]: words[lang] }])),
      dataOverlays: { char_x: Object.fromEntries(FORGE_LANGS.map((lang) => [lang, { names: {}, files: { chess: { a: { name: words[lang] } } } }])) },
    });
    for (const lang of FORGE_LANGS) write(`public/i18n/${lang}.json`, { _meta: { lang } });
    const stats = await regenerateForgeI18n({ root, log: () => {} });
    assert.deepEqual(stats.languages, [...FORGE_LANGS]);
    assert.equal(stats.translated, 0, 'a stored translation is never re-translated');
    for (const lang of FORGE_LANGS) {
      const overlay = JSON.parse(readFileSync(join(root, 'data/i18n', `forge.${lang}.json`), 'utf8'));
      const garrisons = overlay.files.garrisons || {};
      assert.deepEqual(Object.keys(garrisons), ['garrison_x_bf_char_x_01'], lang);
      assert.equal(garrisons.garrison_x_bf_char_x_01.descRaw, words[lang], lang);
      assert.equal(JSON.parse(readFileSync(join(root, 'public/i18n', `${lang}.json`), 'utf8'))[zh], words[lang]);
    }
    const custom = JSON.parse(readFileSync(join(root, 'data/custom-i18n.json'), 'utf8'));
    assert.equal(custom.dataOverlays.char_x.vi.files.chess.a.name, words.vi, 'existing chess leaves survive');
    assert.deepEqual(custom.dataOverlays.char_x.vi.files.garrisons.garrison_x_bf_char_x_01.desc, words.vi);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
