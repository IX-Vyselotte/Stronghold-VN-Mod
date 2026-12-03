// server/bond-forge.js — HTTP API behind public/tools/add-bond.html (the Bond Forge).
// Same-origin, local/private-only by default; OPERATOR_FORGE_TOKEN (or BOND_FORGE_TOKEN) can gate remote use.
//   GET  /meta                  configuration + existing bonds
//   GET  /wiki-icon?file=…      narrow, read-only MediaWiki image proxy (arknights.wiki.gg only)
//   GET  /entry?id=…            load one forge bond back into the Edit form
//   POST /preview               validate a form and show the record that would be written
//   POST /apply                 commit bond + icon + translations (atomic writes + backup)
//   POST /edit                  replace one forge bond in place (same id and memberships)
//   POST /delete                remove a bond made by this tool
// Tooling only: it writes overlay files on request and is never used during a match.

import { fetchHttps } from './plugins/install.js';
import { clientAddress } from './net.js';
import { enqueueForgeMutation, forgeRequestAllowed } from './forge-guard.js';
import { sendJson } from './http/common.js';
import {
  listBonds, getBondForEdit, validateSpec, buildRecord, applyBond, updateBond, deleteBond, languages,
} from '../tools/bond-forge.mjs';

const BASE = '/api/bond-forge';
const WIKI_HOST = 'arknights.wiki.gg';
// wiki.gg serves its images from Fandom's static host; some MediaWiki installs use Wikimedia's.
const IMAGE_HOSTS = [WIKI_HOST, 'static.wikia.nocookie.net', 'upload.wikimedia.org'];
const API = `https://${WIKI_HOST}/api.php`;
// A data-URL icon up to 4 MiB becomes ~5.4 MiB of base64; leave room for the rest of the form.
const MAX_BODY = 8 * 1024 * 1024;
const MAX_ICON = 4 * 1024 * 1024;
const RATE_WINDOW = 60 * 1000;
const RATE_MAX = 12; // [FORGE] tooling rate limit, not a game rule.
const visits = new Map();

function rateLimited(req, trustProxy) {
  const ip = clientAddress(req, trustProxy).ip || 'unknown';
  const now = Date.now();
  for (const [k, times] of visits) if (now - times[times.length - 1] > RATE_WINDOW) visits.delete(k);
  const times = (visits.get(ip) || []).filter((t) => now - t <= RATE_WINDOW);
  if (times.length >= RATE_MAX) { visits.set(ip, times); return true; }
  times.push(now); visits.set(ip, times);
  return false;
}

function readBody(req) {
  const contentType = String(req.headers?.['content-type'] || '').split(';', 1)[0].trim().toLowerCase();
  if (contentType !== 'application/json') return Promise.reject(Object.assign(new Error('expected application/json'), { status: 415 }));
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
        const json = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!json || typeof json !== 'object' || Array.isArray(json)) throw new Error('expected a JSON object');
        resolve(json);
      } catch (e) { reject(Object.assign(e, { status: 400 })); }
    });
    req.on('error', reject);
  });
}

/**
 * @param {{ log?: object, onApplied?: () => void, trustProxy?: 'auto'|boolean }} opts
 * @returns {(req:any,res:any,parts:{rawPath:string,query:string}) => Promise<boolean>}
 */
export function createBondForgeRoutes(opts = {}) {
  const log = opts.log || console;
  const trustProxy = opts.trustProxy ?? 'auto';
  const token = process.env.BOND_FORGE_TOKEN || process.env.OPERATOR_FORGE_TOKEN || '';
  const allowed = (req, body = {}) => forgeRequestAllowed(req, {
    token, body, trustProxy, mutation: req.method === 'POST',
  });

  return async function handleBondRoute(req, res, parts) {
    if (!parts.rawPath.startsWith(BASE)) return false;
    const route = parts.rawPath.slice(BASE.length).replace(/^\/+/, '');
    const query = new URLSearchParams(parts.query || '');
    if (req.method !== 'GET' && req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      sendJson(req, res, 405, { ok: false, error: 'method not allowed' });
      return true;
    }
    try {
      const requestBody = req.method === 'POST' ? await readBody(req) : {};
      if (req.method === 'POST' && !allowed(req, requestBody)) {
        sendJson(req, res, 403, { ok: false, error: 'Forge requests require an allowed client and same-origin X-SP-Forge header' });
        return true;
      }
      const handle = async () => {
      if (route === 'meta' && req.method === 'GET') {
        sendJson(req, res, 200, { ok: true, languages: languages(), ...(await listBonds()), requiresToken: !!token });
        return true;
      }
      if (route === 'entry' && req.method === 'GET') {
        const entry = await getBondForEdit(query.get('id') || '');
        sendJson(req, res, 200, { ok: true, ...entry });
        return true;
      }
      if (route === 'wiki-icon' && req.method === 'GET') {
        const file = (query.get('file') || '').trim();
        const limited = rateLimited(req, trustProxy);
        if (!/^File:[^\x00-\x1f]{1,180}$/.test(file) || limited) {
          sendJson(req, res, limited ? 429 : 400, { ok: false, error: limited ? 'WIKI_RATE' : 'WIKI_REQUEST' });
          return true;
        }
        const url = new URL(API);
        url.searchParams.set('action', 'query');
        url.searchParams.set('titles', file);
        url.searchParams.set('prop', 'imageinfo');
        url.searchParams.set('iiprop', 'url');
        url.searchParams.set('format', 'json');
        const json = JSON.parse((await fetchHttps(url.href, {
          allowDownloadHosts: [WIKI_HOST], maxBytes: 1024 * 1024, timeoutMs: 15000, kind: 'catalog',
        })).toString('utf8'));
        const page = Object.values(json?.query?.pages || {})[0];
        const imageUrl = page?.imageinfo?.[0]?.url;
        if (!imageUrl) { sendJson(req, res, 404, { ok: false, error: 'WIKI_ICON' }); return true; }
        const ext = /\.(png|jpe?g|webp)(?:\?|$)/i.exec(imageUrl)?.[1]?.toLowerCase();
        if (!ext) { sendJson(req, res, 415, { ok: false, error: 'WIKI_ICON_TYPE' }); return true; }
        const bytes = await fetchHttps(imageUrl, {
          allowDownloadHosts: IMAGE_HOSTS, maxBytes: MAX_ICON, timeoutMs: 15000, kind: 'catalog',
        });
        const mime = ext === 'jpg' ? 'jpeg' : ext;
        sendJson(req, res, 200, { ok: true, data: `data:image/${mime};base64,${bytes.toString('base64')}`, source: { host: WIKI_HOST, file, url: imageUrl } });
        return true;
      }
      if (req.method === 'POST' && (route === 'preview' || route === 'apply' || route === 'edit' || route === 'delete')) {
        const body = requestBody;
        if (!allowed(req, body)) {
          sendJson(req, res, 403, { ok: false, error: 'Bond Forge is restricted to local/private clients; set OPERATOR_FORGE_TOKEN to allow remote use' });
          return true;
        }
        if (route === 'preview') {
          const validated = validateSpec(body.spec);
          const bonds = (await listBonds()).bonds;
          const record = buildRecord(body.spec, validated, Object.fromEntries(bonds.map((b) => [b.id, b])));
          sendJson(req, res, 200, { ok: true, id: validated.id, record });
          return true;
        }
        if (route === 'delete') {
          const result = await deleteBond(body.id);
          opts.onApplied?.();
          sendJson(req, res, 200, { ok: true, ...result, reload: true });
          return true;
        }
        if (route === 'edit') {
          if (!body.id) {
            sendJson(req, res, 400, { ok: false, error: 'missing bond id' });
            return true;
          }
          const result = await updateBond(body.id, body.spec, body.icon || null);
          opts.onApplied?.();
          sendJson(req, res, 200, { ok: true, ...result, reload: true });
          return true;
        }
        const result = await applyBond(body.spec, body.icon || null);
        opts.onApplied?.();
        sendJson(req, res, 200, { ok: true, ...result, reload: true });
        return true;
      }
      sendJson(req, res, 404, { ok: false, error: 'unknown bond-forge endpoint' });
      return true;
      };
      return await (req.method === 'POST' ? enqueueForgeMutation(handle) : handle());
    } catch (e) {
      log.error?.('[bond-forge] request failed', e);
      sendJson(req, res, e.status || 500, { ok: false, error: e.message || 'bond forge error' });
      return true;
    }
  };
}

export default createBondForgeRoutes;
