// test/bond-forge-edit.test.js — Bond Forge catalogue: list, read back and edit an existing custom bond in place.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

import { compileEffect } from '../public/tools/bond-effect-compiler.js';
import { applyBond, updateBond, getBondForEdit, listBonds, validateSpec } from '../tools/bond-forge.mjs';
import { rewriteManifest } from '../server/http/assetViews.js';

const json = async (p) => JSON.parse(await readFile(p, 'utf8'));
// The writer only checks the container magic; these are enough to prove which bytes landed on disk.
const PNG_MAGIC = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const pngIcon = (tag) => `data:image/png;base64,${Buffer.concat([PNG_MAGIC, Buffer.from(tag)]).toString('base64')}`;
const webpIcon = (tag) => `data:image/webp;base64,${Buffer.concat([Buffer.from('RIFF'), Buffer.from('0000WEBPVP8 '), Buffer.from(tag)]).toString('base64')}`;
const iconsOnDisk = async (root, id) => (await readdir(path.join(root, 'public', 'assets', 'bond')))
  .filter((name) => name.startsWith(`${id}.`)).sort();
const specFor = (slug, name, thresholds, text) => ({
  slug, thresholds, countMode: 'BOARD', isCore: false,
  members: ['char_102_texas'],
  i18n: {
    vi: { name, desc: 'Tăng ATK' }, en: { name: `${name} EN`, desc: 'ATK up' },
  },
  effect: compileEffect(text).bond,
});

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'bond-forge-edit-'));
  await mkdir(path.join(root, 'data'));
  await writeFile(path.join(root, 'data', 'bonds.json'), '{}');
  await writeFile(path.join(root, 'data', 'custom-bonds.json'), '{"version":1,"bonds":{},"entries":{}}');
  await writeFile(path.join(root, 'data', 'assets.json'), '{"version":1,"stats":{"bonds":0},"bonds":{}}');
  await writeFile(path.join(root, 'data', 'tokens.json'), '{}');
  return root;
}

test('listBonds exposes every forge bond and getBondForEdit restores its authoring fields', async () => {
  const root = await fixture();
  const spec = specFor('edit-list', 'Liên minh A', [3, 6], 'Tăng 25% ATK. Mỗi lớp tăng 1% ATK.');
  const { id } = await applyBond(spec, null, { root });

  const list = await listBonds({ root });
  assert.ok(list.custom.includes(id));
  const row = list.customList.find((b) => b.id === id);
  assert.equal(row.slug, 'edit-list');
  assert.deepEqual(row.thresholds, [3, 6]);
  assert.equal(row.i18n.en.name, 'Liên minh A EN');

  const entry = await getBondForEdit(id, { root });
  assert.equal(entry.record.bondId, id);
  assert.equal(entry.i18n.vi.name, 'Liên minh A');
  assert.equal(entry.i18n.en.desc, 'ATK up');
  await assert.rejects(() => getBondForEdit('bond_x_bf_not_made_one', { root }), /not made by the Bond Forge/);
});

test('getBondForEdit returns the authored level text the Edit form needs to refill the effect boxes', async () => {
  const root = await fixture();
  const spec = specFor('restore-text', 'Liên minh nhớ hiệu ứng', [3, 6], 'Tăng 25% ATK.');
  spec.levelClass = 2;
  spec.levelTexts = [
    { threshold: 3, combat: 'Tăng 25% ATK.', nonCombat: '' },
    { threshold: 6, combat: '', nonCombat: 'Mỗi 10 lớp nhận 2 tiền.' },
  ];
  const { id } = await applyBond(spec, null, { root });
  assert.deepEqual((await getBondForEdit(id, { root })).record.levelTexts, spec.levelTexts);
});

test('updateBond replaces the authored effect without changing the id, identifier or memberships', async () => {
  const root = await fixture();
  const first = specFor('stable-id', 'Tên cũ', [3, 6], 'Tăng 25% ATK. Mỗi lớp tăng 1% ATK.');
  const { id } = await applyBond(first, null, { root });
  const before = (await json(path.join(root, 'data', 'custom-bonds.json'))).bonds[id];

  const next = specFor('stable-id', 'Tên mới', [2, 4, 8], 'Tăng 40% DEF. Mỗi lớp tăng 2% DEF.');
  next.levelClass = 3;
  next.levelTexts = [
    { threshold: 2, combat: 'Tăng 40% DEF. Mỗi lớp tăng 2% DEF.', nonCombat: '' },
    { threshold: 4, combat: '', nonCombat: '' },
    { threshold: 8, combat: '', nonCombat: '' },
  ];
  assert.equal(validateSpec(next).id, id);
  const result = await updateBond(id, next, null, { root });

  assert.equal(result.id, id);
  assert.equal(result.updated, true);
  const custom = await json(path.join(root, 'data', 'custom-bonds.json'));
  const after = custom.bonds[id];
  assert.equal(after.name, 'Tên mới');
  assert.deepEqual(after.thresholds, [2, 4, 8]);
  assert.equal(after.identifier, before.identifier, 'the record keeps its draw-order id');
  assert.deepEqual(after.members, ['char_102_texas'], 'members appended by other tools survive');
  assert.equal((await json(path.join(root, 'data', 'bonds.json')))[id].name, 'Tên mới');
  const overlay = await json(path.join(root, 'data', 'i18n', 'forge.en.json'));
  assert.equal(overlay.files.bonds[id].name, 'Tên mới EN');
  assert.equal(overlay.names['Tên cũ'], undefined, 'the old source string is not left behind');
});

test('updateBond keeps memberships appended by the Operator Forge in the live bond', async () => {
  const root = await fixture();
  const spec = specFor('forge-members', 'Thành viên', [3, 6], 'Tăng 25% ATK.');
  const { id } = await applyBond(spec, null, { root });

  // The Operator Forge appends to the live bond and its own overlay, never to the authored Bond Forge catalogue.
  const bondsPath = path.join(root, 'data', 'bonds.json');
  const live = await json(bondsPath);
  live[id].members = [...(live[id].members || []), 'chess_char_3_27', 'chess_char_2_24'];
  live[id].visibleMembers = ['chess_char_3_27'];
  await writeFile(bondsPath, JSON.stringify(live));
  await writeFile(path.join(root, 'data', 'custom-operators.json'), JSON.stringify({
    version: 1,
    bonds: { [id]: { members: ['chess_char_3_27', 'chess_char_2_24'], visibleMembers: ['chess_char_3_27'] } },
  }));

  const next = specFor('forge-members', 'Thành viên mới', [3, 6], 'Tăng 30% ATK.');
  await updateBond(id, next, null, { root });

  const custom = await json(path.join(root, 'data', 'custom-bonds.json'));
  const after = (await json(bondsPath))[id];
  assert.deepEqual(custom.bonds[id].members, ['char_102_texas'], 'the authored catalogue stays free of generated ids');
  assert.deepEqual(custom.bonds[id].visibleMembers, []);
  assert.deepEqual(after.members, ['char_102_texas', 'chess_char_3_27', 'chess_char_2_24']);
  assert.deepEqual(after.visibleMembers, ['chess_char_3_27']);
});

test('editing an icon gives it a new URL, writes the new bytes and removes the old file', async () => {
  const root = await fixture();
  const { id } = await applyBond(specFor('icon-edit', 'Biểu tượng cũ', [3, 6], 'Tăng 25% ATK.'),
    { data: pngIcon('first') }, { root });
  const manifest = () => json(path.join(root, 'data', 'assets.json'));
  const firstUrl = (await manifest()).bonds[id];
  assert.match(firstUrl, new RegExp(`^/assets/bond/${id}\\.`));
  assert.deepEqual(await iconsOnDisk(root, id), [firstUrl.slice('/assets/bond/'.length)]);
  assert.equal((await readFile(path.join(root, 'public', 'assets', firstUrl.slice('/assets/'.length)))).includes('first'), true);

  const next = specFor('icon-edit', 'Biểu tượng mới', [3, 6], 'Tăng 25% ATK.');
  const result = await updateBond(id, next, { data: pngIcon('second') }, { root });
  const secondUrl = (await manifest()).bonds[id];
  assert.equal(result.icons[id], secondUrl, 'the API reports the new manifest URL');
  assert.notEqual(secondUrl, firstUrl, 'same format, different bytes: still a cache-busting URL');
  assert.match(secondUrl, /\.png$/);
  assert.deepEqual(await iconsOnDisk(root, id), [secondUrl.slice('/assets/bond/'.length)], 'the old file is gone');
  const bytes = await readFile(path.join(root, 'public', 'assets', secondUrl.slice('/assets/'.length)));
  assert.equal(bytes.includes('second'), true);
  assert.equal(bytes.includes('first'), false);
  assert.equal((await getBondForEdit(id, { root })).icon, secondUrl, 'the Edit form can restore the current icon');
  const row = (await listBonds({ root })).customList.find((b) => b.id === id);
  assert.equal(row.icon, secondUrl);
});

test('the served manifest shows the new icon even while the hash index still knows the old file', async () => {
  const root = await fixture();
  const { id } = await applyBond(specFor('icon-view', 'Old view', [3, 6], 'Tăng 25% ATK.'),
    { data: pngIcon('old-view') }, { root });
  const manifest = async () => json(path.join(root, 'data', 'assets.json'));
  // The manifest view asks the index about `assets/bond/…`, i.e. the URL without its leading slash.
  const relOf = (url) => url.replace(/^\//, '');
  const hashed = (url, h) => url.replace(/^\/assets\//, `/assets/~${h}/`);
  const oldUrl = (await manifest()).bonds[id];
  const oldRel = relOf(oldUrl);

  await updateBond(id, specFor('icon-view', 'New view', [3, 6], 'Tăng 25% ATK.'),
    { data: pngIcon('new-view') }, { root });
  const newUrl = (await manifest()).bonds[id];
  const newRel = relOf(newUrl);
  const viewIndex = { hashOf: (rel) => (rel === oldRel ? '0123456789abcdef' : null), modelHash: () => null };
  const served = rewriteManifest(await manifest(), 'assets.json', viewIndex);
  assert.equal(served.doc.bonds[id], newUrl, 'the stale index cannot put the deleted icon back');
  assert.notEqual(served.doc.bonds[id], hashed(oldUrl, '0123456789abcdef'));

  const fresh = rewriteManifest(await manifest(), 'assets.json', {
    hashOf: (rel) => (rel === newRel ? 'fedcba9876543210' : null), modelHash: () => null,
  });
  assert.equal(fresh.doc.bonds[id], hashed(newUrl, 'fedcba9876543210'));
});

test('an edit without a new upload keeps the current icon; a format change drops the old file', async () => {
  const root = await fixture();
  const { id } = await applyBond(specFor('icon-format', 'Giữ icon', [3, 6], 'Tăng 25% ATK.'),
    { data: pngIcon('only') }, { root });
  const manifest = () => json(path.join(root, 'data', 'assets.json'));
  const firstUrl = (await manifest()).bonds[id];

  await updateBond(id, specFor('icon-format', 'Giữ icon', [3, 6], 'Tăng 25% ATK.'), null, { root });
  assert.equal((await manifest()).bonds[id], firstUrl, 'a blank icon field means no icon change');
  assert.deepEqual(await iconsOnDisk(root, id), [firstUrl.slice('/assets/bond/'.length)]);

  await updateBond(id, specFor('icon-format', 'Giữ icon', [3, 6], 'Tăng 25% ATK.'),
    { data: webpIcon('webp') }, { root });
  const webpUrl = (await manifest()).bonds[id];
  assert.match(webpUrl, /\.webp$/);
  assert.notEqual(webpUrl, firstUrl);
  assert.deepEqual(await iconsOnDisk(root, id), [webpUrl.slice('/assets/bond/'.length)]);
});

test('an edit cannot rewrite the slug into a different bond id', async () => {
  const root = await fixture();
  const { id } = await applyBond(specFor('locked-slug', 'Khoá', [3, 6], 'Tăng 10% ATK.'), null, { root });
  const other = specFor('other-slug', 'Đổi', [3, 6], 'Tăng 10% ATK.');
  await assert.rejects(() => updateBond(id, other, null, { root }), /id is stable/);
  const custom = await json(path.join(root, 'data', 'custom-bonds.json'));
  assert.equal(custom.bonds[id].name, 'Khoá');
});

test('the Bond Forge page and server expose the editable catalogue', () => {
  const page = readFileSync(path.join(ROOT, 'public/tools/add-bond.html'), 'utf8');
  const js = readFileSync(path.join(ROOT, 'public/tools/add-bond.js'), 'utf8');
  const server = readFileSync(path.join(ROOT, 'server/bond-forge.js'), 'utf8');
  assert.match(page, /id="bond-list" data-testid="bond-list"/);
  assert.match(page, /id="bond-list-toggle"[^>]*data-testid="bond-list-toggle"[^>]*aria-expanded="true"/);
  assert.match(page, /id="cancel-edit"/);
  assert.match(js, /api\(`\/entry\?id=\$\{encodeURIComponent\(id\)\}`\)/);
  assert.match(js, /const currentIcon = typeof entry\.icon === 'string'/);
  assert.match(js, /\$\('icon-preview'\)\.src = `\$\{currentIcon\}/, 'Edit shows the stored icon instead of a blank slot');
  assert.match(js, /api\(editingId \? '\/edit' : '\/apply'/);
  assert.match(server, /route === 'entry'/);
  assert.match(server, /route === 'preview' \|\| route === 'apply' \|\| route === 'edit'/);
  assert.match(js, /let bondListCollapsed = false;/);
  assert.match(js, /function renderBondListToggle\(\)/);
  assert.match(js, /button\.textContent = t\(bondListCollapsed \? '展开列表' : '收起列表'\);/);
  assert.match(js, /if \(box\) box\.hidden = bondListCollapsed;/);
  assert.match(js, /\$\('bond-list-toggle'\)\.addEventListener\('click', \(\) => \{ bondListCollapsed = !bondListCollapsed; renderBondListToggle\(\); \}\);/);
  assert.match(js, /if \(compiled\) renderCompiled\(\);\s+renderBondListToggle\(\);/,
    'a language redraw keeps the collapse state and relabels the button');
});

test('Edit restores stored level text instead of capturing the old form over it', () => {
  const js = readFileSync(path.join(ROOT, 'public/tools/add-bond.js'), 'utf8');
  assert.match(js, /function syncLevelFields\(count = levelCount\(\), \{ capture = true \} = \{\}\)/);
  assert.match(js, /if \(capture\) \{\s*for \(const el of container\.querySelectorAll\('textarea'\)\)/);
  assert.match(js, /function syncActivation\(\{ capture = true \} = \{\}\)/);
  assert.match(js, /syncLevelFields\(levelCount\(\), \{ capture \}\);/);
  assert.match(js, /const texts = Array\.isArray\(record\.levelTexts\) \? record\.levelTexts : tiers\.map\(/,
    'older records without levelTexts still restore their sentences from the compiled effects');
  assert.match(js, /combat: \(tier\?\.effects \|\| \[\]\)\.map\(\(e\) => e\?\.source \|\| ''\)/);
  assert.match(js, /syncActivation\(\{ capture: false \}\);[\s\S]*?syncLevelFields\(levelCount\(\), \{ capture: false \}\);/,
    'loading an entry must redraw from levelDrafts, not from the previous form');
  assert.match(js, /levelDrafts\.clear\(\);[\s\S]*?syncActivation\(\{ capture: false \}\);/,
    'Cancel/Reset must not resurrect the effect text of the bond just left');
});
