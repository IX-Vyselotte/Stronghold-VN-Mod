// test/operator-forge-edit.test.js — editing a forge-added operator replaces the whole generated pair (tier is part of
// the chess id), keeps other operators, and writes one backup for the whole change.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { hasForgeVoices, updateOperator } from '../tools/operator-forge.mjs';
import { createOperatorForgeRoutes } from '../server/operator-forge.js';
import { contentHash, MANIFEST_VERSION } from '../tools/assets/manifest.mjs';
import { buildForgeDataOverlay } from '../tools/operator-forge-i18n.mjs';

const read = (p) => JSON.parse(readFileSync(p, 'utf8'));

function fixture({ oldVoiceName = 'wiki-001.ogg' } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'sp-forge-edit-'));
  const write = (rel, value) => {
    const p = path.join(root, rel);
    mkdirSync(path.dirname(p), { recursive: true });
    writeFileSync(p, JSON.stringify(value));
  };
  const oldVoice = path.join(root, `public/assets/audio/voice/jp/char_test_x/${oldVoiceName}`);
  const newVoice = path.join(root, 'public/assets/audio/voice/jp/char_test_x/wiki-042.ogg');
  for (const p of [oldVoice, newVoice]) { mkdirSync(path.dirname(p), { recursive: true }); writeFileSync(p, 'fake ogg'); }

  const addChess = (id, gold, tier) => ({
    chessId: id, baseId: 'chess_test_x_01_a', goldenId: 'chess_test_x_01_b', isGolden: gold,
    charId: 'char_test_x', name: '温蒂', tier, visible: !gold,
    bonds: ['yanShip'], garrisonIds: ['garrison_01_a'],
  });
  const customChess = {
    chess_test_x_01_a: addChess('chess_test_x_01_a', false, 1),
    chess_test_x_01_b: addChess('chess_test_x_01_b', true, 1),
    chess_other_a: { chessId: 'chess_other_a', baseId: 'chess_other_a', isGolden: false, charId: 'char_other', name: 'Other', bonds: [], garrisonIds: [] },
  };
  write('data/chess.json', { chess_base_a: { chessId: 'chess_base_a', charId: 'char_base', name: 'Base' }, ...customChess });
  write('data/tokens.json', {
    token_test_old: { tokenId: 'token_test_old', owners: ['chess_test_x_01_a', 'chess_test_x_01_b'] },
    token_other: { tokenId: 'token_other', owners: ['chess_other_a'] },
  });
  write('data/bonds.json', {
    yanShip: { bondId: 'yanShip', members: ['chess_base_a', 'chess_test_x_01_a', 'chess_test_x_01_b'] },
    investShip: { bondId: 'investShip', members: ['chess_base_a'] },
  });
  write('data/garrisons.json', {
    garrison_01_a: { garrisonId: 'garrison_01_a', owners: ['chess_test_x_01_a', 'chess_test_x_01_b'] },
    garrison_02_a: { garrisonId: 'garrison_02_a', owners: ['chess_base_a'] },
  });
  write('data/assets.json', {
    version: 3, hash: 'old', generator: 'old', stats: { chars: 2 },
    chars: {
      char_test_x: { avatar: '/assets/char/avatar/char_test_x.png' },
      char_other: { avatar: '/assets/char/avatar/char_other.png' },
    },
    audio: {
      voice: { char_test_x: { start: ['/assets/audio/voice/cn/char_test_x/cn_001.mp3', `/assets/audio/voice/cn/char_test_x/${oldVoiceName}`] } },
      voiceJp: { char_test_x: { start: `/assets/audio/voice/jp/char_test_x/${oldVoiceName}` } },
      voiceNativeLangType: { char_test_x: 'CN_TOPOLECT', char_other: 'ITA' },
    },
  });
  write('data/custom-operators.json', {
    version: 1, operators: ['char_test_x', 'char_other'], chess: customChess,
    tokens: { token_test_old: { owners: ['chess_test_x_01_a', 'chess_test_x_01_b'] } },
    bonds: { yanShip: { members: Object.keys(customChess).slice(0, 2), visibleMembers: ['chess_test_x_01_a'] } },
    garrisons: { garrison_01_a: { owners: ['chess_test_x_01_a', 'chess_test_x_01_b'] } },
    entries: {
      char_test_x: {
        charId: 'char_test_x', name: '温蒂', wikiTitle: 'Weedy', query: 'Weedy', tier: 1,
        baseId: 'chess_test_x_01_a', goldenId: 'chess_test_x_01_b', skillIndex: 0, moduleId: null,
        moduleChoice: 'auto', bonds: ['yanShip'], garrisons: ['garrison_01_a'],
        voices: true, voiceLang: 'jp', voiceVariety: false, appliedAt: '2026-01-01T00:00:00.000Z',
      },
      char_other: { charId: 'char_other', name: 'Other', baseId: 'chess_other_a', goldenId: 'chess_other_b' },
    },
  });
  write('data/custom-i18n.json', {
    version: 1, operators: ['char_test_x', 'char_other'], en: {}, vi: {},
    dataOverlays: {
      char_test_x: { vi: { version: 1, lang: 'vi', names: { 温蒂: 'Weedy' }, files: { chess: { chess_test_x_01_a: { name: 'Weedy' } } } } },
      char_other: { vi: { version: 1, lang: 'vi', names: { Other: 'Khác' }, files: { chess: { chess_other_a: { name: 'Khác' } } } } },
    },
  });
  write('data/i18n/forge.vi.json', {
    version: 1, lang: 'vi', names: { 温蒂: 'Weedy', Other: 'Khác' },
    files: { chess: { chess_test_x_01_a: { name: 'Weedy' }, chess_other_a: { name: 'Khác' } } },
  });
  write('public/i18n/en.json', { 温蒂: 'Weedy', 仿生海龙改型: 'Sea Dragon Clone', 共享: 'Shared' });
  write('public/i18n/vi.json', { 温蒂: 'Weedy', 仿生海龙改型: 'Sea Dragon Clone', 共享: 'Chia sẻ' });
  write('docs/research/03-operators.json', { chess: [{ chessId: 'chess_test_x_01_a' }, { chessId: 'chess_other_a' }] });
  write('docs/research/07-assets.json', { operators: { char_test_x: { name: 'Weedy' }, char_other: {} } });
  return { root, oldVoice, newVoice };
}

function prepared() {
  const record = (id, golden) => ({
    chessId: id, baseId: 'chess_test_x_04_a', goldenId: 'chess_test_x_04_b', isGolden: golden,
    charId: 'char_test_x', name: '温蒂', sourceName: 'Weedy', tier: 4, visible: !golden,
    bonds: ['investShip'], garrisonIds: ['garrison_02_a'],
    status: { phase: golden ? 2 : 1, level: 90, skillLevel: golden ? 10 : 7 },
    skill: { index: 1, skillId: 'sk_wt_y', name: '水炮模式' }, skills: [{ index: 1, skillId: 'sk_wt_y', name: '水炮模式' }],
    module: golden ? { id: 'mod_x' } : null, tokens: ['token_test_new'],
  });
  const built = {
    charId: 'char_test_x', tier: 4,
    ids: { baseId: 'chess_test_x_04_a', goldenId: 'chess_test_x_04_b' },
    records: { chess_test_x_04_a: record('chess_test_x_04_a', false), chess_test_x_04_b: record('chess_test_x_04_b', true) },
    tokens: { token_test_new: { tokenId: 'token_test_new', name: '仿生海龙改型', owners: ['chess_test_x_04_a', 'chess_test_x_04_b'] } },
    bondIds: ['investShip'], garrisonIds: ['garrison_02_a'],
    selectedSkillIndex: 1, moduleId: null, moduleChoice: 'none',
    wiki: { title: 'Weedy', originalTitle: 'Weedy' },
  };
  const patch = {
    chars: { char_test_x: { avatar: '/assets/char/avatar/char_test_x.png' } },
    audio: { voiceJp: { char_test_x: { start: '/assets/audio/voice/jp/char_test_x/wiki-042.ogg' } } },
  };
  const assetInfo = {
    patch, newFiles: new Set(), researchRecord: { name: 'Weedy' },
    report: { voice: { enabled: true, voiceLang: 'jp', voiceVariety: true } },
  };
  const en = { 温蒂: 'Weedy', 水炮模式: 'Water Cannon Mode', 仿生海龙改型: 'Sea Dragon Clone' };
  const vi = { ...en, 水炮模式: 'Chế độ Water Cannon' };
  return {
    built, assetInfo,
    translations: {
      en, vi, stats: {},
      dataOverlay: { en: buildForgeDataOverlay(built, en, 'en'), vi: buildForgeDataOverlay(built, vi, 'vi') },
    },
  };
}

test('named wiki voices are detected and replaced without removing shipped lines', async () => {
  const { root, oldVoice, newVoice } = fixture({ oldVoiceName: 'wiki-Mr._Nothing-017-CN-Nankinese.ogg' });
  assert.equal(hasForgeVoices(read(path.join(root, 'data/assets.json')), 'char_test_x'), true);
  await updateOperator('char_test_x', prepared(), { root, log: () => {} });
  const assets = read(path.join(root, 'data/assets.json'));
  assert.equal(assets.audio.voice.char_test_x.start, '/assets/audio/voice/cn/char_test_x/cn_001.mp3');
  assert.equal(assets.audio.voiceJp.char_test_x.start, '/assets/audio/voice/jp/char_test_x/wiki-042.ogg');
  assert.equal(existsSync(oldVoice), false, 'unreferenced named wiki file is removed');
  assert.equal(existsSync(newVoice), true, 'replacement voice file survives');
});

test('updateOperator replaces an operator at a new tier with one backup and no stale memberships', async () => {
  const { root, oldVoice, newVoice } = fixture();
  const before = read(path.join(root, 'data/assets.json'));
  assert.equal(hasForgeVoices(before, 'char_test_x'), true);
  const result = await updateOperator('char_test_x', prepared(), { root, log: () => {} });

  assert.equal(result.charId, 'char_test_x');
  assert.equal(result.tier, 4);
  assert.equal(result.baseId, 'chess_test_x_04_a');
  assert.equal(result.goldenId, 'chess_test_x_04_b');
  assert.equal(existsSync(path.join(result.backup, 'chess.json')), true);
  assert.equal(existsSync(path.join(result.backup, 'dataOverlayVi.json')), true);
  assert.equal(existsSync(path.join(result.backup, 'i18nVi.json')), true, 'the flat dictionaries are backed up in the same stamp');
  assert.equal(readdirSync(path.join(root, '.cache/operator-forge/backups')).length, 1, 'one backup covers removal + write');

  const chess = read(path.join(root, 'data/chess.json'));
  assert.deepEqual(Object.keys(chess).sort(), ['chess_base_a', 'chess_other_a', 'chess_test_x_04_a', 'chess_test_x_04_b']);
  assert.equal(chess.chess_test_x_04_a.tier, 4);
  const overlay = read(path.join(root, 'data/custom-operators.json'));
  assert.deepEqual(overlay.chess.chess_test_x_04_a, chess.chess_test_x_04_a);
  const tokens = read(path.join(root, 'data/tokens.json'));
  assert.deepEqual(Object.keys(tokens).sort(), ['token_other', 'token_test_new']);
  assert.deepEqual(read(path.join(root, 'data/bonds.json')).investShip.members.sort(),
    ['chess_base_a', 'chess_test_x_04_a', 'chess_test_x_04_b']);
  assert.deepEqual(read(path.join(root, 'data/bonds.json')).yanShip.members, ['chess_base_a']);
  assert.deepEqual(read(path.join(root, 'data/garrisons.json')).garrison_02_a.owners.sort(),
    ['chess_base_a', 'chess_test_x_04_a', 'chess_test_x_04_b']);
  assert.deepEqual(read(path.join(root, 'data/garrisons.json')).garrison_01_a.owners, []);
  assert.deepEqual(overlay.bonds.investShip.members.sort(), ['chess_test_x_04_a', 'chess_test_x_04_b']);
  assert.equal(overlay.garrisons.garrison_01_a, undefined, 'the old custom garrison overlay is rebuilt away');

  const entry = overlay.entries.char_test_x;
  assert.deepEqual([entry.baseId, entry.goldenId, entry.tier], ['chess_test_x_04_a', 'chess_test_x_04_b', 4]);
  assert.deepEqual([entry.skillIndex, entry.moduleChoice, entry.voices, entry.voiceLang, entry.voiceVariety], [1, 'none', true, 'jp', true]);
  assert.deepEqual([entry.bonds, entry.garrisons], [['investShip'], ['garrison_02_a']]);
  assert.notEqual(entry.appliedAt, '2026-01-01T00:00:00.000Z');
  assert.deepEqual(overlay.entries.char_other.name, 'Other');

  const assets = read(path.join(root, 'data/assets.json'));
  assert.deepEqual(Object.keys(assets.chars).sort(), ['char_other', 'char_test_x']);
  assert.equal(assets.hash, contentHash(Object.fromEntries(Object.entries(assets).filter(([k]) => !['version', 'hash', 'generator', 'stats'].includes(k)))));
  assert.equal(assets.version, MANIFEST_VERSION);
  assert.equal(assets.audio.voice.char_test_x.start, '/assets/audio/voice/cn/char_test_x/cn_001.mp3', 'shipped CN survived');
  assert.equal(assets.audio.voiceJp.char_test_x.start, '/assets/audio/voice/jp/char_test_x/wiki-042.ogg');
  assert.deepEqual(assets.audio.voiceNativeLangType, { char_other: 'ITA' }, 'the old topolect tag was removed');
  assert.equal(existsSync(oldVoice), false, 'the old retrieved line was deleted');
  assert.equal(existsSync(newVoice), true, 'the new retrieved line was kept');
  assert.equal(assets.stats.voiceJpChars, 1);

  assert.deepEqual(read(path.join(root, 'docs/research/03-operators.json')).chess.map((c) => c.chessId),
    ['chess_other_a', 'chess_test_x_04_a', 'chess_test_x_04_b']);
  assert.deepEqual(Object.keys(read(path.join(root, 'docs/research/07-assets.json')).operators).sort(), ['char_other', 'char_test_x']);
  const customI18n = read(path.join(root, 'data/custom-i18n.json'));
  assert.deepEqual(customI18n.operators.sort(), ['char_other', 'char_test_x']);
  assert.equal(customI18n.dataOverlays.char_test_x.vi.files.chess.chess_test_x_04_a.name, 'Weedy');
  assert.equal(customI18n.dataOverlays.char_test_x.vi.files.chess.chess_test_x_01_a, undefined);
  const forgeVi = read(path.join(root, 'data/i18n/forge.vi.json'));
  assert.deepEqual(Object.keys(forgeVi.files.chess).sort(), ['chess_other_a', 'chess_test_x_04_a', 'chess_test_x_04_b']);
  assert.equal(forgeVi.files.chess.chess_test_x_04_b.skill.name, 'Chế độ Water Cannon');
  const enPack = read(path.join(root, 'public/i18n/en.json'));
  const viPack = read(path.join(root, 'public/i18n/vi.json'));
  assert.equal(enPack.水炮模式, 'Water Cannon Mode', 'new display strings reach the flat UI dictionary');
  assert.equal(viPack.水炮模式, 'Chế độ Water Cannon');
  assert.equal(enPack.共享, 'Shared', 'strings shared with another operator survive');
  assert.equal(viPack.共享, 'Chia sẻ');
  assert.ok(result.files.includes('i18nEn') && result.files.includes('i18nVi'));
});

test('updateOperator with voices off removes the old wiki lines and remembers that choice', async () => {
  const { root, oldVoice } = fixture();
  const next = prepared();
  next.assetInfo = { ...next.assetInfo, patch: { chars: { char_test_x: {} } }, report: { voice: { enabled: false, voiceLang: 'jp', voiceVariety: false } } };
  await updateOperator('char_test_x', next, { root, log: () => {} });

  const assets = read(path.join(root, 'data/assets.json'));
  assert.equal(assets.audio.voiceJp.char_test_x, undefined);
  assert.equal(existsSync(oldVoice), false);
  assert.equal(assets.audio.voice.char_test_x.start, '/assets/audio/voice/cn/char_test_x/cn_001.mp3');
  const entry = read(path.join(root, 'data/custom-operators.json')).entries.char_test_x;
  assert.deepEqual([entry.voices, entry.voiceLang, entry.voiceVariety], [false, 'jp', false]);
});

function post(body, { remote = '127.0.0.1', trustProxy = false, onApplied } = {}) {
  const handler = createOperatorForgeRoutes({ trustProxy, onApplied, log: { error() {}, info() {} } });
  const req = Readable.from([Buffer.from(JSON.stringify(body))]);
  req.method = 'POST';
  req.socket = { remoteAddress: remote };
  req.headers = {
    'content-type': 'application/json', host: 'localhost', origin: 'http://localhost',
    'x-sp-forge': '1', 'sec-fetch-site': 'same-origin',
  };
  const res = {
    status: 0, payload: null,
    writeHead(status) { this.status = status; },
    end(chunk) { this.payload = JSON.parse(chunk.toString('utf8')); },
  };
  return handler(req, res, { rawPath: '/api/operator-forge/edit', query: '' }).then((handled) => {
    assert.equal(handled, true);
    return { status: res.status, body: res.payload };
  });
}

test('POST /edit guards writes and validates the selector before touching any data', async () => {
  const denied = await post({ charId: 'char_test_x', query: 'Weedy' }, { remote: '8.8.8.8' });
  assert.equal(denied.status, 403);
  assert.equal(denied.body.ok, false);
  const missing = await post({ query: 'Weedy' });
  assert.equal(missing.status, 400);
  assert.match(missing.body.error, /missing charId/);
  let calls = 0;
  await post({}, { remote: '8.8.8.8', onApplied: () => calls++ });
  assert.equal(calls, 0, 'a rejected edit never reloads the game');
});

test('the edit UI and API keep the add flow, explicit empty bonds, module choices and i18n in sync', () => {
  const page = readFileSync(new URL('../public/tools/add-operator.html', import.meta.url), 'utf8');
  const js = readFileSync(new URL('../public/tools/add-operator.js', import.meta.url), 'utf8');
  const route = readFileSync(new URL('../server/operator-forge.js', import.meta.url), 'utf8');
  const forge = readFileSync(new URL('../tools/operator-forge.mjs', import.meta.url), 'utf8');
  assert.match(page, /id="cancel-edit" data-i18n="取消" data-testid="forge-cancel-edit" hidden/);
  assert.doesNotMatch(page, /<script type="module">/);
  assert.match(js, /edit\.dataset\.testid = 'forge-edit'/);
  assert.match(js, /const options = shipped\s*\?\s*\{ shipped: true, chessId: entry\.chessId, \.\.\.formOptions\(\) \}\s*:\s*\{ charId: entry\.charId, \.\.\.formOptions\(\) \}/);
  assert.match(js, /api\('\/edit', options\)/);
  assert.match(js, /options\.garrisonI18n = plan\.translations/, 'a shipped edit carries the previewed authored i18n');
  assert.match(js, /bonds: editingEntry \|\| bonds\.length \? bonds : null/, 'empty bonds clear an edit instead of inferring');
  assert.match(js, /\$\('module'\)\.value !== ''/);
  assert.match(js, /moduleChoice === 'none' \? 'none' : j\.selectedModuleId/);
  assert.match(js, /\$\('cancel-edit'\)\.onclick = \(\) => resetForm\(\)/);
  assert.match(route, /route === 'edit' && req\.method === 'POST'/);
  assert.match(route, /prepareOperator\(prepareOptions\(options\)/);
  assert.match(route, /allowed\(req, body\)/);
  assert.match(route, /updateOperator\(selector, prepared/);
  assert.match(route, /previews\.clear\(\);/);
  assert.match(route, /hasWikiVoices: hasForgeVoices\(assets, e\.charId\)/, 'legacy entries expose their voice state');
  assert.match(forge, /export async function updateOperator\(/);
  assert.match(forge, /forgeFiles\(root, \{ includeUiI18n: true \}\)/, 'an edit refreshes the flat dictionaries too');
  assert.match(forge, /readAndBackupForgeFiles/, 'one backup + one write per edit');
  for (const lang of ['en', 'vi', 'ja', 'ko', 'zh-TW']) {
    const pack = JSON.parse(readFileSync(new URL(`../public/i18n/${lang}.json`, import.meta.url), 'utf8'));
    for (const key of ['编辑', '更新', '正在编辑：{name}',
      '修改选项后点击预览查看，或直接点击更新保存。',
      '确认修改干员 {name}（{base} / {elite}）？现有数据会被替换并先备份。',
      '已修改干员 {name}（{base} / {elite}），阶数 {tier}。']) {
      assert.equal(typeof pack[key], 'string', `${lang} missing ${key}`);
    }
    for (const [key, placeholders] of Object.entries({
      '正在编辑：{name}': ['name'],
      '确认修改干员 {name}（{base} / {elite}）？现有数据会被替换并先备份。': ['name', 'base', 'elite'],
      '已修改干员 {name}（{base} / {elite}），阶数 {tier}。': ['name', 'base', 'elite', 'tier'],
    })) for (const p of placeholders) assert.ok(pack[key].includes(`{${p}}`), `${lang} lost {${p}} in ${key}`);
  }
});
