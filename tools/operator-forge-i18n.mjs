// tools/operator-forge-i18n.mjs — translation support for the Operator Forge.
//
// The simulation still reads the official Chinese strings. Forge-added operators get the same two display layers as
// shipped operators: exact { zh: text } UI entries in public/i18n/<lang>.json, and a path-keyed game-data overlay
// (data/i18n/forge.<lang>.json) in the format of data/i18n/<lang>.json. The overlay is what localizes names, traits,
// skills, talents and modules in the detail panel and in data.localeName().
// This module provides the pieces used by tools/operator-forge.mjs:
//   * find the Chinese display strings of a freshly built operator;
//   * protect game markup / glossary terms around machine translation (VI has no official client export);
//   * cache the official EN client tables so English can be paired from the very same build as the Chinese data;
//   * build a hash-checked game-data overlay from those translations;
//   * persist the entries and per-operator overlays in data/custom-i18n.json so rebuilds keep them.
//
// Import-safe, no CLI side effects.

import { randomUUID } from 'node:crypto';
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { OVERLAY_VERSION, buildRecordOverlay } from '../shared/i18nData.js';
import { stripRich, viBarrierText, VI_SHIELDS } from './build-i18n.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** Han ideographs (including compatibility ideographs); Hangul is a different script and must not be treated as Han. */
export const HAN = /\p{Script=Han}/u;
// Japanese and Traditional Chinese packs contain Chinese characters by design (取得時, 層數); EN/VI/KO do not.
const HAN_SCRIPT_LANGS = new Set(['ja', 'zh-TW']);
const allowsHan = (lang) => HAN_SCRIPT_LANGS.has(lang);
export const CUSTOM_I18N_FILE = path.join(ROOT, 'data', 'custom-i18n.json');
export const I18N_DIR = path.join(ROOT, 'public', 'i18n');
export const DATA_I18N_DIR = path.join(ROOT, 'data', 'i18n');
/** Forge display dictionaries are written for every interface language except the Chinese source. */
export const FORGE_LANGS = Object.freeze(['en', 'vi', 'ja', 'ko', 'zh-TW']);
export const forgeDataOverlayFile = (lang) => path.join(DATA_I18N_DIR, `forge.${lang}.json`);

const EN_CACHE = path.join(ROOT, '.cache', 'operator-forge', 'en-gamedata');
const EN_BASE = 'https://raw.githubusercontent.com/ArknightsAssets/ArknightsGamedata/master/en/gamedata/';
const MT_URL = 'https://translate.googleapis.com/translate_a/single';
const SEP = '|||'; // survives Google's segmenter (unlike a private-use char, which it strips)

// ---------------------------------------------------------------------------------------------------
// small IO helpers
// ---------------------------------------------------------------------------------------------------

const readJson = async (p, fallback = null) => {
  try { return JSON.parse(await readFile(p, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
};

const writeJson = async (p, value, indent = 0) => {
  await mkdir(path.dirname(p), { recursive: true });
  const tmp = `${p}.tmp-${process.pid}-${randomUUID()}`;
  await writeFile(tmp, JSON.stringify(value, null, indent) + '\n');
  await rename(tmp, p);
};

/** Load the shipped display dictionaries for every Forge language; a missing optional pack is simply empty. */
export async function loadDictionaries({ root = ROOT } = {}) {
  const entries = await Promise.all(FORGE_LANGS.map(async (lang) => [
    lang, await readJson(path.join(root, 'public', 'i18n', `${lang}.json`), {}),
  ]));
  return Object.fromEntries(entries.map(([lang, dict]) => [lang, dict || {}]));
}

/** Load the persisted forge dictionary overlay. */
export function loadCustomI18n() { return readJson(CUSTOM_I18N_FILE, null); }

/** Merge new entries into the overlay. Existing keys are kept; `operators` records which charIds contributed. */
export function mergeCustomI18n(current, patch, charId) {
  const dataOverlays = { ...(current?.dataOverlays || {}) };
  if (charId && patch?.dataOverlay) {
    const perChar = { ...(dataOverlays[charId] || {}) };
    for (const lang of FORGE_LANGS) if (patch.dataOverlay[lang]) perChar[lang] = patch.dataOverlay[lang];
    dataOverlays[charId] = perChar;
  }
  const out = {
    version: 1,
    generatedBy: 'tools/operator-forge.mjs',
    operators: [...new Set([...(current?.operators || []), ...(charId ? [charId] : [])])],
    ...Object.fromEntries(FORGE_LANGS.map((lang) => [lang, { ...(current?.[lang] || {}), ...(patch?.[lang] || {}) }])),
    dataOverlays,
  };
  if (current?.updatedAt) out.updatedAt = current.updatedAt;
  out.updatedAt = new Date().toISOString();
  return out;
}

export function saveCustomI18n(value) { return writeJson(CUSTOM_I18N_FILE, value, 1); }

// ---------------------------------------------------------------------------------------------------
// finding the strings that need entries
// ---------------------------------------------------------------------------------------------------

/** Every Chinese string in a JSON value (object keys untouched). */
export function collectZhStrings(value, out = new Set()) {
  if (typeof value === 'string') { if (HAN.test(value)) out.add(value); return out; }
  if (!value || typeof value !== 'object') return out;
  if (Array.isArray(value)) { for (const v of value) collectZhStrings(v, out); return out; }
  for (const v of Object.values(value)) collectZhStrings(v, out);
  return out;
}

/**
 * The display strings of one built operator pair. The engine fields (ids, numbers, statuses) are ignored by
 * `tr()` because they contain no Han; only these texts can show up as Chinese in the UI.
 */
/** Names (operator / skill / module) whose VI rendering follows the English name, as in the shipped dictionary. */
export function displayNameStrings(built) {
  const out = new Set();
  const NAME_KEYS = new Set(['name', 'sourceName', 'appellation', 'uniEquipName', 'typeName', 'skillName']);
  const walk = (v) => {
    if (!v || typeof v !== 'object') return;
    if (Array.isArray(v)) { v.forEach(walk); return; }
    for (const [k, val] of Object.entries(v)) {
      if (k === 'tokens' || k === 'allSkills') continue; // summon / skill-list labels are descriptions, not names
      if (NAME_KEYS.has(k) && typeof val === 'string') collectZhStrings(val, out);
      else if (val && typeof val === 'object') walk(val);
    }
  };
  for (const rec of Object.values(built?.records || {})) walk(rec);
  for (const s of built?.skillOptions || []) if (typeof s?.name === 'string') collectZhStrings(s.name, out);
  for (const m of built?.moduleOptions || []) if (typeof m?.name === 'string') collectZhStrings(m.name, out);
  for (const k of ['name', 'appellation']) if (typeof built?.char?.[k] === 'string') collectZhStrings(built.char[k], out);
  return [...out];
}

export function displayStrings(built) {
  const out = new Set();
  for (const rec of Object.values(built?.records || {})) collectZhStrings(rec, out);
  for (const tok of Object.values(built?.tokens || {})) collectZhStrings(tok, out);
  for (const g of Object.values(built?.authoredGarrisons || {})) collectZhStrings(g, out);
  for (const s of built?.skillOptions || []) if (typeof s?.name === 'string') collectZhStrings(s.name, out);
  for (const m of built?.moduleOptions || []) {
    if (typeof m?.name === 'string') collectZhStrings(m.name, out);
    if (typeof m?.type === 'string') collectZhStrings(m.type, out);
  }
  for (const k of ['name', 'appellation', 'description']) {
    if (typeof built?.char?.[k] === 'string') collectZhStrings(built.char[k], out);
  }
  // Stable order makes the batches and the diff in a smoke test reproducible.
  return [...out].sort();
}

// ---------------------------------------------------------------------------------------------------
// game-data overlays (the same path-keyed format as data/i18n/<lang>.json)
// ---------------------------------------------------------------------------------------------------

const NOTE_KEYS = new Set(['spec', 'implFormula', 'assumed', 'notes', 'formula', 'helperOrder', '_why', '_doc', 'algorithm', 'titleRule']);
const NOTE_LEAF_KEYS = new Set(['cards', 'rule', 'note_dev']);
const NAME_KEYS = new Set(['name', 'effectName']);
const isNotePath = (path) => path.some((k) => typeof k === 'string' && NOTE_KEYS.has(k))
  || (typeof path[path.length - 1] === 'string' && NOTE_LEAF_KEYS.has(path[path.length - 1]));
// zh-TW is still Chinese, so "has no Han" cannot decide whether a translation is usable. A value is translated when it
// differs from the canonical source; identical characters need no overlay entry.
const translated = (s, zh) => typeof s === 'string' && s && s !== zh;

/**
 * The translated leaves of one built record, with the paths its Chinese source occupies in data/chess.json (or
 * data/tokens.json). Raw/plain twins follow tools/build-i18n.mjs: the plain text is the stripped raw translation when
 * it is the stripped Chinese raw text, so rich text never disappears between descRaw and desc.
 */
export function collectOverlayLeaves(record, dict, lang = '') {
  const leaves = [];
  const visit = (node, path) => {
    if (!node || typeof node !== 'object') return;
    // Raw/plain twins are resolved inside their own object (build-i18n.mjs), not across unrelated records or skills.
    const done = new Map();
    const arr = Array.isArray(node);
    const keys = arr ? node.map((_, i) => i) : Object.keys(node);
    // descRaw / textRaw first: the plain twin is derived from the raw translation.
    const ordered = arr ? keys : [...keys.filter((k) => k.endsWith('Raw')), ...keys.filter((k) => !k.endsWith('Raw'))];
    for (const k of ordered) {
      const value = node[k];
      const at = [...path, k];
      if (isNotePath(at)) continue;
      if (typeof value !== 'string') { if (value && typeof value === 'object') visit(value, at); continue; }
      if (!HAN.test(value)) continue;
      const rawKey = `${k}Raw`;
      let text = dict?.[value];
      if (!arr && !k.endsWith('Raw') && typeof node[rawKey] === 'string' && done.has(rawKey)
        && stripRich(node[rawKey]) === value) text = stripRich(done.get(rawKey));
      if (!translated(text, value)) continue;
      if (lang === 'vi') text = viBarrierText(value, text);
      done.set(k, text);
      leaves.push({ path: at, zh: value, en: text });
    }
  };
  visit(record, []);
  return leaves;
}

/** Build the secondary game-data overlay for one interface language of an operator (records + summons + Attributes). */
export function buildForgeDataOverlay(built, dict, lang) {
  /** @type {Record<string, any>} */
  const files = {};
  const names = {};
  for (const [file, records] of [
    ['chess', built?.records || {}], ['tokens', built?.tokens || {}],
    ['garrisons', built?.authoredGarrisons || {}],
  ]) {
    for (const [id, record] of Object.entries(records)) {
      const leaves = collectOverlayLeaves(record, dict, lang);
      const overlay = buildRecordOverlay(leaves);
      if (!overlay) continue;
      (files[file] ||= {})[id] = overlay;
      // Forge keeps the wiki display name in `name` and the original Chinese name in `sourceName`.
      // Ticker and toast lookups can arrive with that original name even when `name` is already English.
      const nameKeys = file === 'chess' ? [...NAME_KEYS, 'sourceName'] : NAME_KEYS;
      for (const key of nameKeys) {
        const zh = record?.[key];
        if (typeof zh !== 'string') continue;
        const en = dict?.[zh] ?? leaves.find((l) => l.path.length === 1 && l.path[0] === key)?.en;
        if (translated(en, zh)) names[zh] = en;
      }
    }
  }
  return { version: OVERLAY_VERSION, lang, meta: { generator: 'tools/operator-forge-i18n.mjs' }, names, files };
}

const isPlainObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const cloneJson = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));

/**
 * Deep-merge one record overlay onto another, leaf by leaf: objects recurse, arrays merge by index
 * (a `null` keeps the base leaf, matching the overlay format's "keep the Chinese entry"), and a scalar
 * from `overlay` wins. Neither input is mutated.
 */
export function mergeOverlayRecord(base, overlay) {
  if (overlay === null || overlay === undefined) return cloneJson(base);
  if (Array.isArray(base) && Array.isArray(overlay)) {
    const out = overlay.map((v, i) => mergeOverlayRecord(base[i], v));
    for (let i = overlay.length; i < base.length; i++) out.push(cloneJson(base[i]));
    return out;
  }
  if (isPlainObj(base) && isPlainObj(overlay)) {
    const out = {};
    for (const k of Object.keys(base)) out[k] = cloneJson(base[k]);
    for (const k of Object.keys(overlay)) out[k] = mergeOverlayRecord(base[k], overlay[k]);
    return out;
  }
  return cloneJson(overlay);
}

/**
 * Aggregate the persisted per-operator overlays into the file the client loads as a secondary data overlay.
 * The Bond Forge writes the same aggregate file (`data/i18n/forge.<lang>.json`, its `files.bonds` section), so
 * callers may pass that file's current content as `existing`: its bond entries (and names) are preserved and
 * deep-merged per record instead of being dropped when this aggregate is rebuilt from operators alone.
 * Operator-owned sections (chess/tokens/garrisons) still rebuild purely from `customI18n`, so deleting an
 * operator removes its entries.
 */
export function mergeForgeDataOverlays(customI18n, lang, existing = null) {
  const out = { version: OVERLAY_VERSION, lang, meta: { generator: 'tools/operator-forge-i18n.mjs' }, names: {}, files: {} };
  if (existing && typeof existing === 'object') {
    const bonds = existing.files?.bonds;
    if (bonds && typeof bonds === 'object' && !Array.isArray(bonds)) {
      out.files.bonds = {};
      for (const [id, rec] of Object.entries(bonds)) out.files.bonds[id] = cloneJson(rec);
      // Seed only the names those preserved bond records actually use (their translated leaves), so a
      // deleted operator's names are not resurrected from the previous aggregate.
      const leafValues = new Set();
      const collect = (v) => {
        if (typeof v === 'string') leafValues.add(v);
        else if (Array.isArray(v)) v.forEach(collect);
        else if (isPlainObj(v)) Object.values(v).forEach(collect);
      };
      collect(out.files.bonds);
      for (const [k, v] of Object.entries(existing.names || {})) if (leafValues.has(v)) out.names[k] = v;
    }
    if (existing.meta && typeof existing.meta === 'object') out.meta = { ...existing.meta, generator: 'tools/operator-forge-i18n.mjs' };
  }
  for (const charId of Object.keys(customI18n?.dataOverlays || {}).sort()) {
    const overlay = customI18n.dataOverlays[charId]?.[lang];
    if (!overlay || typeof overlay !== 'object') continue;
    Object.assign(out.names, overlay.names || {});
    for (const [file, records] of Object.entries(overlay.files || {})) {
      if (!records || typeof records !== 'object') continue;
      (out.files[file] ||= {});
      for (const [id, rec] of Object.entries(records)) {
        out.files[file][id] = out.files[file][id] === undefined ? cloneJson(rec) : mergeOverlayRecord(out.files[file][id], rec);
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------
// glossary-constrained machine translation (Vietnamese; also the English fallback)
// ---------------------------------------------------------------------------------------------------

/**
 * Stable game-stat nouns taken from the shipped dictionaries are the project glossary (攻击力 → ATK,
 * 干员 → Đặc vụ, 盟约 → Liên minh …). Only these are protected around machine translation.
 */
// Only stable game-stat nouns are protected. Protecting verbs such as 攻击 / 持续 / 获得 makes MT produce
// unreadable phrases ("trong ATK", "Thời gian duy trì15 giây"), so those are left to the translator.
const CORE_TERMS = [
  '法术抗性', '再部署时间', '攻击速度', '部署费用', '物理伤害', '法术伤害', '真实伤害',
  '攻击力', '防御力', '生命值', '阻挡数', '干员', '盟约', '技力', '天赋', '特性', '模组', '技能', '回合', '晕眩', '精英',
];
const CORE_FALLBACK = {
  vi: { 生命值: 'HP', 物理伤害: 'sát thương vật lý', 法术伤害: 'sát thương phép', 真实伤害: 'sát thương thật' },
  en: { 生命值: 'HP', 物理伤害: 'Physical damage', 法术伤害: 'Arts damage', 真实伤害: 'True damage' },
};

export function buildTermMap(dict, { lang = 'vi' } = {}) {
  const fallback = CORE_FALLBACK[lang] || {};
  const terms = CORE_TERMS.map((zh) => {
    const fromDict = dict?.[zh];
    const target = typeof fromDict === 'string' && fromDict && (allowsHan(lang) || !HAN.test(fromDict)) ? fromDict : fallback[zh];
    return target ? [zh, target] : null;
  }).filter(Boolean);
  if (lang === 'vi') terms.push(['损伤屏障', VI_SHIELDS.损伤屏障], ['屏障', VI_SHIELDS.屏障], ['层护盾', `lớp ${VI_SHIELDS.护盾}`]);
  return terms.sort((a, b) => b[0].length - a[0].length);
}

/** Protect game markup and glossary terms with ASCII tokens that Google Translate passes through verbatim. */
export function protectText(text, terms = []) {
  const slots = [];
  const token = (value) => `ZzP${slots.push(String(value)) - 1}Zz`;
  let out = String(text)
    // rich-text tags (<@ba.vup>…</>, <$ba.stun>, </>), template slots ({0}, {0:0%}) and literal \n in escaped
    // descriptions (the escaped twin of a real newline is a different dictionary key and MT mangles it)
    .replace(/<[@$/][^>]*>|<\/>|\{\d+(?::[^}]*)?\}|\\n/g, (m) => token(m));
  for (const [zh, target] of terms || []) {
    if (!out.includes(zh)) continue;
    const t = token(target);
    out = out.split(zh).join(t);
  }
  return { text: out, slots };
}

/** Undo {@link protectText} and tidy the spacing MT inserts around tokens, rich-text tags and decimals. */
export function restoreText(text, slots = []) {
  return String(text)
    .replace(/z{1,2}\s*p\s*(\d+)\s*z{1,2}/gi, (m, i) => (slots[Number(i)] == null ? m : slots[Number(i)]))
    .replace(/<([@$/][^>]*)>\s+/g, '<$1>')
    .replace(/\s+<\/>/g, '</>')
    .replace(/(\d)\s+\.(\d)/g, '$1.$2')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ +\n/g, '\n')
    .trim();
}

/** Reject empty / mangled MT output instead of writing it into a dictionary. */
function acceptable(zh, text, relaxed = false, lang = '') {
  // Japanese and Traditional Chinese translations contain Han by design. An unchanged source (or an unfilled
  // protection token / a collapsed paragraph) is unusable in every pack.
  if (!text || (!allowsHan(lang) && HAN.test(text)) || (allowsHan(lang) && text === zh)) return false;
  if (/z{1,2}\s*p\s*\d+/i.test(text)) return false; // a protection token survived (MT may drop its tail)
  if (!relaxed && zh.length > 16 && text.length < zh.length * 0.5) return false; // "Mở" for a whole paragraph
  if (!relaxed && zh.length <= 16 && text.length < 2) return false;
  return true;
}

async function mtBatch(texts, lang, terms, log, relaxed = false) {
  if (!texts.length) return {};
  // Keep the URL short enough for Google's GET endpoint; descriptions can be several hundred chars each.
  const chunks = [];
  let chunk = [], size = 0;
  for (const s of texts) {
    if (chunk.length && (size + s.length > (relaxed ? 4000 : 1200) || chunk.length >= (relaxed ? 1 : 12))) {
      chunks.push(chunk); chunk = []; size = 0;
    }
    chunk.push(s); size += s.length + SEP.length;
  }
  if (chunk.length) chunks.push(chunk);

  const out = {};
  for (const group of chunks) {
    const packed = group.map((s) => protectText(s, terms));
    const url = new URL(MT_URL);
    for (const [k, v] of Object.entries({ client: 'gtx', sl: 'zh-CN', tl: lang, dt: 't', q: packed.map((p) => p.text).join(SEP) })) url.searchParams.set(k, v);
    let translated;
    for (let attempt = 1; attempt <= 3 && translated == null; attempt++) {
      try {
        const res = await fetch(url, { headers: { 'user-agent': 'stronghold-protocol-operator-forge/1.0' }, signal: AbortSignal.timeout(20000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        const parts = json?.[0];
        if (!Array.isArray(parts)) throw new Error('unexpected translator response');
        translated = parts.map((p) => String(p[0] || '')).join('').split(SEP);
        if (translated.length !== group.length) throw new Error(`translator returned ${translated.length}/${group.length} segments`);
      } catch (e) {
        log?.(`[i18n] ${lang} translate attempt ${attempt} failed: ${e.message}`);
        if (attempt === 3) translated = null;
      }
    }
    if (!translated) continue; // leave these strings for the retry / EN fallback
    group.forEach((s, i) => {
      const t = restoreText(translated[i] ?? '', packed[i].slots);
      if (acceptable(s, t, relaxed, lang)) out[s] = t;
      else log?.(`[i18n] ${lang} rejected translation of ${JSON.stringify(s.slice(0, 32))}: ${JSON.stringify(t.slice(0, 32))}`);
    });
  }
  return out;
}

/** Translate the given Chinese strings. Already-known and non-Chinese strings are returned unchanged. */
export async function translateStrings(texts, lang, { dict = {}, log } = {}) {
  const terms = buildTermMap(dict, { lang });
  const todo = [...new Set(texts)].filter((s) => typeof s === 'string' && HAN.test(s));
  const out = await mtBatch(todo, lang, terms, log, false);
  const bad = todo.filter((s) => !out[s]);
  if (bad.length) Object.assign(out, await mtBatch(bad, lang, terms, log, true)); // one string per request
  return Object.fromEntries(todo.filter((s) => out[s]).map((s) => [s, out[s]]));
}

// ---------------------------------------------------------------------------------------------------
// official EN client tables (same source as tools/i18n/official-en.mjs)
// ---------------------------------------------------------------------------------------------------

/** The EN export dumps some empty arrays as `{}`; build-data reads them as arrays. */
const emptyToArray = (k, v) => (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0 ? [] : v);

/**
 * Cache the EN tables needed to build the same records with official English strings.
 * @param {string[]} rels paths relative to `en/gamedata/`
 * @returns {Promise<boolean>} false when offline or the source is unavailable (callers fall back to MT)
 */
export async function ensureEnTables(rels, { log } = {}) {
  try {
    await mkdir(EN_CACHE, { recursive: true });
    for (const rel of rels) {
      const abs = path.join(EN_CACHE, rel);
      if (existsSync(abs)) continue;
      await mkdir(path.dirname(abs), { recursive: true });
      let lastErr;
      for (let attempt = 1; attempt <= 3 && !existsSync(abs); attempt++) {
        try {
          log?.(`[i18n] downloading official EN ${rel}${attempt > 1 ? ` (attempt ${attempt})` : ''}…`);
          const res = await fetch(EN_BASE + rel, { signal: AbortSignal.timeout(180_000) });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const obj = JSON.parse(await res.text(), emptyToArray);
          const tmp = `${abs}.tmp-${process.pid}`;
          await writeFile(tmp, JSON.stringify(obj));
          await rename(tmp, abs);
        } catch (e) { lastErr = e; }
      }
      if (!existsSync(abs)) { log?.(`[i18n] official EN ${rel} unavailable: ${lastErr?.message || 'unknown error'}`); return false; }
    }
    return true;
  } catch (e) { log?.(`[i18n] official EN cache unavailable: ${e.message}`); return false; }
}

export function readEnTable(rel) { return readJson(path.join(EN_CACHE, rel), null); }
