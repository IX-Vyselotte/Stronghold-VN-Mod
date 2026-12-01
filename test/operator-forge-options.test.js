// test/operator-forge-options.test.js — the forge's option vocabulary: the old single "bond" list is presented as
// Tộc (SEASON / Yan, Victoria…) and Hệ (REGULAR / Aid, Resilient…), while garrisons are labelled Nội tại.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createOperatorForgeRoutes } from '../server/operator-forge.js';
import { forgeLabel, forgeOption } from '../public/tools/forge-labels.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');

async function meta() {
  const handler = createOperatorForgeRoutes();
  let body = null;
  const res = {
    writeHead(status) { assert.equal(status, 200); },
    end(chunk) { body = JSON.parse(chunk.toString('utf8')); },
  };
  const handled = await handler(
    { method: 'GET', socket: {}, headers: {} },
    res,
    { rawPath: '/api/operator-forge/meta', query: '' },
  );
  assert.equal(handled, true);
  return body;
}

test('/meta splits bonds into Tộc (SEASON) and Hệ (REGULAR) without losing the combined list', async () => {
  const bonds = JSON.parse(read('data/bonds.json'));
  const m = await meta();
  const season = Object.values(bonds).filter((b) => b.bondType === 'SEASON').map((b) => b.bondId).sort();
  const regular = Object.values(bonds).filter((b) => b.bondType === 'REGULAR').map((b) => b.bondId).sort();

  assert.deepEqual(m.tribes.map((b) => b.id).sort(), season);
  assert.deepEqual(m.systems.map((b) => b.id).sort(), regular);
  assert.deepEqual([...m.tribes, ...m.systems].map((b) => b.id).sort(), m.bonds.map((b) => b.id).sort());
  assert.ok(m.tribes.some((b) => b.id === 'yanShip'), 'Yan is a Tộc');
  assert.ok(m.systems.some((b) => b.id === 'investShip'), 'Investor is a Hệ');
  assert.ok(Array.isArray(m.garrisons) && m.garrisons.length > 0, 'garrisons remain available as Nội tại');
  assert.equal(m.tribes.every((b) => b.type === 'SEASON'), true);
  assert.equal(m.systems.every((b) => b.type === 'REGULAR'), true);
});

test('the forge page shows three separate option groups and sends one combined bondIds list', () => {
  const page = read('public/tools/add-operator.html');
  const js = read('public/tools/add-operator.js');
  assert.match(page, /<summary id="tribes-s" data-i18n="阵营羁绊（SEASON；可多选，留空自动推断）">/);
  assert.match(page, /<summary id="systems-s" data-i18n="效果羁绊（REGULAR；可多选，留空自动推断）">/);
  assert.match(page, /<summary id="garrisons-s" data-i18n="驻守（可多选，留空自动）">/);
  for (const id of ['tribes', 'systems', 'garrisons']) assert.match(page, new RegExp(`id="${id}"`));
  assert.doesNotMatch(page, /id="bonds"/, 'the old mixed bond chip list is gone');
  assert.match(js, /pickedIds\('tribes'\), \.\.\.pickedIds\('systems'\)/, 'both lists feed the engine bondIds');
  assert.match(js, /kv\(t\('阵营'\), bondIds\(tribeSet\)\)/);
  assert.match(js, /kv\(t\('效果'\), bondIds\(systemSet\)\)/);
  assert.match(js, /kv\(t\('驻守'\),/);
  // B keeps UI strings in t(); the copied A inline Vietnamese page must not come back.
  assert.doesNotMatch(page, /<script type="module">/, 'no inline script (CSP allows only external tool scripts)');
  assert.match(page, /<script type="module" src="\.\/add-operator\.js"><\/script>/);
});

test('prepare accepts the split tribes / systems arrays as well as the legacy bonds array', () => {
  const src = read('tools/operator-forge.mjs');
  assert.match(src, /options\.tribes === undefined && options\.systems === undefined/);
  assert.match(src, /--tribes a,b/);
  assert.match(src, /--systems a,b/);
  const route = read('server/operator-forge.js');
  assert.match(route, /const prepareOptions = \(o = \{\}\) => \(\{/);
  assert.match(route, /bonds: selectedBondIds\(o\)/);
  assert.match(route, /prepareOperator\(prepareOptions\(/);
});

test('the wiki voice option reaches the API, the preview and the download pass', () => {
  const page = read('public/tools/add-operator.html');
  const js = read('public/tools/add-operator.js');
  const route = read('server/operator-forge.js');
  const forge = read('tools/operator-forge.mjs');
  assert.match(page, /<input id="voices" type="checkbox">/);
  assert.match(page, /id="voices-l" data-i18n="从 arknights\.wiki\.gg 获取战斗语音（JP \/ CN \/ EN \/ KR）">/);
  assert.match(page, /id="voice-lang-l" data-i18n="语音语言">/);
  assert.match(page, /id="voice-variety-l" data-i18n="战斗语音使用维基全部台词">/);
  assert.match(js, /voices: \$\('voices'\)\.checked/);
  assert.match(js, /voiceLang: \$\('voice-lang'\)\.value \|\| 'all'/);
  assert.match(js, /voiceVariety: \$\('voice-variety'\)\.checked/);
  assert.match(js, /\$\('voices'\)\.checked = e\.voices \?\? !!e\.hasWikiVoices/, 'an edit restores the stored voice choice');
  assert.match(js, /\$\('voice-lang'\)\.value = e\.voiceLang \|\| 'all'/);
  assert.match(js, /kv\(t\('战斗语音'\), voiceSummary\(j\.voice\)\)/);
  assert.match(route, /voices: !!o\.voices/);
  assert.match(route, /voiceLang: o\.voiceLang, voiceVariety: !!o\.voiceVariety/);
  assert.match(forge, /installOperatorAssets\(\{\s*built, voices: !!options\.voices, voiceLang: options\.voiceLang, voiceVariety: !!options\.voiceVariety/);
  assert.match(forge, /mergeWikiVoicePatch\(resolved\.value\?\.audio/, 'the manifest merge gets the audio node, not the wrapper');
  assert.match(forge, /voice,\n\s+translations:/);
  assert.match(forge, /--voices/);
});

test('the Settings link carries the main screen language into the standalone forge page', () => {
  const settings = read('public/js/ui/settings.js');
  assert.match(settings, /import \{[^}]*getLang[^}]*\} from '\.\.\/\.\.\/\.\.\/shared\/i18n\.js'/, 'getLang is imported');
  assert.match(settings, /\/tools\/add-operator\.html\?lang=\$\{encodeURIComponent\(getLang\(\)\)\}/);
  const js = read('public/tools/add-operator.js');
  assert.match(js, /renderChips\(\);/, 'the chips follow a language switch');
  assert.match(js, /data\.subscribe\(\(name\) => \{/, 'and a late locale overlay load');
  assert.match(js, /data\.load\('bonds'\), data\.load\('garrisons'\)/, 'the files that hold their translations are loaded');
  assert.match(js, /if \(lang !== 'zh'\) Object\.assign\(preview, current\.translations\?\.\[lang\] \|\| \{\}\)/,
    'the preview dictionary follows the selected pack, including vi / ja / ko / zh-TW');
  assert.doesNotMatch(js, /current\.translations\?\.en/, 'no non-Chinese player is silently shown the English preview');
});

test('forgeLabel reaches the UI pack even when localeName returns the source on a miss', () => {
  const deps = {
    preview: { '全知者的战术': 'Omniscient Tactics' },
    localeName: (zh) => zh, // data.localeName() always returns a string, so `?? t()` never ran
    translate: (zh) => ({ '傀儡师': 'Puppet Master' }[zh] || zh),
  };
  assert.equal(forgeLabel('全知者的战术', deps), 'Omniscient Tactics');
  assert.equal(forgeLabel('傀儡师', deps), 'Puppet Master');
  assert.equal(forgeLabel('未翻译字符串', deps), '未翻译字符串');
});

test('forgeOption reads localized bond names and garrison descriptions', () => {
  const deps = {
    label: (s) => forgeLabel(s, { localeName: () => s, translate: () => s }),
    lookup: (kind, _id) => ({
      bonds: { name: 'Yan' },
      garrisons: { desc: '<In battle> Deals Weakness damage' },
    }[kind]),
  };
  assert.deepEqual(forgeOption('bonds', { id: 'yanShip', name: '炎', desc: '炎成员' }, deps), {
    text: 'Yan · yanShip', title: '炎成员',
  });
  assert.deepEqual(forgeOption('garrisons', { id: 'garrison_01_a', name: '<战斗中>造成脆弱伤害', desc: '<战斗中>造成脆弱伤害' }, deps), {
    text: '<In battle> Deals Weakness damage · garrison_01_a',
    title: '<In battle> Deals Weakness damage',
  });
});

test('a forge write bumps a data generation that reaches an open game page', () => {
  const index = read('server/index.js');
  const route = read('server/operator-forge.js');
  const health = read('server/http/routes.js');
  const main = read('public/js/main.js');
  assert.match(index, /let dataGeneration = 0;/);
  assert.match(index, /resetVersionData\(\);/, 'the second frozen data snapshot goes too');
  assert.match(index, /dataGeneration\+\+;/);
  assert.match(index, /t: 'sys\.data\.changed', generation: dataGeneration/);
  assert.match(index, /for \(const s of registry\.all\(\)\) if \(sendSession\(s, frame\)\) reached\+\+;/);
  assert.match(index, /get dataGeneration\(\) \{ return dataGeneration; \}/);
  assert.match(route, /dataGeneration: typeof opts\.dataGeneration === 'function'/);
  assert.match(route, /previews\.clear\(\);/);
  assert.match(health, /dataGeneration,/);
  assert.match(main, /net\.on\('sys\.data\.changed'/);
  assert.match(main, /buildGuard\.dataChanged\(\)/);
});
