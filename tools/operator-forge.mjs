#!/usr/bin/env node
// tools/operator-forge.mjs — incremental "add an operator" pipeline used by the in-game Operator Forge page.
//
// The wiki supplies the human-facing identity (page title, filename, faction hints); the authoritative engine fields
// come from the official Kengxxiao tables via the same helpers that build the whole game. This module:
//   1. resolves a wiki.gg page (including redirects and names such as "Amiya (Guard)") to a char_* id;
//   2. builds a normal/elite chess pair with the requested tier, bonds, garrisons, skill and module;
//   3. downloads only that operator's art/Spine (and, on request, wiki.gg voice lines) into public/assets and patches
//      data/assets.json;
//   4. writes data/custom-operators.json so a later `npm run build-data` cannot silently remove the operator.
//
// Import-safe: no CLI side effects. `node tools/operator-forge.mjs "Weedy" --tier 4` prints a JSON preview.

import { randomUUID } from 'node:crypto';
import { readFile, writeFile, mkdir, rename, stat, rm } from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FULL_RANK } from '../shared/potential.js';
import { FORGE_LAYER_BATTLE_KEY, FORGE_LAYER_ROUND_KEY } from '../shared/forge-counter-grammar.js';
import { compileGarrisonEffects } from '../shared/garrison-effect-compiler.js';
import { compileGarrisonBlocks } from '../shared/attribute-blocks.js';
import {
  applyShippedMemberships, resolveShippedPair, stripShippedMemberships,
} from '../shared/shipped-forge-overlay.js';
import { RETIRED_PRESET_CHESS_IDS } from '../shared/forge-preset-ids.js';
import { validateCustomOperators } from '../shared/forge-overlay-validate.js';
import {
  loadGamedata, loadResearch, buildChess, buildTokens, phaseIdx,
  operatorAttackAnims, operatorBeginAnims,
} from './build-data.mjs';
import { RAW, joinUrl, safeName, urlBase, urlDir, encodePath } from './assets/sources.mjs';
import { kindOf } from './assets/formats.mjs';
import { Downloader } from './assets/downloader.mjs';
import { collectLeaves, downloadLeaves, resolveTemplate, contentHash, MANIFEST_VERSION } from './assets/manifest.mjs';
import { processModels } from './assets/spine.mjs';
import { skelParserAvailable } from './assets/skel.mjs';
import { VOICE_BATTLE_SLOTS } from './assets/audio.mjs';
import {
  HAN, FORGE_LANGS, displayStrings, displayNameStrings, loadDictionaries, buildForgeDataOverlay,
  mergeCustomI18n, mergeForgeDataOverlays, ensureEnTables, readEnTable, translateStrings,
} from './operator-forge-i18n.mjs';
import {
  FORGE_VOICE_TREES, normalizeForgeVoiceLang, fetchWikiDialogue, parseDialogueHtml,
  buildWikiVoiceTemplate, mergeWikiVoicePatch,
} from './operator-forge-voice.mjs';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WIKI_API = 'https://arknights.wiki.gg/api.php';
const DATA_DIR = join(ROOT, 'data');
const ASSETS_DIR = join(ROOT, 'public', 'assets');
const CACHE_DIR = join(ROOT, '.cache');

// ---------------------------------------------------------------------------------------------------
// small JSON helpers
// ---------------------------------------------------------------------------------------------------

const readJson = async (p, fallback = null) => {
  try { return JSON.parse(await readFile(p, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
};
const writeJson = async (p, value, indent = 0) => {
  await mkdir(dirname(p), { recursive: true });
  const tmp = `${p}.tmp-${process.pid}-${randomUUID()}`;
  await writeFile(tmp, JSON.stringify(value, null, indent) + '\n');
  await rename(tmp, p);
};
const uniq = (list) => [...new Set((list || []).filter((x) => x !== null && x !== undefined && x !== ''))];
const langKey = (lang) => lang.replace(/-(\w)/g, (_, c) => c.toUpperCase()).replace(/^./, (c) => c.toUpperCase());
const num = (v, d = null) => (Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : d);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, num(v, lo) || lo));

// ---------------------------------------------------------------------------------------------------
// wiki.gg parsing
// ---------------------------------------------------------------------------------------------------

async function wikiApi(params) {
  const url = new URL(WIKI_API);
  for (const [k, v] of Object.entries({ format: 'json', formatversion: '2', origin: '*', ...params })) url.searchParams.set(k, v);
  const res = await fetch(url, { headers: { 'user-agent': 'stronghold-protocol-operator-forge/1.0' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`wiki API HTTP ${res.status}`);
  const json = await res.json();
  if (json.error) throw new Error(json.error.info || json.error.code || 'wiki API error');
  return json;
}

/** Search operator pages. Titles with (), /, · and other punctuation are passed verbatim via URLSearchParams. */
export async function searchWiki(query, limit = 8) {
  const j = await wikiApi({ action: 'query', list: 'search', srsearch: query, srnamespace: '0', srlimit: String(limit), srprop: '' });
  return (j.query?.search || []).map((r) => r.title).filter(Boolean);
}

/** Fetch the wikitext of one title, following MediaWiki redirects (the source of the "special name" cases). */
export async function getWikiPage(title) {
  const j = await wikiApi({
    action: 'query', prop: 'revisions', rvprop: 'content|timestamp', rvslots: 'main',
    redirects: '1', titles: title,
  });
  const page = (j.query?.pages || [])[0];
  if (!page || page.missing) return null;
  const wikitext = page.revisions?.[0]?.slots?.main?.content ?? page.revisions?.[0]?.content ?? '';
  return { title: page.title, originalTitle: title, wikitext, redirectedFrom: j.query?.redirects?.[0]?.from || null };
}

/** Find one balanced top-level {{name ...}} template (nested templates are kept inside the returned slice). */
export function findWikiTemplate(src, name) {
  const text = String(src || '');
  const re = new RegExp(`\\{\\{\\s*${name}\\b`, 'ig');
  let m;
  while ((m = re.exec(text))) {
    let depth = 0;
    for (let i = m.index; i < text.length; i++) {
      if (text.startsWith('{{', i)) { depth++; i++; }
      else if (text.startsWith('}}', i)) {
        depth--; i++;
        if (depth === 0) return text.slice(m.index, i + 1);
      }
    }
  }
  return null;
}

/** Split a template body into its top-level `key = value` parameters. */
export function parseTemplateParams(template) {
  if (!template) return {};
  const body = String(template).replace(/^\{\{\s*[^{}|\n]+\s*/, '').replace(/\}\}$/, '');
  const parts = [];
  let depth = 0, link = 0, start = 0;
  for (let i = 0; i < body.length; i++) {
    if (body.startsWith('<!--', i)) { const end = body.indexOf('-->', i + 4); if (end >= 0) { i = end + 2; continue; } }
    if (body.startsWith('{{', i)) { depth++; i++; continue; }
    if (body.startsWith('}}', i)) { depth--; i++; continue; }
    if (body.startsWith('[[', i)) { link++; i++; continue; }
    if (body.startsWith(']]', i)) { link--; i++; continue; }
    if (body[i] === '|' && depth === 0 && link === 0) { parts.push(body.slice(start, i)); start = i + 1; }
  }
  parts.push(body.slice(start));
  const out = {};
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim().toLowerCase();
    if (!key) continue;
    out[key] = cleanWikiValue(part.slice(eq + 1));
  }
  return out;
}

function cleanWikiValue(v) {
  return String(v || '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]+)\]\]/g, '$1')
    .replace(/\[https?:\/\/\S+\s+([^\]]+)\]/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/'''+?/g, '')
    .trim();
}

/** Identity hints extracted from the operator's wiki page. */
export function extractWikiInfo(wikitext, title) {
  const infoTemplate = findWikiTemplate(wikitext, 'Operator info') || findWikiTemplate(wikitext, 'Operator infobox');
  const info = parseTemplateParams(infoTemplate);
  const filename = (info.filename || info.file || (String(wikitext).match(/\bfilename\s*=\s*([^\n|}]+)/i) || [])[1] || '').trim();
  const faction = uniq(String(info.faction || info.factions || info.camp || '')
    .split(/[,，、;；/]/).map((s) => cleanWikiValue(s)).filter(Boolean));
  const skills = [...String(wikitext).matchAll(/\{\{\s*Skill[\s _]*(?:head|cell|icon)[^}]*?\|\s*(?:name|skill)\s*=\s*([^|}]+)/gi)]
    .map((m) => cleanWikiValue(m[1])).filter(Boolean);
  const modules = [...String(wikitext).matchAll(/\{\{\s*Operator\s+module\b([\s\S]*?)\}\}/gi)]
    .map((m) => parseTemplateParams(`{{${m[1]}}}`))
    .map((p) => ({ name: p.module || p.title || p.name || p.modulename || null, type: p.type || p.modtype || null }));
  return {
    title, displayName: cleanWikiValue(info.name) || String(title || '').split('/').pop().trim() || null,
    filename: filename || null, rarity: num(String(info.rarity || '').replace(/[^\d]/g, '')),
    class: cleanWikiValue(info.class || info.profession || null),
    branch: cleanWikiValue(info.branch || info.subclass || info.subprofession || null),
    faction, skills, modules,
  };
}

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Resolve a wiki query to a real char_* id, preferring the page's `filename` field. */
export async function resolveWikiOperator(query, { charTable = {}, pageTitle = null } = {}) {
  const rawTitle = String(pageTitle || query || '').trim();
  if (!rawTitle) throw new Error('missing operator name');
  const titles = pageTitle ? [rawTitle] : uniq([rawTitle, ...(await searchWiki(rawTitle).catch(() => []))]);
  const tried = [];
  for (const title of titles) {
    const page = await getWikiPage(title);
    if (!page) { tried.push({ title, error: 'page not found' }); continue; }
    const wiki = extractWikiInfo(page.wikitext, page.title);
    let charId = wiki.filename && charTable[wiki.filename] ? wiki.filename : null;
    // A char_* filename that is absent from character_table is a different operator variant (e.g. Amiya/Guard),
    // not a request to silently substitute the base operator: their skills/stats are not interchangeable.
    if (!charId && wiki.filename && !/^char_\d+_/.test(wiki.filename)) {
      const f = norm(wiki.filename);
      const hit = Object.keys(charTable).find((id) => norm(id) === f);
      if (hit) charId = hit;
    }
    if (!charId && !wiki.filename) {
      const n = norm(page.title);
      const hit = Object.entries(charTable).find(([, c]) => norm(c.appellation) === n || norm(c.name) === n);
      if (hit) charId = hit[0];
    }
    if (!charId && wiki.filename && /^char_\d+_/.test(wiki.filename)) {
      const err = new Error(`wiki filename ${wiki.filename} is not in the official character_table (operator variant unsupported)`);
      err.status = 400;
      err.tried = [...tried, { title: page.title, filename: wiki.filename }];
      throw err;
    }
    if (charId) return { ...wiki, title: page.title, originalTitle: rawTitle, redirectedFrom: page.redirectedFrom, charId, tried };
    tried.push({ title: page.title, filename: wiki.filename, error: 'filename did not match character_table' });
  }
  const err = new Error(`cannot map wiki query ${JSON.stringify(rawTitle)} to a char_* id`);
  err.status = 404;
  err.tried = tried;
  throw err;
}

// ---------------------------------------------------------------------------------------------------
// official data + record generation
// ---------------------------------------------------------------------------------------------------

async function loadTables() {
  const [activity, charTable, skillTable, rangeTable, uniequip, battleEquip] = await Promise.all([
    loadGamedata('excel/activity_table.json'), loadGamedata('excel/character_table.json'),
    loadGamedata('excel/skill_table.json'), loadGamedata('excel/range_table.json'),
    loadGamedata('excel/uniequip_table.json'), loadGamedata('excel/battle_equip_table.json'),
  ]);
  return { activity, charTable, skillTable, rangeTable, uniequip, battleEquip, ac: activity?.autoChessData || {} };
}

/** Pick an equippable skill index. Explicit choice wins; otherwise use the existing pool choice or the best E1-unlocked one. */
export function chooseSkillIndex(char, ac, requested, { phase = 1, level = null } = {}) {
  const skills = char?.skills || [];
  if (!skills.length) return 0;
  if (Number.isInteger(requested) && requested >= 0 && requested < skills.length) return requested;
  const existing = Object.values(ac?.charShopChessDatas || {}).find((s) => s?.charId && char && s.charId === char.__charId);
  if (existing && Number.isInteger(existing.defaultSkillIndex)) return existing.defaultSkillIndex;
  const max = level ?? char?.phases?.[phase]?.maxLevel ?? 1;
  let best = 0;
  skills.forEach((s, i) => {
    const c = s.unlockCond || {};
    if (Number.isInteger(c.phase) ? c.phase <= phase : phaseIdx(c.phase || 'PHASE_0') <= phase) {
      if ((c.level || 1) <= max) best = i;
    }
  });
  return best;
}

/** Module choices of a character: official uniequip ids with a real battle_equip phase. */
export function moduleOptions(charId, { uniequip = {}, battleEquip = {} } = {}) {
  const out = [];
  for (const id of uniequip.charEquip?.[charId] || []) {
    const meta = uniequip.equipDict?.[id];
    if (!meta || meta.type === 'INITIAL') continue;
    const phases = battleEquip[id]?.phases || [];
    const levels = phases.map((p) => num(p.equipLevel, 0)).filter((n) => n > 0);
    if (!levels.length) continue;
    out.push({
      id, name: meta.uniEquipName || id,
      type: `${meta.typeName1 || ''}${meta.typeName2 ? '-' + meta.typeName2 : ''}`,
      maxLevel: Math.max(...levels),
    });
  }
  return out.sort((a, b) => String(a.type).localeCompare(String(b.type), 'en', { numeric: true }));
}

/**
 * Allocate a fresh `_a`/`_b` pair without colliding with pool, hidden or DIY ids. Never reuses a
 * retired preset id (RETIRED_PRESET_CHESS_IDS), an id reserved by the custom overlay, or a suffix at
 * or below the persisted high-water mark — a deleted/tier-edited operator's id stays retired, so the
 * Loadout preset filter and stored v1 loadouts can never point at a different live operator.
 * @param {number|string} tier @param {object} [chess] current chess table
 * @param {{reservedIds?: Iterable<string>, highWater?: object}} [opts]
 */
export function allocateChessIds(tier, chess = {}, opts = {}) {
  const reserved = new Set([...(opts.reservedIds || []), ...RETIRED_PRESET_CHESS_IDS]);
  const hw = opts.highWater && typeof opts.highWater === 'object' ? opts.highWater : {};
  let nn = Math.max(0, Number(hw.byTier?.[tier]) || 0);
  const scan = (id) => {
    const m = /^chess_char_(\d+)_(\d+)_[ab]$/.exec(id || '');
    if (m && Number(m[1]) === Number(tier)) nn = Math.max(nn, Number(m[2]));
  };
  for (const id of Object.keys(chess)) scan(id);
  for (const id of reserved) scan(id);
  let identifier = Math.max(0, Number(hw.identifier) || 0);
  let sortId = Math.max(0, Number(hw.shopSortId) || 0);
  for (const rec of Object.values(chess)) {
    identifier = Math.max(identifier, num(rec.identifier, 0));
    sortId = Math.max(sortId, num(rec.shopSortId, 0));
  }
  // Same-tier edit of one's own pair: keep its ids (and identifier/shopSortId) instead of renumbering.
  // The caller has already verified the pair belongs to this operator at this tier; the footprint
  // removal frees the ids before the merge, so assertBuiltIdsFree still passes downstream.
  const reuse = opts.reuse;
  if (reuse?.baseId && reuse?.goldenId
    && new RegExp(`^chess_char_${Number(tier)}_\\d+_a$`).test(reuse.baseId)
    && new RegExp(`^chess_char_${Number(tier)}_\\d+_b$`).test(reuse.goldenId)) {
    const id0 = num(reuse.identifier, 0) || identifier + 1;
    return {
      baseId: reuse.baseId, goldenId: reuse.goldenId,
      identifier: id0, goldenIdentifier: num(reuse.goldenIdentifier, 0) || id0 + 1,
      shopSortId: num(reuse.shopSortId, 0) || sortId + 1,
    };
  }
  let baseId, goldenId;
  do {
    nn += 1;
    const pad = String(nn).padStart(2, '0');
    baseId = `chess_char_${tier}_${pad}_a`; goldenId = `chess_char_${tier}_${pad}_b`;
  } while (reserved.has(baseId) || reserved.has(goldenId) || chess[baseId] || chess[goldenId]);
  return {
    baseId, goldenId,
    identifier: identifier + 1, goldenIdentifier: identifier + 2, shopSortId: sortId + 1,
  };
}

/** Monotonically raise custom.chessIdHighWater over the given records; never decreases (delete-safe). */
export function bumpChessIdHighWater(custom, records = []) {
  const hw = (custom.chessIdHighWater && typeof custom.chessIdHighWater === 'object') ? custom.chessIdHighWater : {};
  hw.byTier = hw.byTier && typeof hw.byTier === 'object' ? hw.byTier : {};
  for (const rec of records) {
    const m = /^chess_char_(\d+)_(\d+)_[ab]$/.exec(rec?.chessId || '');
    if (m) hw.byTier[m[1]] = Math.max(Number(hw.byTier[m[1]]) || 0, Number(m[2]));
    hw.identifier = Math.max(Number(hw.identifier) || 0, num(rec?.identifier, 0));
    hw.shopSortId = Math.max(Number(hw.shopSortId) || 0, num(rec?.shopSortId, 0));
  }
  custom.chessIdHighWater = hw;
  return hw;
}

/** Ids the allocator must never hand out again: every id the custom overlay or its history mentions. */
export function reservedCustomChessIds(custom) {
  const ids = new Set();
  if (!custom || typeof custom !== 'object') return ids;
  for (const id of Object.keys(custom.chess || {})) ids.add(id);
  for (const e of Object.values(custom.entries || {})) { if (e?.baseId) ids.add(e.baseId); if (e?.goldenId) ids.add(e.goldenId); }
  for (const id of Object.keys(custom.shippedReplacements || {})) ids.add(id);
  for (const up of Object.values(custom.shippedReplacements || {})) {
    for (const id of Object.keys(up?.replacement?.chess || {})) ids.add(id);
  }
  return ids;
}

/** Which existing bond ids could plausibly belong to this operator? (Wiki faction hints + official nation/team.) */
export function inferBonds(char, wiki, bonds = {}) {
  const hints = uniq([...(wiki?.faction || []), char?.nationId, char?.teamId, ...Object.keys(char?.nationId ? { [char.nationId]: 1 } : {})])
    .map(norm).filter(Boolean);
  return Object.values(bonds)
    .filter((b) => {
      const hay = uniq([b.bondId, b.name, b.effectName, ...(b.powerIdList || [])]).map(norm);
      return hay.some((h) => h && hints.some((x) => h.includes(x) || x.includes(h)));
    })
    .map((b) => b.bondId).slice(0, 6);
}

/** Build the two chess records using build-data's own helpers, with the required E1/S7 and E2/M3 statuses. */
export async function buildOperatorRecords({
  query: _query, charId, tier, bonds = [], garrisons = [], defaultSkillIndex = null, moduleId = null,
  wiki = null, charTableOverride = null, tablesOverride = null, garrisonRecords = {}, reuseExistingPair = false,
}) {
  const [tables, chessNow, bondsNow, garrisonsNow, assets07, customNow, customBondsNow] = await Promise.all([
    loadTables(), readJson(join(DATA_DIR, 'chess.json'), {}),
    readJson(join(DATA_DIR, 'bonds.json'), {}), readJson(join(DATA_DIR, 'garrisons.json'), {}),
    loadResearch('07-assets.json'),
    readJson(join(DATA_DIR, 'custom-operators.json'), {}),
    readJson(join(DATA_DIR, 'custom-bonds.json'), {}),
  ]);
  // Bond Forge bonds are offered by /meta from the overlays before they reach bonds.json at a rebuild;
  // a picked bond must survive into the record, and an unknown one must fail loudly, not be dropped.
  const bondTable = { ...(customBondsNow?.bonds || {}), ...(customNow?.bonds || {}), ...bondsNow };
  for (const [id, rec] of Object.entries(bondTable)) if (!rec.bondId) rec.bondId = id;
  const garrisonTable = { ...(customNow?.garrisonRecords || {}), ...garrisonsNow };
  // Authored garrison records are not in data/garrisons.json until Apply; let the generated pair reference them now.
  const garrisonsForBuild = { ...garrisonsNow, ...garrisonRecords };
  // The translation pass rebuilds the same pair with official EN tables; everything else stays the CN data.
  const src = tablesOverride ? { ...tables, ...tablesOverride } : tables;
  const { activity, charTable, skillTable, rangeTable, uniequip, battleEquip, ac } = src;
  const char = charTableOverride || charTable[charId];
  if (!char) throw new Error(`char ${charId} not found in character_table`);
  char.__charId = charId; // private hint for chooseSkillIndex
  // An edit at the same tier reuses the operator's existing pair ids: renumbering would orphan every
  // chessId-keyed reference (stored loadouts, overlays, lookups) even though nothing about the
  // operator's identity changed. A tier change still allocates fresh ids (the tier is in the id).
  const prevEntry = customNow?.entries?.[charId];
  const prevBase = prevEntry?.baseId ? customNow.chess?.[prevEntry.baseId] : null;
  const prevGolden = prevEntry?.goldenId ? customNow.chess?.[prevEntry.goldenId] : null;
  const reuse = reuseExistingPair && prevEntry && Number(prevEntry.tier) === Number(tier)
    && prevBase?.charId === charId && prevGolden?.charId === charId
    ? {
      baseId: prevEntry.baseId, goldenId: prevEntry.goldenId,
      identifier: prevBase.identifier, goldenIdentifier: prevGolden.identifier, shopSortId: prevBase.shopSortId,
    } : null;
  const ids = allocateChessIds(tier, chessNow, {
    reservedIds: reservedCustomChessIds(customNow), highWater: customNow?.chessIdHighWater, reuse,
  });
  const e1 = char.phases?.[1] || char.phases?.[char.phases.length - 1] || {};
  const e2 = char.phases?.[2] || e1;
  const mods = moduleOptions(charId, { uniequip, battleEquip });
  const pickedMod = moduleId === 'none' ? null : mods.find((m) => m.id === moduleId) || mods[0] || null;
  const sIdx = chooseSkillIndex(char, ac, defaultSkillIndex, { phase: 1, level: e1.maxLevel || 1 });
  const unknownBonds = uniq(bonds).filter((b) => !bondTable[b]);
  if (unknownBonds.length) throw new Error(`unknown bond id(s): ${unknownBonds.join(', ')}`);
  const bondIds = uniq(bonds);
  const unknownGarrisons = uniq(garrisons).filter((g) => !garrisonsForBuild[g] && !garrisonTable[g]);
  if (unknownGarrisons.length) throw new Error(`unknown garrison id(s): ${unknownGarrisons.join(', ')}`);
  const garrisonIds = uniq(garrisons).filter((g) => garrisonsForBuild[g] || garrisonTable[g]);
  const normalStatus = { evolvePhase: 1, charLevel: e1.maxLevel || 1, skillLevel: 7, equipLevel: 0 };
  const goldenStatus = { evolvePhase: 2, charLevel: e2.maxLevel || normalStatus.charLevel, skillLevel: 10, equipLevel: pickedMod?.maxLevel || 0 };

  const act = {
    charChessDataDict: {
      [ids.baseId]: {
        isGolden: false, identifier: ids.identifier, bondIds, garrisonIds, upgradeNum: 3,
        upgradeChessId: ids.goldenId, status: normalStatus,
      },
      [ids.goldenId]: {
        isGolden: true, identifier: ids.goldenIdentifier, bondIds, garrisonIds, upgradeNum: 3,
        upgradeChessId: ids.goldenId, status: goldenStatus,
      },
    },
    chessNormalIdLookupDict: { [ids.goldenId]: ids.baseId },
    charShopChessDatas: {
      [ids.baseId]: {
        chessLevel: Number(tier), chessType: 'PRESET', isHidden: false,
        shopLevelSortId: ids.shopSortId, charId, defaultSkillIndex: sIdx,
        defaultUniEquipId: pickedMod?.id || null, goldenChessId: ids.goldenId,
        // The 0.3.3 builder also emits backup-unit provenance; keep the stand-in row complete.
        backupCharId: charId, backupCharSkillIndex: sIdx,
        backupCharUniEquipId: pickedMod?.id || null,
      },
    },
    shopCharChessInfoData: activity?.autoChessData?.shopCharChessInfoData || {},
    diyChessDict: {},
  };
  const ctx = {
    act, ac, charTable, skillTable, rangeTable, uniequip, battleEquip,
    research: { assets: { operators: { ...(assets07?.operators || {}), [charId]: assets07?.operators?.[charId] || {} } } },
    stageIds: [], levels: {},
    // The fork builds every chess at every potential rank; forge records must match the shipped full-rank data.
    potRank: FULL_RANK,
    officialTriggers: null,
    manifest: await readJson(join(DATA_DIR, 'assets.json'), null),
  };
  const built = buildChess(ctx);
  const normal = built.chess[ids.baseId];
  const golden = built.chess[ids.goldenId];
  if (!normal || !golden) throw new Error('failed to build the custom chess pair');

  // Wiki is authoritative for the display name; official fields stay for engine/rules compatibility.
  const displayName = wiki?.displayName || char.appellation || char.name;
  for (const rec of [normal, golden]) {
    rec.name = displayName;
    rec.sourceName = char.name;
    rec.wikiTitle = wiki?.title || null;
    rec.custom = true;
  }
  // Explicit post-checks: the engine must never receive a different skill/module than the one shown in the UI.
  const wantedSkill = char.skills?.[sIdx]?.skillId;
  if (wantedSkill) {
    if (normal.skill?.skillId !== wantedSkill || golden.skill?.skillId !== wantedSkill) {
      throw new Error(`skill mismatch: expected ${wantedSkill}, got ${normal.skill?.skillId}`);
    }
  } else if (normal.skill || golden.skill) {
    throw new Error('skill mismatch: the operator has no skills but a chess skill was built');
  }
  if (pickedMod && golden.module?.id !== pickedMod.id) throw new Error(`module mismatch: expected ${pickedMod.id}`);
  if (!pickedMod && golden.module?.id) throw new Error('module mismatch: expected no module');

  const tokenAll = buildTokens(ctx, { [ids.baseId]: normal, [ids.goldenId]: golden }, built.tokenOwners, {});
  const tokens = {};
  for (const [id, rec] of Object.entries(tokenAll)) {
    if ((rec.owners || []).some((o) => o === ids.baseId || o === ids.goldenId)) tokens[id] = rec;
  }

  const skillOptions = (char.skills || []).map((s, i) => ({
    index: i, skillId: s.skillId,
    name: skillTable[s.skillId]?.levels?.[9]?.name || skillTable[s.skillId]?.levels?.[0]?.name || s.skillId,
    unlockPhase: s.unlockCond?.phase || 'PHASE_0', unlockLevel: s.unlockCond?.level || 1,
  }));
  return {
    records: { [ids.baseId]: normal, [ids.goldenId]: golden }, tokens,
    ids, charId, char, wiki, skillOptions, moduleOptions: mods,
    selectedSkillIndex: sIdx, selectedModuleId: pickedMod?.id || null,
    // Keep the raw UI choice: `none` and "auto" both end with selectedModuleId = null, but only the former must stay
    // module-less when the entry is edited later.
    moduleChoice: moduleId ?? 'auto',
    bondIds, garrisonIds, authoredGarrisons: garrisonRecords, tier: Number(tier), status: { normal: normalStatus, golden: goldenStatus },
    tables: { charTable, skillTable, rangeTable, uniequip, battleEquip },
  };
}

// ---------------------------------------------------------------------------------------------------
// translations (display only — the engine keeps the Chinese source strings)
// ---------------------------------------------------------------------------------------------------

function pairString(zh, en, out) {
  if (typeof zh !== 'string' || !HAN.test(zh)) return;
  if (typeof en !== 'string' || !en || HAN.test(en)) return;
  if (!out.has(zh)) out.set(zh, en);
}

/** Walk two structurally identical built values and pair every Chinese string with its English twin. */
function pairWalk(zh, en, out) {
  if (typeof zh === 'string') { pairString(zh, en, out); return; }
  if (!zh || typeof zh !== 'object') return;
  if (Array.isArray(zh)) {
    const arr = Array.isArray(en) ? en : [];
    zh.forEach((v, i) => pairWalk(v, arr[i], out));
    return;
  }
  for (const [k, v] of Object.entries(zh)) pairWalk(v, en && typeof en === 'object' ? en[k] : undefined, out);
}

/**
 * Official EN wording, paired by running the *same* build over the EN client tables (the approach used by
 * tools/i18n/official-en.mjs for all existing characters). Returns null when the EN data is unavailable, so the
 * caller can fall back to machine translation without ever failing a forge preview.
 */
async function officialEnTranslations(built, { log = () => {} } = {}) {
  const rels = [
    'excel/character_table.json', 'excel/skill_table.json',
    'excel/uniequip_table.json', 'excel/battle_equip_table.json',
  ];
  if (!await ensureEnTables(rels, { log })) return null;
  const [charTable, skillTable, uniequip, battleEquip] = await Promise.all(rels.map(readEnTable));
  if (!charTable?.[built.charId]) {
    log('[i18n] operator missing from official EN data; English falls back to automatic translation');
    return null;
  }
  let enBuilt;
  try {
    enBuilt = await buildOperatorRecords({
      query: built.wiki?.originalTitle, charId: built.charId, tier: built.tier,
      bonds: built.bondIds, garrisons: built.garrisonIds,
      defaultSkillIndex: built.selectedSkillIndex, moduleId: built.selectedModuleId,
      wiki: built.wiki, charTableOverride: charTable[built.charId],
      tablesOverride: { charTable, skillTable, uniequip, battleEquip },
    });
  } catch (e) {
    log(`[i18n] official EN build failed, falling back: ${e.message}`);
    return null;
  }
  const pairs = new Map();
  for (const [id, rec] of Object.entries(built.records || {})) pairWalk(rec, enBuilt.records?.[id], pairs);
  for (const [id, tok] of Object.entries(built.tokens || {})) pairWalk(tok, enBuilt.tokens?.[id], pairs);
  (built.skillOptions || []).forEach((s, i) => pairString(s?.name, enBuilt.skillOptions?.[i]?.name, pairs));
  for (const m of built.moduleOptions || []) {
    const em = (enBuilt.moduleOptions || []).find((x) => x.id === m.id);
    pairString(m?.name, em?.name, pairs);
    pairString(m?.type, em?.type, pairs);
  }
  pairString(built.char?.name, charTable[built.charId]?.name, pairs);
  pairString(built.char?.appellation, charTable[built.charId]?.appellation, pairs);
  return Object.fromEntries(pairs);
}

/**
 * Build the { zh: text } entries for every interface language. Existing dictionary entries are reused verbatim;
 * EN prefers the official client text, VI uses the author's exact Attribute sentence where one exists, and the other
 * packs use the same glossary-constrained automatic path that EN/VI already use. No source game data string changes.
 */
export async function buildTranslations(built, { log = () => {} } = {}) {
  const strings = displayStrings(built);
  const nameStrings = new Set(displayNameStrings(built));
  const dicts = await loadDictionaries();
  // [FORGE] A Garrison/Attribute sentence is authored in Vietnamese: never send its canonical Chinese code label to
  // the machine translator and never replace the author's line with a guessed translation.
  const authoredVi = {};
  for (const g of Object.values(built?.authoredGarrisons || {})) {
    if (typeof g.desc === 'string' && typeof g.forgeText === 'string' && g.forgeText.trim()) authoredVi[g.desc] = g.forgeText.trim();
  }
  const official = await officialEnTranslations(built, { log });
  const officialKeys = new Set(Object.keys(official || {}));
  const machine = {};
  for (const lang of FORGE_LANGS) {
    const dict = dicts[lang];
    const authored = lang === 'vi' ? authoredVi : {};
    const known = new Set([...Object.keys(dict), ...Object.keys(authored), ...(lang === 'en' ? officialKeys : [])]);
    machine[lang] = await translateStrings(strings.filter((s) => !known.has(s)), lang, { dict, log });
  }

  const translations = Object.fromEntries(FORGE_LANGS.map((lang) => [lang, {}]));
  const fallback = Object.fromEntries(FORGE_LANGS.map((lang) => [lang, []]));
  for (const s of strings) {
    for (const lang of FORGE_LANGS) {
      const dict = translations[lang];
      if (machine[lang][s]) dict[s] = machine[lang][s];
      if (dicts[lang][s]) dict[s] = dicts[lang][s];
      if (lang === 'en' && official?.[s]) dict[s] = official[s]; // official EN is the strongest layer
      if (lang === 'vi' && authoredVi[s]) dict[s] = authoredVi[s]; // the author's sentence wins in Vietnamese
      // Proper names stay in English in the VI game text (Exusiai, "Water Cannon Mode"…), exactly like the shipped
      // dictionary; MT would transliterate 温蒂 as "Wendy" and break that convention.
      if (lang === 'vi' && nameStrings.has(s) && translations.en[s]) dict[s] = translations.en[s];
      if (!dict[s] && translations.en[s]) { dict[s] = translations.en[s]; fallback[lang].push(s); }
    }
  }
  const stats = {
    strings: strings.length,
    officialEn: Object.keys(official || {}).length,
    machineEn: Object.keys(machine.en).length,
    machineVi: Object.keys(machine.vi).length,
    viFallbackEn: fallback.vi.length,
    unresolved: strings.filter((s) => !translations.vi[s] || HAN.test(translations.vi[s])).length,
  };
  log(`[i18n] ${stats.strings} Chinese strings · EN ${stats.officialEn} official / ${stats.machineEn} automatic · VI ${stats.machineVi} automatic${stats.viFallbackEn ? ` / ${stats.viFallbackEn} EN fallback` : ''}${stats.unresolved ? ` · ${stats.unresolved} unresolved` : ''}`);
  // The same dictionaries also feed a path-keyed overlay, so the localized record (detail panel, tName, ticker)
  // reads the translated text instead of only the explicit t() call sites, in every selected interface language.
  const dataOverlay = Object.fromEntries(FORGE_LANGS.map((lang) => [lang, buildForgeDataOverlay(built, translations[lang], lang)]));
  return { ...translations, strings, stats, dataOverlay };
}

/**
 * Translations for shipped-operator Attribute lines. The only authored text is Vietnamese; the other packs are the
 * same glossary-constrained machine translation used by buildTranslations(), keyed by the canonical record label so
 * the game-data overlay can show the author's effect in the selected interface language. Offline runs leave the
 * existing dictionary entries alone instead of inventing text.
 */
export async function buildAuthoredTranslations(records = {}, { log = () => {}, root = ROOT } = {}) {
  const authored = Object.values(records).filter((r) => typeof r?.desc === 'string' && HAN.test(r.desc));
  const strings = [...new Set(authored.map((r) => r.desc))];
  const zhToVi = await loadZhToViBondNames(root);
  const authoredVi = Object.fromEntries(authored.filter((r) => typeof r.forgeText === 'string' && r.forgeText.trim())
    .map((r) => [r.desc, localizeAuthoredBondNames(r.forgeText.trim(), zhToVi)]));
  const dicts = await loadDictionaries({ root });
  const machine = {};
  for (const lang of FORGE_LANGS) {
    const known = new Set([...Object.keys(dicts[lang]), ...(lang === 'vi' ? Object.keys(authoredVi) : [])]);
    machine[lang] = strings.length
      ? await translateStrings(strings.filter((s) => !known.has(s)), lang, { dict: dicts[lang], log })
      : {};
  }
  // Only the authored labels are returned: a shipped edit must not copy the whole interface pack into custom-i18n.
  const translations = Object.fromEntries(FORGE_LANGS.map((lang) => [lang, {}]));
  for (const lang of FORGE_LANGS) {
    for (const s of strings) {
      if (machine[lang][s]) translations[lang][s] = machine[lang][s];
      if (dicts[lang][s]) translations[lang][s] = dicts[lang][s];
      if (lang === 'vi' && authoredVi[s]) translations[lang][s] = authoredVi[s];
      // JA/KO fall back to EN in their language packs, so an EN value here keeps the same visible result. zh-TW has no
      // fallback: leave the canonical Chinese label instead of showing English in a Chinese-language interface.
      if (!translations[lang][s] && (lang === 'ja' || lang === 'ko') && translations.en[s]) translations[lang][s] = translations.en[s];
    }
  }
  return translations;
}

/**
 * Rebuild the five-language data overlays from the persisted forge dictionaries. The authoritative inputs are the
 * authored garrison records in data/custom-operators.json and the per-operator dictionaries in data/custom-i18n.json;
 * this never guesses a gameplay value. Missing Japanese/Korean/Traditional Chinese labels go through the same
 * glossary-constrained translator as a live preview, then stay in custom-i18n.json so later runs are offline and stable.
 * Existing chess/token overlay leaves are preserved: only the authored garrison leaves are refreshed here.
 */
export async function regenerateForgeI18n({ root = ROOT, log = () => {} } = {}) {
  const customPath = join(root, 'data', 'custom-operators.json');
  const customI18nPath = join(root, 'data', 'custom-i18n.json');
  const customI18n = await readJson(customI18nPath, null);
  if (!customI18n || typeof customI18n !== 'object') throw new Error('data/custom-i18n.json is missing');
  const custom = await readJson(customPath, {});
  customI18n.dataOverlays ||= {};
  for (const lang of FORGE_LANGS) customI18n[lang] ||= {};
  // Stale dictionary entries (their authored record was edited away) keep polluted flat-pack values
  // alive through the merge below; sanitize the whole vi dictionary, not only live records.
  const zhToViBondNames = await loadZhToViBondNames(root);
  for (const k of Object.keys(customI18n.vi)) customI18n.vi[k] = localizeAuthoredBondNames(customI18n.vi[k], zhToViBondNames);

  const authored = Object.values(custom.garrisonRecords || {})
    .filter((r) => typeof r?.desc === 'string' && HAN.test(r.desc));
  let translated = 0;
  let overlays = 0;
  for (const [key, perLang] of Object.entries(customI18n.dataOverlays)) {
    if (!perLang || typeof perLang !== 'object') continue;
    const owner = key.startsWith('shipped:') ? key.slice('shipped:'.length) : key;
    const records = authored.filter((r) => (r.forgeCharId && r.forgeCharId === owner)
      || (!r.forgeCharId && (r.owners || []).includes(owner)));
    if (!records.length) continue;
    overlays += 1;
    for (const lang of FORGE_LANGS) {
      const dict = customI18n[lang];
      const strings = [...new Set(records.map((r) => r.desc))];
      const todo = strings.filter((s) => !dict[s]);
      if (lang === 'vi') {
        for (const r of records) if (typeof r.forgeText === 'string' && r.forgeText.trim()) dict[r.desc] = localizeAuthoredBondNames(r.forgeText.trim(), zhToViBondNames);
      } else if (todo.length) {
        Object.assign(dict, await translateStrings(todo, lang, { dict, log }));
        translated += Object.keys(dict).filter((s) => todo.includes(s)).length;
      }
      const recordMap = Object.fromEntries(records.map((r) => [r.garrisonId || r.id, r]));
      const rebuilt = buildForgeDataOverlay({ authoredGarrisons: recordMap }, dict, lang);
      const old = perLang[lang] || {};
      perLang[lang] = {
        version: rebuilt.version,
        lang,
        meta: rebuilt.meta,
        names: { ...(old.names || {}), ...(rebuilt.names || {}) },
        // Replace, not merge: a removed authored line must not leave a stale overlay (nor an array-index key).
        files: { ...(old.files || {}), garrisons: rebuilt.files?.garrisons || {} },
      };
    }
  }

  customI18n.updatedAt = new Date().toISOString();
  for (const lang of FORGE_LANGS) {
    const packPath = join(root, 'public', 'i18n', `${lang}.json`);
    const pack = await readJson(packPath, {});
    await writeJson(packPath, { ...pack, ...customI18n[lang] }, 2);
    const existingOverlay = await readJson(join(root, 'data', 'i18n', `forge.${lang}.json`), null);
    await writeJson(join(root, 'data', 'i18n', `forge.${lang}.json`), mergeForgeDataOverlays(customI18n, lang, existingOverlay), 1);
  }
  await writeJson(customI18nPath, customI18n, 1);
  const stats = { overlays, translated, languages: [...FORGE_LANGS] };
  log(`[forge-i18n] rebuilt ${overlays} overlay(s) in ${FORGE_LANGS.length} languages; ${translated} new translation(s)`);
  return stats;
}

// ---------------------------------------------------------------------------------------------------
// incremental assets
// ---------------------------------------------------------------------------------------------------

function localAlt(rel, urls, bytes) {
  const list = [].concat(urls || []).filter((u) => typeof u === 'string' && u);
  if (!list.length) return null;
  const a = { rel, urls: list, kind: kindOf(rel) };
  if (Number.isFinite(bytes) && bytes > 0) a.bytes = bytes;
  return a;
}
function leaf(...alts) {
  const list = alts.flat().filter((a) => a && a.urls && a.urls.length);
  return list.length ? { alts: list } : null;
}
function skelStem(urlOrName) {
  return safeName(String(urlBase(urlOrName) || '').replace(/\.skel$/i, ''));
}


async function headOk(url) {
  try {
    const r = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(12000), redirect: 'follow' });
    try { await r.body?.cancel(); } catch { /* ignore */ }
    return r.ok;
  } catch { return false; }
}

async function githubList(dir) {
  try {
    const url = `https://api.github.com/repos/fexli/ArknightsResource/contents/${encodePath(dir)}`;
    const r = await fetch(url, { headers: { 'user-agent': 'stronghold-protocol-operator-forge/1.0', accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) return [];
    const j = await r.json();
    return Array.isArray(j) ? j : [];
  } catch { return []; }
}

/** Discover Spine front/back URLs from research, the standard fexli paths, or the repository index. */
export async function discoverSpine(charId, existing = null) {
  const out = { front: null, back: null };
  const direct = (folder) => {
    const base = `${RAW.fexli}spine/${encodeURIComponent(charId)}/${encodeURIComponent(charId)}/${folder}/`;
    return {
      skel: [`${base}${encodeURIComponent(charId)}.skel`],
      atlas: [`${base}${encodeURIComponent(charId)}.atlas`],
      png: [`${base}${encodeURIComponent(charId)}.png`],
    };
  };
  const fromResearch = (rec) => {
    if (!rec) return null;
    const asList = (x) => (Array.isArray(x) ? x : [x]).map((v) => (typeof v === 'string' ? v : v?.url)).filter(Boolean);
    const skel = asList(rec.skel), atlas = asList(rec.atlas), png = asList(rec.png);
    return skel.length && atlas.length && png.length ? { skel, atlas, png } : null;
  };
  const front = fromResearch(existing?.front) || direct('Front');
  const back = fromResearch(existing?.back) || direct('Back');
  const ok = async (r) => r && (await headOk(r.skel[0]));
  let hasFront = await ok(front);
  let hasBack = await ok(back);

  if (!hasFront || !hasBack) {
    const root = await githubList(`spine/${charId}`);
    for (const child of root.filter((e) => e.type === 'dir')) {
      const folders = await githubList(`spine/${charId}/${child.name}`);
      for (const f of folders.filter((e) => e.type === 'dir' && /front|back|spine/i.test(e.name))) {
        const isBack = /back/i.test(f.name);
        if (isBack && hasBack) continue;
        if (!isBack && hasFront) continue;
        const files = await githubList(`spine/${charId}/${child.name}/${f.name}`);
        const pick = (ext) => files.filter((e) => e.type === 'file' && new RegExp(`\\${ext}$`, 'i').test(e.name)).map((e) => e.download_url);
        const r = { skel: pick('skel'), atlas: pick('atlas'), png: pick('png') };
        if (r.skel.length && r.atlas.length && r.png.length) {
          if (isBack) { out.back = r; hasBack = true; } else { out.front = r; hasFront = true; }
        }
      }
      if (hasFront && hasBack) break;
    }
  }
  if (hasFront) out.front = front;
  if (hasBack) out.back = back;
  return out;
}

/**
 * Optional voice pass: fetch the operator's wiki.gg `/Dialogue` page, download the real Ogg files behind its voice
 * buttons and return a manifest patch that appends them to the dubs' existing battle slots. A soft miss (no page,
 * no network, a missing dub) never fails the forge preview — the operator is playable without voice, as before.
 */
export async function installOperatorVoices({ built, dl, log = () => {}, voiceLang = 'all', voiceVariety = false }) {
  const charId = built.charId;
  const pick = normalizeForgeVoiceLang(voiceLang);
  const dialogue = await fetchWikiDialogue(built.wiki?.title || charId, { log });
  const empty = (error) => ({
    patch: {}, newFiles: new Set(),
    report: {
      enabled: true, wikiTitle: dialogue.title, error, rows: 0, extraRows: 0, slots: [], languages: [],
      files: 0, voiceLang: pick, voiceVariety: !!voiceVariety,
    },
  });
  if (dialogue.error) {
    log(`[voice] no wiki dialogue for ${charId}: ${dialogue.error}`);
    return empty(dialogue.error);
  }
  const rows = parseDialogueHtml(dialogue.html);
  if (!rows.length) {
    log(`[voice] no playable rows on ${dialogue.title}`);
    return empty('dialogue page has no voice rows');
  }
  const { template, nativeType, stats } = buildWikiVoiceTemplate({ charId, rows, voiceLang: pick, voiceVariety });
  if (!stats.rows) {
    log(`[voice] no battle rows on ${dialogue.title}`);
    return empty('dialogue page has no battle voice rows');
  }
  const leaves = collectLeaves(template);
  const downloadErrors = await downloadLeaves(leaves, dl, ASSETS_DIR, 'forge-voice');
  const resolved = resolveTemplate(template, {
    root: ASSETS_DIR, spine: new Map(), sourceOf: (rel) => dl.ledger.files[rel]?.url,
  });
  const current = await readJson(join(DATA_DIR, 'assets.json'), null);
  const patch = mergeWikiVoicePatch(resolved.value?.audio || {}, current?.audio || {}, charId, nativeType);
  if (resolved.files.size) log(`[voice] ${dialogue.title}: ${stats.rows} rows, ${stats.languages.join('/') || 'none'}, ${resolved.files.size} files`);
  return {
    patch, newFiles: resolved.files,
    report: {
      enabled: true, wikiTitle: dialogue.title, rows: stats.rows, extraRows: stats.extraRows,
      slots: stats.slots, languages: stats.languages, voiceLang: stats.voiceLang, voiceVariety: stats.voiceVariety,
      files: resolved.files.size, nativeType: nativeType || null,
      misses: resolved.misses, downloadErrors,
    },
  };
}

/** Build a partial asset plan for one operator, download it and return a manifest patch + research record. */
export async function installOperatorAssets({ built, voices = false, voiceLang = 'all', voiceVariety = false, log = () => {} }) {
  if (!skelParserAvailable()) throw new Error('@pixi-spine/runtime-3.8 is missing ? run `npm install` first');
  const { charId, char, selectedSkillIndex } = built;
  const operations = await loadResearch('07-assets.json');
  const existing = operations?.operators?.[charId] || null;
  // Ownership guard: a complete manifest entry already on disk belongs to the shipped operator of
  // the same charId — reuse it verbatim instead of re-downloading/re-processing its art (preview
  // runs before any backup exists). Missing required fields fall through to the normal install.
  const manifestNow = await readJson(join(DATA_DIR, 'assets.json'), {});
  const reusableEntry = manifestNow?.chars?.[charId];
  const reusable = !!(reusableEntry?.avatar && reusableEntry?.portrait && reusableEntry?.spine?.front);
  const spine = await discoverSpine(charId, existing?.battleSpine);
  const skillIndices = uniq([selectedSkillIndex, ...(char.skills || []).map((_, i) => i)]).sort((a, b) => a - b);
  const sub = char.subProfessionId;
  const subUrl = existing?.subProfessionIcon || joinUrl(RAW.aa2, `arts/ui/subprofessionicon/sub_${sub}_icon.png`);
  /** @type {Map<string, any>} */
  const models = new Map();
  const addModel = (key, def) => { if (!models.has(key)) models.set(key, { key, ...def }); return { model: key }; };
  const fexliModel = (key, dir, rec, indices) => {
    if (!rec) return null;
    const stem = skelStem(rec.skel[0]);
    const preferred = (list, wanted) => {
      const hit = list.find((u) => safeName(urlBase(u)) === wanted);
      return hit ? [hit, ...list.filter((u) => u !== hit)] : list;
    };
    return addModel(key, {
      kind: 'op', dir, pma: false, skillIndices: indices, baseUrl: urlDir(rec.atlas[0]),
      skel: localAlt(`${dir}${stem}.skel`, rec.skel),
      atlas: { ...localAlt(`${dir}${stem}.atlas`, rec.atlas), mutable: true },
      pngs: [localAlt(`${dir}${safeName(urlBase(preferred(rec.png, stem + '.png')[0]))}`, preferred(rec.png, stem + '.png'))],
    });
  };

  const template = { chars: {}, skills: {}, skillsById: {}, prof: { sub: {} } };
  const c = {};
  c.avatar = leaf(localAlt(`char/avatar/${charId}.png`, existing?.avatar?.e0e1?.url || joinUrl(RAW.yuanyan, `avatar/${charId}.png`), existing?.avatar?.e0e1?.bytes));
  if (existing?.avatar?.e2?.url || (char.phases || []).length >= 3) {
    c.avatarE2 = leaf(localAlt(`char/avatar/${charId}_2.png`, existing?.avatar?.e2?.url || joinUrl(RAW.yuanyan, `avatar/${charId}_2.png`), existing?.avatar?.e2?.bytes));
  }
  c.portrait = leaf(localAlt(`char/portrait/${charId}_1.png`, existing?.portrait?.e0e1?.url || joinUrl(RAW.yuanyan, `portrait/${charId}_1.png`), existing?.portrait?.e0e1?.bytes));
  if (existing?.portrait?.e2?.url || (char.phases || []).length >= 3) {
    c.portraitE2 = leaf(localAlt(`char/portrait/${charId}_2.png`, existing?.portrait?.e2?.url || joinUrl(RAW.yuanyan, `portrait/${charId}_2.png`), existing?.portrait?.e2?.bytes));
  }
  c.spine = {};
  const front = reusable ? null : fexliModel(`op:${charId}:front`, `spine/op/${charId}/front/`, spine.front, skillIndices);
  const back = reusable ? null : fexliModel(`op:${charId}:back`, `spine/op/${charId}/back/`, spine.back, skillIndices);
  if (front) c.spine.front = front;
  if (back) c.spine.back = back;
  template.chars[charId] = c;

  const skillResearch = [];
  for (const i of skillIndices) {
    const s = (char.skills || [])[i];
    if (!s?.skillId) continue;
    const iconId = built.tables.skillTable[s.skillId]?.iconId || s.skillId;
    const url = joinUrl(RAW.yuanyan, `skill/skill_icon_${iconId}.png`);
    template.skills[iconId] = leaf(localAlt(`skill/${safeName(iconId)}.png`, url));
    template.skillsById[s.skillId] = iconId;
    skillResearch.push({ index: i, skillId: s.skillId, iconId, icon: { url, bytes: existing?.skills?.find((k) => k.skillId === s.skillId)?.icon?.bytes || null } });
  }
  template.prof.sub[sub] = leaf(localAlt(`prof/sub/${safeName(sub)}.png`, subUrl));

  const leaves = collectLeaves(template);
  const dl = new Downloader({ root: ASSETS_DIR, ledgerPath: join(CACHE_DIR, 'assets-ledger.json'), concurrency: 8, log });
  await dl.loadLedger();
  const downloadErrors = await downloadLeaves(leaves, dl, ASSETS_DIR, 'forge');
  // processModels rewrites its cache with only the models it was given: seed a private copy from the
  // global cache, then merge the result back so a full `fetch-assets` run does not re-parse every model.
  const spineCache = join(CACHE_DIR, 'spine-info.json');
  const forgeCache = join(CACHE_DIR, 'operator-forge', 'spine-info.json');
  await mkdir(dirname(forgeCache), { recursive: true });
  const oldCache = await readJson(spineCache, {}) || {};
  await writeJson(forgeCache, oldCache);
  const spineInfo = await processModels(models, {
    root: ASSETS_DIR, dl, cachePath: forgeCache, download: true, log,
  });
  const newCache = await readJson(forgeCache, {}) || {};
  await writeJson(spineCache, { ...oldCache, ...newCache });
  const resolved = resolveTemplate(template, {
    root: ASSETS_DIR, spine: spineInfo.entries, sourceOf: (rel) => dl.ledger.files[rel]?.url,
  });
  if (reusable) resolved.value.chars[charId] = cloneJson(reusableEntry);

  const required = [];
  if (!resolved.value.chars?.[charId]?.avatar) required.push(`${charId}.avatar`);
  if (!resolved.value.chars?.[charId]?.portrait) required.push(`${charId}.portrait`);
  if (!resolved.value.chars?.[charId]?.spine?.front) required.push(`${charId}.spine.front`);
  if (required.length) {
    const err = new Error(`required assets missing: ${required.join(', ')}`);
    err.report = { misses: resolved.misses, downloadErrors, spineProblems: spineInfo.problems };
    throw err;
  }

  const voiceInfo = voices ? await installOperatorVoices({ built, dl, log, voiceLang, voiceVariety })
    : { patch: {}, newFiles: new Set(), report: { enabled: false, rows: 0, extraRows: 0, languages: [], files: 0, voiceLang: normalizeForgeVoiceLang(voiceLang), voiceVariety: !!voiceVariety } };

  const patch = mergeJson(resolved.value, voiceInfo.patch);
  const newFiles = new Set([...resolved.files, ...voiceInfo.newFiles]);
  if (dl.dirty) await dl.saveLedger();

  const sizeOf = (rel) => { try { return statSync(join(ASSETS_DIR, rel)).size; } catch { return 0; } };
  const researchRecord = {
    name: char.name, rarity: `TIER_${char.rarity}`, profession: char.profession,
    subProfessionId: sub, nationId: char.nationId || null,
    avatar: { e0e1: { url: existing?.avatar?.e0e1?.url || joinUrl(RAW.yuanyan, `avatar/${charId}.png`), bytes: sizeOf(`char/avatar/${charId}.png`) } },
    portrait: { e0e1: { url: existing?.portrait?.e0e1?.url || joinUrl(RAW.yuanyan, `portrait/${charId}_1.png`), bytes: sizeOf(`char/portrait/${charId}_1.png`) } },
    skills: skillResearch.map((s) => ({ ...s, icon: { ...s.icon, bytes: sizeOf(`skill/${safeName(s.iconId)}.png`) } })),
    subProfessionIcon: subUrl,
    battleSpine: {},
    voice: voiceInfo.report,
  };
  if (resolved.value.chars[charId].avatarE2) researchRecord.avatar.e2 = { url: existing?.avatar?.e2?.url || joinUrl(RAW.yuanyan, `avatar/${charId}_2.png`), bytes: sizeOf(`char/avatar/${charId}_2.png`) };
  if (resolved.value.chars[charId].portraitE2) researchRecord.portrait.e2 = { url: existing?.portrait?.e2?.url || joinUrl(RAW.yuanyan, `portrait/${charId}_2.png`), bytes: sizeOf(`char/portrait/${charId}_2.png`) };
  for (const role of ['front', 'back']) {
    const src = role === 'front' ? spine.front : spine.back;
    if (!src || !resolved.value.chars[charId].spine[role]) continue;
    researchRecord.battleSpine[role] = {
      skel: { url: src.skel[0], bytes: 0 }, atlas: { url: src.atlas[0], bytes: 0 }, png: { url: src.png[0], bytes: 0 },
    };
    const modelEntry = spineInfo.entries.get(`op:${charId}:${role}`);
    if (modelEntry) {
      const rels = [modelEntry.skel, modelEntry.atlas, ...modelEntry.textures].map((u) => u.replace(/^\/assets\//, ''));
      researchRecord.battleSpine[role].skel.bytes = sizeOf(rels[0]);
      researchRecord.battleSpine[role].atlas.bytes = sizeOf(rels[1]);
      researchRecord.battleSpine[role].png.bytes = sizeOf(rels[2]);
    }
  }
  return {
    patch, researchRecord, newFiles,
    report: {
      misses: resolved.misses, fallbacks: resolved.fallbacks, downloadErrors,
      errors: dl.totals.error, spineProblems: spineInfo.problems, voice: voiceInfo.report,
    },
  };
}

// ---------------------------------------------------------------------------------------------------
// apply (atomic writes + overlay persistence)
// ---------------------------------------------------------------------------------------------------

function mergeJson(base, patch) {
  const out = Array.isArray(base) ? [...(base || [])] : { ...(base || {}) };
  for (const [k, v] of Object.entries(patch || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) out[k] = mergeJson(out[k], v);
    else out[k] = v;
  }
  return out;
}

function mergeAssetManifest(current, patch, { newFiles, assetsRoot, charId }) {
  const body = { ...(current || {}) };
  for (const k of ['version', 'hash', 'generator', 'stats']) delete body[k];
  const merged = mergeJson(body, patch);
  const hash = contentHash(merged);
  const stats = { ...(current?.stats || {}) };
  stats.chars = Object.keys(merged.chars || {}).length;
  stats.charsWithBack = Object.values(merged.chars || {}).filter((c) => c?.spine?.back).length;
  stats.skills = Object.keys(merged.skills || {}).length;
  for (const tree of FORGE_VOICE_TREES) stats[`${tree}Chars`] = Object.keys(merged.audio?.[tree] || {}).length;
  const already = !!current?.chars?.[charId];
  if (!already) {
    let bytes = 0;
    for (const rel of newFiles || []) { try { bytes += statSync(join(assetsRoot, rel)).size; } catch { /* ignore */ } }
    stats.files = (stats.files || 0) + [...(newFiles || [])].length;
    stats.bytes = (stats.bytes || 0) + bytes;
    stats.spineModels = (stats.spineModels || 0) + (merged.chars?.[charId]?.spine?.front ? (merged.chars[charId].spine.back ? 2 : 1) : 0);
  }
  return { version: MANIFEST_VERSION, hash, generator: 'tools/operator-forge.mjs', stats, ...merged };
}

function research03Records(built, assetInfo) {
  const out = [];
  for (const rec of Object.values(built.records)) {
    out.push({
      chessId: rec.chessId, baseChessId: rec.baseId, goldenChessId: rec.goldenId,
      isGolden: rec.isGolden, identifier: rec.identifier, tier: rec.tier,
      shopLevelSortId: rec.shopSortId, chessType: rec.chessType, isHidden: false,
      upgradeChessId: rec.upgradeChessId, upgradeNum: rec.upgradeNum,
      status: {
        evolvePhase: rec.status?.phase, charLevel: rec.status?.level,
        skillLevel: rec.status?.skillLevel, equipLevel: rec.status?.equipLevel || 0,
        favorPoint: 0, potentialRank: 0, trustPct: 0,
      },
      bondIds: rec.bonds, garrisonIds: rec.garrisonIds,
      charId: rec.charId, name: rec.name, sourceName: rec.sourceName,
      rarity: rec.rarity, profession: rec.profession, subProfessionId: rec.subProfessionId,
      position: rec.position, nationId: rec.nationId,
      defaultSkillIndex: rec.skill?.index ?? 0,
      skill: rec.skill, allSkills: (rec.skills || []).map((s) => ({ index: s.index, skillId: s.skillId, name: s.name })),
      module: rec.module, tokens: rec.tokens || [], custom: true,
      assets: rec.assets, wikiTitle: rec.wikiTitle || null,
      research: assetInfo?.researchRecord?.name || null,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------
// authored Garrison / Attribute text ([FORGE], operator side)
// ---------------------------------------------------------------------------------------------------

/** Fixed record fields for the authoritative effect keys the compiler may emit. */
const GARRISON_RECORD_KIND = Object.freeze({
  SERVER_ADD_BOND: { eventTypeDesc: '单次叠加', eventTypeIcon: 'icon_bond', battleRuneKey: null },
  // (fork) Record metadata from data/garrisons.json garrison_121_a / garrison_122_a / garrison_38_a / garrison_42_a /
  // garrison_43_a / garrison_08_a / garrison_120_a / garrison_21_a. The compiler only writes these keys when the authored
  // sentence matches the shipped-style wording for those records.
  SERVER_ADD_BOND_ROUND_COIN_COST: { eventTypeDesc: '持续叠加', eventTypeIcon: 'icon_bond', battleRuneKey: null },
  SERVER_ADD_REFRESH_CNT_MULTIPLIER_BOND_LAYER: { eventTypeDesc: '持续叠加', eventTypeIcon: 'icon_bond', battleRuneKey: null },
  act1autochess_gar_event_selfkillenemy: { eventTypeDesc: '持续叠加', eventTypeIcon: 'icon_bond', battleRuneKey: 'env_gbuff_new_with_verify' },
  act1autochess_gar_event_useskill: { eventTypeDesc: '持续叠加', eventTypeIcon: 'icon_bond', battleRuneKey: 'env_gbuff_new_with_verify' },
  GAIN_BUFF: { eventTypeDesc: '作战能力', eventTypeIcon: 'icon_battle', battleRuneKey: 'char_attribute_mul' },
  attr_common_global_buff: { eventTypeDesc: '作战能力', eventTypeIcon: 'icon_battle', battleRuneKey: 'env_gbuff_new_with_verify' },
  act1autochess_gar_eff_attrByBond: { eventTypeDesc: '作战能力', eventTypeIcon: 'icon_battle', battleRuneKey: 'env_gbuff_new_with_verify' },
  SERVER_GAIN_FREE_REFRESH_COUNT: { eventTypeDesc: '整备能力', eventTypeIcon: 'icon_gold', battleRuneKey: null },
  SERVER_ONCE_GOLD: { eventTypeDesc: '整备能力', eventTypeIcon: 'icon_gold', battleRuneKey: null },
  // [FORGE] Structured-block immediate funds (nextPrep timing still uses the shipped SERVER_ONCE_GOLD).
  forge_gar_event_gold_once: { eventTypeDesc: '整备能力', eventTypeIcon: 'icon_gold', battleRuneKey: null },
  // [ASSUMED] user OK 2026-11-28: Forge-only counter handler; metadata follows its target, the gameplay numbers do not.
  forge_gar_event_counter_gain: { eventTypeDesc: '作战能力', eventTypeIcon: 'icon_battle', battleRuneKey: 'env_gbuff_new_with_verify' },
  // [ASSUMED] user OK 2026-11-28: round-gained / battle-gained Alliance layers scaling a stat; no shipped record exists.
  forge_gar_event_round_layer_stat: { eventTypeDesc: '作战能力', eventTypeIcon: 'icon_battle', battleRuneKey: 'env_gbuff_new_with_verify' },
  forge_gar_event_battle_layer_stat: { eventTypeDesc: '作战能力', eventTypeIcon: 'icon_battle', battleRuneKey: 'env_gbuff_new_with_verify' },
});

const LAYER_STAT_KEYS = new Set([FORGE_LAYER_ROUND_KEY, FORGE_LAYER_BATTLE_KEY]);
const LAYER_STAT_BB = new Set(['atk', 'max_hp', 'def', 'attack_speed', 'res', 'sp_recovery_per_sec', 'hp_recovery_per_sec']);

/**
 * [ASSUMED] user OK 2026-11-28: reject a malformed Forge layer-stat record before it reaches data. The compiler is
 * the only producer, but this also protects direct API callers: no number, mode or alliance id is filled in here.
 */
function validateAuthoredLayerStat(effect, garrisonId) {
  if (!LAYER_STAT_KEYS.has(effect?.effectKey)) return;
  const bad = (message) => Object.assign(new Error(`${garrisonId}: ${message}`), { status: 400 });
  const mode = effect.bbStr?.mode;
  const key = effect.effectKey;
  if (effect.bbStr?.key !== key) throw bad('layer stat bbStr.key must match effectKey');
  if (key === FORGE_LAYER_BATTLE_KEY ? mode !== 'battle' : !['round', 'permanent'].includes(mode)) {
    throw bad('layer stat mode does not match effectKey');
  }
  if (effect.eventType !== 'IN_BATTLE') throw bad('layer stat must be an IN_BATTLE effect');
  if (!Number.isInteger(effect.bb?.divide_num) || effect.bb.divide_num <= 0) throw bad('layer stat step must be a positive integer');
  const bondIds = typeof effect.bbStr.bond_id === 'string' ? effect.bbStr.bond_id.split(',') : [];
  if (!bondIds.length || bondIds.some((id) => !/^[a-z0-9_-]+$/i.test(id))) throw bad('layer stat needs authoritative alliance ids');
  const stats = Object.entries(effect.bb || {}).filter(([name]) => name !== 'divide_num');
  if (!stats.length || stats.some(([name, value]) => !LAYER_STAT_BB.has(name) || !Number.isFinite(value) || value <= 0)) {
    throw bad('layer stat needs an authored positive ATK / HP / DEF / ASPD value');
  }
}

/**
 * Turn the compiled effects into real garrison records. Ids are allocated from the operator's stable charId; the only
 * gameplay numbers and bond ids come from the author's sentence and the authoritative /meta bond list respectively.
 * The Chinese `desc` is a canonical code label that keeps the shipped handlers' markers readable; the player-facing
 * Vietnamese line is kept in `forgeText` and written to the game-data overlay by buildTranslations().
 */
export function buildAuthoredGarrisons(effects = [], charId, garrisonsNow = {}) {
  const records = {};
  const garrisonIds = [];
  // `effects` is an array: Object.entries() yields string keys, and `"1" + 1` would produce "11" instead of "02".
  for (const [i, effect] of (Array.isArray(effects) ? effects : Object.values(effects || {})).entries()) {
    const kindBase = GARRISON_RECORD_KIND[effect?.effectKey];
    if (!kindBase) throw new Error(`unsupported authored garrison effectKey: ${effect?.effectKey}`);
    const kind = effect.effectKey === 'forge_gar_event_counter_gain' && effect.bbStr?.target === 'layer'
      ? { ...kindBase, eventTypeDesc: '持续叠加', eventTypeIcon: 'icon_bond' }
      // data/garrisons.json garrison_69_a uses the same SERVER_ADD_BOND handler at rest-phase end, but its group is
      // 持续叠加, not the single-layer 单次叠加 of the acquisition records.
      : effect.effectKey === 'SERVER_ADD_BOND' && effect.eventType === 'SERVER_PREP_FIN'
        ? { ...kindBase, eventTypeDesc: '持续叠加' }
        : kindBase;
    const garrisonId = `garrison_x_bf_${charId}_${String(i + 1).padStart(2, '0')}`;
    validateAuthoredLayerStat(effect, garrisonId);
    // On an edit the previous authored records are still in data/garrisons.json until updateOperator() cleans them;
    // reusing this operator's own ids is a replacement, never a collision with another operator's record.
    const previous = garrisonsNow?.[garrisonId];
    if (previous && previous.forgeCharId !== charId) throw new Error(`authored garrison id already exists: ${garrisonId}`);
    records[garrisonId] = {
      garrisonId, desc: effect.descCanonical, descRaw: effect.descCanonical,
      eventType: effect.eventType, ...kind,
      effectType: effect.effectKey, effectKey: effect.effectKey,
      charLevel: 0, bb: effect.bb, bbStr: effect.bbStr, owners: [],
      forgeCharId: charId, forgeText: effect.source,
    };
    garrisonIds.push(garrisonId);
  }
  return { records, garrisonIds };
}

/**
 * One canonical shape for the single Forge "Thuộc tính / Hiệu ứng đồn trú" field: the author either picks shipped
 * records (`picked`) or writes effect sentences (`text` + `alliance` + `label`), and both arrive in the same object.
 * The legacy flat options are still accepted so older preview tokens and CLI flags keep working.
 */
export function normalizeGarrisonSpec(options = {}) {
  const spec = options && typeof options.garrisonSpec === 'object' && options.garrisonSpec ? options.garrisonSpec : {};
  const pickedValue = Array.isArray(spec.picked) ? spec.picked : (Array.isArray(options.garrisons) ? options.garrisons : []);
  const textValue = spec.text ?? options.garrisonText ?? '';
  const alliancesValue = Array.isArray(spec.alliances) ? spec.alliances : null;
  const linesValue = Array.isArray(spec.allianceLines) ? spec.allianceLines : [];
  const blocksValue = Array.isArray(spec.blocks) ? spec.blocks
    : (Array.isArray(options.garrisonBlocks) ? options.garrisonBlocks : []);
  const blocks = (() => { try { return JSON.parse(JSON.stringify(blocksValue)); } catch { return []; } })();
  return {
    picked: uniq(pickedValue),
    // Structured blocks are the form's input now; `text` survives only as the legacy fallback (old preview
    // tokens and entries written before blocks existed) and as the generated forgeText line.
    blocks,
    text: typeof textValue === 'string' ? textValue : '',
    alliances: alliancesValue ? uniq(alliancesValue.map((id) => String(id)).filter(Boolean)) : [],
    allianceLines: linesValue.map((ids) => uniq((Array.isArray(ids) ? ids : []).map((id) => String(id)).filter(Boolean))),
    alliance: spec.alliance ?? options.garrisonAlliance ?? null,
    label: typeof (spec.label ?? options.garrisonLabel ?? '') === 'string' ? (spec.label ?? options.garrisonLabel ?? '') : '',
  };
}

/**
 * Replace bracketed Chinese bond names in an authored Vietnamese line with their Vietnamese names.
 * Legacy forgeText embeds the /meta (Chinese) name because the compiler used a.name; the vi overlay
 * shows forgeText verbatim, so the swap happens here at translation-build time. descCanonical and
 * the stored forgeText are untouched (canonical/machine fields, not display surface).
 * @param {string} text @param {Record<string,string>} zhToVi Chinese bond name → Vietnamese bond name
 */
export function localizeAuthoredBondNames(text, zhToVi = {}) {
  if (typeof text !== 'string') return text;
  return text.replace(/\[([^\]]+)\]/g, (m, n) => (zhToVi[n] ? `[${zhToVi[n]}]` : m));
}

/** { bondId: Vietnamese bond name } from the shipped vi data overlay (data/i18n/vi.json). */
export async function loadViBondNames(root = ROOT) {
  const vi = await readJson(join(root, 'data', 'i18n', 'vi.json'), {});
  const out = {};
  for (const [id, r] of Object.entries(vi?.files?.bonds || {})) if (r?.name) out[id] = r.name;
  return out;
}

/** { Chinese bond name: Vietnamese bond name } for shipped bonds (Bond Forge names pass through). */
export async function loadZhToViBondNames(root = ROOT) {
  const [bonds, viNames] = await Promise.all([
    readJson(join(root, 'data', 'bonds.json'), {}), loadViBondNames(root),
  ]);
  const map = {};
  for (const b of Object.values(bonds)) {
    const vi = b?.bondId && viNames[b.bondId];
    if (vi && b.name && HAN.test(b.name) && !HAN.test(vi)) map[b.name] = vi;
  }
  return map;
}

/** Compile the optional authored attributes before the chess pair is built, so the pair can reference the new records. */
export function prepareAuthoredGarrisons(options = {}, { alliances = [], charId = '', garrisonsNow = {}, viBondNames = {} } = {}) {
  const spec = normalizeGarrisonSpec(options);
  const empty = { effects: [], records: {}, garrisonIds: [], options: { ...spec, dsl: [] } };
  const allyList = (Array.isArray(alliances) ? alliances : []).map((b) => ({
    id: b?.bondId || b?.id, name: b?.name || b?.effectName || b?.bondId,
    nameVi: b?.nameVi || viBondNames[b?.bondId || b?.id] || null, type: b?.bondType || null,
    core: !!b?.isCore, desc: b?.desc || b?.effectDesc || null,
  })).filter((b) => b.id);
  // Structured blocks first; the legacy text compiler remains only as the migration fallback for
  // preview tokens / entries written before blocks existed.
  if (spec.blocks.length) {
    const compiled = compileGarrisonBlocks(spec.blocks, allyList);
    if (!compiled.ok) {
      const problems = [
        ...compiled.warnings.map((w) => w.message),
        ...compiled.unknown.map((u) => `${u.source}: ${u.reason}`),
      ];
      throw Object.assign(new Error(`garrison blocks were not compiled: ${problems.join('; ')}`), {
        status: 400, warnings: compiled.warnings, unknown: compiled.unknown,
      });
    }
    const built = buildAuthoredGarrisons(compiled.effects, charId, garrisonsNow);
    const text = compiled.effects.map((e) => e.source).filter(Boolean).join('\n');
    const firstAlliance = spec.blocks.flatMap((b) => (Array.isArray(b?.alliances) ? b.alliances : [])).map((x) => (typeof x === 'string' ? x : x?.id)).find(Boolean) || null;
    return {
      ...built, effects: compiled.effects,
      options: { ...spec, text, alliance: firstAlliance, label: '', dsl: compiled.dsl },
    };
  }
  const text = spec.text;
  if (!text.trim()) return empty;
  const chosenIds = spec.alliances?.length
    ? spec.alliances
    : (typeof spec.alliance === 'string' && spec.alliance ? spec.alliance.split(',').map((id) => id.trim()).filter(Boolean) : []);
  // Every id comes from the authoritative list, never from the text or the browser's editable label.
  const chosen = chosenIds.map((id) => allyList.find((a) => a.id === id)).filter(Boolean);
  const unknownIds = chosenIds.filter((id) => !allyList.some((a) => a.id === id));
  const compiled = compileGarrisonEffects({
    text,
    alliance: chosen[0] ? { id: chosen[0].id, name: chosen[0].name } : (unknownIds[0] ? { id: unknownIds[0], name: '' } : null),
    alliances: chosen.map((a) => ({ id: a.id, name: a.name })),
    // The browser translator resolves one id set per Vietnamese line; the server still validates each id below.
    allianceLines: spec.allianceLines?.length ? spec.allianceLines : null,
    allies: allyList,
    label: spec.label,
  });
  if (!compiled.ok) {
    const problems = [
      ...compiled.warnings.map((w) => w.message),
      ...compiled.unknown.map((u) => `${u.source}: ${u.reason}`),
    ];
    throw Object.assign(new Error(`garrison text was not compiled: ${problems.join('; ')}`), {
      status: 400, warnings: compiled.warnings, unknown: compiled.unknown,
    });
  }
  const built = buildAuthoredGarrisons(compiled.effects, charId, garrisonsNow);
  return {
    ...built, effects: compiled.effects,
    options: {
      ...spec, text,
      alliance: chosen[0]?.id || chosenIds[0] || null,
      label: spec.label, dsl: compiled.dsl,
    },
  };
}

/** The persisted /meta entry also remembers the exact options, so editing can reproduce the original pair. */
function entryFromBuilt(built, assetInfo) {
  const voice = assetInfo?.report?.voice || {};
  return {
    charId: built.charId, name: built.records[built.ids.baseId].name, wikiTitle: built.wiki?.title || null,
    query: built.wiki?.originalTitle || built.charId, tier: built.tier,
    baseId: built.ids.baseId, goldenId: built.ids.goldenId,
    skillIndex: built.selectedSkillIndex, moduleId: built.selectedModuleId,
    moduleChoice: built.moduleChoice ?? (built.selectedModuleId || 'auto'),
    bonds: built.bondIds, garrisons: built.garrisonIds,
    garrison: built.garrisonSpec || normalizeGarrisonSpec(built.authoredGarrisonOptions),
    garrisonBlocks: built.garrisonSpec?.blocks || built.authoredGarrisonOptions?.blocks || [],
    garrisonText: built.authoredGarrisonOptions?.text || '',
    garrisonAlliance: built.authoredGarrisonOptions?.alliance || null,
    garrisonAllianceLines: built.authoredGarrisonOptions?.allianceLines || [],
    garrisonLabel: built.authoredGarrisonOptions?.label || '',
    garrisonDsl: built.authoredGarrisonOptions?.dsl || [],
    voices: !!voice.enabled, voiceLang: voice.voiceLang || 'all', voiceVariety: !!voice.voiceVariety,
    appliedAt: new Date().toISOString(),
  };
}

/** Restore every backed-up file (and delete files that did not exist before) after a failed write. */
async function restoreForgeBackup(files, old, backup) {
  for (const [k, fp] of Object.entries(files)) {
    const bak = join(backup, `${k}.json`);
    try {
      if (old[k] !== null && existsSync(bak)) await writeFile(fp, await readFile(bak));
      else if (old[k] === null) await rm(fp, { force: true });
    } catch { /* best effort: the original error is what the caller reports */ }
  }
}

/**
 * Write all files (custom overlay first — it is the rebuild source of truth), then read back and
 * verify; any failure restores the backup taken before the mutation and rethrows.
 * @param {object} files key → path @param {object} next key → value @param {object} old pre-write values
 * @param {string} backup backup dir @param {(saved:object)=>void} verify throws on inconsistency
 */
async function writeForgeFilesVerified(files, next, old, backup, verify) {
  const order = ['custom', 'customI18n', 'chess', 'tokens', 'bonds', 'garrisons', 'assets'];
  const keys = [...order.filter((k) => files[k]), ...Object.keys(files).filter((k) => !order.includes(k))];
  const indented = new Set(['custom', 'assets', 'customI18n', ...FORGE_LANGS.map((lang) => `dataOverlay${langKey(lang)}`)]);
  try {
    for (const k of keys) {
      if (next[k] == null) continue;
      await writeJson(files[k], next[k], indented.has(k) ? 1 : 0);
    }
    const saved = {};
    for (const k of ['custom', 'chess']) if (files[k]) saved[k] = await readJson(files[k], null);
    verify?.(saved);
  } catch (e) {
    await restoreForgeBackup(files, old, backup);
    throw e;
  }
}

/** Refuse a prepared pair whose allocated ids now belong to a different operator (stale preview). */
function assertBuiltIdsFree(built, chessNow, charId = built.charId) {
  for (const id of [built.ids?.baseId, built.ids?.goldenId]) {
    const cur = chessNow?.[id];
    if (cur && cur.charId !== charId) {
      throw Object.assign(new Error(`chess id ${id} now belongs to ${cur.charId}; preview is stale — run preview again`), { status: 409 });
    }
  }
}

/** Write every touched file atomically, after backing up the previous versions. */
export async function applyPrepared(built, assetInfo, { log = () => {}, translations = null, root = ROOT } = {}) {
  // `root` is fixture-safe: every file the forge writes, including both language overlays, stays under one tree.
  const dataDir = join(root, 'data');
  const assetsDir = join(root, 'public', 'assets');
  const i18nDir = join(root, 'public', 'i18n');
  const backupDir = join(root, '.cache', 'operator-forge', 'backups');
  const researchDir = join(root, 'docs', 'research');
  const customFile = join(dataDir, 'custom-operators.json');
  const customI18nFile = join(dataDir, 'custom-i18n.json');
  const forgeOverlayFile = (lang) => join(dataDir, 'i18n', `forge.${lang}.json`);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backup = join(backupDir, stamp);
  const files = {
    chess: join(dataDir, 'chess.json'), tokens: join(dataDir, 'tokens.json'),
    bonds: join(dataDir, 'bonds.json'), garrisons: join(dataDir, 'garrisons.json'),
    assets: join(dataDir, 'assets.json'),     custom: customFile,
    customI18n: customI18nFile,
    ...Object.fromEntries(FORGE_LANGS.map((lang) => [`dataOverlay${langKey(lang)}`, forgeOverlayFile(lang)])),
    ...Object.fromEntries(FORGE_LANGS.map((lang) => [`i18n${langKey(lang)}`, join(i18nDir, `${lang}.json`)])),
    research03: join(researchDir, '03-operators.json'), research07: join(researchDir, '07-assets.json'),
  };
  const readAll = async () => Object.fromEntries(await Promise.all(Object.entries(files).map(async ([k, p]) => [k, await readJson(p, null)])));
  const old = await readAll();
  assertBuiltIdsFree(built, old.chess || {});
  assertBuiltIdsFree(built, old.custom?.chess || {});
  await mkdir(backup, { recursive: true });
  for (const [k, p] of Object.entries(files)) if (old[k] !== null && existsSync(p)) {
    const buf = await readFile(p);
    await writeFile(join(backup, `${k}.json`), buf);
  }

  // (fork) Build the merged manifest first: the 0.3.3 attack / skill-windup timings read the operator's freshly
  // downloaded Spine clips, so stamp them from the patched manifest before the records are copied into the overlay.
  const mergedAssets = mergeAssetManifest(old.assets, assetInfo.patch, {
    newFiles: assetInfo.newFiles, assetsRoot: assetsDir, charId: built.charId,
  });
  operatorAttackAnims(mergedAssets, built.records, null, built.tokens);
  operatorBeginAnims(mergedAssets, built.records, null);

  const custom = old.custom || { version: 1, operators: [], chess: {}, tokens: {}, bonds: {}, garrisons: {}, entries: {} };
  custom.version = custom.version || 1;
  custom.operators = custom.operators || [];
  custom.chess = mergeJson(custom.chess || {}, built.records);
  custom.tokens = mergeJson(custom.tokens || {}, built.tokens);
  custom.bonds = custom.bonds || {};
  custom.garrisons = custom.garrisons || {};
  custom.garrisonRecords = custom.garrisonRecords || {};
  custom.entries = custom.entries || {};
  const chessIds = Object.values(built.records).map((r) => r.chessId);
  const authoredRecords = Object.fromEntries(Object.entries(built.authoredGarrisons || {}).map(([id, rec]) => [id, {
    ...rec, owners: uniq([...(rec.owners || []), ...chessIds]),
  }]));
  custom.garrisonRecords = mergeJson(custom.garrisonRecords, authoredRecords);
  for (const id of built.bondIds) {
    custom.bonds[id] = mergeJson(custom.bonds[id] || {}, {
      members: Object.values(built.records).map((r) => r.chessId),
      visibleMembers: [Object.values(built.records).find((r) => !r.isGolden)?.chessId].filter(Boolean),
    });
  }
  for (const id of built.garrisonIds) {
    custom.garrisons[id] = mergeJson(custom.garrisons[id] || {}, {
      owners: Object.values(built.records).map((r) => r.chessId),
    });
  }
  custom.entries[built.charId] = entryFromBuilt(built, assetInfo);
  // Ownership snapshot: if this charId already owns manifest/research entries (a shipped operator
  // Forge-added a second copy of), remember them so delete/edit can restore instead of dropping.
  if (old.assets?.chars?.[built.charId]) {
    custom.entries[built.charId].assetBase = cloneJson(old.assets.chars[built.charId]);
    if (assetInfo.patch?.chars?.[built.charId]) custom.entries[built.charId].assetPatch = cloneJson(assetInfo.patch.chars[built.charId]);
  }
  if (old.research07?.operators?.[built.charId]) custom.entries[built.charId].researchBase = cloneJson(old.research07.operators[built.charId]);
  if (!custom.operators.includes(built.charId)) custom.operators.push(built.charId);
  bumpChessIdHighWater(custom, [...Object.values(custom.chess || {}), ...Object.values(built.records)]);
  const overlayErrors = overlayErrorsFor(custom, built.charId);
  if (overlayErrors.length) {
    throw Object.assign(new Error(`custom-operators overlay inconsistent, nothing written: ${overlayErrors.join('; ')}`), { status: 422 });
  }

  const next = {
    chess: mergeJson(old.chess || {}, built.records),
    tokens: mergeJson(old.tokens || {}, built.tokens),
    bonds: mergeJson(old.bonds || {}, Object.fromEntries(built.bondIds.map((id) => [id, {
      members: uniq([...(old.bonds?.[id]?.members || []), ...Object.values(built.records).map((r) => r.chessId)]),
      visibleMembers: uniq([...(old.bonds?.[id]?.visibleMembers || []), built.ids.baseId]),
    }]))),
    garrisons: mergeJson(mergeJson(old.garrisons || {}, authoredRecords), Object.fromEntries(built.garrisonIds.map((id) => [id, {
      owners: uniq([...(old.garrisons?.[id]?.owners || []), ...chessIds]),
    }]))),
    assets: mergedAssets,
    custom,
    // Display dictionaries: written directly so every client picks them up, with a separate overlay that
    // `tools/i18n.mjs` re-merges on catalog rebuild. The per-operator game-text overlays are aggregated below.
    // (No Android asset build exists in this fork.)
    customI18n: mergeCustomI18n(old.customI18n, {
      ...Object.fromEntries(FORGE_LANGS.map((lang) => [lang, translations?.[lang]])),
      dataOverlay: translations?.dataOverlay,
    }, built.charId),
    ...Object.fromEntries(FORGE_LANGS.map((lang) => [`i18n${langKey(lang)}`, {
      ...(old[`i18n${langKey(lang)}`] || {}), ...(translations?.[lang] || {}),
    }])),
  };
  for (const lang of FORGE_LANGS) next[`dataOverlay${langKey(lang)}`] = mergeForgeDataOverlays(next.customI18n, lang, old[`dataOverlay${langKey(lang)}`]);

  const r03 = old.research03 || { chess: [] };
  const existing03 = new Set((r03.chess || []).map((c) => c.chessId));
  r03.chess = [...(r03.chess || []), ...research03Records(built, assetInfo).filter((c) => !existing03.has(c.chessId))];
  const r07 = old.research07 || { operators: {} };
  r07.operators = r07.operators || {};
  r07.operators[built.charId] = assetInfo.researchRecord;
  next.research03 = r03;
  next.research07 = r07;

  await writeForgeFilesVerified(files, next, old, backup, (saved) => {
    const errs = overlayErrorsFor(saved.custom, built.charId);
    const base = saved.chess?.[built.ids.baseId], golden = saved.chess?.[built.ids.goldenId];
    if (!base || !golden) errs.push(`${built.charId}: pair missing from chess.json after write`);
    if (errs.length) throw new Error(`forge write verification failed, rolled back: ${errs.join('; ')}`);
  });
  log(`[forge] wrote ${Object.keys(files).length} files; backup: ${backup}`);
  return {
    backup, baseId: built.ids.baseId, goldenId: built.ids.goldenId,
    charId: built.charId, name: built.records[built.ids.baseId].name,
    tier: built.tier, files: Object.keys(files), assetReport: assetInfo.report,
    translations: translations?.stats || null,
  };
}

// ---------------------------------------------------------------------------------------------------
// delete a forge-added operator
// ---------------------------------------------------------------------------------------------------

/** All `/assets/...` references inside a manifest or a manifest entry. */
function assetRefs(value, out = new Set()) {
  if (typeof value === 'string') { if (value.startsWith('/assets/')) out.add(value); return out; }
  if (Array.isArray(value)) { for (const v of value) assetRefs(v, out); return out; }
  if (value && typeof value === 'object') { for (const v of Object.values(value)) assetRefs(v, out); return out; }
  return out;
}

function localAssetPath(ref, assetsDir) {
  const p = resolve(assetsDir, ref.replace(/^\/assets\/?/, ''));
  return p.startsWith(assetsDir + sep) ? p : null;
}

const isWikiVoiceRef = (ref) => /\/wiki-\d+\.ogg$/.test(String(ref));

/** Remove only the retrieved `wiki-<digits>.ogg` lines; shipped voice lines survive an edit or delete. */
function stripWikiVoiceLines(node) {
  if (typeof node === 'string') return isWikiVoiceRef(node) ? undefined : node;
  if (Array.isArray(node)) {
    const lines = node.map(stripWikiVoiceLines).filter((x) => x !== undefined);
    return lines.length ? (lines.length === 1 ? lines[0] : lines) : undefined;
  }
  if (node && typeof node === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(node)) {
      const kept = stripWikiVoiceLines(v);
      if (kept !== undefined) out[k] = kept;
    }
    return Object.keys(out).length ? out : undefined;
  }
  return node;
}

/** Every local asset this operator contributed, including lines hidden inside its voice trees. */
function operatorAssetRefs(assets, charId) {
  const refs = assetRefs(assets?.chars?.[charId]);
  for (const tree of FORGE_VOICE_TREES) {
    const entry = assets?.audio?.[tree]?.[charId];
    if (!entry) continue;
    for (const ref of assetRefs(entry)) if (isWikiVoiceRef(ref)) refs.add(ref);
  }
  return refs;
}

/** `/meta` uses this to pre-tick the voice box for older entries written before voice options were persisted. */
export function hasForgeVoices(assets, charId) {
  for (const ref of operatorAssetRefs(assets, charId)) if (isWikiVoiceRef(ref)) return true;
  return false;
}

function stripOperatorWikiVoices(assets, charId) {
  let hadNativeVoice = false;
  for (const tree of FORGE_VOICE_TREES) {
    const entry = assets?.audio?.[tree]?.[charId];
    if (!entry) continue;
    const kept = stripWikiVoiceLines(entry);
    if (!assets?.audio?.[tree]) continue;
    if (kept === undefined) delete assets.audio[tree][charId];
    else assets.audio[tree][charId] = kept;
    if (tree === 'voiceNative' && kept !== undefined) hadNativeVoice = true;
  }
  if (!hadNativeVoice && assets?.audio?.voiceNativeLangType) delete assets.audio.voiceNativeLangType[charId];
}

/** Hash the same body the apply path hashes (§37.114) and rebuild stats from every surviving reference. */
async function finalizeManifest(manifest, assetsDir) {
  if (!manifest) return manifest;
  const body = { ...manifest };
  for (const k of ['version', 'hash', 'generator', 'stats']) delete body[k];
  const hash = contentHash(body);
  const stats = { ...(manifest.stats || {}) };
  stats.chars = Object.keys(body.chars || {}).length;
  stats.charsWithBack = Object.values(body.chars || {}).filter((c) => c?.spine?.back).length;
  stats.spineModels = Object.values(body.chars || {}).filter((c) => c?.spine?.front).length
    + Object.values(body.chars || {}).filter((c) => c?.spine?.front && c?.spine?.back).length;
  for (const tree of FORGE_VOICE_TREES) stats[`${tree}Chars`] = Object.keys(body.audio?.[tree] || {}).length;
  const filesNow = assetRefs(body);
  let bytes = 0;
  for (const ref of filesNow) {
    const p = localAssetPath(ref, assetsDir);
    if (p) { try { bytes += (await stat(p)).size; } catch { /* missing */ } }
  }
  stats.files = filesNow.size;
  stats.bytes = bytes;
  for (const k of Object.keys(manifest)) delete manifest[k];
  Object.assign(manifest, { version: MANIFEST_VERSION, hash, generator: 'tools/operator-forge.mjs', stats, ...body });
  return manifest;
}

async function deleteUnreferencedAssets(refs, manifest, assetsDir, log) {
  const stillUsed = assetRefs(manifest);
  const deletedFiles = [];
  for (const ref of refs) {
    if (stillUsed.has(ref)) continue;
    const p = localAssetPath(ref, assetsDir);
    if (!p) continue;
    try { await rm(p, { force: true }); deletedFiles.push(ref); } catch (e) { log(`[forge] could not remove ${ref}: ${e.message}`); }
  }
  return deletedFiles;
}

function findCustomEntry(custom, selector, action = 'delete') {
  const key = String(selector || '').trim();
  if (!key) throw Object.assign(new Error('missing charId'), { status: 400 });
  if (!custom) throw Object.assign(new Error(`no custom operators to ${action}`), { status: 404 });
  const entry = Object.values(custom.entries || {})
    .find((e) => e.charId === key || e.baseId === key || e.goldenId === key || e.query === key);
  if (!entry) throw Object.assign(new Error(`unknown custom operator: ${key}`), { status: 404 });
  return entry;
}

/** All tier pairs and tokens generated for one charId; the same operator may have been added at several tiers. */
function collectRemovedIds(custom, entry) {
  const charId = entry.charId;
  const removedChess = new Set(uniq([entry.baseId, entry.goldenId,
    ...Object.entries(custom.chess || {}).filter(([, r]) => r?.charId === charId).map(([id]) => id)]));
  for (let i = 0; i < 3; i++) {
    for (const [id, r] of Object.entries(custom.chess || {})) {
      if (removedChess.has(r?.baseId) || removedChess.has(r?.goldenId) || removedChess.has(r?.upgradeChessId)) removedChess.add(id);
    }
  }
  const removedTokens = new Set(Object.entries(custom.tokens || {})
    .filter(([, t]) => (t?.owners || []).some((o) => removedChess.has(o))).map(([id]) => id));
  const removedGarrisons = new Set(Object.entries(custom.garrisonRecords || {})
    .filter(([, g]) => g?.forgeCharId === charId).map(([id]) => id));
  return { charId, removedChess, removedTokens, removedGarrisons };
}

/** Rebuild the custom bond/garrison overlay from the chess records that remain after a removal. */
function rebuildCustomMemberships(custom) {
  const bondsOverlay = {}, garrisonsOverlay = {};
  for (const r of Object.values(custom?.chess || {})) {
    for (const id of r?.bonds || []) {
      const rec = bondsOverlay[id] || (bondsOverlay[id] = { members: [], visibleMembers: [] });
      rec.members.push(r.chessId);
      if (!r.isGolden) rec.visibleMembers.push(r.chessId);
    }
    for (const id of r?.garrisonIds || []) {
      (garrisonsOverlay[id] || (garrisonsOverlay[id] = { owners: [] })).owners.push(r.chessId);
    }
  }
  for (const rec of Object.values(bondsOverlay)) {
    rec.members = uniq(rec.members); rec.visibleMembers = uniq(rec.visibleMembers);
  }
  for (const rec of Object.values(garrisonsOverlay)) rec.owners = uniq(rec.owners);
  custom.bonds = bondsOverlay;
  custom.garrisons = garrisonsOverlay;
}

function dropMemberships(data, removedChess) {
  for (const rec of Object.values(data || {})) {
    for (const k of ['members', 'visibleMembers', 'owners']) {
      if (Array.isArray(rec?.[k])) rec[k] = rec[k].filter((id) => !removedChess.has(id));
    }
  }
}

const cloneJson = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));

/** CharIds the shipped game already owns (pool chess, stand-in units, saved replacements): a Forge
 * copy of one shares the manifest/research entries keyed by charId, so deleting it must restore or
 * keep those, never drop them (the char_437_mizuki incident: delete removed the shipped entry and
 * its files with it). */
function shippedCharIdSet(next, backups, removedChess = new Set()) {
  const s = new Set();
  for (const r of Object.values(next?.chess || {})) if (r && !r.custom && r.charId && !removedChess.has(r.chessId)) s.add(r.charId);
  for (const id of Object.keys(backups?.units || {})) s.add(id);
  for (const r of Object.values(next?.custom?.shippedReplacements || {})) if (r?.charId) s.add(r.charId);
  return s;
}

/** Restore only the fields the Forge patch touched (patch shape) from the pre-apply snapshot; fields
 * the patch never touched keep their current (possibly newer, rebuilt) values. */
function restorePatchedFields(current, base, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return cloneJson(base);
  const out = { ...(current || {}) };
  for (const k of Object.keys(patch)) {
    if (!base || !(k in base)) { delete out[k]; continue; }
    out[k] = restorePatchedFields(out[k], base[k], patch[k]);
  }
  return out;
}

/** Files a delete may remove: everything the entry references minus what the shipped base entry
 * references. Shared-without-snapshot (legacy): only retrieved wiki voice files may go. */
function forgeOnlyAssetRefs(assets, entry, shipped) {
  const all = operatorAssetRefs(assets, entry.charId);
  if (entry.assetBase) {
    const baseRefs = assetRefs(entry.assetBase);
    return new Set([...all].filter((r) => !baseRefs.has(r)));
  }
  if (shipped?.has(entry.charId)) return new Set([...all].filter(isWikiVoiceRef));
  return all;
}

/** Remove one operator's footprint from both overlays and shipped data, leaving the new pair to be merged in. */
function removeOperatorFootprint(next, { charId, entry, removedChess, removedTokens, removedGarrisons = new Set(), shipped = null }) {
  // Seed/raise the high-water mark before deleting records, so their ids are never reallocated.
  bumpChessIdHighWater(next.custom, Object.values(next.custom.chess || {}));
  delete next.custom.entries[charId];
  next.custom.operators = (next.custom.operators || []).filter((id) => id !== charId);
  for (const id of removedChess) delete next.custom.chess[id];
  for (const id of removedTokens) delete next.custom.tokens[id];
  next.custom.garrisonRecords = next.custom.garrisonRecords || {};
  for (const id of removedGarrisons) delete next.custom.garrisonRecords[id];
  rebuildCustomMemberships(next.custom);
  // Keep the charId listed while a shipped replacement for it still relies on the authored overlay.
  const hasShippedReplacement = Object.values(next.custom.shippedReplacements || {}).some((r) => r?.charId === charId);
  if (!hasShippedReplacement && Array.isArray(next.customI18n?.operators)) next.customI18n.operators = next.customI18n.operators.filter((id) => id !== charId);
  if (next.customI18n?.dataOverlays) delete next.customI18n.dataOverlays[charId];

  // Shipped data: remove only records we generated; untouched base records keep their id and membership.
  for (const id of removedChess) delete next.chess[id];
  for (const id of removedTokens) delete next.tokens[id];
  for (const id of removedGarrisons) delete next.garrisons[id];
  for (const t of Object.values(next.tokens || {})) {
    if (Array.isArray(t.owners)) t.owners = t.owners.filter((o) => !removedChess.has(o));
  }
  dropMemberships(next.bonds, removedChess);
  dropMemberships(next.garrisons, removedChess);

  // The manifest entry is keyed by charId and shared with the shipped operator when one exists:
  // restore the pre-apply snapshot (patch-shaped) instead of deleting, or keep the entry untouched
  // for legacy shared entries with no snapshot. Retrieved voice lines are stripped either way.
  const shared = !!entry.assetBase || !!shipped?.has(charId);
  if (entry.assetBase) next.assets.chars[charId] = restorePatchedFields(next.assets.chars[charId], entry.assetBase, entry.assetPatch);
  else if (!shared) delete next.assets.chars[charId];
  stripOperatorWikiVoices(next.assets, charId);

  if (Array.isArray(next.research03?.chess)) {
    next.research03.chess = next.research03.chess.filter((c) => !removedChess.has(c.chessId) && c.baseChessId !== entry.baseId && c.charId !== charId);
  }
  if (entry.researchBase) {
    if (next.research07?.operators) next.research07.operators[charId] = cloneJson(entry.researchBase);
  } else if (!shared && next.research07?.operators) delete next.research07.operators[charId];
}

const forgeFiles = (root, { includeUiI18n = false } = {}) => {
  const dataDir = join(root, 'data');
  const overlay = (lang) => join(dataDir, 'i18n', `forge.${lang}.json`);
  const files = {
    chess: join(dataDir, 'chess.json'), tokens: join(dataDir, 'tokens.json'),
    bonds: join(dataDir, 'bonds.json'), garrisons: join(dataDir, 'garrisons.json'),
    assets: join(dataDir, 'assets.json'),
    custom: join(dataDir, 'custom-operators.json'), customI18n: join(dataDir, 'custom-i18n.json'),
    ...Object.fromEntries(FORGE_LANGS.map((lang) => [`dataOverlay${langKey(lang)}`, overlay(lang)])),
    research03: join(root, 'docs', 'research', '03-operators.json'),
    research07: join(root, 'docs', 'research', '07-assets.json'),
  };
  // Apply writes the flat display dictionaries too. An edit must refresh them as well, but delete deliberately must
  // not (unused keys may be shared with another operator), hence the opt-in flag.
  if (includeUiI18n) {
    for (const lang of FORGE_LANGS) files[`i18n${langKey(lang)}`] = join(root, 'public', 'i18n', `${lang}.json`);
  }
  return files;
};

async function readAndBackupForgeFiles(files, root) {
  const old = Object.fromEntries(await Promise.all(Object.entries(files).map(async ([k, p]) => [k, await readJson(p, null)])));
  const backup = join(root, '.cache', 'operator-forge', 'backups', new Date().toISOString().replace(/[:.]/g, '-'));
  await mkdir(backup, { recursive: true });
  for (const [k, p] of Object.entries(files)) if (old[k] !== null && existsSync(p)) await writeFile(join(backup, `${k}.json`), await readFile(p));
  const next = {};
  for (const [k, v] of Object.entries(old)) next[k] = v == null ? v : JSON.parse(JSON.stringify(v));
  return { old, next, backup };
}

/** Overlay errors concerning one operator; pre-existing drift elsewhere surfaces at build time. */
const overlayErrorsFor = (custom, charId) =>
  validateCustomOperators(custom).filter((e) => !charId || e.includes(charId));

async function writeForgeFiles(files, next, old, backup, scopeCharId = null) {
  await writeForgeFilesVerified(files, next, old, backup, (saved) => {
    const errs = overlayErrorsFor(saved.custom, scopeCharId);
    if (errs.length) throw new Error(`forge write verification failed, rolled back: ${errs.join('; ')}`);
  });
}

/** Merge the freshly prepared pair back into an already-cleaned tree (used by an edit, never by a fresh apply). */
function mergeNewOperator(next, built, assetInfo, translations, baseSnap = null, root = ROOT) {
  const custom = next.custom;
  custom.version = custom.version || 1;
  custom.operators = custom.operators || [];
  custom.chess = mergeJson(custom.chess || {}, built.records);
  custom.tokens = mergeJson(custom.tokens || {}, built.tokens);
  const chessIds = Object.values(built.records).map((r) => r.chessId);
  const authoredRecords = Object.fromEntries(Object.entries(built.authoredGarrisons || {}).map(([id, rec]) => [id, {
    ...rec, owners: uniq([...(rec.owners || []), ...chessIds]),
  }]));
  custom.garrisonRecords = mergeJson(custom.garrisonRecords || {}, authoredRecords);
  for (const id of built.bondIds) {
    const rec = custom.bonds[id] || (custom.bonds[id] = { members: [], visibleMembers: [] });
    rec.members = uniq([...(rec.members || []), ...chessIds]);
    rec.visibleMembers = uniq([...(rec.visibleMembers || []), built.ids.baseId]);
  }
  for (const id of built.garrisonIds) {
    const rec = custom.garrisons[id] || (custom.garrisons[id] = { owners: [] });
    rec.owners = uniq([...(rec.owners || []), ...chessIds]);
  }
  custom.entries[built.charId] = entryFromBuilt(built, assetInfo);
  // Carry the ownership snapshot over the edit: the current manifest entry is already Forge-patched,
  // so re-snapshotting it here would lose the shipped base.
  if (baseSnap?.assetBase) {
    custom.entries[built.charId].assetBase = cloneJson(baseSnap.assetBase);
    if (baseSnap.assetPatch) custom.entries[built.charId].assetPatch = cloneJson(baseSnap.assetPatch);
  }
  if (baseSnap?.researchBase) custom.entries[built.charId].researchBase = cloneJson(baseSnap.researchBase);
  if (!custom.operators.includes(built.charId)) custom.operators.push(built.charId);
  bumpChessIdHighWater(custom, [...Object.values(custom.chess || {}), ...Object.values(built.records)]);

  next.chess = mergeJson(next.chess || {}, built.records);
  next.tokens = mergeJson(next.tokens || {}, built.tokens);
  next.garrisons = mergeJson(next.garrisons || {}, authoredRecords);
  for (const id of built.bondIds) {
    const rec = next.bonds[id] || (next.bonds[id] = { bondId: id, members: [], visibleMembers: [] });
    rec.members = uniq([...(rec.members || []), ...chessIds]);
    rec.visibleMembers = uniq([...(rec.visibleMembers || []), built.ids.baseId]);
  }
  for (const id of built.garrisonIds) {
    const rec = next.garrisons[id] || (next.garrisons[id] = { garrisonId: id, owners: [] });
    rec.owners = uniq([...(rec.owners || []), ...chessIds]);
  }

  // Stamp the Spine timings from the manifest the edited pair will actually ship with, as applyPrepared does.
  // Recompute the manifest hash/stats exactly like apply: a plain merge would leave the edited
  // operator's art under the previous operator's manifest hash.
  next.assets = mergeAssetManifest(next.assets, assetInfo.patch, {
    newFiles: assetInfo.newFiles, assetsRoot: join(root, 'public', 'assets'), charId: built.charId,
  });
  operatorAttackAnims(next.assets, built.records, null, built.tokens);
  operatorBeginAnims(next.assets, built.records, null);
  next.customI18n = mergeCustomI18n(next.customI18n, {
    ...Object.fromEntries(FORGE_LANGS.map((lang) => [lang, translations?.[lang]])),
    dataOverlay: translations?.dataOverlay,
  }, built.charId);
  for (const lang of FORGE_LANGS) {
    next[`i18n${langKey(lang)}`] = { ...(next[`i18n${langKey(lang)}`] || {}), ...(translations?.[lang] || {}) };
  }

  const r03 = next.research03 || { chess: [] };
  const existing03 = new Set((r03.chess || []).map((c) => c.chessId));
  r03.chess = [...(r03.chess || []), ...research03Records(built, assetInfo).filter((c) => !existing03.has(c.chessId))];
  next.research03 = r03;
  const r07 = next.research07 || { operators: {} };
  r07.operators = r07.operators || {};
  r07.operators[built.charId] = assetInfo.researchRecord;
  next.research07 = r07;
  for (const lang of FORGE_LANGS) next[`dataOverlay${langKey(lang)}`] = mergeForgeDataOverlays(next.customI18n, lang, next[`dataOverlay${langKey(lang)}`]);
}

/** Remove an operator from every file the forge touches. The custom overlay is the source of truth for what is ours. */
export async function deleteOperator(selector, { log = () => {}, root = ROOT } = {}) {
  const files = forgeFiles(root);
  const custom = await readJson(files.custom, null);
  const entry = findCustomEntry(custom, selector);
  const { charId, removedChess, removedTokens, removedGarrisons } = collectRemovedIds(custom, entry);
  const { old, next, backup } = await readAndBackupForgeFiles(files, root);
  const shipped = shippedCharIdSet(next, await readJson(join(root, 'data', 'backups.json'), {}), removedChess);
  const removedRefs = forgeOnlyAssetRefs(old.assets, entry, shipped);
  removeOperatorFootprint(next, { charId, entry, removedChess, removedTokens, removedGarrisons, shipped });
  const deletedFiles = await deleteUnreferencedAssets(removedRefs, next.assets, join(root, 'public', 'assets'), log);
  await finalizeManifest(next.assets, join(root, 'public', 'assets'));
  for (const lang of FORGE_LANGS) next[`dataOverlay${langKey(lang)}`] = mergeForgeDataOverlays(next.customI18n, lang, old[`dataOverlay${langKey(lang)}`]);
  await writeForgeFiles(files, next, old, backup, charId);
  log(`[forge] deleted ${charId}: ${removedChess.size} chess, ${removedTokens.size} tokens, ${deletedFiles.length} asset files; backup: ${backup}`);
  return {
    backup, charId, name: entry.name || charId, removedChess: [...removedChess],
    removedTokens: [...removedTokens], deletedAssets: deletedFiles.length, reload: true,
  };
}

/**
 * Replace a forge-added operator's pair with a freshly prepared one. A single backup and write cover both the removal
 * and the new records; changing tier changes the chess ids (the tier is embedded in them), so only the overlay entry
 * is kept stable. Already-downloaded art is reused: the new manifest patch restores it after the old entry is dropped.
 */
export async function updateOperator(selector, prepared, { log = () => {}, root = ROOT } = {}) {
  const { built, assetInfo, translations } = prepared || {};
  if (!built?.ids?.baseId || !built?.ids?.goldenId) throw Object.assign(new Error('missing prepared operator'), { status: 400 });
  const files = forgeFiles(root, { includeUiI18n: true });
  const custom = await readJson(files.custom, null);
  const entry = findCustomEntry(custom, selector, 'edit');
  if (built.charId !== entry.charId) throw Object.assign(new Error('the preview is for a different operator'), { status: 400 });
  const { charId, removedChess, removedTokens, removedGarrisons } = collectRemovedIds(custom, entry);
  const { old, next, backup } = await readAndBackupForgeFiles(files, root);
  const shipped = shippedCharIdSet(next, await readJson(join(root, 'data', 'backups.json'), {}), removedChess);
  const removedRefs = forgeOnlyAssetRefs(old.assets, entry, shipped);
  const baseSnap = { assetBase: entry.assetBase || null, assetPatch: entry.assetPatch || null, researchBase: entry.researchBase || null };
  removeOperatorFootprint(next, { charId, entry, removedChess, removedTokens, removedGarrisons, shipped });
  assertBuiltIdsFree(built, next.chess || {});
  assertBuiltIdsFree(built, next.custom?.chess || {});
  mergeNewOperator(next, built, assetInfo, translations, baseSnap, root);
  const overlayErrors = overlayErrorsFor(next.custom, charId);
  if (overlayErrors.length) throw Object.assign(new Error(`custom-operators overlay inconsistent, nothing written: ${overlayErrors.join('; ')}`), { status: 422 });
  const deletedFiles = await deleteUnreferencedAssets(removedRefs, next.assets, join(root, 'public', 'assets'), log);
  await finalizeManifest(next.assets, join(root, 'public', 'assets'));
  await writeForgeFiles(files, next, old, backup, charId);
  const result = {
    backup, charId, name: custom.entries[charId]?.name || built.records[built.ids.baseId].name,
    baseId: built.ids.baseId, goldenId: built.ids.goldenId, tier: built.tier,
    replacedChess: [...removedChess], replacedTokens: [...removedTokens],
    deletedAssets: deletedFiles.length, files: Object.keys(files), assetReport: assetInfo.report,
    translations: translations?.stats || null, reload: true,
  };
  log(`[forge] updated ${charId}: ${removedChess.size} chess replaced by ${built.ids.baseId} / ${built.ids.goldenId}, ${deletedFiles.length} asset files removed; backup: ${backup}`);
  return result;
}

// ---------------------------------------------------------------------------------------------------
// shipped operator replacement records (full snapshot + separately stored original)
// ---------------------------------------------------------------------------------------------------

const STATUS_FIELDS = ['phase', 'level', 'skillLevel', 'equipLevel'];
const shippedFiles = (root) => {
  const dataDir = join(root, 'data');
  return {
    chess: join(dataDir, 'chess.json'), bonds: join(dataDir, 'bonds.json'),
    garrisons: join(dataDir, 'garrisons.json'), custom: join(dataDir, 'custom-operators.json'),
    customI18n: join(dataDir, 'custom-i18n.json'),
    ...Object.fromEntries(FORGE_LANGS.map((lang) => [`dataOverlay${langKey(lang)}`, join(dataDir, 'i18n', `forge.${lang}.json`)])),
    research03: join(root, 'docs', 'research', '03-operators.json'),
  };
};

const deepCopy = (value) => (value == null ? value : JSON.parse(JSON.stringify(value)));

function ensureCustom(next) {
  next.custom ||= {
    version: 1, operators: [], chess: {}, tokens: {}, bonds: {}, garrisons: {},
    garrisonRecords: {}, entries: {}, shippedReplacements: {}, shippedOriginals: {},
  };
  for (const key of ['chess', 'tokens', 'bonds', 'garrisons', 'garrisonRecords', 'entries', 'shippedReplacements', 'shippedOriginals']) {
    next.custom[key] ||= {};
  }
  if (!Array.isArray(next.custom.operators)) next.custom.operators = [];
  return next.custom;
}

const researchRowsFor = (research, ids) => Object.fromEntries(ids.map((id) => [
  id, deepCopy(research?.chess?.find((row) => row?.chessId === id)) || null,
]));

/** The first pre-edit snapshot is kept separately and never overwritten by later replacement edits. */
function captureShippedOriginal({ pair, chess, garrisons, custom, research }) {
  const ids = uniq([...(pair.base.garrisonIds || []), ...(pair.golden.garrisonIds || [])]);
  const records = {};
  for (const id of ids.filter((x) => String(x).startsWith('garrison_x_bf_'))) {
    const rec = garrisons?.[id] || custom?.garrisonRecords?.[id];
    if (rec) records[id] = deepCopy(rec);
  }
  return {
    chessId: pair.baseId, baseId: pair.baseId, goldenId: pair.goldenId,
    charId: pair.base.charId, name: pair.base.name || pair.base.charId,
    capturedAt: new Date().toISOString(),
    chess: { [pair.baseId]: deepCopy(chess[pair.baseId]), [pair.goldenId]: deepCopy(chess[pair.goldenId]) },
    bonds: uniq([...(pair.base.bonds || []), ...(pair.golden.bonds || [])]),
    garrisonIds: ids,
    garrisonRecords: records,
    research: researchRowsFor(research, [pair.baseId, pair.goldenId]),
  };
}

/**
 * Build a reviewable plan for replacing an operator that ships in data/chess.json. The chess ids stay exactly as they
 * are: runtime reads `tier`, not the digit inside the id, and renaming a shipped pair would break bond memberships,
 * garrison owners, research rows and id-derived kit lookups. `options.bonds` must be the full explicit list (an empty
 * array clears every bond) so a shipped edit never silently "infers" from the wiki.
 */
export async function prepareShippedEdit(options = {}, { root = ROOT } = {}) {
  const selector = String(options.chessId || options.baseId || options.charId || '').trim();
  if (!selector) throw Object.assign(new Error('missing chessId'), { status: 400 });
  const [chess, bonds, garrisons, custom, config] = await Promise.all([
    readJson(join(root, 'data', 'chess.json'), {}), readJson(join(root, 'data', 'bonds.json'), {}),
    readJson(join(root, 'data', 'garrisons.json'), {}), readJson(join(root, 'data', 'custom-operators.json'), {}),
    readJson(join(root, 'data', 'config.json'), {}),
  ]);
  const { base, golden, baseId, goldenId } = resolveShippedPair(chess, selector);
  const spec = normalizeGarrisonSpec(options);
  const newBonds = Array.isArray(options.bonds) ? uniq(options.bonds) : uniq(base.bonds || []);
  for (const id of newBonds) {
    if (!bonds[id] && !custom.bonds?.[id]) throw Object.assign(new Error(`unknown bond: ${id}`), { status: 400 });
  }
  const authored = prepareAuthoredGarrisons({ ...options, garrisonSpec: spec }, {
    alliances: [...Object.values(bonds), ...Object.values(custom.bonds || {})],
    charId: base.charId, garrisonsNow: { ...garrisons, ...(custom.garrisonRecords || {}) },
    viBondNames: await loadViBondNames(root),
  });
  for (const id of Object.keys(authored.records)) {
    const previous = garrisons[id] || custom.garrisonRecords?.[id];
    if (previous?.forgeCharId && previous.forgeCharId !== base.charId) {
      throw Object.assign(new Error(`authored garrison id belongs to another operator: ${id}`), { status: 409 });
    }
  }
  const newGarrisons = uniq([...spec.picked, ...authored.garrisonIds]);
  for (const id of spec.picked) {
    if (!garrisons[id] && !custom.garrisonRecords?.[id]) throw Object.assign(new Error(`unknown garrison: ${id}`), { status: 400 });
  }

  const tier = clamp(options.tier, 1, 6);
  const economy = config.economy || {};
  const priceTable = economy.chessPrice || {}, sellTable = economy.chessSell || {}, statusTable = economy.chessStatus || {};
  const usedSort = new Set(Object.values(chess)
    .filter((r) => r?.tier === tier && r.chessId !== baseId && r.chessId !== goldenId)
    .map((r) => r.shopSortId).filter(Number.isFinite));
  let shopSortId = num(base.shopSortId, 0) || 0;
  if (!shopSortId || usedSort.has(shopSortId)) shopSortId = Math.max(0, ...usedSort) + 1;
  const statusFor = (kind, current) => {
    const configStatus = statusTable[String(tier)]?.[kind] || {};
    return { ...(current || {}), ...Object.fromEntries(STATUS_FIELDS.filter((k) => configStatus[k] != null).map((k) => [k, configStatus[k]])) };
  };
  // Shipped normal/elite pairs use parallel garrison records (`garrison_16_a` / `garrison_16_b`). A picked record
  // must follow that split, while authored forge records are deliberately shared by both forms.
  const garrisonExists = (id) => !!(garrisons[id] || custom.garrisonRecords?.[id] || custom.garrisons?.[id]);
  const garrisonIdsFor = (kind) => newGarrisons.map((id) => {
    if (id.startsWith('garrison_x_bf_')) return id;
    const wanted = kind === 'golden' ? '_b' : '_a';
    const other = kind === 'golden' ? '_a' : '_b';
    if (!id.endsWith(other)) return id;
    const variant = `${id.slice(0, -2)}${wanted}`;
    return garrisonExists(variant) ? variant : id;
  });
  const newGarrisonIds = { normal: garrisonIdsFor('normal'), golden: garrisonIdsFor('golden') };
  const form = (rec, kind) => ({
    tier, price: num(priceTable[String(tier)]?.[kind], rec.price),
    sellPrice: num(sellTable[String(tier)]?.[kind], rec.sellPrice),
    shopSortId, bonds: newBonds, garrisonIds: newGarrisonIds[kind], status: statusFor(kind, rec.status),
  });
  const before = {
    normal: { tier: base.tier, price: base.price, sellPrice: base.sellPrice, shopSortId: base.shopSortId, bonds: [...(base.bonds || [])], garrisonIds: [...(base.garrisonIds || [])], status: { ...(base.status || {}) } },
    golden: { tier: golden.tier, price: golden.price, sellPrice: golden.sellPrice, shopSortId: golden.shopSortId, bonds: [...(golden.bonds || [])], garrisonIds: [...(golden.garrisonIds || [])], status: { ...(golden.status || {}) } },
  };
  const after = { normal: form(base, 'normal'), golden: form(golden, 'golden') };
  // Both forms of the pair may have their own garrison variants (garrison_01_a / _b), and a golden record can have a
  // bond list that differs slightly from the normal one. Take the union so removals clean both sides.
  const oldBonds = new Set([...(base.bonds || []), ...(golden.bonds || [])]);
  const oldGarrisons = new Set([...(base.garrisonIds || []), ...(golden.garrisonIds || [])]);
  const allNewGarrisons = uniq([...newGarrisonIds.normal, ...newGarrisonIds.golden]);
  const newGarrisonSet = new Set(allNewGarrisons);
  return {
    // The HTTP layer keeps this plan behind a preview token. /edit and /apply need to tell it apart from the built
    // operator prepared by the normal wiki path, which has no `shipped` marker.
    shipped: true,
    selector: baseId, chessId: baseId, charId: base.charId,
    baseId, goldenId, name: base.name || base.charId,
    replaced: !!custom.shippedReplacements?.[baseId],
    originalSaved: !!custom.shippedOriginals?.[baseId],
    options: { chessId: baseId, tier, bonds: newBonds, garrisonSpec: spec },
    before, after,
    bondDiff: { added: newBonds.filter((id) => !oldBonds.has(id)), removed: [...oldBonds].filter((id) => !newBonds.includes(id)) },
    garrisonDiff: {
      added: allNewGarrisons.filter((id) => !oldGarrisons.has(id)),
      removed: [...oldGarrisons].filter((id) => !newGarrisonSet.has(id)),
      removedAuthored: [...oldGarrisons].filter((id) => !newGarrisonSet.has(id) && id.startsWith('garrison_x_bf_')),
    },
    authored: { records: authored.records, options: authored.options, dsl: authored.options.dsl || [], ids: authored.garrisonIds },
    garrisonSpec: { ...spec, ids: newGarrisonIds.normal, authoredIds: authored.garrisonIds, dsl: authored.options.dsl || [] },
    // Preview can attach the resolved dictionaries; /edit with a token reuses exactly those translations.
    garrisonI18n: options.garrisonI18n && typeof options.garrisonI18n === 'object' ? options.garrisonI18n : null,
  };
}

/** Client-facing plan: ids, prices, membership diffs and the compiled Thuộc tính DSL; no raw tables. */
export function shippedPreviewDto(plan) {
  return {
    shipped: true, chessId: plan.chessId, charId: plan.charId, name: plan.name,
    ids: { baseId: plan.baseId, goldenId: plan.goldenId },
    replaced: !!plan.replaced, originalSaved: !!plan.originalSaved,
    before: plan.before, after: plan.after,
    bondDiff: plan.bondDiff, garrisonDiff: plan.garrisonDiff,
    garrison: plan.garrisonSpec,
    garrisonEffects: { text: plan.authored.options.text, alliance: plan.authored.options.alliance, label: plan.authored.options.label, dsl: plan.authored.dsl, ids: plan.authored.ids },
    translations: plan.garrisonI18n ? {
      ...Object.fromEntries(FORGE_LANGS.map((lang) => [lang, plan.garrisonI18n[lang] || {}])),
      stats: { strings: Object.keys(plan.garrisonI18n.vi || {}).length },
    } : null,
  };
}

/**
 * Save a full replacement pair in `custom.shippedReplacements`, keep the first original snapshot in
 * `custom.shippedOriginals`, and write the replacement wholesale into the generated tables. Later edits overwrite only
 * the replacement; the saved original is what a revert restores. One backup, one write, no custom operator entry.
 */
export async function applyShippedEdit(prepared, { log = () => {}, root = ROOT } = {}) {
  // Re-plan against the files as they are now: a preview token may be minutes old.
  const plan = await prepareShippedEdit(prepared?.options || prepared, { root });
  const files = shippedFiles(root);
  const { old, next, backup } = await readAndBackupForgeFiles(files, root);
  const pair = resolveShippedPair(old.chess, plan.chessId);
  const pairIds = [pair.baseId, pair.goldenId];
  const custom = ensureCustom(next);
  next.garrisons ||= {};
  next.customI18n ||= {
    version: 1, operators: [], dataOverlays: {},
    ...Object.fromEntries(FORGE_LANGS.map((lang) => [lang, {}])),
  };
  next.customI18n.dataOverlays ||= {};
  for (const lang of FORGE_LANGS) next.customI18n[lang] ||= {};

  // The original is captured only on the first update; a second edit must not make the edited pair the "original".
  if (!custom.shippedOriginals[pair.baseId]) {
    custom.shippedOriginals[pair.baseId] = captureShippedOriginal({
      pair, chess: old.chess, garrisons: old.garrisons, custom: old.custom, research: old.research03,
    });
  }

  const replacementChess = {};
  for (const [kind, id] of [['normal', pair.baseId], ['golden', pair.goldenId]]) {
    const full = deepCopy(next.chess[id] || old.chess[id]);
    const fields = plan.after[kind];
    Object.assign(full, {
      tier: fields.tier, price: fields.price, sellPrice: fields.sellPrice,
      shopSortId: fields.shopSortId, bonds: [...fields.bonds], garrisonIds: [...fields.garrisonIds],
      status: { ...(full.status || {}), ...fields.status },
    });
    replacementChess[id] = deepCopy(full);
    // Replacement, not a partial patch: every field in the generated record comes from this saved snapshot.
    next.chess[id] = deepCopy(full);
  }
  const replacementBonds = uniq([
    ...(replacementChess[pair.baseId].bonds || []), ...(replacementChess[pair.goldenId].bonds || []),
  ]);
  const replacementGarrisonIds = uniq([
    ...(replacementChess[pair.baseId].garrisonIds || []), ...(replacementChess[pair.goldenId].garrisonIds || []),
  ]);
  stripShippedMemberships(next, pairIds);
  applyShippedMemberships(next, {
    baseId: pair.baseId, goldenId: pair.goldenId, bonds: replacementBonds, garrisonIds: replacementGarrisonIds,
  }, { visible: next.chess[pair.baseId].visible !== false });

  const authoredIds = new Set(Object.keys(plan.authored.records));
  for (const id of plan.garrisonDiff.removedAuthored) {
    if (authoredIds.has(id)) continue;
    if (Object.values(next.chess).some((r) => (r.garrisonIds || []).includes(id))) continue;
    delete next.garrisons[id];
    delete custom.garrisonRecords[id];
    delete custom.garrisons[id];
  }
  const replacementGarrisonRecords = {};
  for (const [id, rec] of Object.entries(plan.authored.records)) {
    const full = { ...deepCopy(rec), owners: [...pairIds] };
    next.garrisons[id] = deepCopy(full);
    custom.garrisonRecords[id] = deepCopy(full);
    custom.garrisons[id] = { owners: [...pairIds] };
    replacementGarrisonRecords[id] = deepCopy(full);
  }

  const overlayKey = `shipped:${pair.baseId}`;
  if (Object.keys(plan.authored.records).length) {
    const supplied = plan.garrisonI18n || prepared?.garrisonI18n || prepared?.translations || {};
    const perLang = Object.fromEntries(FORGE_LANGS.map((lang) => {
      const authoredVi = Object.fromEntries(Object.values(plan.authored.records)
        .filter((r) => typeof r.forgeText === 'string' && r.forgeText.trim()).map((r) => [r.desc, r.forgeText.trim()]));
      const dict = { ...(next.customI18n[lang] || {}), ...(supplied[lang] || {}) };
      if (lang === 'vi') Object.assign(dict, authoredVi);
      return [lang, buildForgeDataOverlay({ authoredGarrisons: plan.authored.records }, dict, lang)];
    }));
    // Persist every language's dictionary: a later edit or rebuild must not make a shipped Attribute fall back to EN.
    for (const lang of FORGE_LANGS) Object.assign(next.customI18n[lang], supplied[lang] || {});
    next.customI18n.dataOverlays[overlayKey] = perLang;
  } else delete next.customI18n.dataOverlays[overlayKey];
  for (const lang of FORGE_LANGS) next[`dataOverlay${langKey(lang)}`] = mergeForgeDataOverlays(next.customI18n, lang, old[`dataOverlay${langKey(lang)}`]);

  const replacementResearch = {};
  if (Array.isArray(next.research03?.chess)) {
    for (const [kind, id] of [['normal', pair.baseId], ['golden', pair.goldenId]]) {
      const row = next.research03.chess.find((c) => c?.chessId === id);
      if (!row) continue;
      const fields = plan.after[kind];
      Object.assign(row, {
        tier: fields.tier, shopLevelSortId: fields.shopSortId,
        purchasePrice: fields.price, chessSoldPrice: fields.sellPrice,
        garrisonIds: [...fields.garrisonIds],
      });
      row.status = { ...(row.status || {}), ...fields.status };
      replacementResearch[id] = deepCopy(row);
    }
  }

  custom.shippedReplacements[pair.baseId] = {
    chessId: pair.baseId, baseId: pair.baseId, goldenId: pair.goldenId,
    charId: pair.base.charId, name: pair.base.name || pair.base.charId,
    tier: plan.after.normal.tier, appliedAt: new Date().toISOString(),
    originalKey: pair.baseId,
    replacement: {
      chess: replacementChess,
      bonds: replacementBonds,
      garrisonIds: replacementGarrisonIds,
      garrisonRecords: replacementGarrisonRecords,
      research: replacementResearch,
    },
  };

  await writeForgeFiles(files, next, old, backup, pair.base.charId);
  const result = {
    backup, charId: pair.base.charId, name: pair.base.name || pair.base.charId,
    baseId: pair.baseId, goldenId: pair.goldenId,
    tier: plan.after.normal.tier, idsPreserved: true, replacement: true,
    originalSavedAt: 'data/custom-operators.json → shippedOriginals',
    before: plan.before, after: plan.after,
    files: Object.keys(files), reload: true,
  };
  log(`[forge] shipped ${pair.baseId}/${pair.goldenId} replacement saved (original kept separately): tier ${plan.before.normal.tier} → ${result.tier}, bond ${plan.bondDiff.removed.length}−/${plan.bondDiff.added.length}+; backup: ${backup}`);
  return result;
}

/** Remove a shipped replacement, restore the separately saved original and delete the saved snapshot after success. */
export async function revertShippedEdit(options = {}, { log = () => {}, root = ROOT } = {}) {
  const selector = typeof options === 'string' ? options
    : String(options.chessId || options.baseId || options.goldenId || options.charId || '').trim();
  if (!selector) throw Object.assign(new Error('missing chessId'), { status: 400 });
  const files = shippedFiles(root);
  const { old, next, backup } = await readAndBackupForgeFiles(files, root);
  const custom = ensureCustom(next);
  next.garrisons ||= {};
  const updates = custom.shippedReplacements;
  const key = Object.keys(updates).find((id) => id === selector)
    || Object.keys(updates).find((id) => {
      const u = updates[id];
      return u?.charId === selector || u?.baseId === selector || u?.goldenId === selector || u?.chessId === selector;
    });
  if (!key) throw Object.assign(new Error(`no shipped update to remove: ${selector}`), { status: 404 });
  const update = updates[key];
  const original = custom.shippedOriginals[key];
  if (!original?.chess?.[key]) throw Object.assign(new Error(`saved original is missing for ${key}`), { status: 409 });
  const baseId = original.baseId || key;
  const goldenId = original.goldenId || update.goldenId;
  const pairIds = uniq([baseId, goldenId]);
  const name = original.name || update.name || baseId;
  const charId = original.charId || update.charId || '';

  for (const id of pairIds) {
    if (!original.chess[id]) throw Object.assign(new Error(`saved original is missing ${id}`), { status: 409 });
    next.chess[id] = deepCopy(original.chess[id]);
  }
  stripShippedMemberships(next, pairIds);
  applyShippedMemberships(next, {
    baseId, goldenId, bonds: original.bonds || [], garrisonIds: original.garrisonIds || [],
  }, { visible: next.chess[baseId].visible !== false });

  const originalRecords = original.garrisonRecords || {};
  for (const [id, rec] of Object.entries(originalRecords)) {
    next.garrisons[id] = deepCopy(rec);
    custom.garrisonRecords[id] = deepCopy(rec);
    custom.garrisons[id] = { owners: Array.isArray(rec.owners) ? [...rec.owners] : [...pairIds] };
  }
  const removedGarrisons = [];
  for (const id of Object.keys(update.replacement?.garrisonRecords || {})) {
    if (originalRecords[id]) continue;
    if (Object.values(next.chess).some((r) => (r.garrisonIds || []).includes(id))) continue;
    delete next.garrisons[id];
    delete custom.garrisonRecords[id];
    delete custom.garrisons[id];
    removedGarrisons.push(id);
  }

  if (Array.isArray(next.research03?.chess)) {
    for (const [id, row] of Object.entries(original.research || {})) {
      const at = next.research03.chess.findIndex((c) => c?.chessId === id);
      if (!row) {
        if (at >= 0) next.research03.chess.splice(at, 1);
        continue;
      }
      if (at >= 0) next.research03.chess[at] = deepCopy(row);
      else next.research03.chess.push(deepCopy(row));
    }
  }

  next.customI18n ||= {};
  next.customI18n.dataOverlays ||= {};
  delete next.customI18n.dataOverlays[`shipped:${baseId}`];
  for (const lang of FORGE_LANGS) next[`dataOverlay${langKey(lang)}`] = mergeForgeDataOverlays(next.customI18n, lang, next[`dataOverlay${langKey(lang)}`]);

  delete updates[key];
  delete custom.shippedOriginals[key];
  await writeForgeFiles(files, next, old, backup, charId);
  const result = {
    backup, charId, name, baseId, goldenId,
    reverted: true, removedGarrisons,
    files: Object.keys(files), reload: true,
  };
  log(`[forge] shipped ${baseId}/${goldenId} update removed; saved original restored; backup: ${backup}`);
  return result;
}

/** One-call shipped replacement used by the API when no preview token is present. */
export async function editShippedOperator(options, { log = () => {}, root = ROOT } = {}) {
  return applyShippedEdit(await prepareShippedEdit(options, { root }), { log, root });
}

/** One-call prepare: resolve wiki → build records → download assets (used by preview). */
export async function prepareOperator(options = {}, { log = () => {} } = {}) {
  const [tables, bondsNow, garrisonsNow] = await Promise.all([
    loadTables(), readJson(join(DATA_DIR, 'bonds.json'), {}), readJson(join(DATA_DIR, 'garrisons.json'), {}),
  ]);
  const tier = clamp(options.tier, 1, 6);
  const wiki = await resolveWikiOperator(options.query, {
    charTable: tables.charTable, pageTitle: options.pageTitle || null,
  });
  if (!tables.charTable[wiki.charId]) throw new Error(`char ${wiki.charId} missing from character_table`);
  const inferredBonds = inferBonds(tables.charTable[wiki.charId], wiki, bondsNow);
  // The UI offers Tộc (SEASON) and Hệ (REGULAR) as separate lists; the engine keeps one bondIds array.
  const splitBonds = options.tribes === undefined && options.systems === undefined ? null
    : uniq([...(Array.isArray(options.tribes) ? options.tribes : []), ...(Array.isArray(options.systems) ? options.systems : [])]);
  const bonds = options.bonds === undefined || options.bonds === null
    ? (splitBonds || inferredBonds)
    : options.bonds;
  const spec = normalizeGarrisonSpec(options);
  const authored = prepareAuthoredGarrisons(options, {
    alliances: Object.values(bondsNow), charId: wiki.charId, garrisonsNow,
    viBondNames: await loadViBondNames(ROOT),
  });
  const garrisons = uniq([...spec.picked, ...authored.garrisonIds]);
  const built = await buildOperatorRecords({
    query: options.query, charId: wiki.charId, tier, bonds, garrisons,
    defaultSkillIndex: options.defaultSkillIndex ?? null, moduleId: options.moduleId ?? null,
    wiki, charTableOverride: tables.charTable[wiki.charId], garrisonRecords: authored.records,
    reuseExistingPair: !!options.reuseExistingPair,
  });
  built.authoredGarrisonOptions = authored.options;
  built.garrisonSpec = { ...spec, ids: garrisons, authoredIds: authored.garrisonIds, dsl: authored.options.dsl };
  const assetInfo = await installOperatorAssets({
    built, voices: !!options.voices, voiceLang: options.voiceLang, voiceVariety: !!options.voiceVariety, log,
  });
  const translations = await buildTranslations(built, { log });
  return { built, assetInfo, translations, meta: { tier, bondsNow, garrisonsNow } };
}

/** Client-facing DTO (never include raw official tables or internal model objects). */
export function previewDto(prepared) {
  const { built, assetInfo, translations } = prepared;
  const voice = assetInfo.report?.voice || null;
  const normal = built.records[built.ids.baseId];
  const golden = built.records[built.ids.goldenId];
  return {
    query: built.wiki?.originalTitle,
    wiki: { title: built.wiki?.title, redirectedFrom: built.wiki?.redirectedFrom, filename: built.wiki?.filename, faction: built.wiki?.faction || [] },
    charId: built.charId, name: normal.name, sourceName: normal.sourceName,
    appellation: built.char.appellation, tier: built.tier, rarity: normal.rarity,
    profession: normal.profession, subProfessionId: normal.subProfessionId,
    ids: built.ids, bonds: built.bondIds, garrisons: built.garrisonIds,
    garrison: built.garrisonSpec || {},
    garrisonEffects: {
      text: built.authoredGarrisonOptions?.text || '',
      alliance: built.authoredGarrisonOptions?.alliance || null,
      label: built.authoredGarrisonOptions?.label || '',
      dsl: built.authoredGarrisonOptions?.dsl || [],
      ids: Object.keys(built.authoredGarrisons || {}),
    },
    skillOptions: built.skillOptions, selectedSkillIndex: built.selectedSkillIndex,
    moduleOptions: built.moduleOptions, selectedModuleId: built.selectedModuleId,
    moduleChoice: built.moduleChoice ?? (built.selectedModuleId || 'auto'),
    normal: { status: normal.status, stats: normal.stats, skill: normal.skill && { skillId: normal.skill.skillId, name: normal.skill.name, level: normal.skill.level, index: normal.skill.index, prefabId: normal.skill.prefabId || null }, module: normal.module },
    golden: { status: golden.status, stats: golden.stats, skill: golden.skill && { skillId: golden.skill.skillId, name: golden.skill.name, level: golden.skill.level, index: golden.skill.index, prefabId: golden.skill.prefabId || null }, module: golden.module, modules: (golden.modules || []).map((m) => ({ id: m.uniEquipId, name: m.name, typeName: m.typeName })) },
    assets: { chars: Object.keys(assetInfo.patch.chars || {}), skills: Object.keys(assetInfo.patch.skills || {}), files: assetInfo.newFiles.size, report: assetInfo.report },
    voice,
    translations: translations ? {
      ...Object.fromEntries(FORGE_LANGS.map((lang) => [lang, translations[lang]])),
      stats: translations.stats,
    } : null,
    warnings: uniq([
      ...(assetInfo.report?.misses || []), ...(assetInfo.report?.downloadErrors || []), ...(assetInfo.report?.spineProblems || []),
      ...(voice?.error ? [`wiki.gg voice: ${voice.error}`] : []),
      ...(voice?.misses || []).map((p) => `wiki.gg voice: ${p}`),
      ...(voice?.downloadErrors || []).map((p) => `wiki.gg voice: ${p}`),
    ]),
  };
}

export function createForge({ log = () => {} } = {}) {
  return {
    prepare: (opts) => prepareOperator(opts, { log }),
    apply: (prepared) => applyPrepared(prepared.built, prepared.assetInfo, { log, translations: prepared.translations }),
  };
}

// ---------------------------------------------------------------------------------------------------
// CLI (preview only — applying is done by the server API)
// ---------------------------------------------------------------------------------------------------

const invoked = (() => {
  try { return resolve(process.argv[1] || '') === fileURLToPath(import.meta.url); } catch { return false; }
})();
if (invoked && process.argv.includes('--regenerate-i18n')) {
  regenerateForgeI18n({ log: (m) => console.error(m) })
    .then((stats) => console.log(JSON.stringify(stats)))
    .catch((e) => { console.error(e.message); process.exitCode = 1; });
} else if (invoked) {
  const [query, ...rest] = process.argv.slice(2);
  const opt = { voices: rest.includes('--voices'), voiceVariety: rest.includes('--voice-variety') };
  const args = rest.filter((a) => !['--voices', '--no-voices', '--voice-variety'].includes(a));
  for (let i = 0; i < args.length; i += 2) {
    const k = args[i]?.replace(/^--/, '');
    if (k === 'tier') opt.tier = Number(args[i + 1]);
    else if (k === 'skill') opt.defaultSkillIndex = Number(args[i + 1]);
    else if (k === 'module') opt.moduleId = args[i + 1];
    else if (k === 'bonds') opt.bonds = String(args[i + 1] || '').split(',').filter(Boolean);
    else if (k === 'tribes') opt.tribes = String(args[i + 1] || '').split(',').filter(Boolean);
    else if (k === 'systems') opt.systems = String(args[i + 1] || '').split(',').filter(Boolean);
    else if (k === 'garrisons') opt.garrisons = String(args[i + 1] || '').split(',').filter(Boolean);
    else if (k === 'voice-lang') opt.voiceLang = args[i + 1];
  }
  if (!query) { console.error('usage: node tools/operator-forge.mjs "<wiki name>" [--tier N] [--skill I] [--module ID] [--tribes a,b] [--systems a,b] [--bonds a,b] [--garrisons a,b] [--voices] [--voice-lang all|cn|jp|en|kr|native] [--voice-variety]'); process.exitCode = 2; }
  else prepareOperator({ query, ...opt }, { log: (m) => console.error(m) })
    .then((p) => console.log(JSON.stringify(previewDto(p), null, 2)))
    .catch((e) => { console.error(e.message); if (e.tried) console.error(JSON.stringify(e.tried, null, 2)); process.exitCode = 1; });
}
