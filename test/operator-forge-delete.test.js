// test/operator-forge-delete.test.js — deleting a forge-added operator removes every generated record, membership and
// asset while leaving base records and other custom operators alone.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { applyPrepared, deleteOperator } from '../tools/operator-forge.mjs';
import { contentHash, MANIFEST_VERSION } from '../tools/assets/manifest.mjs';
import { buildForgeDataOverlay } from '../tools/operator-forge-i18n.mjs';
import { applyFileOverlay } from '../shared/i18nData.js';

const read = (p) => JSON.parse(readFileSync(p, 'utf8'));

test('deleteOperator removes the selected operator from data, overlay, assets and research', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'sp-forge-delete-'));
  mkdirSync(path.join(root, 'data'), { recursive: true });
  mkdirSync(path.join(root, 'docs', 'research'), { recursive: true });
  const avatar = path.join(root, 'public', 'assets', 'char', 'avatar', 'char_test_x.png');
  mkdirSync(path.dirname(avatar), { recursive: true });
  writeFileSync(avatar, 'fake png');
  const voiceCn = path.join(root, 'public', 'assets', 'audio', 'voice', 'cn', 'char_test_x', 'wiki-017.ogg');
  const voiceJp = path.join(root, 'public', 'assets', 'audio', 'voice', 'jp', 'char_test_x', 'wiki-Mr._Nothing-017-CN-Nankinese.ogg');
  for (const p of [voiceCn, voiceJp]) { mkdirSync(path.dirname(p), { recursive: true }); writeFileSync(p, 'fake ogg'); }
  const write = (rel, value) => {
    const p = path.join(root, rel);
    mkdirSync(path.dirname(p), { recursive: true });
    writeFileSync(p, JSON.stringify(value));
  };

  const baseChess = { chessId: 'chess_base_a', charId: 'char_base', name: 'Base', visible: true };
  const addChess = (id, golden, tier) => ({
    chessId: id, baseId: 'chess_test_a', goldenId: 'chess_test_b', isGolden: golden,
    charId: 'char_test_x', name: 'Custom', tier, visible: !golden,
    bonds: ['yanShip'], garrisonIds: ['garrison_01_a', 'garrison_x_bf_char_test_x_01'],
  });
  const customChess = {
    chess_test_a: addChess('chess_test_a', false, 1), chess_test_b: addChess('chess_test_b', true, 1),
    chess_test_c: addChess('chess_test_c', false, 4), chess_test_d: addChess('chess_test_d', true, 4),
    chess_other_a: { chessId: 'chess_other_a', baseId: 'chess_other_a', isGolden: false, charId: 'char_other', name: 'Other', bonds: [], garrisonIds: [] },
  };
  write('data/chess.json', {
    chess_base_a: baseChess, ...customChess, chess_other_a: customChess.chess_other_a,
  });
  write('data/tokens.json', {
    token_test: { tokenId: 'token_test', owners: ['chess_test_a', 'chess_test_b'] },
    token_other: { tokenId: 'token_other', owners: ['chess_other_a'] },
  });
  write('data/bonds.json', { yanShip: { bondId: 'yanShip', members: ['chess_base_a', 'chess_test_a', 'chess_test_b', 'chess_test_c', 'chess_test_d'] } });
  write('data/garrisons.json', {
    garrison_01_a: { garrisonId: 'garrison_01_a', owners: ['chess_base_a', 'chess_test_a', 'chess_test_b'] },
    garrison_x_bf_char_test_x_01: { garrisonId: 'garrison_x_bf_char_test_x_01', forgeCharId: 'char_test_x', forgeText: 'Khi vào trận, ATK +20%', owners: ['chess_test_a', 'chess_test_b', 'chess_test_c', 'chess_test_d'] },
  });
  write('data/assets.json', {
    version: 3, hash: 'old', stats: { chars: 2, files: 3, bytes: 18, voiceChars: 2, voiceJpChars: 1 },
    chars: {
      char_test_x: { avatar: '/assets/char/avatar/char_test_x.png' },
      char_other: { avatar: '/assets/char/avatar/char_other.png' },
    },
    audio: {
      voice: {
        char_test_x: { start: [
          '/assets/audio/voice/cn/char_test_x/cn_001.mp3',
          '/assets/audio/voice/cn/char_test_x/wiki-017.ogg',
        ] },
        char_other: { start: '/assets/audio/voice/cn/char_other/cn_001.mp3' },
      },
      voiceJp: { char_test_x: { start: '/assets/audio/voice/jp/char_test_x/wiki-Mr._Nothing-017-CN-Nankinese.ogg' } },
      voiceNativeLangType: { char_test_x: 'CN_TOPOLECT', char_other: 'ITA' },
    },
  });
  write('data/custom-operators.json', {
    version: 1, operators: ['char_test_x', 'char_other'], chess: customChess,
    tokens: { token_test: { owners: ['chess_test_a', 'chess_test_b'] } },
    bonds: { yanShip: { members: Object.keys(customChess).slice(0, 4), visibleMembers: ['chess_test_a', 'chess_test_c'] } },
    garrisons: { garrison_01_a: { owners: Object.keys(customChess).slice(0, 4) } },
    garrisonRecords: {
      garrison_x_bf_char_test_x_01: { garrisonId: 'garrison_x_bf_char_test_x_01', forgeCharId: 'char_test_x', forgeText: 'Khi vào trận, ATK +20%', owners: ['chess_test_a', 'chess_test_b', 'chess_test_c', 'chess_test_d'] },
    },
    entries: {
      char_test_x: { charId: 'char_test_x', name: 'Custom', baseId: 'chess_test_a', goldenId: 'chess_test_b', bonds: ['yanShip'], garrisons: ['garrison_01_a', 'garrison_x_bf_char_test_x_01'] },
      char_other: { charId: 'char_other', name: 'Other', baseId: 'chess_other_a', goldenId: 'chess_other_b', bonds: [], garrisons: [] },
    },
  });
  write('data/custom-i18n.json', {
    version: 1, operators: ['char_test_x', 'char_other'], en: {}, vi: {},
    dataOverlays: {
      char_test_x: { vi: { version: 1, lang: 'vi', names: { Custom: 'Tùy chỉnh' }, files: { chess: { chess_test_a: { name: 'Tùy chỉnh', _h: 'tx' } } } } },
      char_other: { vi: { version: 1, lang: 'vi', names: { Other: 'Khác' }, files: { chess: { chess_other_a: { name: 'Khác', _h: 'ot' } } } } },
    },
  });
  write('data/i18n/forge.vi.json', {
    version: 1, lang: 'vi', names: { Custom: 'Tùy chỉnh', Other: 'Khác' },
    files: { chess: { chess_test_a: { name: 'Tùy chỉnh', _h: 'tx' }, chess_other_a: { name: 'Khác', _h: 'ot' } } },
  });
  write('docs/research/03-operators.json', { chess: [{ chessId: 'chess_test_a' }, { chessId: 'chess_other_a' }] });
  write('docs/research/07-assets.json', { operators: { char_test_x: {}, char_other: {} } });

  const result = await deleteOperator('char_test_x', { root, log: () => {} });
  assert.equal(result.charId, 'char_test_x');
  assert.equal(result.removedChess.length, 4);

  const chess = read(path.join(root, 'data/chess.json'));
  assert.deepEqual(Object.keys(chess).sort(), ['chess_base_a', 'chess_other_a']);
  const tokens = read(path.join(root, 'data/tokens.json'));
  assert.deepEqual(Object.keys(tokens), ['token_other']);
  assert.deepEqual(read(path.join(root, 'data/bonds.json')).yanShip.members, ['chess_base_a']);
  const afterGarrisons = read(path.join(root, 'data/garrisons.json'));
  assert.deepEqual(afterGarrisons.garrison_01_a.owners, ['chess_base_a']);
  assert.equal(afterGarrisons.garrison_x_bf_char_test_x_01, undefined, 'authored garrison records are removed too');

  const overlay = read(path.join(root, 'data/custom-operators.json'));
  assert.deepEqual(overlay.operators, ['char_other']);
  assert.deepEqual(Object.keys(overlay.chess), ['chess_other_a']);
  assert.deepEqual(Object.keys(overlay.tokens), []);
  assert.deepEqual(overlay.entries.char_test_x, undefined);
  assert.deepEqual(overlay.bonds, {});
  assert.deepEqual(overlay.garrisons, {});
  assert.deepEqual(overlay.garrisonRecords, {}, 'the authored-record source of truth is cleaned as well');

  const assets = read(path.join(root, 'data/assets.json'));
  assert.deepEqual(Object.keys(assets.chars), ['char_other']);
  assert.notEqual(assets.hash, 'old');
  // (fork, §37.114) delete used to hash the old version/generator/stats and then rewrite stats, leaving a hash that
  // described no file in the manifest. It must use the same canonical body as the apply path.
  const { version, hash, generator, stats, ...body } = assets;
  assert.equal(version, MANIFEST_VERSION);
  assert.equal(generator, 'tools/operator-forge.mjs');
  assert.equal(hash, contentHash(body));
  assert.equal(stats.chars, 1);
  assert.equal(existsSync(avatar), false, 'unreferenced asset file was deleted');
  assert.deepEqual(assets.audio.voice.char_test_x, { start: '/assets/audio/voice/cn/char_test_x/cn_001.mp3' }, 'shipped CN lines survive');
  assert.equal(assets.audio.voiceJp.char_test_x, undefined, 'forge-added JP voice tree is removed');
  assert.equal(assets.audio.voiceNativeLangType.char_test_x, undefined);
  assert.deepEqual(assets.audio.voiceNativeLangType, { char_other: 'ITA' });
  assert.ok(assets.audio.voice.char_other, 'another operator keeps its voice');
  assert.equal(existsSync(voiceCn), false, 'retrieved CN voice file was deleted');
  assert.equal(existsSync(voiceJp), false, 'retrieved JP voice file was deleted');
  assert.equal(assets.stats.voiceChars, 2, 'both operators still have surviving CN lines');
  assert.equal(assets.stats.voiceJpChars, 0);
  assert.deepEqual(read(path.join(root, 'docs/research/03-operators.json')).chess.map((c) => c.chessId), ['chess_other_a']);
  assert.deepEqual(Object.keys(read(path.join(root, 'docs/research/07-assets.json')).operators), ['char_other']);
  const customI18n = read(path.join(root, 'data/custom-i18n.json'));
  assert.deepEqual(customI18n.operators, ['char_other']);
  assert.equal(customI18n.dataOverlays.char_test_x, undefined);
  assert.deepEqual(Object.keys(customI18n.dataOverlays.char_other), ['vi']);
  const forgeVi = read(path.join(root, 'data/i18n/forge.vi.json'));
  assert.deepEqual(forgeVi.names, { Other: 'Khác' });
  assert.deepEqual(Object.keys(forgeVi.files.chess), ['chess_other_a']);
  assert.equal(existsSync(path.join(result.backup, 'dataOverlayVi.json')), true, 'the old overlay was backed up');
  assert.equal(existsSync(path.join(result.backup, 'chess.json')), true, 'a backup was kept');
});

test('applyPrepared writes the game-text overlays and delete rebuilds them from the operators left', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'sp-forge-apply-'));
  const write = (rel, value) => {
    const p = path.join(root, rel);
    mkdirSync(path.dirname(p), { recursive: true });
    writeFileSync(p, JSON.stringify(value));
  };
  for (const rel of ['data/chess.json', 'data/tokens.json', 'data/bonds.json', 'data/garrisons.json',
    'data/custom-operators.json', 'data/custom-i18n.json', 'public/i18n/en.json', 'public/i18n/vi.json',
    'docs/research/03-operators.json', 'docs/research/07-assets.json']) write(rel, {});
  write('data/assets.json', { version: 1, hash: 'old', chars: {}, skills: {}, stats: { files: 0, bytes: 0 } });
  write('data/custom-operators.json', { version: 1, operators: [], chess: {}, tokens: {}, bonds: {}, garrisons: {}, entries: {} });
  write('data/custom-i18n.json', { version: 1, operators: [], en: {}, vi: {} });
  write('docs/research/03-operators.json', { chess: [] });
  write('docs/research/07-assets.json', { operators: {} });

  const built = {
    charId: 'char_test_x', tier: 1,
    ids: { baseId: 'chess_test_a', goldenId: 'chess_test_b' },
    records: {
      chess_test_a: {
        chessId: 'chess_test_a', baseId: 'chess_test_a', goldenId: 'chess_test_b', charId: 'char_test_x',
        name: '温蒂', tier: 1, isGolden: false, visible: true, bonds: ['yanShip'],
        garrisonIds: ['garrison_01_a', 'garrison_x_bf_char_test_x_01'],
        trait: { desc: '攻击空中单位', descRaw: '攻击<@ba.vup>空中单位</>' }, skill: { name: '水炮模式' },
      },
      chess_test_b: {
        chessId: 'chess_test_b', baseId: 'chess_test_a', goldenId: 'chess_test_b', charId: 'char_test_x',
        name: '温蒂', tier: 1, isGolden: true, visible: false, bonds: ['yanShip'],
        garrisonIds: ['garrison_01_a', 'garrison_x_bf_char_test_x_01'],
      },
    },
    tokens: { token_test: { tokenId: 'token_test', name: '仿生海龙改型', owners: ['chess_test_a', 'chess_test_b'] } },
    authoredGarrisons: {
      garrison_x_bf_char_test_x_01: {
        garrisonId: 'garrison_x_bf_char_test_x_01', desc: '<战斗中>攻击力+20%', descRaw: '<战斗中>攻击力+20%',
        eventType: 'IN_BATTLE', effectType: 'GAIN_BUFF', effectKey: 'GAIN_BUFF', battleRuneKey: 'char_attribute_mul',
        bb: { atk: 1.2 }, bbStr: {}, owners: [], forgeCharId: 'char_test_x', forgeText: 'Khi vào trận, ATK +20%',
      },
    },
    bondIds: ['yanShip'], garrisonIds: ['garrison_01_a', 'garrison_x_bf_char_test_x_01'], selectedSkillIndex: 0, moduleId: null,
    wiki: { title: 'Weedy', originalTitle: 'Weedy' },
  };
  const en = {
    温蒂: 'Weedy', '攻击<@ba.vup>空中单位</>': 'Attacks <@ba.vup>air units</>',
    攻击空中单位: 'Attacks air units', 水炮模式: 'Water Cannon Mode', 仿生海龙改型: 'Sea Dragon Clone',
    '<战斗中>攻击力+20%': 'In battle, ATK +20%',
  };
  const vi = { ...en, 水炮模式: 'Chế độ Water Cannon', '<战斗中>攻击力+20%': 'Khi vào trận, ATK +20%' };
  await applyPrepared(built, { patch: { chars: { char_test_x: {} } }, newFiles: [], report: {}, researchRecord: { name: 'Weedy' } }, {
    root, log: () => {},
    translations: { en, vi, stats: {}, dataOverlay: { en: buildForgeDataOverlay(built, en, 'en'), vi: buildForgeDataOverlay(built, vi, 'vi') } },
  });

  const stored = read(path.join(root, 'data/custom-i18n.json'));
  assert.deepEqual(stored.operators, ['char_test_x']);
  assert.equal(stored.dataOverlays.char_test_x.vi.files.chess.chess_test_a.name, 'Weedy');
  const overlay = read(path.join(root, 'data/i18n/forge.vi.json'));
  assert.equal(overlay.lang, 'vi');
  assert.deepEqual(overlay.names, { 温蒂: 'Weedy', 仿生海龙改型: 'Sea Dragon Clone' });
  const chess = read(path.join(root, 'data/chess.json'));
  assert.equal(chess.chess_test_a.name, '温蒂', 'the source game data stays Chinese');
  assert.equal(applyFileOverlay(chess, overlay.files.chess).value.chess_test_a.name, 'Weedy');
  assert.equal(applyFileOverlay(chess, overlay.files.chess).value.chess_test_a.skill.name, 'Chế độ Water Cannon');
  assert.equal(applyFileOverlay(read(path.join(root, 'data/tokens.json')), overlay.files.tokens).value.token_test.name, 'Sea Dragon Clone');
  const garrisons = read(path.join(root, 'data/garrisons.json'));
  assert.equal(garrisons.garrison_x_bf_char_test_x_01.desc, '<战斗中>攻击力+20%', 'the Chinese source record is unchanged');
  assert.equal(applyFileOverlay(garrisons, overlay.files.garrisons).value.garrison_x_bf_char_test_x_01.desc,
    'Khi vào trận, ATK +20%', 'the authored Vietnamese line is the visible text');
  assert.equal(read(path.join(root, 'data/custom-operators.json')).garrisonRecords.garrison_x_bf_char_test_x_01.forgeText,
    'Khi vào trận, ATK +20%', 'authored records survive a rebuild through the custom overlay');
  assert.equal(read(path.join(root, 'public/i18n/vi.json')).水炮模式, 'Chế độ Water Cannon');

  const deleted = await deleteOperator('char_test_x', { root, log: () => {} });
  assert.equal(deleted.charId, 'char_test_x');
  const after = read(path.join(root, 'data/i18n/forge.vi.json'));
  assert.deepEqual(after.files, {});
  assert.deepEqual(after.names, {});
  assert.equal(read(path.join(root, 'data/garrisons.json')).garrison_x_bf_char_test_x_01, undefined, 'delete removes the authored record');
  assert.equal(read(path.join(root, 'data/custom-i18n.json')).dataOverlays.char_test_x, undefined);
  assert.equal(read(path.join(root, 'public/i18n/vi.json')).水炮模式, 'Chế độ Water Cannon', 'delete keeps shared flat keys');
});

test('the forge page exposes the added-operator list and a delete action', () => {
  const dir = new URL('../public/tools/', import.meta.url);
  const page = readFileSync(new URL('add-operator.html', dir), 'utf8');
  const js = readFileSync(new URL('add-operator.js', dir), 'utf8');
  assert.match(page, /<h2 id="added-h" data-i18n="3 · 已添加干员">/);
  assert.match(page, /id="added" class="added" data-testid="forge-added"/);
  assert.match(js, /api\('\/delete', \{ charId: e\.charId \}\)/);
  assert.match(js, /function renderEntries\(\)/);
  assert.match(js, /del\.dataset\.testid = 'forge-delete'/);
  assert.match(js, /edit\.dataset\.testid = 'forge-edit'/, 'the same list also offers an edit action');
  assert.match(js, /edit\.onclick = \(\) => beginEdit\(e\)/);
  assert.match(page, /id="cancel-edit" data-i18n="取消"/);
});
