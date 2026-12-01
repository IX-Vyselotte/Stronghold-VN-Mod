// test/operator-forge-voice.test.js — the Operator Forge's wiki.gg voice retrieval: rendered dialogue rows become
// real Ogg URLs, one stable local name per line across the four dubs, and a manifest patch that the runtime's
// per-line CN fallback can use.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FORGE_VOICE_DIRS, FORGE_VOICE_TREES, FORGE_PLAYED_SLOTS, FORGE_VOICE_LANGS,
  normalizeForgeVoiceLang, voiceTreesFor, fetchWikiDialogue, parseDialogueHtml,
  buildWikiVoiceTemplate, mergeWikiVoicePatch,
} from '../tools/operator-forge-voice.mjs';

const NAME = 'char_test_x';
const cell = (label, urls) => urls.map((u) =>
  `<div style="display:inline-block; font-weight:bold;">${label}<br /><span><audio hidden="" class="ext-audiobutton" preload="metadata"><source src="${u}" type="application/ogg" /><a href="${u}">Link</a></audio></span></div>`,
).join('');
const row = (label, urls, labels = ['JP', 'CN', 'EN', 'KR']) =>
  `<tr><td id="${label.replace(/ /g, '_')}"><b>${label}</b><br />Line\n</td><td width="150px" style="text-align:center;"><div style="display:flex; flex-flow:row wrap;">${cell(labels[0], [urls[0]])}${cell(labels[1], [urls[1]])}${cell(labels[2], [urls[2]])}${cell(labels[3], [urls[3]])}${labels[4] ? cell(labels[4], [urls[4]]) : ''}</div></td></tr>`;

const html = [
  row('Depart', [
    'https://arknights.wiki.gg/images/Test-017.ogg?a1',
    'https://arknights.wiki.gg/images/Test-017-CN.ogg?a2',
    'https://arknights.wiki.gg/images/Test-017-EN.ogg?a3',
    'https://arknights.wiki.gg/images/Test-017-KR.ogg?a4',
  ]),
  row('Selecting Operator 1', [
    'https://arknights.wiki.gg/images/Test-018.ogg?b1',
    'https://arknights.wiki.gg/images/Test-018-CN.ogg?b2',
    'https://arknights.wiki.gg/images/Test-018-EN.ogg?b3',
    'https://arknights.wiki.gg/images/Test-018-KR.ogg?b4',
  ]),
  row('In Battle 2', [
    'https://arknights.wiki.gg/images/Test-019.ogg?c1',
    'https://arknights.wiki.gg/images/Test-019-CN.ogg?c2',
    'https://arknights.wiki.gg/images/Test-019-EN.ogg?c3',
    'https://arknights.wiki.gg/images/Test-019-KR.ogg?c4',
    'https://arknights.wiki.gg/images/Test-019-SIC.ogg?c5',
  ], ['JP', 'CN', 'EN', 'KR', 'SIC']),
].join('\n');

test('parseDialogueHtml reads the rendered voice buttons, never a guessed file name', () => {
  const rows = parseDialogueHtml(html);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((r) => r.label), ['Depart', 'Selecting_Operator_1', 'In_Battle_2']);
  assert.deepEqual(rows[0].sources, {
    jp: 'https://arknights.wiki.gg/images/Test-017.ogg?a1',
    cn: 'https://arknights.wiki.gg/images/Test-017-CN.ogg?a2',
    en: 'https://arknights.wiki.gg/images/Test-017-EN.ogg?a3',
    kr: 'https://arknights.wiki.gg/images/Test-017-KR.ogg?a4',
  });
  assert.deepEqual(rows[2].sources.native, { url: 'https://arknights.wiki.gg/images/Test-019-SIC.ogg?c5', type: 'CN_TOPOLECT' });
  assert.deepEqual(parseDialogueHtml('<table><tr><td>no audio</td></tr></table>'), []);
});

test('English-only dialogue pages (Iana / Ash) write voiceEn, not a mistaken JP tree', () => {
  const notes = [
    'Iana only has English dialogues.',
    'Ash only has English voicelines.',
  ];
  for (const note of notes) {
    const markup = `<p>${note}</p>
      <tr><td id="Begin&#95;Operation"><b>Begin Operation</b></td><td><source src="https://arknights.wiki.gg/images/Iana-017.ogg?x1" type="application/ogg" /></td></tr>
      <tr><td id="Selecting&#95;Operator&#95;1"><b>Selecting Operator 1</b></td><td><source src="https://arknights.wiki.gg/images/Iana-019.ogg?x2" type="application/ogg" /></td></tr>`;
    const rows = parseDialogueHtml(markup);
    assert.deepEqual(rows.map((r) => r.label), ['Begin_Operation', 'Selecting_Operator_1']);
    assert.deepEqual(rows[0].sources, { en: 'https://arknights.wiki.gg/images/Iana-017.ogg?x1' });
    assert.deepEqual(rows[1].sources, { en: 'https://arknights.wiki.gg/images/Iana-019.ogg?x2' });
    const { template, stats } = buildWikiVoiceTemplate({ charId: NAME, rows });
    assert.deepEqual(stats.languages, ['en']);
    assert.deepEqual(stats.slots, ['faceEnemy', 'select']);
    assert.equal(template.audio.voiceJp, undefined, 'no JP tree is invented');
    assert.equal(template.audio.voice, undefined, 'no CN tree is invented');
    assert.equal(template.audio.voiceEn[NAME].faceEnemy.alts[0].rel, `audio/voice/en/${NAME}/wiki-017.ogg`);
  }
  // The normal page keeps JP as the suffixless default.
  const normal = parseDialogueHtml('<tr><td id="Depart"><b>Depart</b></td><td><source src="https://arknights.wiki.gg/images/Test-017.ogg" /></td></tr>');
  assert.deepEqual(normal[0].sources, { jp: 'https://arknights.wiki.gg/images/Test-017.ogg' });
});

test('mergeWikiVoicePatch also accepts the resolveTemplate wrapper (the forge caller bug)', () => {
  const patch = mergeWikiVoicePatch(
    { audio: { voiceEn: { [NAME]: { select: '/assets/audio/voice/en/x/wiki-019.ogg' } } } },
    {}, NAME, null,
  );
  assert.equal(patch.audio.voiceEn[NAME].select, '/assets/audio/voice/en/x/wiki-019.ogg');
  assert.equal(patch.audio.voiceJp, undefined, 'no tree is invented');
});

test('native button labels use the official voiceLangTypeDict CUSTOM values', () => {
  const cases = {
    IT: 'ITA', ITA: 'ITA', DE: 'GER', GER: 'GER', RU: 'RUS', RUS: 'RUS',
    FR: 'FRE', FRE: 'FRE', ES: 'SPA', SPA: 'SPA', SIC: 'CN_TOPOLECT', 'CN-Sichuanese': 'CN_TOPOLECT',
  };
  for (const [label, type] of Object.entries(cases)) {
    const markup = row('Depart', [
      'https://arknights.wiki.gg/images/Test-017.ogg',
      'https://arknights.wiki.gg/images/Test-017-CN.ogg',
      'https://arknights.wiki.gg/images/Test-017-EN.ogg',
      'https://arknights.wiki.gg/images/Test-017-KR.ogg',
      `https://arknights.wiki.gg/images/Test-017-${label}.ogg`,
    ], ['JP', 'CN', 'EN', 'KR', label]);
    const rows = parseDialogueHtml(markup);
    assert.equal(rows[0].sources.native.type, type, label);
    assert.equal(buildWikiVoiceTemplate({ charId: NAME, rows }).nativeType, type, label);
  }
});

test('a dialogue page is fetched through the MediaWiki parse API and a missing one is a soft miss', async () => {
  const seen = [];
  const fetchImpl = async (url) => {
    seen.push(String(url));
    return { ok: true, json: async () => ({ parse: { title: 'Test/Dialogue', text: html } }) };
  };
  const got = await fetchWikiDialogue('Test', { fetchImpl });
  assert.equal(got.error, null);
  assert.equal(got.title, 'Test/Dialogue');
  assert.equal(parseDialogueHtml(got.html).length, 3);
  const url = new URL(seen[0]);
  assert.equal(url.origin + url.pathname, 'https://arknights.wiki.gg/api.php');
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    action: 'parse', page: 'Test/Dialogue', prop: 'text', formatversion: '2', format: 'json', redirects: '1', origin: '*',
  });
  const missing = await fetchWikiDialogue('No Page', {
    fetchImpl: async () => ({ ok: false, status: 404 }),
  });
  assert.match(missing.error, /HTTP 404/);
  assert.equal(missing.html, '');
});

test('template maps wiki rows to runtime slots with one line name shared by every dub', () => {
  const rows = parseDialogueHtml(html);
  const { template, nativeType, stats } = buildWikiVoiceTemplate({ charId: NAME, rows });
  assert.deepEqual(FORGE_VOICE_TREES, ['voice', 'voiceJp', 'voiceEn', 'voiceKr', 'voiceNative']);
  assert.deepEqual(FORGE_VOICE_DIRS.voice, 'cn');
  assert.equal(nativeType, 'CN_TOPOLECT');
  assert.deepEqual(stats.slots, ['start', 'select', 'skill2']);
  assert.deepEqual(stats.languages, ['jp', 'cn', 'en', 'kr', 'native']);
  const rel = (tree, n, slot = stats.slots[0]) => template.audio[tree][NAME][slot].alts.find((a) => a.urls[0].includes(`-${n}.ogg`))?.rel;
  assert.equal(rel('voiceJp', '017'), `audio/voice/jp/${NAME}/wiki-017.ogg`);
  assert.equal(rel('voice', '017-CN'), `audio/voice/cn/${NAME}/wiki-017.ogg`);
  assert.equal(rel('voiceEn', '017-EN'), `audio/voice/en/${NAME}/wiki-017.ogg`);
  assert.equal(rel('voiceKr', '017-KR'), `audio/voice/kr/${NAME}/wiki-017.ogg`);
  assert.equal(rel('voiceNative', '019-SIC', 'skill2'), `audio/voice/native/${NAME}/wiki-019.ogg`);
  // The two `select` rows (1 and 2) and the four battle rows keep separate lines in the same slot.
  assert.equal(template.audio.voiceJp[NAME].select.alts.length, 1);
  assert.equal(template.audio.voice[NAME].skill2.alts.length, 1);
  assert.equal(template.audio.voiceNativeLangType[NAME], 'CN_TOPOLECT');
});

test('mergeWikiVoicePatch appends resolved lines, preserves shipped ones and stays idempotent', () => {
  const resolved = {
    voice: { [NAME]: { start: '/assets/audio/voice/cn/x/wiki-017.ogg' } },
    voiceJp: { [NAME]: { start: '/assets/audio/voice/jp/x/wiki-017.ogg' } },
    voiceEn: { [NAME]: { start: '/assets/audio/voice/en/x/wiki-017.ogg' } },
    voiceNative: { [NAME]: { skill2: '/assets/audio/voice/native/x/wiki-019.ogg' } },
  };
  const current = {
    voice: { [NAME]: { start: '/assets/audio/voice/cn/x/cn_001.mp3' } },
    voiceNativeLangType: { other: 'ITA' },
  };
  const patch = mergeWikiVoicePatch(resolved, current, NAME, 'CN_TOPOLECT');
  assert.deepEqual(patch.audio.voice[NAME].start, [
    '/assets/audio/voice/cn/x/cn_001.mp3', '/assets/audio/voice/cn/x/wiki-017.ogg',
  ]);
  assert.equal(patch.audio.voiceJp[NAME].start, '/assets/audio/voice/jp/x/wiki-017.ogg');
  assert.equal(patch.audio.voiceKr, undefined, 'a dub with no retrieved line is not invented');
  assert.deepEqual(patch.audio.voiceNativeLangType, { other: 'ITA', [NAME]: 'CN_TOPOLECT' });
  // A second apply against the merged manifest does not duplicate the line.
  const merged = {
    voice: { ...current.voice, [NAME]: { start: patch.audio.voice[NAME].start } },
    voiceJp: patch.audio.voiceJp, voiceEn: patch.audio.voiceEn,
    voiceNative: patch.audio.voiceNative, voiceNativeLangType: patch.audio.voiceNativeLangType,
  };
  assert.deepEqual(mergeWikiVoicePatch(resolved, merged, NAME, 'CN_TOPOLECT'), patch);
});

test('a chosen dub downloads that tree plus CN, and an unknown value keeps the all-dubs default', () => {
  assert.deepEqual(FORGE_VOICE_LANGS, ['all', 'cn', 'jp', 'en', 'kr', 'native']);
  assert.equal(normalizeForgeVoiceLang('de'), 'all');
  assert.deepEqual(voiceTreesFor('all'), FORGE_VOICE_TREES);
  assert.deepEqual(voiceTreesFor('cn'), ['voice']);
  assert.deepEqual(voiceTreesFor('en'), ['voice', 'voiceEn'], 'CN is the per-line fallback');
  assert.deepEqual(voiceTreesFor('native'), ['voice', 'voiceNative']);

  const rows = parseDialogueHtml(html);
  const en = buildWikiVoiceTemplate({ charId: NAME, rows, voiceLang: 'en' });
  assert.deepEqual(Object.keys(en.template.audio).sort(), ['voice', 'voiceEn']);
  assert.equal(en.template.audio.voiceJp, undefined);
  assert.equal(en.template.audio.voiceKr, undefined);
  assert.equal(en.template.audio.voiceNativeLangType, undefined, 'a dub that is not downloaded has no native label');
  assert.equal(en.stats.languages.includes('jp'), false);
  assert.equal(en.stats.voiceLang, 'en');
  const cnRel = en.template.audio.voice[NAME].start.alts[0].rel;
  const enRel = en.template.audio.voiceEn[NAME].start.alts[0].rel;
  assert.equal(cnRel, `audio/voice/cn/${NAME}/wiki-017.ogg`);
  assert.equal(enRel, `audio/voice/en/${NAME}/wiki-017.ogg`, 'the same line token keeps the fallback pair');

  const native = buildWikiVoiceTemplate({ charId: NAME, rows, voiceLang: 'native' });
  assert.equal(native.template.audio.voiceNativeLangType[NAME], 'CN_TOPOLECT');
  const all = buildWikiVoiceTemplate({ charId: NAME, rows, voiceLang: 'de' });
  assert.deepEqual(all.stats.languages, ['jp', 'cn', 'en', 'kr', 'native']);
});

test('the opt-in variety pass gives every played slot all wiki lines without duplicating the official one', () => {
  const extra = row('Talk 1', [
    'https://arknights.wiki.gg/images/Test-030.ogg',
    'https://arknights.wiki.gg/images/Test-030-CN.ogg',
    'https://arknights.wiki.gg/images/Test-030-EN.ogg',
    'https://arknights.wiki.gg/images/Test-030-KR.ogg',
  ]);
  const rows = parseDialogueHtml(html + '\n' + extra);
  const official = buildWikiVoiceTemplate({ charId: NAME, rows });
  const varied = buildWikiVoiceTemplate({ charId: NAME, rows, voiceVariety: true });

  assert.equal(official.template.audio.voiceJp[NAME].skill1, undefined, 'Talk 1 is not an official skill line');
  assert.ok(FORGE_PLAYED_SLOTS.includes('resultLose') && FORGE_PLAYED_SLOTS.includes('faceEnemy'));
  for (const slot of FORGE_PLAYED_SLOTS) {
    const alts = varied.template.audio.voiceJp[NAME][slot]?.alts || [];
    assert.equal(alts.length, 4, `${slot} draws from all four wiki rows`);
    assert.equal(alts.filter((a) => a.rel === official.template.audio.voiceJp[NAME].start?.alts?.[0]?.rel).length <= 1, true);
  }
  assert.equal(
    varied.template.audio.voiceJp[NAME].start.alts[0].rel,
    official.template.audio.voiceJp[NAME].start.alts[0].rel,
    'the official trigger line stays first',
  );
  assert.equal(varied.stats.rows, official.stats.rows);
  assert.equal(varied.stats.extraRows, 4);
  assert.equal(varied.stats.voiceVariety, true);
  assert.equal(official.stats.voiceVariety, false);
});
