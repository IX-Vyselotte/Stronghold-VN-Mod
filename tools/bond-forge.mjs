#!/usr/bin/env node
// tools/bond-forge.mjs — on-demand writer behind the browser Bond Forge.
// It adds a small overlay of custom bonds to data/bonds.json (so the Operator Forge's /meta sees them
// immediately), persists it in data/custom-bonds.json so `npm run build-data` cannot drop it, patches
// the asset manifest for the icon, and writes one data/i18n/forge.<lang>.json per language.
// Import-safe: no CLI side effects. All mutations are atomic, with a timestamped backup.

import { readFile, readdir, writeFile, mkdir, rename, rm } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRecordOverlay } from '../shared/i18nData.js';
// [src: shared/plugins/limits.js PLUGIN_GAIN_COUNT_MAX] Safety cap on a single grant loop, not a game rule.
import { PLUGIN_GAIN_COUNT_MAX } from '../shared/plugins/limits.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
const LANGS = ['vi', 'en', 'ja', 'ko', 'zh-TW'];
const CUSTOM = path.join(DATA, 'custom-bonds.json');
const BONDS = path.join(DATA, 'bonds.json');
// Slugs use hyphens; bondId() turns them into underscores, so both appear in generated ids.
const ID_RE = /^bond_x_bf_[a-z0-9][a-z0-9_-]{1,31}_one$/;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,31}$/;
// A shipped bond may opt into Bond Forge editing with `forgeEditable: true` on its data record
// (e.g. Ave Mujica, whose Stage Tension mechanics are hard-coded in the sim). Such a record is
// listed and loaded like a catalogue bond, but its bespoke effect payload is preserved on save
// and it can never be deleted through the tool. New bonds created here always use ID_RE ids.
const SAFE_ID_RE = /^[A-Za-z][A-Za-z0-9_-]{1,63}$/;
const isForgePatternId = (id) => ID_RE.test(String(id || ''));
/**
 * Tombstones of bonds deleted through this tool, as recorded in data/custom-bonds.json
 * (`deleted: [ids]`, plus the `deleted: true` entry flag the writer stamps alongside).
 * A tombstone is what keeps a shipped forgeEditable bond deleted across a data rebuild:
 * build-data regenerates shipped bonds, so merely dropping the live record would resurrect it.
 */
function deletedBondIds(custom) {
  const out = new Set();
  for (const id of Array.isArray(custom?.deleted) ? custom.deleted : []) {
    if (typeof id === 'string' && id) out.add(id);
  }
  for (const [id, e] of Object.entries(custom?.entries || {})) {
    if (e?.deleted === true) out.add(id);
  }
  return out;
}

function shippedEditableRecord(bonds, custom, id) {
  if (deletedBondIds(custom).has(id)) return null;
  const rec = custom?.bonds?.[id] ?? bonds?.[id];
  return rec && rec.forgeEditable === true ? rec : null;
}

/**
 * A shipped forgeEditable bond is edited through the ordinary effect-text area: its compiled
 * per-tier payload must carry its core sentences for both tiers, or the save would silently keep
 * the old numbers while only the prose changed. Reject it here. Each shipped bespoke bond names
 * the kinds its seeded sentences compile to (Ave Mujica's Stage Tension step + Unmasked;
 * Black Market's bmStep/bmDr/bmHeal) — a future shipped bond must add its entry here (and in
 * the guard test) when it opts in, or its numbers would edit as no-ops.
 */
const SHIPPED_REQUIRED_KINDS = Object.freeze({
  aveMujicaShip: { kinds: ['aveStep', 'aveUnmasked'], tiers: [0, 1] },
  // Black Market's core numbers are shared across tiers and seeded identically in both; only the
  // [2] text is operative (the writer skips its later tiers), so only it must carry the sentences.
  blackMarketShip: { kinds: ['bmStep', 'bmDr', 'bmHeal'], tiers: [0] },
});
function validateShippedCompiled(spec, bondId) {
  const required = SHIPPED_REQUIRED_KINDS[bondId];
  if (!required) return;
  const bad = (msg) => Object.assign(new Error(msg), { status: 400 });
  const tiers = spec?.effect?.customForgeEffects?.tierEffects;
  if (!Array.isArray(tiers) || tiers.length < 2) {
    throw bad(`effect text must describe the ${bondId} core sentences (${required.kinds.join(', ')}) for both tiers`);
  }
  for (const i of required.tiers) {
    const kinds = new Set((tiers[i]?.effects || []).map((e) => e?.kind));
    if (!required.kinds.every((k) => kinds.has(k))) {
      throw bad(`tier ${i + 1} effect text must describe its core sentences (${required.kinds.join(', ')})`);
    }
  }
  if (bondId === 'blackMarketShip') {
    // The sale partition is one roll: reward and failure chances are the same number by spec, and
    // both extremes must stay described per tier or the save would silently keep the old table.
    for (const i of [0, 1]) {
      const meta = tiers[i]?.meta || [];
      const need = ['bmSaleReward', 'bmSaleFail', 'bmSaleJackpot', 'bmSaleWipe'];
      const kinds = new Set(meta.map((e) => e?.kind));
      if (!need.every((k) => kinds.has(k))) {
        throw bad(`tier ${i + 1} non-combat text must describe its sale outcomes (${need.join(', ')})`);
      }
      const reward = meta.find((e) => e?.kind === 'bmSaleReward');
      const fail = meta.find((e) => e?.kind === 'bmSaleFail');
      if (reward && fail && reward.chance !== fail.chance) {
        throw bad(`tier ${i + 1} sale reward and failure chances must match (one shared roll)`);
      }
    }
  }
}
// [FORGE] Every written sale probability, including same-tier and fixed-tier operator rewards.
const SALE_CHANCE_KINDS = new Set([
  'sellCoinChance', 'sellItemChance', 'sellChessChance', 'sellFixedTierChance',
]);

const readJson = async (p, fallback) => {
  try { return JSON.parse(await readFile(p, 'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
};
const writeJson = async (p, value, indent = 0) => {
  await mkdir(path.dirname(p), { recursive: true });
  const tmp = `${p}.tmp-${process.pid}-${randomUUID()}`;
  await writeFile(tmp, JSON.stringify(value, null, indent) + '\n');
  await rename(tmp, p);
};
const uniq = (a) => [...new Set((Array.isArray(a) ? a : []).filter((x) => typeof x === 'string' && x))];
const num = (v, d = null) => (Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : d);
/** Membership ids may come from the authored bond, the live bond and the Operator Forge overlay; keep all of them. */
const mergedMembership = (records) => ({
  members: uniq(records.flatMap((r) => (Array.isArray(r?.members) ? r.members : []))),
  visibleMembers: uniq(records.flatMap((r) => (Array.isArray(r?.visibleMembers) ? r.visibleMembers : []))),
});

export const bondId = (slug) => `bond_x_bf_${String(slug).replaceAll('-', '_')}_one`;
export const validSlug = (slug) => SLUG_RE.test(String(slug || ''));
export const languages = () => [...LANGS];

/** Read back the plain-language translations this tool wrote into the aggregate data overlays. */
async function translationsFor(id, record, root = ROOT) {
  const out = {};
  // Raw record text is source-language (zh) data text: it may seed another language's field only when
  // it carries no CJK (Ave Mujica's Latin proper name, its Vietnamese-baked desc). Presenting Chinese
  // record text as the en/vi translation (Black Market, 2026-12-11) both displays the wrong language
  // and bakes it in as an authored translation on the next forge save.
  const hasCjk = (s) => /[\u3400-\u9FFF\uF900-\uFAFF]/.test(String(s || ''));
  for (const lang of LANGS) {
    const file = path.join(root, 'data', 'i18n', `forge.${lang}.json`);
    const overlay = existsSync(file) ? await readJson(file, {}) : {};
    // Shipped records also localize through the standard data overlays (data/i18n/<lang>.json);
    // a forgeEditable bond that was never edited in the forge has no forge.* entry yet.
    const shipped = await readJson(path.join(root, 'data', 'i18n', `${lang}.json`), {});
    const pick = (s) => overlay.names?.[s] || shipped.names?.[s];
    // Long texts live on the overlay's by-id leaves, not in the names map.
    const fileDesc = (ov) => ov?.files?.bonds?.[id]?.desc || ov?.files?.bonds?.[id]?.effectDesc || '';
    // A shipped forgeEditable record's name is its authored display name (Ave Mujica), so English
    // starts from it instead of forcing the author to retype a proper noun before any edit can save.
    const name = pick(record?.name)
      || ((lang === 'vi' || (lang === 'en' && record?.forgeEditable === true)) && !hasCjk(record?.name) ? record?.name : '');
    const desc = pick(record?.desc) || pick(record?.effectDesc) || fileDesc(overlay) || fileDesc(shipped)
      || (lang === 'vi' && !hasCjk(record?.desc) ? (record?.desc || '') : '');
    // Per-tier current-effect sentences live on the overlay's tier leaves, not in names — read them
    // back so an Edit round-trip (and the per-language tier fields in the form) does not lose them.
    const tierDescOf = (ov) => (ov?.files?.bonds?.[id]?.customForgeEffects?.tierEffects || [])
      .map((t) => (typeof t?.effectDesc === 'string' ? t.effectDesc : ''));
    const ovTiers = tierDescOf(overlay);
    const tierDescs = ovTiers.some(Boolean) ? ovTiers : tierDescOf(shipped);
    out[lang] = { name: String(name || ''), desc: String(desc || ''), ...(tierDescs.some(Boolean) ? { tierDescs } : {}) };
  }
  return out;
}

async function backupFiles(root, files) {
  const backup = path.join(root, '.cache', 'bond-forge', 'backups', new Date().toISOString().replace(/[:.]/g, '-'));
  await mkdir(backup, { recursive: true });
  for (const [name, p] of Object.entries(files)) {
    if (existsSync(p)) await writeFile(path.join(backup, `${name}.json`), await readFile(p));
  }
  return backup;
}

/** Everything the tool needs to render its initial state. */
export async function listBonds({ root = ROOT } = {}) {
  const [bonds, custom, tokens, manifest] = await Promise.all([
    readJson(path.join(root, 'data', 'bonds.json'), {}),
    readJson(path.join(root, 'data', 'custom-bonds.json'), {}),
    readJson(path.join(root, 'data', 'tokens.json'), {}),
    readJson(path.join(root, 'data', 'assets.json'), {}),
  ]);
  const list = Object.values(bonds).map((b) => ({
    id: b.bondId, name: b.name || b.effectName || b.bondId,
    type: b.bondType || null, core: !!b.isCore,
    thresholds: Array.isArray(b.thresholds) ? b.thresholds : [],
    custom: b.customForge === true,
  })).sort((a, b) => String(a.id).localeCompare(String(b.id)));
  // The custom list is a separate, editable catalogue; the flat `custom` id list stays for older callers.
  const customList = await Promise.all(Object.entries(custom.bonds || {}).map(async ([id, b]) => ({
    id, name: b.name || b.effectName || id,
    slug: custom.entries?.[id]?.slug || String(id).replace(/^bond_x_bf_/, '').replace(/_one$/, '').replaceAll('_', '-'),
    type: b.bondType || null, core: !!b.isCore,
    thresholds: Array.isArray(b.thresholds) ? b.thresholds : [],
    activationMode: b.maxCount != null ? 'exact' : 'upward',
    appliedAt: custom.entries?.[id]?.appliedAt || null,
    updatedAt: custom.entries?.[id]?.updatedAt || null,
    icon: typeof manifest?.bonds?.[id] === 'string' ? manifest.bonds[id] : null,
    i18n: await translationsFor(id, b, root),
    shipped: b.forgeEditable === true,
    deletable: true,
  })));
  // Shipped bonds flagged `forgeEditable` (data/bonds.json) join the same editable list even before
  // their first edit writes a catalogue snapshot, so every such bond is recognisable by the tool.
  // A tombstoned (deleted) shipped bond stays out even if a stale live record still carries it.
  const knownIds = new Set(customList.map((b) => b.id));
  const tombstoned = deletedBondIds(custom);
  for (const b of Object.values(bonds || {})) {
    if (!b || b.forgeEditable !== true || !b.bondId || knownIds.has(b.bondId) || tombstoned.has(b.bondId)) continue;
    customList.push({
      id: b.bondId, name: b.name || b.effectName || b.bondId,
      slug: String(b.bondId).replace(/^bond_x_bf_/, '').replace(/_one$/, '').replaceAll('_', '-'),
      type: b.bondType || null, core: !!b.isCore,
      thresholds: Array.isArray(b.thresholds) ? b.thresholds : [],
      activationMode: b.maxCount != null ? 'exact' : 'upward',
      appliedAt: null, updatedAt: null,
      icon: typeof manifest?.bonds?.[b.bondId] === 'string' ? manifest.bonds[b.bondId] : null,
      i18n: await translationsFor(b.bondId, b, root),
      shipped: true, deletable: true,
    });
    knownIds.add(b.bondId);
  }
  customList.sort((a, b) => String(a.id).localeCompare(String(b.id)));
  // Only summons already in data/tokens.json can be spawned; never invent a token id.
  const tokenList = Object.values(tokens).filter((t) => t && (t.tokenId || t.id))
    .map((t) => ({ id: t.tokenId || t.id, name: t.name || t.tokenId || t.id }))
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
  return { bonds: list, custom: Object.keys(custom.bonds || {}), customList, tokens: tokenList };
}

/** Full record + authored translations for one forge bond, used by the Edit form. */
export async function getBondForEdit(id, { root = ROOT } = {}) {
  if (!SAFE_ID_RE.test(String(id || ''))) throw Object.assign(new Error('invalid bond id'), { status: 400 });
  const [custom, bonds] = await Promise.all([
    readJson(path.join(root, 'data', 'custom-bonds.json'), {}),
    readJson(path.join(root, 'data', 'bonds.json'), {}),
  ]);
  // Catalogue bonds load from the authored snapshot; a shipped `forgeEditable` bond (Ave Mujica)
  // loads its live data record until an edit writes a catalogue snapshot for it.
  const record = custom.bonds?.[id] ?? shippedEditableRecord(bonds, custom, id);
  if (!record) throw Object.assign(new Error('bond was not made by the Bond Forge'), { status: 404 });
  const manifest = await readJson(path.join(root, 'data', 'assets.json'), {});
  return {
    id, record,
    shipped: record.forgeEditable === true,
    icon: typeof manifest?.bonds?.[id] === 'string' ? manifest.bonds[id] : null,
    i18n: await translationsFor(id, record, root),
  };
}

/**
 * Validate a form submission before any file is touched. Throws with `.status = 400`.
 * Numbers all come from the author; nothing here invents a game value.
 */
export function validateSpec(spec = {}) {
  const bad = (msg) => Object.assign(new Error(msg), { status: 400 });
  const slugId = bondId(spec.slug);
  let bondCatalog = null;
  const inBondData = (id) => {
    if (!bondCatalog) {
      try { bondCatalog = JSON.parse(readFileSync(path.join(DATA, 'bonds.json'), 'utf8')); }
      catch { bondCatalog = {}; }
    }
    return !!bondCatalog[id];
  };
  // Editing a shipped `forgeEditable` bond keeps its existing id (e.g. aveMujicaShip): the form
  // sends it as spec.id and that id wins over the slug-derived forge id. A new bond never does this
  // (applyBond rejects a non-pattern override), so creation keeps the bond_x_bf_ namespace.
  const ownId = typeof spec.id === 'string' && spec.id && (isForgePatternId(spec.id) || inBondData(spec.id))
    ? spec.id : slugId;
  /** Layer targets must be ids already in the authoritative data, or this bond's own generated id. */
  const knownBondId = (id) => {
    if (typeof id !== 'string' || !id) return false;
    return id === ownId || id === slugId || inBondData(id);
  };
  /** Author-side values only: every listed number was written in the effect text, never inferred here. */
  const checkEffects = (list) => {
    for (const e of Array.isArray(list) ? list : []) {
      if (!e || typeof e.kind !== 'string') throw bad('invalid forge effect');
      // [FORGE] HP-loss / kill counters are Forge-only. The browser took every id from /meta (or generated this
      // bond's own id); the server re-checks it against data/bonds.json before a record is written.
      // [FORGE] Alliance-layer stat scaling is Forge-only; the step, percent/flat value and alliance ids were written
      // in the author's sentence and re-checked here against the authoritative bond data before a record is saved.
      if (e.kind === 'layerStat') {
        if (!['current', 'permanent', 'round', 'battle'].includes(e.mode)) throw bad('invalid layer stat mode');
        if (!Number.isInteger(num(e.step)) || num(e.step) <= 0) throw bad('layer stat step must be a positive integer');
        if (!Array.isArray(e.stats) || !e.stats.length
          || e.stats.some((s) => !['atk', 'hp', 'def', 'aspd'].includes(s))) throw bad('layer stat needs authored ATK / HP / DEF / ASPD stats');
        if (!Number.isFinite(num(e.amount)) || num(e.amount) <= 0) throw bad('layer stat amount must be > 0');
        if (typeof e.percent !== 'boolean') throw bad('layer stat percent must be authored');
        if (e.percent && e.stats.includes('aspd')) throw bad('ASPD layer stat is a flat value, not a percentage');
        if (!e.percent && e.stats.some((s) => s !== 'aspd')) throw bad('ATK / HP / DEF layer stats need percentages');
        if (!Array.isArray(e.bondIds) || !e.bondIds.length) throw bad('layer stat needs an alliance id');
        for (const id of e.bondIds) if (!knownBondId(id)) throw bad(`unknown alliance id ${id}`);
        continue;
      }
      if (e.kind === 'subLayer') {
        if (!Number.isInteger(num(e.threshold)) || num(e.threshold) <= 0) throw bad('sub-layer threshold must be a positive integer');
        if (!Number.isInteger(num(e.subCount)) || num(e.subCount) <= 0) throw bad('sub-layer subCount must be a positive integer');
        if (typeof e.subLayerName !== 'string' || !e.subLayerName.trim()) throw bad('sub-layer name must not be empty');
        // The sub-effect is optional; when a named effect is present it needs a positive integer duration.
        if (e.effectName != null && typeof e.effectName !== 'string') throw bad('sub-effect name must be a string');
        if (e.effectDesc != null && typeof e.effectDesc !== 'string') throw bad('sub-effect description must be a string');
        if (e.effectName) {
          if (!e.effectName.trim()) throw bad('sub-effect name must not be empty');
          if (!Number.isInteger(num(e.duration)) || num(e.duration) <= 0) throw bad('sub-effect duration must be a positive integer');
        }
        if (!Array.isArray(e.bondIds) || !e.bondIds.length) throw bad('sub-layer needs an alliance id');
        for (const id of e.bondIds) if (!knownBondId(id)) throw bad(`unknown alliance id ${id}`);
        continue;
      }
      if (e.kind === 'skillLayer') {
        if (!Number.isInteger(num(e.layerCount)) || num(e.layerCount) <= 0) throw bad('skill layer count must be a positive integer');
        if (!Array.isArray(e.bondIds) || !e.bondIds.length) throw bad('skill layers need an alliance id');
        for (const id of e.bondIds) if (!knownBondId(id)) throw bad(`unknown alliance id ${id}`);
        continue;
      }
      if (e.kind === 'counter') {
        if (!['hp_lost', 'kill'].includes(e.metric)) throw bad('invalid counter metric');
        if (!Number.isInteger(num(e.count)) || num(e.count) <= 0) throw bad('counter step must be a positive integer');
        if (!['stat', 'layer'].includes(e.target)) throw bad('invalid counter target');
        if (e.idleExpire != null && (!Number.isFinite(num(e.idleExpire)) || num(e.idleExpire) <= 0)) {
          throw bad('counter idle expiry must be a positive number');
        }
        if (e.target === 'stat') {
          if (!Array.isArray(e.stats) || !e.stats.length
            || e.stats.some((s) => !['atk', 'hp', 'def', 'res', 'aspd'].includes(s))) throw bad('counter needs authored ATK / HP / DEF / RES / ASPD stats');
          if (!Number.isFinite(num(e.amount)) || num(e.amount) <= 0) throw bad('counter amount must be > 0');
          if (typeof e.percent !== 'boolean') throw bad('counter percent must be authored');
          if (e.percent && (e.stats.includes('aspd') || e.stats.includes('res'))) throw bad('ASPD / RES counters are flat, not percentages');
          if (!e.percent && e.stats.some((s) => !['aspd', 'res'].includes(s))) throw bad('ATK / HP / DEF counters need percentages');
        } else {
          if (e.idleExpire != null) throw bad('counter idle expiry applies to stats only');
          if (!Number.isInteger(num(e.layerCount)) || num(e.layerCount) <= 0) throw bad('counter layer count must be a positive integer');
          if (!Array.isArray(e.bondIds) || !e.bondIds.length) throw bad('counter layers need an alliance id');
          for (const id of e.bondIds) if (!knownBondId(id)) throw bad(`unknown alliance id ${id}`);
        }
        continue;
      }
      if (e.amount != null && (!Number.isFinite(Number(e.amount)) || Number(e.amount) < 0)) throw bad('invalid forge effect amount');
      // A minus sign the author wrote is a legitimate debuff/increase; only non-numbers are rejected.
      for (const k of ['reduction', 'base', 'perLayer', 'bonus', 'ratio']) {
        if (e[k] != null && !Number.isFinite(Number(e[k]))) throw bad(`invalid forge effect number ${k}`);
      }
      if (e.chance != null && (!Number.isFinite(Number(e.chance)) || Number(e.chance) < 0 || Number(e.chance) > 1)) throw bad('forge chance must be 0..1');
      // [FORGE] Lifesteal: both percentages come from the author's text; the runtime caps their layer-scaled sum at 1.
      if (e.kind === 'lifesteal') {
        if (!Number.isFinite(num(e.ratio)) || num(e.ratio) < 0 || num(e.ratio) > 1) throw bad('lifesteal ratio must be 0..1');
        if (!Number.isFinite(num(e.perLayer)) || num(e.perLayer) < 0 || num(e.perLayer) > 1) throw bad('lifesteal perLayer must be 0..1');
      }
      // [FORGE] Crit ("đòn tất sát") multiplies attack damage; the multiplier is authored, never inferred.
      if (e.kind === 'crit') {
        if (!Number.isFinite(num(e.mul)) || num(e.mul) <= 0) throw bad('crit multiplier must be > 0');
        if (e.perLayerChance != null && (!Number.isFinite(num(e.perLayerChance)) || num(e.perLayerChance) < 0 || num(e.perLayerChance) > 1)) throw bad('crit perLayerChance must be 0..1');
      }
      // [FORGE] A per-layer stat chance keeps the authored chance and gain; neither is copied from game data.
      if (e.kind === 'statChance') {
        if (typeof e.stat !== 'string' || !e.stat) throw bad('stat chance needs a stat');
        if (!Number.isFinite(num(e.amount)) || num(e.amount) <= 0) throw bad('stat chance amount must be > 0');
        if (e.perLayerChance != null && (!Number.isFinite(num(e.perLayerChance)) || num(e.perLayerChance) < 0 || num(e.perLayerChance) > 1)) throw bad('stat chance perLayerChance must be 0..1');
      }
      // [FORGE] Ave Mujica sentences: every number is authored in the text; the shipped-bond
      // writer translates them onto the record blackboard its sim installer reads.
      if (e.kind === 'aveStep') {
        if (!Number.isInteger(num(e.step)) || num(e.step) <= 0) throw bad('ave step must be a positive integer');
        for (const k of ['atkPerStep', 'aspdPerStep', 'atkCap', 'aspdCap']) {
          if (!Number.isFinite(num(e[k])) || num(e[k]) < 0) throw bad(`ave ${k} must be a number >= 0`);
        }
      }
      if (e.kind === 'aveUnmasked') {
        if (!Number.isInteger(num(e.triggerStacks)) || num(e.triggerStacks) <= 0) throw bad('ave Unmasked trigger must be a positive integer');
        if (!Number.isFinite(num(e.duration)) || num(e.duration) <= 0) throw bad('ave Unmasked duration must be > 0');
        if (!Number.isFinite(num(e.extraTrueDamage)) || num(e.extraTrueDamage) < 0) throw bad('ave Unmasked extra damage must be >= 0');
        if (!Number.isFinite(num(e.takenMul)) || num(e.takenMul) <= 0) throw bad('ave Unmasked taken multiplier must be > 0');
      }
      if (e.kind === 'aveStackGain') {
        if (!['stacks_start_per_member', 'stacks_skill'].includes(e.field)) throw bad('ave stack gain field is invalid');
        if (!Number.isInteger(num(e.amount)) || num(e.amount) < 0) throw bad('ave stack gain amount must be an integer >= 0');
      }
      if (e.kind === 'aveBench') {
        if (!Number.isFinite(num(e.interval)) || num(e.interval) <= 0) throw bad('ave bench interval must be > 0');
        if (!Number.isInteger(num(e.amount)) || num(e.amount) < 0) throw bad('ave bench amount must be an integer >= 0');
      }
      if (e.kind === 'aveStackEvent') {
        if (!Number.isInteger(num(e.amount)) || num(e.amount) < 0) throw bad('ave event stacks must be an integer >= 0');
        if (!Number.isFinite(num(e.hpRatio)) || num(e.hpRatio) < 0) throw bad('ave event HP ratio must be >= 0');
        if (!Number.isFinite(num(e.cooldown)) || num(e.cooldown) < 0) throw bad('ave event cooldown must be >= 0');
      }
      // [FORGE] Periodic directional firestorm: [ASSUMED] user OK 2026-11-28 — no shipped bond record covers a
      // periodic directional firestorm/heatwave. Every number, damage type and direction come from the authored
      // sentence; damage scales by deployed alliance members' current ATK at each volley.
      if (e.kind === 'firestorm') {
        if (!Number.isFinite(num(e.duration)) || num(e.duration) <= 0) throw bad('firestorm duration must be > 0');
        if (!Number.isFinite(num(e.interval)) || num(e.interval) <= 0) throw bad('firestorm interval must be > 0');
        if (!Number.isFinite(num(e.atkScale)) || num(e.atkScale) <= 0) throw bad('firestorm atkScale must be > 0');
        if (!['arts', 'phys', 'true', 'elemental'].includes(e.damageType)) throw bad('firestorm damageType is invalid');
        if (e.damageType === 'elemental' && typeof e.element !== 'string') throw bad('firestorm elemental needs element');
        if (!['deploy', 'RIGHT', 'LEFT', 'UP', 'DOWN'].includes(e.direction)) throw bad('firestorm direction is invalid');
      }
    }
  };
  let tokens = null;
  const checkSummon = (summon) => {
    if (!summon) return;
    if (!/^token_[a-z0-9_]+$/.test(String(summon.tokenId || ''))) throw bad('summon needs a token_ id from data/tokens.json');
    if (!tokens) {
      try { tokens = JSON.parse(readFileSync(path.join(DATA, 'tokens.json'), 'utf8')); }
      catch { tokens = {}; } // missing tokens means no valid summon
    }
    if (!tokens[summon.tokenId]) throw bad(`unknown summon token ${summon.tokenId}`);
    if (!Number.isInteger(summon.count) || summon.count < 1 || summon.count > 16) throw bad('summon count must be 1..16');
    if (!Number.isFinite(Number(summon.share)) || Number(summon.share) < 0 || Number(summon.share) > 10) throw bad('summon share must be 0..10');
  };
  // [FORGE] Non-combat milestones: no number is synthesised; both fields must have been written by the author.
  const checkMeta = (list) => {
    if (list == null) return;
    if (!Array.isArray(list)) throw bad('invalid non-combat effects');
    for (const e of list) {
      if (!e || typeof e.kind !== 'string') throw bad('invalid non-combat effect kind');
      // Black Market sale sentences: one shared roll per tier, validated field by field (the
      // generic count/layer rules below do not describe them).
      if (e.kind.startsWith('bmSale')) {
        const chanceOk = Number.isFinite(num(e.chance)) && num(e.chance) >= 0 && num(e.chance) <= 1;
        const perStepOk = e.perStep == null || (Number.isFinite(num(e.perStep)) && num(e.perStep) >= 0 && num(e.perStep) <= 1);
        const intOk = (v, min) => Number.isInteger(num(v)) && num(v) >= min;
        if (e.kind === 'bmSaleReward') {
          if (!chanceOk || !intOk(e.gold, 0) || !intOk(e.roundCap, 0)) throw bad('Black Market sale reward needs chance, gold and round cap from its sentence');
        } else if (e.kind === 'bmSaleFail') {
          if (!chanceOk || !intOk(e.penalty, 1)) throw bad('Black Market sale failure needs chance and penalty from its sentence');
        } else if (e.kind === 'bmSaleItem') {
          if (!chanceOk || !intOk(e.cap, 1)) throw bad('Black Market sale item needs chance and match cap from its sentence');
        } else if (e.kind === 'bmSaleJackpot') {
          if (!chanceOk || !perStepOk || (e.mode === 'pair' && (!intOk(e.gold, 0) || !intOk(e.items, 1))) || (e.mode !== 'pair' && e.mode !== 'all')) {
            throw bad('Black Market jackpot needs chance, per-step growth and its reward form from its sentence');
          }
        } else if (e.kind === 'bmSaleWipe') {
          if (!chanceOk || !perStepOk || (e.compensation != null && !intOk(e.compensation, 0))) throw bad('Black Market wipe needs chance and per-step growth from its sentence');
        } else if (e.kind === 'bmSaleExtremeCap') {
          if (!intOk(e.cap, 1)) throw bad('Black Market extreme cap needs its count from its sentence');
        } else {
          throw bad('invalid non-combat effect kind');
        }
        continue;
      }
      const count = num(e.count);
      if (!Number.isInteger(count) || count < 1 || count > PLUGIN_GAIN_COUNT_MAX) throw bad(`non-combat count must be 1..${PLUGIN_GAIN_COUNT_MAX}`);
      // [FORGE] Sale chances have no layer milestone: `base + perLayer × layers`, both authored. The reward
      // kind only decides which ctx helper grants it; a fixed operator tier is the number in the sentence.
      if (SALE_CHANCE_KINDS.has(e.kind)) {
        if (!Number.isFinite(num(e.baseChance)) || num(e.baseChance) < 0 || num(e.baseChance) > 1) throw bad('sale chance must be 0..1');
        const per = e.perLayerChance == null ? 0 : num(e.perLayerChance);
        if (!Number.isFinite(per) || per < 0 || per > 1) throw bad('sale chance per layer must be 0..1');
        if (e.kind === 'sellFixedTierChance'
          && (!Number.isInteger(num(e.tier)) || num(e.tier) <= 0)) throw bad('sale fixed tier must be a positive integer');
        continue;
      }
      if (!['coin', 'randomItem', 'randomChess'].includes(e.kind)) throw bad('invalid non-combat effect kind');
      // [src: docs/DATA.md BOND_LAYER_CAP] layers never exceed 999.
      const layer = num(e.layer);
      if (!Number.isInteger(layer) || layer < 1 || layer > 999) throw bad('non-combat layer must be 1..999');
    }
  };
  if (!validSlug(spec.slug)) throw bad('invalid id: use 2-32 lowercase letters, digits or hyphens');
  // [FORGE] `exact` is the Solo-shaped downward rule generalised to any author-chosen count:
  // [src: data/bonds.json soloShip activeParamList ["1","2"] → thresholds [1], maxCount 1].
  const activationMode = spec.activationMode === 'exact' ? 'exact' : 'upward';
  const thresholds = (spec.thresholds || []).map((v) => num(v)).filter((v) => Number.isInteger(v) && v > 0);
  if (activationMode === 'exact') {
    if (thresholds.length !== 1) throw bad('exact mode needs exactly one activation count');
  } else {
    if (thresholds.length < 2 || thresholds.length > 16) throw bad('need 2..16 activation thresholds');
    if (thresholds.some((v, i) => i && v <= thresholds[i - 1])) throw bad('thresholds must increase');
  }
  const countMode = ['BOARD', 'BOARD_AND_DECK', 'BOARD_ALL_CHESS'].includes(spec.countMode) ? spec.countMode : 'BOARD';
  // The browser form sends both `name` and i18n.vi.name; accept either so API callers need not duplicate it.
  const name = spec.i18n?.vi?.name || spec.name;
  if (typeof name !== 'string' || !name.trim()) throw bad('name is required');
  const effect = spec.effect && typeof spec.effect === 'object' ? spec.effect : {};
  if (!effect.buffs || !effect.buffs.length) throw bad('effect could not be compiled — check the_description');
  const forge = effect.customForgeEffects || {};
  // [FORGE] Author-side tier selection. Absent keeps cumulative so legacy records are untouched; any other value is
  // rejected instead of falling through to an invented rule.
  if (forge.tierEffectMode != null && !['cumulative', 'highest'].includes(forge.tierEffectMode)) {
    throw bad('tier effect mode must be cumulative or highest');
  }
  // Legacy (flat) records stay valid; tiered records additionally carry one payload per authored level.
  checkEffects(forge.effects);
  checkMeta(forge.meta);
  checkSummon(forge.summon);
  if (forge.summons != null && !Array.isArray(forge.summons)) throw bad('invalid summon list');
  for (const s of forge.summons || []) checkSummon(s);
  if (spec.levelClass != null && (!Number.isInteger(spec.levelClass) || spec.levelClass < 1
      || spec.levelClass > 16 || spec.levelClass !== thresholds.length)) {
    throw bad('level classification must match the activation thresholds');
  }
  if (spec.levelTexts != null && (!Array.isArray(spec.levelTexts) || spec.levelTexts.length !== thresholds.length)) {
    throw bad('level text count must match the activation thresholds');
  }
  if (forge.tierEffects != null) {
    if (!Array.isArray(forge.tierEffects) || forge.tierEffects.length !== thresholds.length) {
      throw bad('level effect count must match the activation thresholds');
    }
    for (const [i, tier] of forge.tierEffects.entries()) {
      if (!tier || typeof tier !== 'object') throw bad('invalid level effect');
      if (tier.minTier !== i + 1) throw bad('level effects must be ordered from tier 1');
      if (tier.threshold != null && tier.threshold !== thresholds[i]) throw bad('level threshold does not match activation thresholds');
      if (tier.scope != null && !['members', 'field'].includes(tier.scope)) throw bad('level scope must be members or field');
      if (tier.effectDesc != null && typeof tier.effectDesc !== 'string') throw bad('level effect description must be text');
      checkEffects(tier.effects);
      checkMeta(tier.meta);
      checkSummon(tier.summon);
    }
  }
  for (const lang of ['vi', 'en']) {
    const e = spec.i18n?.[lang];
    if (!e || typeof e.name !== 'string' || !e.name.trim()) throw bad(`${lang} name is required`);
  }
  // [FORGE] A leveled bond's popup shows each tier's effectDesc, so English (the fallback every
  // non-English chain reaches except zh-TW) must carry one tier text per tier that has one —
  // otherwise the authored Vietnamese tier sentence shows in every language. Blank/no-op tiers
  // (no effectDesc) may stay blank. ja/ko/zh-TW tierDescs stay optional, like their name/desc.
  if (Array.isArray(forge.tierEffects) && forge.tierEffects.length) {
    const enTiers = spec.i18n?.en?.tierDescs;
    const badEn = () => { throw bad('en tierDescs are required (one per tier)'); };
    if (!Array.isArray(enTiers) || enTiers.length !== thresholds.length) badEn();
    forge.tierEffects.forEach((tier, i) => {
      if (tier?.effectDesc && (typeof enTiers[i] !== 'string' || !enTiers[i].trim())) badEn();
    });
  }
  for (const lang of LANGS) {
    const e = spec.i18n?.[lang];
    if (e && typeof e === 'object' && (typeof e.name !== 'string' || typeof e.desc !== 'string')) throw bad(`${lang} translation needs name and desc`);
    if (e && e.tierDescs != null && (!Array.isArray(e.tierDescs) || e.tierDescs.some((t) => typeof t !== 'string'))) {
      throw bad(`${lang} tierDescs must be an array of strings`);
    }
    if (e?.tierDescs && Array.isArray(forge.tierEffects) && forge.tierEffects.length
      && e.tierDescs.length !== thresholds.length) {
      throw bad(`${lang} tierDescs must have one entry per tier`);
    }
    // [FORGE] A translated level text keeps the source's local `{i}` tokens; an index with no
    // parameter in that level would leak a raw `{i}` into the popup, so reject it at apply time.
    // A language without a tierDescs entry simply falls back to the authored (vi) level text.
    if (e?.tierDescs) {
      // Shipped bespoke bonds interpolate from formatter value arrays (richText.js), not from
      // effectDescParams: Ave Mujica values {0}..{7}, Black Market {0}..{8}.
      const formatterValues = ownId === 'aveMujicaShip' ? 8 : ownId === 'blackMarketShip' ? 9 : 0;
      e.tierDescs.forEach((text, i) => {
        const allowed = new Set((forge.tierEffects?.[i]?.effectDescParams || []).map((p) => p.index));
        for (let k = 0; k < formatterValues; k++) allowed.add(k);
        for (const m of String(text).matchAll(/\{(\d{1,2})(?::[^{}]{1,12})?\}/g)) {
          if (!allowed.has(Number(m[1]))) throw bad(`${lang} tierDescs[${i}] placeholder {${m[1]}} has no matching effect parameter`);
        }
      });
    }
  }
  // [FORGE] Nation/group/team ids a core bond answers to (the DIY derivation in tools/build-data.mjs matches
  // operator `powers` against `powerIdList`). Kept from the authored spec so a nation bond (e.g. Higashi)
  // is derivable instead of being silently reset to an empty list.
  let powerIdList;
  if (spec.powerIdList != null) {
    if (!Array.isArray(spec.powerIdList)
      || spec.powerIdList.some((x) => typeof x !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(x))) {
      throw bad('powerIdList must be an array of nation/group/team ids');
    }
    powerIdList = uniq(spec.powerIdList);
  }
  const visibleMembers = Array.isArray(spec.visibleMembers)
    ? uniq(spec.visibleMembers.filter((x) => typeof x === 'string' && x))
    : [];
  return {
    id: ownId, thresholds, countMode,
    isCore: !!spec.isCore, bondType: spec.isCore ? 'SEASON' : 'REGULAR',
    activationMode,
    thresholdTemplate: activationMode === 'exact' ? 'count_threshold_downward' : 'count_threshold_upward',
    maxCount: activationMode === 'exact' ? thresholds[0] : null,
    powerIdList,
    visibleMembers,
  };
}

/** Build the full data record from a validated spec and the current identifier range. */
export function buildRecord(spec, validated, bonds, { identifier: keepIdentifier = null, preserve = null } = {}) {
  const ids = Object.keys(bonds || {});
  const identifier = keepIdentifier ?? 1 + ids.reduce((m, id) => Math.max(m, num(bonds[id]?.identifier, 0) || 0), 0);
  // An edit replaces the authored effect, not the identifier or the memberships other tools appended.
  const members = preserve
    ? uniq([...(Array.isArray(spec.members) ? spec.members : []), ...(preserve.members || [])])
    : uniq(Array.isArray(spec.members) ? spec.members : []);
  const effect = spec.effect;
  const record = {
    bondId: validated.id,
    name: spec.i18n.vi.name,
    identifier,
    isCore: validated.isCore,
    bondType: validated.bondType,
    // Keep the authored nation/group/team list; an edit that sends none keeps the saved record's list.
    powerIdList: validated.powerIdList ?? preserve?.powerIdList ?? [],
    activeCount: validated.thresholds[0],
    thresholds: validated.thresholds,
    // [src: data/bonds.json yanShip.maxCount=null, soloShip.maxCount=1] exact mode is the Solo-shaped ceiling.
    maxCount: validated.maxCount,
    thresholdTemplate: validated.thresholdTemplate,
    countMode: validated.countMode,
    countsHand: validated.countMode === 'BOARD_AND_DECK',
    countsGoldenOnly: validated.countMode === 'BOARD_ALL_CHESS',
    activeType: 'BATTLE',
    isActiveInDeck: false,
    noStack: false,
    // [src: data/bonds.json weight] 19 of the 23 shipped bonds use 10; the draft pool needs weight > 0
    // (server/match/pool.js needs it before a bond can be offered).
    weight: 10,
    maxInactiveBondCount: -1,
    layerMilestones: [],
    desc: spec.i18n.vi.desc || '',
    effectId: `bondforge_${validated.id}`,
    effectName: spec.i18n.vi.name,
    effectDesc: spec.i18n.vi.desc || spec.desc || '',
    effectDescParams: effect.effectDescParams || [],
    bb: effect.bb || {},
    bbStr: {},
    buffs: effect.buffs || [],
    members,
    // The Operator Forge fills this when it adds a chess piece; an edit keeps what the forge already appended.
    visibleMembers: preserve
      ? uniq([...(preserve.visibleMembers || []), ...(validated.visibleMembers || [])])
      : uniq(validated.visibleMembers || []),
    customForge: true,
    // [FORGE] The author's level classification and review text are kept for later inspection; the structured
    // `customForgeEffects` is what the runtime executes. Old records simply lack these two fields.
    ...(spec.levelClass != null ? { levelClass: spec.levelClass } : {}),
    ...(Array.isArray(spec.levelTexts) ? { levelTexts: spec.levelTexts } : {}),
    // [FORGE] SP / summon actions are not official bb keys; custom.js reads them by this namespaced field.
    customForgeEffects: effect.customForgeEffects || {},
  };
  // A shipped `forgeEditable` bond (Ave Mujica) keeps its bespoke effect payload: the sim installer
  // reads its bb/buffs/spec directly. Its core stats are edited in the ordinary effect-text area,
  // so the compiled Ave sentences are translated onto that blackboard below instead of replacing it
  // with a generic forge payload.
  if (preserve?.forgeEditable === true) {
    record.forgeEditable = true;
    record.bondOrder = preserve.bondOrder ?? record.bondOrder;
    if (preserve.iconId != null) record.iconId = preserve.iconId;
    record.activeType = preserve.activeType || record.activeType;
    record.isActiveInDeck = preserve.isActiveInDeck === true;
    record.noStack = preserve.noStack === true;
    record.weight = preserve.weight ?? record.weight;
    record.maxInactiveBondCount = preserve.maxInactiveBondCount ?? record.maxInactiveBondCount;
    record.layerMilestones = preserve.layerMilestones || [];
    record.effectId = preserve.effectId || record.effectId;
    record.effectDesc = preserve.effectDesc ?? record.effectDesc;
    record.effectDescRaw = preserve.effectDescRaw ?? preserve.effectDesc ?? record.effectDesc;
    record.effectDescParams = preserve.effectDescParams || [];
    record.bb = preserve.bb || record.bb;
    record.bbStr = preserve.bbStr || {};
    record.buffs = preserve.buffs || record.buffs;
    record.baseParams = preserve.baseParams || [];
    record.perStackParams = preserve.perStackParams || [];
    if (preserve.spec !== undefined) record.spec = preserve.spec;
    record.customForgeEffects = preserve.customForgeEffects || {};
    record.descRaw = record.desc;
    if (preserve.customForge === true) record.customForge = true;
    else delete record.customForge;
    // Numbers authored in the effect text land on the preserved blackboard (and its buffs):
    // tier 1/2 sentences fill the _t1/_t2 keys, gain sentences fill the shared stack keys.
    const compiledTiers = effect.customForgeEffects?.tierEffects;
    if (Array.isArray(compiledTiers) && compiledTiers.length) {
      record.bb = { ...(record.bb || {}) };
      compiledTiers.forEach((tier, i) => {
        const suffix = i === 0 ? 't1' : i === 1 ? 't2' : null;
        // Black Market's numbers are shared across tiers (only its sale table differs), and both
        // tiers seed the same sentences: tier [2] text is the only authoritative copy, or the
        // unedited tier [4] text would overwrite a tier [2] edit with the shipped numbers.
        if (i > 0 && record.bondId === 'blackMarketShip') return;
        for (const e of tier.effects || []) {
          if (e.kind === 'aveStep' && suffix) {
            record.bb.stacks_step = e.step;
            record.bb[`atk_per_step_${suffix}`] = e.atkPerStep;
            record.bb[`aspd_per_step_${suffix}`] = e.aspdPerStep;
            record.bb[`atk_cap_${suffix}`] = e.atkCap;
            record.bb[`aspd_cap_${suffix}`] = e.aspdCap;
          } else if (e.kind === 'aveUnmasked' && suffix) {
            record.bb[`extra_true_damage_${suffix}`] = e.extraTrueDamage;
            record.bb[`unmasked_duration_${suffix}`] = e.duration;
            if (Number.isFinite(Number(e.triggerStacks))) record.bb.unmasked_trigger = e.triggerStacks;
            if (Number.isFinite(Number(e.takenMul))) record.bb.unmasked_taken_mul = e.takenMul;
          } else if (e.kind === 'aveStackGain' && e.field) {
            record.bb[e.field] = e.amount;
          } else if (e.kind === 'bmStep') {
            record.bb.stacks_step = e.step;
            record.bb.atk_per_step = e.atkPerStep;
            record.bb.def_per_step = e.defPerStep;
            record.bb.aspd_per_step = e.aspdPerStep;
          } else if (e.kind === 'bmDr') {
            if (Number.isFinite(Number(e.stacks1))) { record.bb.dr_stacks_t1 = e.stacks1; record.bb.dr_t1 = e.dr1; }
            if (Number.isFinite(Number(e.stacks2))) { record.bb.dr_stacks_t2 = e.stacks2; record.bb.dr_t2 = e.dr2; }
          } else if (e.kind === 'bmHeal') {
            record.bb.heal_stacks = e.stacks;
            record.bb.heal_threshold = e.hpRatio;
            record.bb.heal_pct = e.pct;
          } else if (e.kind === 'bmKillGain') {
            record.bb.kills_per = e.killsPer;
            record.bb.stacks_per_kills = e.amount;
          } else if (e.kind === 'bmHpLossGain') {
            record.bb.hp_loss_per = e.per;
            record.bb.stacks_per_hp_loss = e.amount;
          } else if (e.kind === 'aveBench') {
            record.bb.bench_interval = e.interval;
            record.bb.stacks_bench = e.amount;
          } else if (e.kind === 'aveStackEvent') {
            record.bb.stacks_event = e.amount;
            record.bb.damage_threshold = e.hpRatio;
            record.bb.event_cooldown = e.cooldown;
          }
        }
      });
      // Non-combat sale sentences (Black Market) land on the same preserved blackboard:
      // tier 1/2 kinds fill the sell1_/sell2_ keys, the shared extreme keys come from tier 1.
      for (const [ti, tier] of compiledTiers.entries()) {
        const pre = ti === 0 ? 'sell1' : 'sell2';
        for (const e of tier.meta || []) {
          if (e.kind === 'bmSaleReward') {
            record.bb[`${pre}_reward_chance`] = e.chance;
            record.bb[`${pre}_reward_gold`] = e.gold;
            record.bb[`${pre}_reward_round_cap`] = e.roundCap;
          } else if (e.kind === 'bmSaleFail') {
            record.bb[`${pre}_fail_penalty`] = e.penalty;
          } else if (e.kind === 'bmSaleItem') {
            record.bb[`${pre}_item_chance`] = e.chance;
            record.bb[`${pre}_item_cap`] = e.cap;
          } else if (e.kind === 'bmSaleJackpot') {
            record.bb[`${pre}_extreme_chance`] = e.chance;
            if (ti === 0) { record.bb.sell_extreme_per_step = e.perStep; record.bb.sell1_jackpot_gold = e.gold; }
          } else if (e.kind === 'bmSaleWipe') {
            record.bb[`${pre}_extreme_chance`] = e.chance;
            if (ti === 0) record.bb.sell_extreme_per_step = e.perStep;
            if (e.compensation != null) record.bb.sell2_wipe_compensation = e.compensation;
          } else if (e.kind === 'bmSaleExtremeCap') {
            record.bb.extreme_cap = e.cap;
          }
        }
      }
      record.buffs = (record.buffs || []).map((b) => {
        if (!b || typeof b !== 'object' || !b.bb) return b;
        const bb2 = { ...b.bb };
        for (const key of Object.keys(record.bb)) if (key in bb2) bb2[key] = record.bb[key];
        return { ...b, bb: bb2 };
      });
      // Per-tier descriptions authored in the form ride along for the in-battle current-effect panel.
      record.customForgeEffects = effect.customForgeEffects || {};
    }
  }
  return record;
}

function overlayFor(lang, record, i18n, root = ROOT, previous = null) {
  const file = path.join(root, 'data', 'i18n', `forge.${lang}.json`);
  return { lang, file, value: async () => {
    const old = await readJson(file, { version: 1, lang, meta: { generator: 'tools/bond-forge.mjs' }, names: {}, files: {} });
    // On an edit the old source strings belong to this same bond; drop them so a renamed bond cannot leave a stale
    // translation behind for another record. A string shared with another bond is rebuilt by that bond's own write.
    const stale = new Set([previous?.name, previous?.desc, previous?.effectDesc, previous?.effectName].filter(Boolean));
    const names = {};
    for (const [k, v] of Object.entries(old.names || {})) if (!stale.has(k)) names[k] = v;
    const entry = i18n[lang];
    if (entry?.name) names[record.name] = entry.name;
    if (entry?.desc && record.desc) names[record.desc] = entry.desc;
    if (record.effectDesc && entry?.desc) names[record.effectDesc] = entry.desc;
    // data.lookup('bonds', id) reads files.bonds[id], not names: patch every text leaf of our record.
    // buildRecordOverlay hashes the source strings (here the Vietnamese the author wrote), so a later
    // edit to the record makes a stale overlay harmless rather than overwriting unrelated text.
    const leaves = [];
    if (entry?.name) {
      leaves.push({ path: ['name'], zh: record.name, en: entry.name });
      leaves.push({ path: ['effectName'], zh: record.effectName, en: entry.name });
    }
    if (entry?.desc) {
      if (record.desc) leaves.push({ path: ['desc'], zh: record.desc, en: entry.desc });
      // The popup and sweep screens show `descRaw || desc`: without its own leaf the shipped
      // (forgeEditable) record's Vietnamese Raw text wins in every locale even when desc has one.
      if (record.descRaw) leaves.push({ path: ['descRaw'], zh: record.descRaw, en: entry.desc });
      if (record.effectDesc) leaves.push({ path: ['effectDesc'], zh: record.effectDesc, en: entry.desc });
    } else if (lang === 'vi') {
      // Identity pins: with no vi desc leaf, the en fallback of the vi chain would leak English
      // into a Vietnamese session (the same reason tier texts are pinned below).
      if (record.desc) leaves.push({ path: ['desc'], zh: record.desc, en: record.desc });
      if (record.descRaw) leaves.push({ path: ['descRaw'], zh: record.descRaw, en: record.descRaw });
      if (record.effectDesc) leaves.push({ path: ['effectDesc'], zh: record.effectDesc, en: record.effectDesc });
    }
    // Per-tier effect texts live deep in the record (customForgeEffects.tierEffects[i].effectDesc) and are
    // what the bond popup actually shows for a leveled bond, so they need their own leaves per language.
    // Vietnamese is the authored language of a forge bond: when no vi tierDescs are sent, pin each tier
    // text with an identity leaf (the vi sentence over itself). Without it the vi overlay has no tier
    // leaves, so the en fallback in every non-English chain (vi→en, ja→en, ko→en; data.js applies the
    // chain last-to-first per text) leaks English tier sentences into a Vietnamese session — the texts
    // exist in vi (they are the base strings) yet lost to the fallback. Other languages without
    // tierDescs keep the per-text en fallback, as shipped game texts do.
    let tierTexts = Array.isArray(entry?.tierDescs) ? entry.tierDescs
      : lang === 'vi' ? (record.customForgeEffects?.tierEffects || []).map((t) => t?.effectDesc || '') : null;
    // An edit that does not resend a language's tierDescs (legacy API callers) keeps the tier
    // translations this bond already has in this overlay instead of dropping them with the record.
    if (!tierTexts && previous) {
      const oldTiers = old.files?.bonds?.[record.bondId]?.customForgeEffects?.tierEffects;
      if (Array.isArray(oldTiers) && oldTiers.some((t) => typeof t?.effectDesc === 'string' && t.effectDesc)) {
        tierTexts = oldTiers.map((t) => t?.effectDesc || '');
      }
    }
    // effectDescRaw is the shipped formatter's fallback template (tier 0 / no tier template): it
    // takes the first tier translation, never the full desc. For vi it is its own identity pin,
    // so the en tier text cannot leak into a Vietnamese session through the Raw field.
    const effectRawText = Array.isArray(entry?.tierDescs)
      ? (entry.tierDescs.find((t) => typeof t === 'string' && t) || '')
      : Array.isArray(tierTexts)
        ? (tierTexts.find((t) => typeof t === 'string' && t) || '')
        : lang === 'vi' ? (record.effectDescRaw || '') : '';
    if (record.effectDescRaw && effectRawText) {
      leaves.push({ path: ['effectDescRaw'], zh: record.effectDescRaw, en: effectRawText });
    }
    if (Array.isArray(tierTexts)) {
      (record.customForgeEffects?.tierEffects || []).forEach((tier, i) => {
        const text = tierTexts[i];
        if (tier?.effectDesc && typeof text === 'string' && text) {
          leaves.push({ path: ['customForgeEffects', 'tierEffects', i, 'effectDesc'], zh: tier.effectDesc, en: text });
          if (tier.effectDesc !== record.desc && tier.effectDesc !== record.effectDesc) names[tier.effectDesc] = text;
        }
      });
    }
    const overlay = buildRecordOverlay(leaves);
    const files = { ...(old.files || {}) };
    if (files.bonds && previous) {
      files.bonds = { ...files.bonds };
      delete files.bonds[record.bondId];
    }
    if (overlay) {
      files.bonds = { ...(files.bonds || {}), [record.bondId]: overlay };
    }
    return { ...old, version: 1, lang, meta: { generator: 'tools/bond-forge.mjs' }, names, files };
  } };
}

/**
 * Cache-busting icon path: the first 12 hex digits of the icon bytes' SHA-256 sit in the filename. An edit of the same
 * format therefore gets a *new URL*, so neither the browser's immutable `/assets/~<hash>/…` cache nor an APK's staged
 * copy can keep showing the old picture while the server's hash index catches up. `bond/<id>.<ext>` (no hash) is the
 * legacy name; it stays readable and is removed when that bond is edited again.
 * @param {string} id @param {Buffer} bytes @param {string} ext
 */
export function bondIconPath(id, bytes, ext) {
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
  return `bond/${id}.${hash}.${ext}`;
}

/** Remove every earlier icon file of one bond, keeping `keepRel` (the new or still-current one). */
async function removeStaleBondIcons(id, keepRel, assetsDir) {
  const dir = path.join(assetsDir, 'bond');
  let names = [];
  try { names = await readdir(dir); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const keep = keepRel ? path.posix.basename(keepRel) : '';
  for (const name of names) {
    if (!name.startsWith(`${id}.`) || name === keep) continue;
    if (!/\.(png|jpe?g|webp)$/.test(name) || name.includes('..')) continue;
    await rm(path.join(dir, name), { force: true });
  }
}

/** Validate and write one icon; returns the patched manifest bonds map and the written asset path. */
async function writeBondIcon(icon, id, assetsDir, manifest) {
  const bonds = { ...(manifest?.bonds || {}) };
  if (!icon?.data) return { bonds, iconFiles: {}, rel: null };
  const ext = /data:image\/(png|jpeg|webp)/.exec(String(icon.data))?.[1] === 'jpeg' ? 'jpg'
    : (/data:image\/(png|webp)/.exec(String(icon.data))?.[1] || 'png');
  const bytes = Buffer.from(String(icon.data).slice(String(icon.data).indexOf(',') + 1), 'base64');
  if (!bytes.length || bytes.length > 4 * 1024 * 1024) throw Object.assign(new Error('icon must be 1 byte..4 MiB'), { status: 400 });
  const magic = ext === 'png' ? bytes.subarray(0, 4).equals(Buffer.from([137, 80, 78, 71]))
    : ext === 'webp' ? bytes.toString('ascii', 0, 4) === 'RIFF'
      : bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255]));
  if (!magic) throw Object.assign(new Error('icon must be PNG / JPEG / WebP'), { status: 400 });
  const rel = bondIconPath(id, bytes, ext);
  const target = path.join(assetsDir, rel);
  await mkdir(path.dirname(target), { recursive: true });
  const tmp = `${target}.tmp-${process.pid}`;
  await writeFile(tmp, bytes);
  await rename(tmp, target);
  bonds[id] = `/assets/${rel}`;
  return { bonds, iconFiles: { [id]: `/assets/${rel}` }, rel };
}

/** Read-only preview record for the Edit form, shipped bonds included. */
export async function buildPreviewRecord(spec, { root = ROOT } = {}) {
  const validated = validateSpec(spec);
  const [bonds, custom] = await Promise.all([
    readJson(path.join(root, 'data', 'bonds.json'), {}),
    readJson(path.join(root, 'data', 'custom-bonds.json'), {}),
  ]);
  const preserve = shippedEditableRecord(bonds, custom, validated.id);
  if (preserve) validateShippedCompiled(spec, validated.id);
  const record = buildRecord(spec, validated, bonds, preserve
    ? { identifier: preserve.identifier, preserve }
    : {});
  return { id: validated.id, record };
}

/**
 * Commit a bond. `icon` is `{name, data}` (a base64 data URL) or `{wiki: 'File:…', data}` after the
 * server has fetched it. Returns the files written.
 */
export async function applyBond(spec, icon = null, { root = ROOT } = {}) {
  const dataDir = path.join(root, 'data');
  const assetsDir = path.join(root, 'public', 'assets');
  const customFile = path.join(dataDir, 'custom-bonds.json');
  const bondsFile = path.join(dataDir, 'bonds.json');
  const manifestFile = path.join(dataDir, 'assets.json');
  const [bonds, custom, manifest] = await Promise.all([
    readJson(bondsFile, {}), readJson(customFile, {}), readJson(manifestFile, {}),
  ]);
  const validated = validateSpec(spec);
  // Creation always mints a fresh bond_x_bf_ id from the slug; an existing shipped/catalogue id
  // may only be changed through updateBond, never overwritten through the create path.
  if (validated.id !== bondId(spec.slug)) {
    throw Object.assign(new Error('a new bond id is generated from its slug; edit an existing bond in place instead'), { status: 400 });
  }
  const record = buildRecord(spec, validated, bonds);
  const backup = await backupFiles(root, { bonds: bondsFile, custom: customFile, assets: manifestFile });

  const nextCustom = {
    version: 1,
    generatedBy: 'tools/bond-forge.mjs',
    bonds: { ...(custom.bonds || {}), [validated.id]: record },
    entries: {
      ...(custom.entries || {}),
      // Re-creating a deleted id clears its tombstone (the entry below replaces the deleted flag).
      [validated.id]: { bondId: validated.id, slug: spec.slug, name: record.name, appliedAt: new Date().toISOString() },
    },
    deleted: [...deletedBondIds(custom)].filter((x) => x !== validated.id),
  };
  const nextBonds = { ...(bonds || {}), [validated.id]: record };
  const writtenIcon = await writeBondIcon(icon, validated.id, assetsDir, manifest);
  const nextManifest = { ...(manifest || {}), bonds: writtenIcon.bonds };
  const iconFiles = writtenIcon.iconFiles;
  if (writtenIcon.rel) nextManifest.stats = { ...(manifest.stats || {}), bonds: Object.keys(writtenIcon.bonds).length };

  const overlays = LANGS.map((lang) => overlayFor(lang, record, spec.i18n || {}, root));
  const written = [];
  await writeJson(bondsFile, nextBonds, 0); written.push('data/bonds.json');
  await writeJson(customFile, nextCustom, 1); written.push('data/custom-bonds.json');
  await writeJson(manifestFile, nextManifest, 0); written.push('data/assets.json');
  for (const o of overlays) {
    if (o.file.startsWith(root) && !existsSync(o.file)) {
      // Create only languages the author actually filled; registry.js then advertises their overlay URL.
      if (!spec.i18n?.[path.basename(o.file, '.json').replace('forge.', '')]) continue;
    }
    await writeJson(o.file, await o.value(), 1);
    written.push(path.relative(root, o.file).replaceAll('\\', '/'));
  }
  return { id: validated.id, name: record.name, backup, files: written, icons: iconFiles };
}

/**
 * Replace one forge bond in place. The slug (and therefore the bond id), identifier and live membership lists are
 * stable: an edit changes the authored name, thresholds, effect and translations, not the key other records point at.
 * The authored catalogue stays free of generated ids; the live record keeps them.
 */
export async function updateBond(id, spec, icon = null, { root = ROOT } = {}) {
  if (!SAFE_ID_RE.test(String(id || ''))) throw Object.assign(new Error('invalid bond id'), { status: 400 });
  const dataDir = path.join(root, 'data');
  const assetsDir = path.join(root, 'public', 'assets');
  const customFile = path.join(dataDir, 'custom-bonds.json');
  const bondsFile = path.join(dataDir, 'bonds.json');
  const manifestFile = path.join(dataDir, 'assets.json');
  const customOperatorsFile = path.join(dataDir, 'custom-operators.json');
  const [bonds, custom, manifest, customOperators] = await Promise.all([
    readJson(bondsFile, {}), readJson(customFile, {}), readJson(manifestFile, {}),
    readJson(customOperatorsFile, {}),
  ]);
  // A shipped `forgeEditable` bond edits in place under its existing id; its first edit also writes
  // the catalogue snapshot below, so the edit survives `npm run build-data` (which regenerates it).
  const shipped = shippedEditableRecord(bonds, custom, id);
  const previous = custom.bonds?.[id] ?? shipped;
  if (!previous) throw Object.assign(new Error('bond was not made by the Bond Forge'), { status: 404 });
  const validated = validateSpec(spec);
  if (validated.id !== id) throw Object.assign(new Error('the bond id is stable; edit this bond in place'), { status: 400 });
  // Core stats live in the effect text for a shipped bond: require its compiled sentences so a
  // prose-only edit can never silently keep stale numbers.
  if (shipped) validateShippedCompiled(spec, id);
  const record = buildRecord(spec, validated, bonds, { identifier: previous.identifier, preserve: previous });
  // The Operator Forge appends memberships to the live bond and its own overlay, not to the authored catalogue.
  // Keep those ids in the live record, but leave the catalogue author-owned so a later operator removal can still
  // delete them through the Operator Forge overlay instead of resurrecting them on a rebuild.
  const liveRecord = { ...record, ...mergedMembership([record, bonds?.[id], customOperators?.bonds?.[id]]) };
  const overlayFiles = Object.fromEntries(LANGS.map((lang) => [lang, path.join(dataDir, 'i18n', `forge.${lang}.json`)]));
  const backup = await backupFiles(root, {
    bonds: bondsFile, custom: customFile, assets: manifestFile, ...overlayFiles,
  });

  const nextCustom = {
    ...custom,
    version: custom.version || 1,
    generatedBy: 'tools/bond-forge.mjs',
    bonds: { ...(custom.bonds || {}), [id]: record },
    entries: {
      ...(custom.entries || {}),
      [id]: { ...(custom.entries?.[id] || {}), bondId: id, slug: spec.slug, name: record.name, updatedAt: new Date().toISOString() },
    },
  };
  const nextBonds = { ...(bonds || {}), [id]: liveRecord };
  const writtenIcon = await writeBondIcon(icon, id, assetsDir, manifest);
  const nextManifest = { ...(manifest || {}), bonds: writtenIcon.bonds };
  if (writtenIcon.rel) nextManifest.stats = { ...(manifest.stats || {}), bonds: Object.keys(writtenIcon.bonds).length };
  // The icon's name now carries its bytes' hash, so a changed picture is a new URL even with the same format.
  // A blank icon field means no icon change: every existing file stays where it is.
  if (writtenIcon.rel) await removeStaleBondIcons(id, writtenIcon.rel, assetsDir);

  const overlays = LANGS.map((lang) => overlayFor(lang, record, spec.i18n || {}, root, previous));
  const written = [];
  await writeJson(bondsFile, nextBonds, 0); written.push('data/bonds.json');
  await writeJson(customFile, nextCustom, 1); written.push('data/custom-bonds.json');
  await writeJson(manifestFile, nextManifest, 0); written.push('data/assets.json');
  for (const o of overlays) {
    if (!existsSync(o.file) && (!spec.i18n?.[o.lang] || (!spec.i18n[o.lang].name && !spec.i18n[o.lang].desc
      && !(spec.i18n[o.lang].tierDescs || []).some((t) => typeof t === 'string' && t)))) continue;
    await writeJson(o.file, await o.value(), 1);
    written.push(path.relative(root, o.file).replaceAll('\\', '/'));
  }
  return { id, name: record.name, backup, files: written, icons: writtenIcon.iconFiles, updated: true };
}

/**
 * Remove a bond this tool can edit: a catalogue bond, or a shipped `forgeEditable` bond.
 * A shipped bond is generated at build time, so deleting its live/catalogue record alone would
 * resurrect it on the next rebuild — the deletion is tombstoned in the catalogue instead
 * (`deleted` ids + a `deleted: true` entry), which build-data honours over the generated record.
 * Plain official bonds (never made editable) are still refused, as before.
 */
export async function deleteBond(id, { root = ROOT } = {}) {
  if (!SAFE_ID_RE.test(String(id || ''))) throw Object.assign(new Error('invalid bond id'), { status: 400 });
  const dataDir = path.join(root, 'data');
  const customFile = path.join(dataDir, 'custom-bonds.json');
  const bondsFile = path.join(dataDir, 'bonds.json');
  const manifestFile = path.join(dataDir, 'assets.json');
  const [bonds, custom, manifest] = await Promise.all([
    readJson(bondsFile, {}), readJson(customFile, {}), readJson(manifestFile, {}),
  ]);
  const shipped = shippedEditableRecord(bonds, custom, id);
  const record = custom.bonds?.[id] ?? shipped;
  if (!record) throw Object.assign(new Error('bond was not made by the Bond Forge'), { status: 404 });
  if (!shipped && !isForgePatternId(id)) {
    throw Object.assign(new Error('invalid bond id'), { status: 400 });
  }
  const overlayFiles = Object.fromEntries(LANGS.map((lang) => [lang, path.join(dataDir, 'i18n', `forge.${lang}.json`)]));
  const backup = await backupFiles(root, {
    bonds: bondsFile, custom: customFile, assets: manifestFile, ...overlayFiles,
  });
  const nextBonds = { ...bonds };
  delete nextBonds[id];
  const nextCustom = { ...custom, bonds: { ...custom.bonds }, entries: { ...custom.entries } };
  delete nextCustom.bonds[id];
  // Tombstone: without it a rebuild would regenerate a shipped bond this deletion just removed.
  nextCustom.deleted = [...deletedBondIds(custom), id];
  nextCustom.entries[id] = { ...(custom.entries?.[id] || {}), bondId: id, deleted: true, deletedAt: new Date().toISOString() };
  const nextManifest = { ...manifest, bonds: { ...(manifest.bonds || {}) } };
  delete nextManifest.bonds[id];
  nextManifest.stats = { ...(manifest.stats || {}), bonds: Object.keys(nextManifest.bonds).length };
  await Promise.all([
    writeJson(bondsFile, nextBonds, 0), writeJson(customFile, nextCustom, 1), writeJson(manifestFile, nextManifest, 0),
  ]);
  // Drop this bond's translations too, so a later bond reusing a name cannot inherit a stale one.
  const sourceTexts = new Set([record.name, record.desc, record.effectDesc, record.effectName].filter(Boolean));
  for (const lang of LANGS) {
    const file = path.join(dataDir, 'i18n', `forge.${lang}.json`);
    if (!existsSync(file)) continue;
    const old = await readJson(file, {});
    const names = {};
    for (const [k, v] of Object.entries(old.names || {})) if (!sourceTexts.has(k)) names[k] = v;
    const files = { ...(old.files || {}) };
    if (files.bonds) {
      files.bonds = { ...files.bonds };
      delete files.bonds[id];
    }
    await writeJson(file, { ...old, names, files }, 1);
  }
  await removeStaleBondIcons(id, null, path.join(root, 'public', 'assets'));
  return { id, deleted: true, shipped: !!shipped, backup };
}

export default applyBond;
