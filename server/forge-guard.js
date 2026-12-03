import { timingSafeEqual } from 'node:crypto';
import { isLocalHost, extraHosts } from './studio/gate.js';
import { clientAddress, isLocalIp } from './net.js';

let mutationQueue = Promise.resolve();

/** Serialize filesystem mutations shared by the two Forge APIs. */
export function enqueueForgeMutation(operation) {
  const result = mutationQueue.then(operation, operation);
  mutationQueue = result.then(() => undefined, () => undefined);
  return result;
}

function tokenMatches(expected, candidate) {
  if (typeof candidate !== 'string') return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(candidate);
  return a.length === b.length && timingSafeEqual(a, b);
}

function sameOriginHost(req) {
  const headers = req?.headers || {};
  const host = headers.host;
  const origin = headers.origin;
  if (typeof host !== 'string' || !host || typeof origin !== 'string' || !origin) return false;
  try {
    const parsed = new URL(origin);
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || parsed.origin !== origin) return false;
    return new URL(`${parsed.protocol}//${host}`).host.toLowerCase() === parsed.host.toLowerCase();
  } catch {
    return false;
  }
}

/** Gate Forge reads and writes; writes require same-origin browser signals in addition to the local/token gate. */
export function forgeRequestAllowed(req, { token = '', body = {}, trustProxy = 'auto', mutation = false } = {}) {
  const headers = req?.headers || {};
  if (mutation) {
    if (headers['x-sp-forge'] !== '1' || !sameOriginHost(req)) return false;
    const fetchSite = headers['sec-fetch-site'];
    if (fetchSite !== undefined && fetchSite !== 'same-origin' && fetchSite !== 'none') return false;
  }
  if (token) {
    return tokenMatches(token, headers['x-forge-token'])
      || tokenMatches(token, body.forgeToken)
      || tokenMatches(token, body.token);
  }
  return isLocalHost(headers.host, extraHosts()) && isLocalIp(clientAddress(req, trustProxy).ip);
}
