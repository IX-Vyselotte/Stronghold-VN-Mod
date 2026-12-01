// shared/shipped-forge-overlay.js — pure helpers for Operator Forge replacement records.
//
// A shipped edit no longer patches a few fields in data/chess.json. It saves a full replacement snapshot in
// data/custom-operators.json (`shippedReplacements`) and the first pre-edit snapshot in `shippedOriginals`.
// These helpers rebuild a pair's bond/garrison memberships from the snapshot instead of appending ids blindly, so
// the live write and tools/build-data.mjs produce the same result. No Node APIs: this is plain shared ESM.

const clone = (value) => (value == null ? value : JSON.parse(JSON.stringify(value)));
const list = (value) => (Array.isArray(value) ? value : []);
const uniq = (values) => [...new Set(values.filter((x) => x !== null && x !== undefined && x !== ''))];

const pairPattern = /^chess_char_\d+_\d+_a$/;

/** Resolve one shipped normal/elite pair. Ids are authoritative; a charId may exist at more than one tier. */
export function resolveShippedPair(chess, selector) {
  const key = String(selector || '').trim();
  if (!key) throw Object.assign(new Error('missing chessId'), { status: 400 });
  const base = chess?.[key] || Object.values(chess || {}).find((r) => r?.charId === key && pairPattern.test(r?.chessId || '') && !r.custom);
  if (!base) throw Object.assign(new Error(`unknown shipped operator: ${key}`), { status: 404 });
  if (!pairPattern.test(base.chessId || '') || base.custom || !chess?.[base.goldenId]) {
    throw Object.assign(new Error(`not a shipped operator pair: ${key}`), { status: 400 });
  }
  return { base, golden: chess[base.goldenId], baseId: base.chessId, goldenId: base.goldenId };
}

const bondTables = (data) => [data?.bonds, data?.custom?.bonds].filter((table) => table && typeof table === 'object');
const garrisonTables = (data) => [data?.garrisons, data?.custom?.garrisons].filter((table) => table && typeof table === 'object');

/** Remove one pair from every membership table before applying a replacement or restoring an original. */
export function stripShippedMemberships(data, pairIds) {
  const ids = new Set(pairIds);
  for (const table of bondTables(data)) {
    for (const rec of Object.values(table)) {
      if (!rec || typeof rec !== 'object') continue;
      for (const key of ['members', 'visibleMembers']) {
        if (Array.isArray(rec[key])) rec[key] = rec[key].filter((id) => !ids.has(id));
      }
    }
  }
  for (const table of garrisonTables(data)) {
    for (const rec of Object.values(table)) {
      if (!rec || typeof rec !== 'object' || !Array.isArray(rec.owners)) continue;
      rec.owners = rec.owners.filter((id) => !ids.has(id));
    }
  }
}

/**
 * Mirror one pair's exact bond/garrison ids into the membership tables.
 * Shipped normal/elite garrisons keep their `_a` / `_b` split; authored `garrison_x_bf_*` records are shared.
 * A custom/Forge bond is owned by both forms, but only the normal form is visible in the shop, as in the live write.
 */
export function applyShippedMemberships(data, { baseId, goldenId, bonds = [], garrisonIds = [] }, { visible = true } = {}) {
  const pairIds = uniq([baseId, goldenId]);
  for (const id of uniq(bonds)) {
    // Forge-created bonds use the `bond_x_` namespace; an official bond stays owned by the normal form only.
    const both = String(id).startsWith('bond_x_') || !!data?.custom?.bonds?.[id];
    const memberIds = both ? pairIds : [baseId];
    for (const table of bondTables(data)) {
      const rec = table[id];
      if (!rec || typeof rec !== 'object') continue;
      rec.members = uniq([...list(rec.members), ...memberIds]);
      if (visible) rec.visibleMembers = uniq([...list(rec.visibleMembers), baseId]);
    }
  }
  for (const id of uniq(garrisonIds)) {
    if (String(id).startsWith('garrison_x_bf_')) {
      for (const table of garrisonTables(data)) {
        const rec = table[id];
        if (rec && typeof rec === 'object') rec.owners = uniq([...list(rec.owners), ...pairIds]);
      }
      continue;
    }
    const owner = String(id).endsWith('_b') ? [goldenId] : String(id).endsWith('_a') ? [baseId] : pairIds;
    for (const table of garrisonTables(data)) {
      const rec = table[id];
      if (rec && typeof rec === 'object') rec.owners = uniq([...list(rec.owners), ...owner]);
    }
  }
}

/**
 * Overlay saved shipped replacements onto a freshly built data set. Chess records are replaced wholesale; only the
 * memberships derived from those records are rewritten, so untouched official fields and other operators survive.
 */
export function applyShippedReplacementOverlay(out, replacements) {
  let applied = 0;
  for (const update of Object.values(replacements || {})) {
    const records = update?.replacement?.chess;
    if (!records || typeof records !== 'object') continue;
    const pair = Object.values(records).find((r) => r && !r.isGolden) || Object.values(records)[0];
    if (!pair || typeof pair !== 'object') continue;
    const baseId = pair.chessId || update.baseId || pair.baseId;
    const goldenId = pair.goldenId || update.goldenId;
    if (!baseId || !goldenId) continue;
    const ids = Object.keys(records);
    for (const [id, rec] of Object.entries(records)) {
      if (!rec || typeof rec !== 'object') continue;
      if (out.chess) out.chess[id] = clone(rec);
    }
    // The replacement snapshot is self-contained: an authored Attribute travels with the pair even if the separate
    // custom garrison overlay has not been merged (or has been repaired) yet.
    for (const [id, rec] of Object.entries(update.replacement?.garrisonRecords || {})) {
      if (rec && typeof rec === 'object' && out.garrisons && !out.garrisons[id]) out.garrisons[id] = clone(rec);
    }
    stripShippedMemberships(out, ids);
    applyShippedMemberships(out, {
      baseId, goldenId,
      bonds: uniq(Object.values(records).flatMap((r) => list(r?.bonds))),
      garrisonIds: uniq(Object.values(records).flatMap((r) => list(r?.garrisonIds))),
    }, { visible: pair.visible !== false });
    applied++;
  }
  return applied;
}
