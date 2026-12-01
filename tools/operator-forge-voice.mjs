// tools/operator-forge-voice.mjs — voice-line retrieval for the Operator Forge.
//
// Source: arknights.wiki.gg. The `Character voices` page documents the four player-selectable dubs (JP is the
// original file, CN / EN / KR carry a language suffix) and the fallback order. Each operator's `/Dialogue` page is a
// table of dialogue rows; `action=parse&prop=text` renders the real `<source src="...ogg">` buttons, so no file name
// is guessed here. Source: https://arknights.wiki.gg/wiki/Character_voices and every `<Operator>/Dialogue` page (the
// row ids `Depart`, `Begin Operation`, `In Battle N`, etc. are the wiki's labels).
//
// The target slots are the battle lines already used by `data/assets.json` / `public/js/audio.js`; their official
// triggers are charword_table.json's `placeType` fields, matched here to the wiki's row labels and tooltips. Native
// dubs use the official `voiceLangTypeDict` CUSTOM values (ITA / GER / RUS / FRE / SPA / CN_TOPOLECT) from that same
// table. Retrieved audio is stored as Ogg under the existing voice trees; a missing dub is simply left out and the
// player's existing per-line fallback chain still applies.

import { safeName } from './assets/sources.mjs';

const WIKI_API = 'https://arknights.wiki.gg/api.php';

/** Manifest trees a forge voice can fill, in the order the client picks them. */
export const FORGE_VOICE_TREES = Object.freeze(['voice', 'voiceJp', 'voiceEn', 'voiceKr', 'voiceNative']);

/** Directory under `audio/voice/` for each tree, matching the shipped manifest and `shared/media.js`. */
export const FORGE_VOICE_DIRS = Object.freeze({
  voice: 'cn', voiceJp: 'jp', voiceEn: 'en', voiceKr: 'kr', voiceNative: 'native',
});

/** Values the forge page offers for "which dub to download"; `all` keeps the original behaviour. */
export const FORGE_VOICE_LANGS = Object.freeze(['all', 'cn', 'jp', 'en', 'kr', 'native']);

const TREE_BY_LANG = Object.freeze({
  cn: 'voice', jp: 'voiceJp', en: 'voiceEn', kr: 'voiceKr', native: 'voiceNative',
});

export function normalizeForgeVoiceLang(value) {
  return FORGE_VOICE_LANGS.includes(value) ? value : 'all';
}

/**
 * Trees to fetch for a chosen dub. A single non-Chinese dub also fetches CN: `audio.js` uses the Chinese file of
 * the same name as its per-line fallback (audio.js voiceLine), so a dub without CN would go silent when the host
 * lacks one Ogg. `all` keeps the four player dubs plus the operator's own-language dub.
 */
export function voiceTreesFor(lang) {
  const pick = normalizeForgeVoiceLang(lang);
  if (pick === 'all') return FORGE_VOICE_TREES;
  const tree = TREE_BY_LANG[pick];
  return pick === 'cn' ? ['voice'] : ['voice', tree];
}

const LANG_BY_LABEL = Object.freeze({ JP: 'jp', CN: 'cn', EN: 'en', KR: 'kr' });
const NATIVE_TYPE_BY_LABEL = Object.freeze({
  IT: 'ITA', ITA: 'ITA', DE: 'GER', GER: 'GER', RU: 'RUS', RUS: 'RUS',
  FR: 'FRE', FRE: 'FRE', ES: 'SPA', SPA: 'SPA', SIC: 'CN_TOPOLECT',
});
const NATIVE_TYPE_BY_SUFFIX = Object.freeze({
  'cn-sichuanese': 'CN_TOPOLECT', sic: 'CN_TOPOLECT', it: 'ITA', ita: 'ITA',
  de: 'GER', ger: 'GER', ru: 'RUS', rus: 'RUS', fr: 'FRE', fre: 'FRE', es: 'SPA', spa: 'SPA',
});

/**
 * Wiki dialogue row id → the slot `public/js/audio.js` asks for. The two `select` and two `place` rows are the
 * several official lines a slot can hold; the native tree uses the same slots. Prep-only lines (报到 / 编入队伍 /
 * 任命队长) are deliberately not planned by the main asset builder and are not played, so they stay out of Forge too.
 */
const SLOT_BY_LABEL = Object.freeze({
  Depart: 'start',
  'Begin_Operation': 'faceEnemy',
  'Selecting_Operator_1': 'select',
  'Selecting_Operator_2': 'select',
  'Deployment_1': 'place',
  'Deployment_2': 'place',
  'In_Battle_1': 'skill1',
  'In_Battle_2': 'skill2',
  'In_Battle_3': 'skill3',
  'In_Battle_4': 'skill4',
  '4-star_Result': 'resultFour',
  '3-star_Result': 'resultThree',
  'Sub_3-star_Result': 'resultTwo',
  'Operation_Failure': 'resultLose',
});

/**
 * Slots a match actually plays. `audio.js` asks for `start` / `faceEnemy` / `select` / `place` / `skill1…skill4`
 * (audio.js:2689, 2714, 2749) and `screens/game.js:766` asks for a `result*` slot at settlement. The other wiki rows
 * are not played directly; the opt-in variety pass below reuses them in these slots [src: public/js/audio.js:2689,
 * public/js/audio.js:2714, public/js/audio.js:2749, public/js/screens/game.js:766].
 */
export const FORGE_PLAYED_SLOTS = Object.freeze([
  'start', 'faceEnemy', 'select', 'place', 'skill1', 'skill2', 'skill3', 'skill4',
  'resultFour', 'resultThree', 'resultTwo', 'resultLose',
]);

const uniq = (list) => [...new Set((list || []).filter((x) => x !== null && x !== undefined && x !== ''))];

function decodeEntities(value) {
  const s = String(value || '');
  const numeric = (digits, radix) => {
    try { return String.fromCodePoint(parseInt(digits, radix)); } catch { return ''; }
  };
  return s
    .replace(/&#(\d+);/g, (_, d) => numeric(d, 10))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => numeric(h, 16))
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ');
}

function sourceName(url) {
  try { return decodeURIComponent(new URL(url).pathname.split('/').pop() || ''); } catch { return String(url || ''); }
}

/** Identify a dub from a rendered button's label, falling back to the wiki file suffix and then the page's default. */
function languageOf(url, label = '', fallbackLang = 'jp') {
  const lang = LANG_BY_LABEL[String(label || '').toUpperCase()];
  if (lang) return { lang };
  const name = sourceName(url).toLowerCase();
  if (/-(cn-sichuanese|sic)\.ogg$/.test(name)) return { lang: 'native', type: 'CN_TOPOLECT' };
  const suffix = (name.match(/-([a-z-]+)\.ogg$/) || [])[1];
  if (suffix && NATIVE_TYPE_BY_SUFFIX[suffix]) return { lang: 'native', type: NATIVE_TYPE_BY_SUFFIX[suffix] };
  if (/-cn\.ogg$/.test(name)) return { lang: 'cn' };
  if (/-en\.ogg$/.test(name)) return { lang: 'en' };
  if (/-kr\.ogg$/.test(name)) return { lang: 'kr' };
  return { lang: fallbackLang };
}

/** One stable local file stem per dialogue row, shared by all dubs so a missing line falls back line-for-line. */
function lineToken(sources) {
  const url = sources.jp || sources.cn || sources.en || sources.kr || sources.native?.url;
  if (!url) return null;
  const stem = sourceName(url).replace(/\.(ogg|oga|opus|mp3)$/i, '')
    .replace(/-(?:CN-Sichuanese|CN|JP|EN|KR|IT|ITA|DE|GER|RU|RUS|FR|FRE|ES|SPA|SIC)$/i, '');
  return safeName((stem.match(/(\d{3,})$/) || [])[1] || stem);
}

/**
 * Parse the rendered `/Dialogue` HTML into battle rows with one real audio URL per dub.
 * @param {string} html
 * @returns {{label:string, sources:{jp?:string,cn?:string,en?:string,kr?:string,native?:{url:string,type:string}}}[][]}
 */
export function parseDialogueHtml(html) {
  const text = String(html || '');
  // Some operators (Rainbow Six collaborators such as Iana / Ash) have only English dialogue files: the page says so
  // and the buttons use suffixless `Name-###.ogg` names. Keep JP as the default for normal pages; only this explicit
  // note switches the unlabeled fallback to EN [src: arknights.wiki.gg Iana/Dialogue, Ash/Dialogue].
  const fallbackLang = /only\s+has\s+English\s+(?:dialogues?|voicelines?|voice\s+lines?)/i.test(decodeEntities(text)) ? 'en' : 'jp';
  const rows = [];
  const rowRe = /<tr>\s*<td id="([^"]+)">([\s\S]*?)<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>\s*<\/tr>/gi;
  const markerRe = /font-weight:\s*bold;\s*">\s*([A-Za-z][A-Za-z0-9-]*)\s*<br\s*\/?>/gi;
  const sourceRe = /<source\b[^>]*\bsrc="([^"]+)"/i;
  let m;
  while ((m = rowRe.exec(text))) {
    const label = decodeEntities(m[1].replace(/&#95;/g, '_'));
    const cell = m[3];
    const sources = {};
    const marks = [...cell.matchAll(markerRe)].map((x) => ({ label: x[1], end: x.index + x[0].length, at: x.index }));
    for (let i = 0; i < marks.length; i++) {
      const segment = cell.slice(marks[i].end, i + 1 < marks.length ? marks[i + 1].at : cell.length);
      const url = decodeEntities((segment.match(sourceRe) || [])[1] || '');
      if (!url) continue;
      const found = languageOf(url, marks[i].label, fallbackLang);
      if (found.lang === 'native') {
        const type = NATIVE_TYPE_BY_LABEL[String(marks[i].label).toUpperCase()] || found.type;
        if (type && !sources.native) sources.native = { url, type };
      } else sources[found.lang] = url;
    }
    // Older cached pages can render a voice button without the language wrapper: the file suffix still tells us.
    if (!Object.keys(sources).length) {
      for (const source of cell.matchAll(/<source\b[^>]*\bsrc="([^"]+)"/gi)) {
        const url = decodeEntities(source[1]);
        const found = languageOf(url, '', fallbackLang);
        if (found.lang === 'native') {
          if (found.type && !sources.native) sources.native = { url, type: found.type };
        } else sources[found.lang] = url;
      }
    }
    if (Object.keys(sources).length) rows.push({ label, sources });
  }
  return rows;
}

/**
 * Fetch one operator's dialogue page through the same MediaWiki API the forge already uses. A missing page is a
 * soft miss: the rest of the forge preview still works and the operator simply has no retrieved voice.
 */
export async function fetchWikiDialogue(title, { fetchImpl = globalThis.fetch, log = () => {} } = {}) {
  const page = `${String(title || '').replace(/\/+$/, '')}/Dialogue`;
  const url = new URL(WIKI_API);
  for (const [k, v] of Object.entries({ action: 'parse', page, prop: 'text', formatversion: '2', format: 'json', redirects: '1', origin: '*' })) {
    url.searchParams.set(k, v);
  }
  try {
    const res = await fetchImpl(url, {
      headers: { 'user-agent': 'stronghold-protocol-operator-forge/1.0' },
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return { html: '', title: page, error: `wiki dialogue HTTP ${res.status}` };
    const json = await res.json();
    if (json.error) return { html: '', title: page, error: json.error.info || json.error.code || 'wiki API error' };
    const html = json.parse?.text || '';
    if (!html) return { html: '', title: json.parse?.title || page, error: 'dialogue page not found' };
    return { html, title: json.parse?.title || page, error: null };
  } catch (e) {
    const error = e?.message || String(e);
    log(`[voice] wiki dialogue retrieval failed: ${error}`);
    return { html: '', title: page, error };
  }
}

/**
 * Build a partial asset template of voice leaves; `collectLeaves` / `downloadLeaves` handle the rest.
 * `voiceLang` picks which dubs are downloaded (CN is kept as the per-line fallback); `voiceVariety` is an opt-in
 * deviation from the official placeType triggers: every wiki row is added to every played slot so a repeated
 * battle event does not always say the same line. [ASSUMED: mapping non-battle wiki rows to played slots is the maintainer's approved variety option, not an official trigger rule — user OK 2026-11-25]
 */
export function buildWikiVoiceTemplate({ charId, rows = [], voiceLang = 'all', voiceVariety = false }) {
  const template = { audio: {} };
  const slots = new Set();
  const languages = new Set();
  const usedRows = [];
  const extraRows = [];
  const pick = normalizeForgeVoiceLang(voiceLang);
  const trees = new Set(voiceTreesFor(pick));
  let nativeType = null;
  const add = (tree, lang, url, slot, token) => {
    if (!url || !trees.has(tree)) return;
    const rel = `audio/voice/${FORGE_VOICE_DIRS[tree]}/${safeName(String(charId))}/wiki-${token}.ogg`;
    const treeNode = (template.audio[tree] ||= {});
    const charNode = (treeNode[charId] ||= {});
    if (charNode[slot]?.alts?.some((a) => a.rel === rel)) return;
    const alt = { rel, urls: [url], kind: 'ogg' };
    if (charNode[slot]) charNode[slot].alts.push(alt);
    else charNode[slot] = { alts: [alt] };
    languages.add(lang);
  };
  const addSources = (sources, slot, token) => {
    for (const [lang, source] of Object.entries(sources)) {
      const tree = TREE_BY_LANG[lang];
      const url = typeof source === 'string' ? source : source?.url;
      if (!tree || !url) continue;
      add(tree, lang, url, slot, token);
      if (lang === 'native' && source?.type && trees.has(tree) && !nativeType) nativeType = source.type;
    }
  };
  for (const row of rows) {
    const slot = SLOT_BY_LABEL[row.label];
    if (!slot) continue;
    const token = lineToken(row.sources);
    if (!token) continue;
    addSources(row.sources, slot, token);
    slots.add(slot);
    usedRows.push(row.label);
  }
  if (voiceVariety) {
    // The official row keeps its place first; the rest follow in the wiki's own order, so the draw is stable for
    // a given page and no extra rate or weight is invented here.
    for (const row of rows) {
      const token = lineToken(row.sources);
      if (!token) continue;
      for (const slot of FORGE_PLAYED_SLOTS) {
        addSources(row.sources, slot, token);
        slots.add(slot);
      }
      extraRows.push(row.label);
    }
  }
  if (nativeType) template.audio.voiceNativeLangType = { [charId]: nativeType };
  return {
    template, nativeType,
    stats: {
      rows: usedRows.length, extraRows: extraRows.length, slots: [...slots], languages: [...languages],
      voiceLang: pick, voiceVariety: !!voiceVariety,
    },
  };
}

/**
 * Append resolved wiki lines to the manifest trees that are already installed. Existing lines are kept first, so a
 * rerun is idempotent and an operator that already has official voice never loses it.
 */
export function mergeWikiVoicePatch(resolvedAudio, currentAudio, charId, nativeType) {
  // Both `resolveTemplate`'s whole value (`{ audio }`) and its `audio` node are accepted: the forge once passed the
  // wrapper here and silently shipped zero voice references while still reporting 12 downloaded files.
  const freshAudio = resolvedAudio?.audio || resolvedAudio || {};
  const out = {};
  for (const tree of FORGE_VOICE_TREES) {
    const fresh = freshAudio[tree]?.[charId];
    const old = currentAudio?.[tree]?.[charId];
    if (!fresh && !old) continue;
    const slots = new Set([...Object.keys(old || {}), ...Object.keys(fresh || {})]);
    const entry = {};
    for (const slot of slots) {
      const oldLines = [old?.[slot]].flat().filter(Boolean);
      const newLines = [fresh?.[slot]].flat().filter(Boolean);
      const all = uniq([...oldLines, ...newLines]);
      if (all.length) entry[slot] = all.length === 1 ? all[0] : all;
    }
    if (Object.keys(entry).length) out[tree] = { [charId]: entry };
  }
  if (nativeType) {
    out.voiceNativeLangType = {
      ...(currentAudio?.voiceNativeLangType || {}),
      [charId]: currentAudio?.voiceNativeLangType?.[charId] || nativeType,
    };
  }
  return Object.keys(out).length ? { audio: out } : {};
}
