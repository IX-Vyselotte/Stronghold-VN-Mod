// server/http/wikiProxy.js — one very narrow, read-only proxy for the browser's character-data importer.
// The game's CSP says `connect-src 'self'`, so the page cannot fetch arknights.wiki.gg itself. This route
// accepts a wiki page title only, never a URL from the client, and builds two fixed api.php requests.
// Only the public MediaWiki API of arknights.wiki.gg is reachable; no credentials, no POST, no arbitrary host.
//
// This is tooling, not gameplay: it does not read or write data/*.json and is not used during a match.

import { fetchHttps } from '../plugins/install.js';
import { sendJson } from './common.js';
import { clientAddress } from '../net.js';

export const WIKI_HOST = 'arknights.wiki.gg';
const API = `https://${WIKI_HOST}/api.php`;
const PAGE_RE = /^[A-Za-z0-9][A-Za-z0-9 _'().,/&-]{0,119}$/;
const CARGO_FIELDS = [
  'Operators._pageName=page', 'Operators.name', 'Operators.class', 'Operators.branch',
  'Operators.faction', 'Operators.position', 'Operators.rarity', 'Operators.trait',
  'Operators.icon', 'Operators.e2icon',
].join(',');
const MAX_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 15 * 1000;
const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX = 12; // [ASSUMED] user OK 2026-11-24 — tooling rate limit, not a game rule.
const visits = new Map();

/** Cheap per-IP window; clears old buckets so the map cannot grow with unique visitors. */
function rateLimited(ip, now) {
  for (const [key, times] of visits) if (now - times[times.length - 1] > RATE_WINDOW_MS) visits.delete(key);
  const times = visits.get(ip) || [];
  const recent = times.filter((t) => now - t <= RATE_WINDOW_MS);
  if (recent.length >= RATE_MAX) { visits.set(ip, recent); return true; }
  recent.push(now);
  visits.set(ip, recent);
  return false;
}

const quote = (s) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

function urls(page) {
  const cargo = new URL(API);
  cargo.searchParams.set('action', 'cargoquery');
  cargo.searchParams.set('tables', 'Operators');
  cargo.searchParams.set('fields', CARGO_FIELDS);
  cargo.searchParams.set('where', `Operators._pageName="${quote(page)}"`);
  cargo.searchParams.set('limit', '1');
  cargo.searchParams.set('format', 'json');
  const parse = new URL(API);
  parse.searchParams.set('action', 'parse');
  parse.searchParams.set('page', page);
  parse.searchParams.set('prop', 'wikitext|revid');
  parse.searchParams.set('format', 'json');
  return { cargo: cargo.href, parse: parse.href };
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {string} query
 * @param {string|boolean} [trustProxy]
 */
export async function wikiProxy(req, res, query, trustProxy = 'auto') {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    sendJson(req, res, 405, { error: 'WIKI_METHOD' });
    return;
  }
  const params = new URLSearchParams(query);
  const page = (params.get('page') || '').trim();
  if (params.get('what') !== 'operator' || !PAGE_RE.test(page)) {
    sendJson(req, res, 400, { error: 'WIKI_REQUEST', detail: 'what=operator and a plain wiki page title are required' });
    return;
  }
  if (rateLimited(clientAddress(req, trustProxy).ip || 'unknown', Date.now())) {
    sendJson(req, res, 429, { error: 'WIKI_RATE' });
    return;
  }
  const { cargo: cargoUrl, parse: parseUrl } = urls(page);
  const get = async (url) => {
    const buf = await fetchHttps(url, { allowDownloadHosts: [WIKI_HOST], maxBytes: MAX_BYTES, timeoutMs: TIMEOUT_MS, kind: 'catalog' });
    return JSON.parse(buf.toString('utf8'));
  };
  try {
    const [cargo, parsed] = await Promise.all([get(cargoUrl), get(parseUrl)]);
    const row = cargo?.cargoquery?.[0]?.title || null;
    if (!row || !parsed?.parse?.wikitext?.['*']) {
      sendJson(req, res, 404, { error: 'WIKI_PAGE', detail: 'no operator row or wikitext for that page' });
      return;
    }
    sendJson(req, res, 200, {
      source: { host: WIKI_HOST, page, revision: parsed.parse.revid ?? null },
      cargo: row,
      wikitext: parsed.parse.wikitext['*'],
    });
  } catch (e) {
    sendJson(req, res, 502, { error: 'WIKI_FETCH', detail: String(e?.message || e) });
  }
}
