// server/operator-forge.js — HTTP API behind public/tools/add-operator.html.
//
// The browser cannot write data/*.json or download art into public/assets, so every mutation goes through this
// module. Endpoints (all under /api/operator-forge):
//   GET  /meta                 configuration + existing custom operators
//   GET  /search?q=...         wiki.gg page-title search (special characters are passed verbatim)
//   POST /preview              resolve/build/download; returns a DTO and a short-lived token for /apply
//   POST /apply                commit the prepared pair to data/ + public/assets (atomic writes + backup)
//   POST /edit                 replace a forge-added operator's pair/options, or save a shipped replacement
//   POST /revert               remove a shipped replacement and restore its separately saved original
//   POST /delete               remove an operator added by the forge
//   GET  /apk/devices          list ADB devices so the browser can show/choose the exact install target
//   POST /apk                  export the offline APK and optionally `adb install -r` it (local/private only)
//   GET  /apk/status           poll the single export job and its phase progress
//   GET  /apk/download         stream the last exported APK from the ignored .cache/android/out directory
//
// The APK pipeline is reusable: tools/android/build-apk.mjs resolves its toolchain from the repo/environment and
// stages the same assets this server serves. Added art/data is served by this Node server and by the exported APK.
//
// Security: by default only loopback/private clients may write (a LAN game party is expected to use the tool).
// Set OPERATOR_FORGE_TOKEN to require that token in `x-forge-token` or the JSON body for all mutations when the
// server is exposed to the internet.

import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  ROOT, searchWiki, prepareOperator, previewDto, applyPrepared, deleteOperator, updateOperator, hasForgeVoices,
  normalizeGarrisonSpec, prepareShippedEdit, shippedPreviewDto, applyShippedEdit, revertShippedEdit,
  buildAuthoredTranslations,
} from '../tools/operator-forge.mjs';
import { FORGE_LANGS } from '../tools/operator-forge-i18n.mjs';
import { clientAddress } from './net.js';
import { createForgeApkBuilder } from './forge-apk.js';

const MAX_BODY = 64 * 1024;
const PREVIEW_TTL_MS = 15 * 60 * 1000;
const BASE = '/api/operator-forge';

const isPrivateAddress = (addr) => {
  const a = String(addr || '').replace(/^::ffff:/, '').toLowerCase();
  if (a === '::1' || a === '127.0.0.1' || a === 'localhost' || a === '0:0:0:0:0:0:0:1') return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(a);
  if (!m) return a.startsWith('fc') || a.startsWith('fd') || a.startsWith('fe80:'); // IPv6 ULA / link-local
  const [o1, o2] = [Number(m[1]), Number(m[2])];
  return o1 === 10 || o1 === 127 || (o1 === 192 && o2 === 168) || (o1 === 172 && o2 >= 16 && o2 <= 31) || (o1 === 169 && o2 === 254);
};

function sendJson(req, res, status, obj) {
  const body = Buffer.from(JSON.stringify(obj));
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': body.length, 'Cache-Control': 'no-store' });
  res.end(req.method === 'HEAD' ? undefined : body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error('body too large'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        const json = JSON.parse(text);
        if (!json || typeof json !== 'object' || Array.isArray(json)) throw new Error('expected a JSON object');
        resolve(json);
      } catch (e) { reject(Object.assign(e, { status: 400 })); }
    });
    req.on('error', reject);
  });
}

/**
 * @param {{ log?: object, onApplied?: (result:object)=>void, trustProxy?: 'auto' | boolean,
 *          dataGeneration?: () => number }} opts
 * @returns {(req:any,res:any,parts:{rawPath:string,query:string})=>Promise<boolean>} true when the request was handled
 */
export function createOperatorForgeRoutes(opts = {}) {
  const log = opts.log || console;
  const info = (m) => { if (typeof log.info === 'function') log.info(m); else if (typeof log === 'function') log(m); };
  /** @type {Map<string, {at:number, prepared:any, dto:any}>} */
  const previews = new Map();
  const apkBuilder = createForgeApkBuilder({ log });
  const token = process.env.OPERATOR_FORGE_TOKEN || '';
  const trustProxy = opts.trustProxy ?? 'auto';

  /**
   * The forge UI shows bonds in two lists (Tộc = SEASON, Hệ = REGULAR), but the engine stores one `bondIds` array.
   * Both shapes are accepted: `bonds` for older callers, or `tribes` + `systems` from the split form.
   */
  const selectedBondIds = (o = {}) => {
    if (Array.isArray(o.bonds)) return o.bonds;
    if (o.tribes === undefined && o.systems === undefined) return undefined;
    return [...new Set([
      ...(Array.isArray(o.tribes) ? o.tribes : []),
      ...(Array.isArray(o.systems) ? o.systems : []),
    ])];
  };

  /** Picked records and authored sentences share one garrison spec; the flat keys remain for older callers. */
  const garrisonFields = (o = {}) => {
    const g = normalizeGarrisonSpec(o);
    return {
      garrisonSpec: g, garrisons: g.picked,
      garrisonText: g.text, garrisonAlliance: g.alliance, garrisonLabel: g.label,
    };
  };
  /** Form options accepted by all prepare paths. */
  const prepareOptions = (o = {}) => ({
    query: String(o.query || '').trim(), pageTitle: o.pageTitle || null,
    tier: o.tier, bonds: selectedBondIds(o), ...garrisonFields(o),
    defaultSkillIndex: o.defaultSkillIndex, moduleId: o.moduleId, voices: !!o.voices,
    voiceLang: o.voiceLang, voiceVariety: !!o.voiceVariety,
  });

  /** Shipped edits never infer bonds: the form sends the full explicit list, including an empty one. */
  const shippedOptions = (o = {}) => ({
    chessId: o.chessId || o.baseId, tier: o.tier,
    bonds: Array.isArray(o.bonds) ? o.bonds : (selectedBondIds(o) || []),
    garrisonSpec: normalizeGarrisonSpec(o),
    garrisonI18n: o.garrisonI18n && typeof o.garrisonI18n === 'object' ? o.garrisonI18n : null,
  });

  const allowed = (req, body = {}) => {
    if (token) return body.token === token || req.headers['x-forge-token'] === token;
    // Use the same TRUST_PROXY rule as the rest of the server: a remote client cannot spoof its way in with
    // X-Forwarded-For unless the operator explicitly set TRUST_PROXY=1.
    return isPrivateAddress(clientAddress(req, trustProxy).ip);
  };

  const meta = async () => {
    const [bonds, garrisons, chess, custom, customI18n, assets] = await Promise.all([
      readJson(path.join(ROOT, 'data', 'bonds.json'), {}),
      readJson(path.join(ROOT, 'data', 'garrisons.json'), {}),
      readJson(path.join(ROOT, 'data', 'chess.json'), {}),
      readJson(path.join(ROOT, 'data', 'custom-operators.json'), {}),
      readJson(path.join(ROOT, 'data', 'custom-i18n.json'), {}),
      readJson(path.join(ROOT, 'data', 'assets.json'), {}),
    ]);
    const byId = (a, b) => String(a.id).localeCompare(String(b.id), 'en', { numeric: true });
    const bondList = Object.values(bonds).map((b) => ({
      id: b.bondId, name: b.name || b.effectName || b.bondId,
      // SEASON = the origin bond (Yan / Victoria / Laterano…) = the forge's Tộc; REGULAR = the effect bond
      // (Aid / Resilient / Investor…) = the forge's Hệ. Both live in data/bonds.json.
      type: b.bondType || null, core: !!b.isCore,
      desc: b.desc || b.effectDesc || null,
      custom: false,
    }));
    // Bonds made in Bond Forge live in the custom overlay and are selectable here too; an untyped custom bond is
    // presented as an effect bond (Hệ) so it is never silently absent from the form.
    for (const [id, b] of Object.entries(custom.bonds || {})) {
      if (!b || typeof b !== 'object' || bondList.some((x) => x.id === id)) continue;
      bondList.push({
        id: b.bondId || id, name: b.name || b.effectName || id,
        type: b.bondType === 'SEASON' ? 'SEASON' : 'REGULAR',
        core: !!b.isCore, desc: b.desc || b.effectDesc || null, custom: true,
      });
    }
    bondList.sort(byId);
    const tribes = bondList.filter((b) => b.type === 'SEASON');
    const systems = bondList.filter((b) => b.type === 'REGULAR');
    const shippedReplacements = custom.shippedReplacements || {};
    const shipped = Object.values(chess).filter((r) => /^chess_char_\d+_\d+_a$/.test(r?.chessId || '')
      && !r.custom && chess[r.goldenId]).map((r) => ({
      chessId: r.chessId, baseId: r.baseId || r.chessId, goldenId: r.goldenId,
      charId: r.charId, name: r.name || r.charId, tier: r.tier,
      bonds: r.bonds || [], garrisonIds: r.garrisonIds || [],
      price: r.price, sellPrice: r.sellPrice, shopSortId: r.shopSortId,
      updated: !!shippedReplacements[r.chessId],
      updatedAt: shippedReplacements[r.chessId]?.appliedAt || null,
    })).sort((a, b) => a.baseId.localeCompare(b.baseId, 'en', { numeric: true }));
    const garrisonList = Object.values(garrisons).map((g) => ({
      id: g.garrisonId || g.id, name: g.name || g.effectName || g.desc?.split('\n')[0] || g.garrisonId,
      desc: g.desc || null,
    })).filter((g) => g.id).sort((a, b) => String(a.id).localeCompare(String(b.id), 'en', { numeric: true }));
    return {
      tiers: [1, 2, 3, 4, 5, 6],
      bonds: bondList, tribes, systems, garrisons: garrisonList, shipped,
      // `hasWikiVoices` lets the edit form tick the voice box for entries written before voice options were stored.
      entries: Object.values(custom.entries || {}).map((e) => ({ ...e, hasWikiVoices: hasForgeVoices(assets, e.charId) })),
      i18n: {
        entries: Object.keys(customI18n.vi || {}).length,
        operators: customI18n.operators || [],
        languages: [...FORGE_LANGS],
        counts: Object.fromEntries(FORGE_LANGS.map((lang) => [lang, Object.keys(customI18n[lang] || {}).length])),
      },
      // (fork, §37.114) the same stamp as /healthz: an open page can tell that its downloaded data is out of date
      dataGeneration: typeof opts.dataGeneration === 'function' ? opts.dataGeneration() : 0,
      requiresToken: !!token,
      note: 'normal: E1 max level / skill 7 · golden: E2 max level / skill 10 (M3), module at max level',
    };
  };

  return async function handleForgeRoute(req, res, parts) {
    if (!parts.rawPath.startsWith(BASE)) return false;
    const route = parts.rawPath.slice(BASE.length).replace(/^\/+/, '');
    const query = new URLSearchParams(parts.query || '');
    if (req.method !== 'GET' && req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      sendJson(req, res, 405, { ok: false, error: 'method not allowed' });
      return true;
    }
    try {
      if (route === 'meta' && req.method === 'GET') {
        sendJson(req, res, 200, { ok: true, ...(await meta()) });
        return true;
      }
      if (route === 'search' && req.method === 'GET') {
        const q = query.get('q') || '';
        if (!q.trim()) { sendJson(req, res, 200, { ok: true, titles: [] }); return true; }
        const titles = await searchWiki(q, 12);
        sendJson(req, res, 200, { ok: true, titles });
        return true;
      }
      if (route === 'delete' && req.method === 'POST') {
        const body = await readBody(req).catch((e) => { throw Object.assign(e, { status: e.status || 400 }); });
        if (!allowed(req, body)) {
          sendJson(req, res, 403, { ok: false, error: 'operator forge is restricted to local/private clients; set OPERATOR_FORGE_TOKEN to allow remote use' });
          return true;
        }
        const result = await deleteOperator(body.charId || body.baseId || body.goldenId, { log: info });
        previews.clear(); // a prepared pair built before the delete must not be committed against stale data
        opts.onApplied?.(result);
        sendJson(req, res, 200, { ok: true, ...result });
        return true;
      }
      if (route === 'edit' && req.method === 'POST') {
        const body = await readBody(req).catch((e) => { throw Object.assign(e, { status: e.status || 400 }); });
        if (!allowed(req, body)) {
          sendJson(req, res, 403, { ok: false, error: 'operator forge is restricted to local/private clients; set OPERATOR_FORGE_TOKEN to allow remote use' });
          return true;
        }
        let result;
        if (body.shipped) {
          let plan;
          if (body.token) {
            plan = previews.get(body.token)?.prepared || null;
            if (!plan) throw Object.assign(new Error('preview expired — run preview again'), { status: 410 });
            if (!plan.shipped) throw Object.assign(new Error('that preview is not for a shipped operator'), { status: 400 });
          } else {
            const options = body.options || body;
            if (!options.chessId) throw Object.assign(new Error('missing chessId'), { status: 400 });
            plan = await prepareShippedEdit(shippedOptions(options), { log: info });
          }
          result = await applyShippedEdit(plan, { log: info });
        } else {
          const selector = body.charId || body.baseId || body.goldenId;
          if (!selector) throw Object.assign(new Error('missing charId'), { status: 400 });
          let prepared;
          if (body.token) {
            prepared = previews.get(body.token)?.prepared || null;
            if (!prepared) throw Object.assign(new Error('preview expired — run preview again'), { status: 410 });
          } else {
            const options = body.options || body;
            if (typeof options.query !== 'string' || !options.query.trim()) throw Object.assign(new Error('missing query'), { status: 400 });
            prepared = await prepareOperator(prepareOptions(options), { log: info });
          }
          result = await updateOperator(selector, prepared, { log: info });
        }
        // The edit replaced the pair and its memberships, so every other preview is stale too.
        previews.clear();
        try { opts.onApplied?.(result); } catch (e) { log.error?.('[forge] reload callback failed', e); }
        sendJson(req, res, 200, { ok: true, ...result, reload: true });
        return true;
      }
      if (route === 'revert' && req.method === 'POST') {
        const body = await readBody(req).catch((e) => { throw Object.assign(e, { status: e.status || 400 }); });
        if (!allowed(req, body)) {
          sendJson(req, res, 403, { ok: false, error: 'operator forge is restricted to local/private clients; set OPERATOR_FORGE_TOKEN to allow remote use' });
          return true;
        }
        const selector = body.chessId || body.baseId || body.goldenId || body.charId;
        if (!selector) throw Object.assign(new Error('missing chessId'), { status: 400 });
        const result = await revertShippedEdit(selector, { log: info });
        previews.clear();
        try { opts.onApplied?.(result); } catch (e) { log.error?.('[forge] reload callback failed', e); }
        sendJson(req, res, 200, { ok: true, ...result, reload: true });
        return true;
      }
      if ((route === 'preview' || route === 'apply') && req.method === 'POST') {
        const body = await readBody(req).catch((e) => { throw Object.assign(e, { status: e.status || 400 }); });
        if (!allowed(req, body)) {
          sendJson(req, res, 403, { ok: false, error: 'operator forge is restricted to local/private clients; set OPERATOR_FORGE_TOKEN to allow remote use' });
          return true;
        }
        if (route === 'preview') {
          let prepared, dto;
          if (body.shipped) {
            if (!body.chessId) throw Object.assign(new Error('missing chessId'), { status: 400 });
            prepared = await prepareShippedEdit(shippedOptions(body), { log: info });
            // Only the UI's explicit i18n preview pays for translation; ordinary plan checks stay offline.
            if (body.withI18n) prepared.garrisonI18n = await buildAuthoredTranslations(prepared.authored.records, { log: info });
            dto = shippedPreviewDto(prepared);
          } else {
            if (typeof body.query !== 'string' || !body.query.trim()) throw Object.assign(new Error('missing query'), { status: 400 });
            prepared = await prepareOperator(prepareOptions(body), { log: info });
            dto = previewDto(prepared);
          }
          const tokenId = randomUUID();
          previews.set(tokenId, { at: Date.now(), prepared, dto });
          for (const [k, v] of previews) if (Date.now() - v.at > PREVIEW_TTL_MS) previews.delete(k);
          sendJson(req, res, 200, { ok: true, token: tokenId, ...dto });
          return true;
        }
        let prepared = body.token ? previews.get(body.token)?.prepared : null;
        if (body.token && !prepared) throw Object.assign(new Error('preview expired — run preview again'), { status: 410 });
        if (prepared?.shipped) throw Object.assign(new Error('a shipped operator must be saved through /edit'), { status: 400 });
        const options = body.options || body;
        if (!prepared) {
          if (typeof options.query !== 'string' || !options.query.trim()) throw Object.assign(new Error('missing query'), { status: 400 });
          prepared = await prepareOperator(prepareOptions(options), { log: info });
        }
        const result = await applyPrepared(prepared.built, prepared.assetInfo, { log: info, translations: prepared.translations });
        // Any other preview was built against the old chess/bond/garrison snapshot: drop it, not just this token.
        previews.clear();
        try { opts.onApplied?.(result); } catch (e) { log.error?.('[forge] reload callback failed', e); }
        sendJson(req, res, 200, { ok: true, ...result, reload: true });
        return true;
      }

      if (route === 'apk/devices' && req.method === 'GET') {
        if (!allowed(req, {})) {
          sendJson(req, res, 403, { ok: false, error: 'APK export is restricted to local/private clients' });
          return true;
        }
        const list = apkBuilder.devices();
        sendJson(req, res, list.ok ? 200 : 409, list);
        return true;
      }
      if (route === 'apk' && req.method === 'POST') {
        const body = await readBody(req).catch((e) => { throw Object.assign(e, { status: e.status || 400 }); });
        if (!allowed(req, body)) {
          sendJson(req, res, 403, { ok: false, error: 'APK export is restricted to local/private clients; set OPERATOR_FORGE_TOKEN to allow remote use' });
          return true;
        }
        const started = apkBuilder.start({ install: body.install !== false, serial: body.serial || '' });
        sendJson(req, res, started.conflict ? 409 : started.status || (started.ok ? 202 : 400), started);
        return true;
      }
      if (route === 'apk/status' && req.method === 'GET') {
        if (!allowed(req, {})) {
          sendJson(req, res, 403, { ok: false, error: 'APK export is restricted to local/private clients' });
          return true;
        }
        sendJson(req, res, 200, { ok: true, job: apkBuilder.status(query.get('id') || '') });
        return true;
      }
      if (route === 'apk/download' && req.method === 'GET') {
        if (!allowed(req, {})) {
          sendJson(req, res, 403, { ok: false, error: 'APK export is restricted to local/private clients' });
          return true;
        }
        const file = apkBuilder.download(query.get('id') || '');
        if (!file) {
          sendJson(req, res, 404, { ok: false, error: 'no exported APK for that job' });
          return true;
        }
        res.writeHead(200, {
          'Content-Type': 'application/vnd.android.package-archive',
          'Content-Disposition': `attachment; filename="${file.name}"`,
          'Content-Length': file.size,
          'Cache-Control': 'no-store',
        });
        apkBuilder.stream(file.path).on('error', (e) => { log.error?.('[forge] APK download failed', e); res.destroy(e); }).pipe(res);
        return true;
      }
      if (route === 'apk/exports' && req.method === 'GET') {
        if (!allowed(req, {})) { sendJson(req, res, 403, { ok: false, error: 'APK export is restricted to local/private clients' }); return true; }
        sendJson(req, res, 200, { ok: true, ...(await apkBuilder.exports()) });
        return true;
      }
      if (route === 'apk/export-file' && req.method === 'GET') {
        if (!allowed(req, {})) { sendJson(req, res, 403, { ok: false, error: 'APK export is restricted to local/private clients' }); return true; }
        const file = apkBuilder.exportFile(query.get('name') || '');
        if (!file) { sendJson(req, res, 404, { ok: false, error: 'exported APK not found' }); return true; }
        res.writeHead(200, {
          'Content-Type': 'application/vnd.android.package-archive',
          'Content-Disposition': `attachment; filename="${file.name}"`,
          'Content-Length': file.size,
          'Cache-Control': 'no-store',
        });
        apkBuilder.stream(file.path).on('error', (e) => { log.error?.('[forge] APK export download failed', e); res.destroy(e); }).pipe(res);
        return true;
      }

      sendJson(req, res, 404, { ok: false, error: 'unknown operator-forge endpoint' });
      return true;
    } catch (e) {
      log.error?.('[forge] request failed', e);
      sendJson(req, res, e.status || 500, { ok: false, error: e.message || 'operator forge error', tried: e.tried || undefined });
      return true;
    }
  };
}

async function readJson(p, fallback) {
  try { return JSON.parse(await readFile(p, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
}

export default createOperatorForgeRoutes;
