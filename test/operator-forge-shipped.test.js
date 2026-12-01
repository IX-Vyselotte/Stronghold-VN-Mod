// test/operator-forge-shipped.test.js — shipped operators keep their chess ids when the Forge saves a full
// replacement record. The first original is stored separately for revert; no second custom entry is created.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { FORGE_LANGS } from '../tools/operator-forge-i18n.mjs';
import { applyShippedEdit, prepareShippedEdit, revertShippedEdit, shippedPreviewDto } from '../tools/operator-forge.mjs';
import { mergeCustomOperators } from '../tools/build-data.mjs';
import { createOperatorForgeRoutes } from '../server/operator-forge.js';

const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const CHESS_ID = 'chess_char_1_01_a';
const GOLD_ID = 'chess_char_1_01_b';

function fixture() {
  const root = mkdtempSync(path.join(tmpdir(), 'sp-forge-shipped-'));
  const write = (rel, value) => {
    const p = path.join(root, rel);
    mkdirSync(path.dirname(p), { recursive: true });
    writeFileSync(p, JSON.stringify(value));
  };
  const base = {
    chessId: CHESS_ID, baseId: CHESS_ID, goldenId: GOLD_ID, isGolden: false, upgradeChessId: GOLD_ID,
    charId: 'char_test', name: '测试', tier: 1, price: 2, sellPrice: 1, shopSortId: 1, visible: true,
    bonds: ['yanShip'], garrisonIds: ['garrison_01_a'],
    status: { phase: 1, level: 55, skillLevel: 4, equipLevel: 0 },
  };
  const golden = {
    ...base, chessId: GOLD_ID, isGolden: true, upgradeChessId: null,
    garrisonIds: ['garrison_01_b'], status: { phase: 2, level: 50, skillLevel: 7, equipLevel: 1 },
  };
  write('data/chess.json', {
    [CHESS_ID]: base, [GOLD_ID]: golden,
    chess_char_3_02_a: { chessId: 'chess_char_3_02_a', tier: 3, shopSortId: 1, bonds: ['investShip'], garrisonIds: [] },
  });
  write('data/bonds.json', {
    yanShip: { bondId: 'yanShip', name: '炎', bondType: 'SEASON', members: [CHESS_ID], visibleMembers: [CHESS_ID] },
    investShip: { bondId: 'investShip', name: '投资人', bondType: 'REGULAR', members: ['chess_char_3_02_a'], visibleMembers: ['chess_char_3_02_a'] },
  });
  write('data/garrisons.json', {
    garrison_01_a: { garrisonId: 'garrison_01_a', desc: '旧驻守', owners: [CHESS_ID] },
    garrison_01_b: { garrisonId: 'garrison_01_b', desc: '旧驻守', owners: [GOLD_ID] },
    garrison_02_a: { garrisonId: 'garrison_02_a', desc: '新驻守', owners: ['chess_char_3_02_a'] },
    garrison_02_b: { garrisonId: 'garrison_02_b', desc: '新驻守', owners: ['chess_char_3_02_b'] },
  });
  write('data/custom-operators.json', {
    version: 1, operators: [], chess: {}, tokens: {}, garrisons: {}, garrisonRecords: {}, entries: {},
    bonds: { bond_x_bf_test_one: { bondId: 'bond_x_bf_test_one', name: '测试盟约', members: [], visibleMembers: [] } },
  });
  write('data/config.json', {
    economy: {
      chessPrice: { 3: { normal: 3, golden: 3 } }, chessSell: { 3: { normal: 1, golden: 1 } },
      chessStatus: {
        3: {
          normal: { phase: 2, level: 1, skillLevel: 4, equipLevel: 0 },
          golden: { phase: 2, level: 60, skillLevel: 7, equipLevel: 1 },
        },
      },
    },
  });
  write('data/custom-i18n.json', {
    version: 1, operators: [],
    ...Object.fromEntries(FORGE_LANGS.map((lang) => [lang, {}])), dataOverlays: {},
  });
  for (const lang of FORGE_LANGS) write(`data/i18n/forge.${lang}.json`, { version: 1, lang, names: {}, files: {} });
  write('docs/research/03-operators.json', {
    chess: [
      { chessId: CHESS_ID, tier: 1, shopLevelSortId: 1, purchasePrice: 2, chessSoldPrice: 1 },
      { chessId: GOLD_ID, tier: 1, shopLevelSortId: 1, purchasePrice: 2, chessSoldPrice: 1 },
    ],
  });
  return root;
}

const TEXT = [
  'Khi đạt được, Yan层数 +5, không cần kích hoạt',
  'Khi vào trận, ATK +20%',
  'Khi vào trận, mỗi 3 tầng Yan, ATK +1%',
].join('\n');

const options = () => ({
  chessId: CHESS_ID, tier: 3,
  bonds: ['investShip', 'bond_x_bf_test_one'],
  garrisonSpec: { picked: ['garrison_02_a'], text: TEXT, alliance: 'yanShip', label: 'Yan' },
});

test('a shipped replacement plans tier/bond changes and compiles the shared Thuộc tính spec', async () => {
  const root = fixture();
  const plan = await prepareShippedEdit(options(), { root });
  assert.equal(plan.shipped, true, 'a shipped plan stored behind a preview token must be recognizable by /edit');
  assert.equal(plan.replaced, false);
  assert.equal(plan.originalSaved, false);
  assert.equal(plan.baseId, CHESS_ID);
  assert.equal(plan.goldenId, GOLD_ID);
  assert.equal(plan.after.normal.tier, 3);
  assert.equal(plan.after.normal.price, 3);
  assert.equal(plan.after.normal.shopSortId, 2, 'a conflicting sort id is replaced by a free one');
  assert.deepEqual(plan.after.normal.status, { phase: 2, level: 1, skillLevel: 4, equipLevel: 0 });
  assert.deepEqual(plan.bondDiff.added.sort(), ['bond_x_bf_test_one', 'investShip']);
  assert.deepEqual(plan.bondDiff.removed, ['yanShip']);
  assert.equal(plan.authored.ids.length, 3);
  assert.deepEqual(plan.garrisonSpec.picked, ['garrison_02_a']);
  const dto = shippedPreviewDto(plan);
  assert.equal(dto.shipped, true);
  assert.equal(dto.ids.baseId, CHESS_ID);
  assert.equal(dto.garrisonEffects.dsl.length, 3);
});

test('apply saves a full replacement plus a separate original and never creates a custom chess entry', async () => {
  const root = fixture();
  const plan = await prepareShippedEdit(options(), { root });
  const dictionaries = {};
  for (const lang of FORGE_LANGS) {
    dictionaries[lang] = {};
    for (const r of Object.values(plan.authored.records)) {
      dictionaries[lang][r.desc] = lang === 'vi' ? r.forgeText : `${lang}: ${r.forgeText}`;
    }
  }
  plan.garrisonI18n = dictionaries;
  const result = await applyShippedEdit(plan, { root, log: () => {} });
  assert.equal(result.idsPreserved, true);
  assert.equal(existsSync(path.join(result.backup, 'chess.json')), true);
  assert.equal(existsSync(path.join(result.backup, 'bonds.json')), true);
  assert.equal(readdirSync(path.join(root, '.cache/operator-forge/backups')).length, 1);

  const chess = read(path.join(root, 'data/chess.json'));
  assert.deepEqual(Object.keys(chess).sort(), [CHESS_ID, GOLD_ID, 'chess_char_3_02_a']);
  for (const id of [CHESS_ID, GOLD_ID]) {
    assert.equal(chess[id].tier, 3);
    assert.equal(chess[id].price, 3);
    assert.equal(chess[id].shopSortId, 2);
    assert.deepEqual(chess[id].bonds, ['investShip', 'bond_x_bf_test_one']);
    assert.equal(chess[id].charId, 'char_test', 'the original identity survives');
  }
  assert.equal(chess[CHESS_ID].status.level, 1);
  assert.equal(chess[GOLD_ID].status.level, 60);
  const custom = read(path.join(root, 'data/custom-operators.json'));
  assert.deepEqual(custom.chess, {}, 'no forge entry for a shipped operator');
  assert.deepEqual(custom.entries, {});
  assert.equal(result.replacement, true);
  assert.ok(result.originalSavedAt.includes('shippedOriginals'));
  const update = custom.shippedReplacements[CHESS_ID];
  const original = custom.shippedOriginals[CHESS_ID];
  assert.ok(update, 'the replacement is persisted as its own record');
  assert.equal(update.replacement.chess[CHESS_ID].tier, 3);
  assert.deepEqual(update.replacement.chess[CHESS_ID], chess[CHESS_ID], 'the saved record is the full chess record');
  assert.deepEqual(update.replacement.chess[GOLD_ID], chess[GOLD_ID]);
  assert.ok(Object.keys(update.replacement.chess[CHESS_ID]).length >= Object.keys(original.chess[CHESS_ID]).length);
  assert.equal(original.chess[CHESS_ID].tier, 1, 'the original stays in a different collection');
  assert.deepEqual(original.bonds, ['yanShip']);
  assert.deepEqual(original.garrisonIds, ['garrison_01_a', 'garrison_01_b']);

  const bonds = read(path.join(root, 'data/bonds.json'));
  assert.deepEqual(bonds.yanShip.members, []);
  assert.deepEqual(bonds.investShip.members, ['chess_char_3_02_a', CHESS_ID]);
  assert.deepEqual(bonds.investShip.visibleMembers, ['chess_char_3_02_a', CHESS_ID]);
  assert.deepEqual(custom.bonds.bond_x_bf_test_one.members.sort(), [CHESS_ID, GOLD_ID].sort());
  assert.deepEqual(custom.bonds.bond_x_bf_test_one.visibleMembers, [CHESS_ID]);

  const garrisons = read(path.join(root, 'data/garrisons.json'));
  assert.deepEqual(garrisons.garrison_01_a.owners, []);
  assert.deepEqual(garrisons.garrison_01_b.owners, []);
  assert.ok(garrisons.garrison_02_a.owners.includes(CHESS_ID));
  assert.ok(garrisons.garrison_02_b.owners.includes(GOLD_ID), 'picked garrisons keep the normal/elite split');
  assert.deepEqual(chess[GOLD_ID].garrisonIds, ['garrison_02_b', 'garrison_x_bf_char_test_01', 'garrison_x_bf_char_test_02', 'garrison_x_bf_char_test_03']);
  for (const [i, id] of ['garrison_x_bf_char_test_01', 'garrison_x_bf_char_test_02', 'garrison_x_bf_char_test_03'].entries()) {
    assert.ok(garrisons[id], `missing ${id}: ${Object.keys(garrisons).join(',')}`);
    assert.deepEqual(garrisons[id].owners, [CHESS_ID, GOLD_ID]);
    assert.equal(garrisons[id].forgeText, TEXT.split('\n')[i]);
    assert.equal(custom.garrisonRecords[id].forgeCharId, 'char_test');
  }
  const canonical = plan.authored.records.garrison_x_bf_char_test_02.desc;
  const customI18n = read(path.join(root, 'data/custom-i18n.json'));
  for (const lang of FORGE_LANGS) {
    const expected = lang === 'vi' ? 'Khi vào trận, ATK +20%' : `${lang}: Khi vào trận, ATK +20%`;
    const overlay = read(path.join(root, `data/i18n/forge.${lang}.json`));
    assert.equal(overlay.files.garrisons.garrison_x_bf_char_test_02.desc, expected, lang);
    assert.equal(overlay.files.garrisons.garrison_x_bf_char_test_02.descRaw, expected, lang);
    assert.equal(customI18n[lang][canonical], expected, lang);
  }
  const research = read(path.join(root, 'docs/research/03-operators.json'));
  assert.deepEqual(research.chess.map((c) => c.tier), [3, 3]);
});

test('a second edit updates only the replacement snapshot; the saved original is untouched', async () => {
  const root = fixture();
  await applyShippedEdit(await prepareShippedEdit(options(), { root }), { root, log: () => {} });
  const before = read(path.join(root, 'data/custom-operators.json')).shippedOriginals[CHESS_ID];
  const second = {
    ...options(), tier: 3, bonds: ['yanShip'],
    garrisonSpec: { picked: ['garrison_01_a'], text: '', alliance: null, label: '' },
  };
  await applyShippedEdit(await prepareShippedEdit(second, { root }), { root, log: () => {} });
  const custom = read(path.join(root, 'data/custom-operators.json'));
  assert.deepEqual(custom.shippedOriginals[CHESS_ID], before, 'the first original is never overwritten');
  assert.deepEqual(custom.shippedReplacements[CHESS_ID].replacement.chess[CHESS_ID].bonds, ['yanShip']);
  assert.deepEqual(custom.shippedReplacements[CHESS_ID].replacement.garrisonRecords, {});
});

test('revert deletes the replacement, restores the original and removes introduced authored effects', async () => {
  const root = fixture();
  await applyShippedEdit(await prepareShippedEdit(options(), { root }), { root, log: () => {} });
  const result = await revertShippedEdit(CHESS_ID, { root, log: () => {} });
  assert.equal(result.reverted, true);
  assert.equal(existsSync(path.join(result.backup, 'chess.json')), true);

  const chess = read(path.join(root, 'data/chess.json'));
  assert.equal(chess[CHESS_ID].tier, 1);
  assert.deepEqual(chess[CHESS_ID].bonds, ['yanShip']);
  assert.deepEqual(chess[CHESS_ID].garrisonIds, ['garrison_01_a']);
  assert.deepEqual(chess[GOLD_ID].garrisonIds, ['garrison_01_b']);
  const bonds = read(path.join(root, 'data/bonds.json'));
  assert.deepEqual(bonds.yanShip.members, [CHESS_ID]);
  assert.deepEqual(bonds.investShip.members, ['chess_char_3_02_a']);
  const custom = read(path.join(root, 'data/custom-operators.json'));
  assert.deepEqual(custom.bonds.bond_x_bf_test_one.members, []);
  assert.deepEqual(custom.shippedReplacements, {});
  assert.deepEqual(custom.shippedOriginals, {});
  const garrisons = read(path.join(root, 'data/garrisons.json'));
  assert.deepEqual(garrisons.garrison_01_a.owners, [CHESS_ID]);
  assert.deepEqual(garrisons.garrison_01_b.owners, [GOLD_ID]);
  for (const id of ['garrison_x_bf_char_test_01', 'garrison_x_bf_char_test_02', 'garrison_x_bf_char_test_03']) {
    assert.equal(garrisons[id], undefined);
    assert.equal(custom.garrisonRecords[id], undefined);
  }
  assert.deepEqual(read(path.join(root, 'data/i18n/forge.vi.json')).files.garrisons || {}, {});
  const research = read(path.join(root, 'docs/research/03-operators.json'));
  assert.deepEqual(research.chess.map((c) => c.tier), [1, 1]);
  assert.equal((await prepareShippedEdit(options(), { root })).replaced, false);
});

test('build-data re-applies a saved shipped replacement after the official tables are rebuilt', () => {
  const root = fixture();
  // Use a rebuilt-but-unmodified snapshot: the official source would produce tier 1 / yanShip again.
  const applyRoot = root;
  const originalChess = read(path.join(applyRoot, 'data/chess.json'));
  return (async () => {
    await applyShippedEdit(await prepareShippedEdit(options(), { root: applyRoot }), { root: applyRoot, log: () => {} });
    const custom = read(path.join(applyRoot, 'data/custom-operators.json'));
    const fresh = {
      chess: Object.fromEntries(Object.entries(originalChess).map(([id, rec]) => [id, { ...rec }])),
      tokens: {},
      bonds: {
        yanShip: { members: [CHESS_ID], visibleMembers: [CHESS_ID] },
        investShip: { members: ['chess_char_3_02_a'], visibleMembers: ['chess_char_3_02_a'] },
        bond_x_bf_test_one: { members: [], visibleMembers: [] },
      },
      garrisons: {
        garrison_01_a: { owners: [CHESS_ID] }, garrison_01_b: { owners: [GOLD_ID] },
        garrison_02_a: { owners: ['chess_char_3_02_a'] }, garrison_02_b: { owners: [] },
      },
    };
    mergeCustomOperators(fresh, custom);
    assert.equal(fresh.chess[CHESS_ID].tier, 3, 'a rebuild must not restore the shipped tier');
    assert.deepEqual(fresh.chess[GOLD_ID].bonds, ['investShip', 'bond_x_bf_test_one']);
    assert.deepEqual(fresh.bonds.yanShip.members, []);
    assert.ok(fresh.bonds.investShip.members.includes(CHESS_ID));
    assert.ok(fresh.bonds.bond_x_bf_test_one.members.includes(GOLD_ID));
    assert.ok(fresh.garrisons.garrison_02_b.owners.includes(GOLD_ID), 'the elite garrison variant is restored');
    assert.ok(fresh.garrisons.garrison_x_bf_char_test_01.owners.includes(CHESS_ID));
    assert.equal(custom.shippedOriginals[CHESS_ID].tier, undefined, 'the original lives in the separate snapshot');
  })();
});

test('clearing the Thuộc tính field removes only this pair’s authored records', async () => {
  const root = fixture();
  await applyShippedEdit(await prepareShippedEdit(options(), { root }), { root, log: () => {} });
  const clearOptions = {
    chessId: CHESS_ID, tier: 1, bonds: ['yanShip'],
    garrisonSpec: { picked: ['garrison_01_a'], text: '', alliance: null, label: '' },
  };
  await applyShippedEdit(await prepareShippedEdit(clearOptions, { root }), { root, log: () => {} });
  const garrisons = read(path.join(root, 'data/garrisons.json'));
  assert.equal(garrisons.garrison_x_bf_char_test_01, undefined);
  assert.equal(garrisons.garrison_01_a.owners.includes(CHESS_ID), true);
  assert.equal(garrisons.garrison_01_b.owners.includes(GOLD_ID), true);
  const custom = read(path.join(root, 'data/custom-operators.json'));
  assert.equal(custom.garrisonRecords.garrison_x_bf_char_test_01, undefined);
  assert.deepEqual(read(path.join(root, 'data/i18n/forge.vi.json')).files.garrisons || {}, {});
});

function post(body, remote = '127.0.0.1') {
  const handler = createOperatorForgeRoutes({ trustProxy: false, log: { error() {}, info() {} } });
  const req = Readable.from([Buffer.from(JSON.stringify(body))]);
  req.method = 'POST'; req.socket = { remoteAddress: remote }; req.headers = {};
  const res = {
    status: 0, payload: null,
    writeHead(status) { this.status = status; },
    end(chunk) { this.payload = JSON.parse(chunk.toString('utf8')); },
  };
  return handler(req, res, { rawPath: '/api/operator-forge/edit', query: '' }).then(() => ({ status: res.status, body: res.payload }));
}

test('POST /edit guards a shipped edit and /preview returns a read-only plan', async () => {
  assert.equal((await post({ shipped: true, chessId: CHESS_ID, tier: 3, bonds: [] }, '8.8.8.8')).status, 403);
  assert.equal((await post({ shipped: true, tier: 3, bonds: [] })).status, 400);

  const handler = createOperatorForgeRoutes({ trustProxy: false, log: { error() {}, info() {} } });
  const stream = Readable.from([Buffer.from(JSON.stringify({ shipped: true, chessId: CHESS_ID, tier: 1, bonds: ['yanShip'] }))]);
  stream.method = 'POST'; stream.socket = { remoteAddress: '127.0.0.1' }; stream.headers = {};
  const res = { status: 0, payload: null, writeHead(s) { this.status = s; }, end(c) { this.payload = JSON.parse(c.toString('utf8')); } };
  const handled = await handler(stream, res, { rawPath: '/api/operator-forge/preview', query: '' });
  assert.equal(handled, true);
  assert.equal(res.status, 200);
  assert.equal(res.payload.shipped, true);
  assert.equal(res.payload.ids.baseId, CHESS_ID);
  assert.ok(res.payload.token, 'a preview token is returned for review');
});

test('the forge page exposes one Thuộc tính section and an id-preserving replacement catalogue', () => {
  const page = readFileSync(new URL('../public/tools/add-operator.html', import.meta.url), 'utf8');
  const js = readFileSync(new URL('../public/tools/add-operator.js', import.meta.url), 'utf8');
  const route = readFileSync(new URL('../server/operator-forge.js', import.meta.url), 'utf8');
  assert.match(page, /id="attr-translate-text"[\s\S]*?<div id="garrisons" class="chips"><\/div>/,
    'the auto-fill Attribute box precedes the self-selected shipped records');
  assert.doesNotMatch(page, /id="garrison-text"|id="garrison-label"/, 'there is no second authored-text field');
  assert.match(page, /id="shipped" class="added" data-testid="forge-shipped"/);
  assert.match(js, /const picked = pickedIds\('garrisons'\)\.filter\(\(id\) => !id\.startsWith\('garrison_x_bf_'\)\)/,
    'authored records are rebuilt from the textarea, not re-ticked as source records');
  assert.match(js, /const garrisonSpec = \{[\s\S]*?picked,[\s\S]*?text: \$\('attr-translate-text'\)\.value\.trim\(\)/);
  assert.match(js, /body\.shipped = true;/);
  assert.match(js, /body\.shipped \? \{ \.\.\.body, withI18n: true \} : body/,
    'a shipped preview asks for the authored Attribute translations');
  assert.match(js, /options\.garrisonI18n = plan\.translations/,
    'a shipped edit reuses exactly the translations shown in that preview');
  assert.match(js, /edit\.dataset\.testid = 'forge-shipped-edit'/);
  assert.match(js, /revert\.dataset\.testid = 'forge-shipped-revert'/);
  assert.match(js, /api\('\/revert', \{ chessId: e\.chessId \}\)/);
  assert.match(route, /route === 'revert' && req\.method === 'POST'/);
  assert.match(route, /revertShippedEdit\(selector, \{ log: info \}\)/);
  assert.match(route, /updated: !!shippedReplacements\[r\.chessId\]/);
  assert.match(route, /if \(body\.withI18n\) prepared\.garrisonI18n = await buildAuthoredTranslations/);
  assert.match(route, /shippedPreviewDto\(prepared\)/);
  assert.match(route, /applyShippedEdit\(plan, \{ log: info \}\)/);
});

test('a shipped preview keeps the disabled kit selects and re-ticks the planned bonds', () => {
  const js = readFileSync(new URL('../public/tools/add-operator.js', import.meta.url), 'utf8');
  assert.ok(js.includes('if (!current || current.shipped) return;'),
    'the shipped read-only plan has no skillOptions/moduleOptions to map');
  assert.ok(js.includes('const previewBonds = j.bonds || j.after?.normal?.bonds || [];'),
    'the shipped plan carries bonds in after.normal, not in the flat bonds array');
  assert.ok(js.includes("setChips($('tribes'), previewBonds);"));
  assert.ok(js.includes("setChips($('systems'), previewBonds);"));
});

test('the shipped edit form restores authored lines from their records instead of showing a blank box', () => {
  const js = readFileSync(new URL('../public/tools/add-operator.js', import.meta.url), 'utf8');
  assert.match(js, /async function authoredTextOf\(e\) \{/);
  assert.match(js, /await data\.load\('garrisons'\)/);
  assert.match(js, /lookupRaw\('garrisons', id\)\?\.forgeText/);
  assert.match(js, /const authoredText = await authoredTextOf\(e\);/);
  assert.match(js, /\$\('attr-translate-text'\)\.value = garrison\.text \|\| e\.garrisonText \|\| authoredText;/);
  // /meta exposes only the shipped row's ids; the Vietnamese sentences live on the Forge garrison records.
  assert.match(js, /filter\(\(id\) => id\.startsWith\('garrison_x_bf_'\)\)\s*\.sort/);
  assert.match(js, /setChips\(\$\('garrisons'\), picked\.filter\(\(id\) => !id\.startsWith\('garrison_x_bf_'\)\)\)/);
});

test('the Forge lists have localized collapse buttons that survive redraws', () => {
  const page = readFileSync(new URL('../public/tools/add-operator.html', import.meta.url), 'utf8');
  const js = readFileSync(new URL('../public/tools/add-operator.js', import.meta.url), 'utf8');
  assert.match(page, /id="added-toggle"[^>]*data-testid="forge-added-toggle"[^>]*aria-expanded="true"/);
  assert.match(page, /id="shipped-toggle"[^>]*data-testid="forge-shipped-toggle"[^>]*aria-expanded="true"/);
  assert.match(js, /let addedCollapsed = false, shippedCollapsed = false;/);
  assert.match(js, /button\.textContent = collapsed \? t\('展开列表'\) : t\('收起列表'\);/);
  assert.match(js, /button\.setAttribute\('aria-expanded', String\(!collapsed\)\);/);
  assert.match(js, /if \(list\) list\.hidden = collapsed;/);
  assert.match(js, /\$\('added-toggle'\)\.onclick = \(\) => \{ addedCollapsed = !addedCollapsed; renderListToggles\(\); \};/);
  assert.match(js, /\$\('shipped-toggle'\)\.onclick = \(\) => \{ shippedCollapsed = !shippedCollapsed; renderListToggles\(\); \};/);
  assert.match(js, /box\.hidden = addedCollapsed;/);
  assert.match(js, /box\.hidden = shippedCollapsed;/);
  assert.match(js, /renderListToggles\(\);/);
});
