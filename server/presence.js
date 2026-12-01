// server/presence.js — the number of Doctors connected to this server (sys.online { online }). A new socket gets the count
// on the next check (every 2 s), the title screen's (connected, no hello yet) included. It is the local LAN/WebSocket
// connection count on this server.
//
// A socket that already has the count gets a changed one at most once a minute (PRESENCE_REFRESH_MS), and only when it
// changed. Resending it to every player on every change would cost far more traffic for a rough figure.

import { encode, sendRaw } from './net.js';

export const PRESENCE_POLL_MS = 2000;
/** How often a socket that already has the count may get a changed one. */
export const PRESENCE_REFRESH_MS = 60_000;

/** @param {import('./net.js').Network} network */
export function countPresence(network) {
  return { online: network.connectionCount };
}

export class Presence {
  /**
   * @param {{ network: import('./net.js').Network, pollMs?: number, refreshMs?: number, now?: () => number }} opts
   */
  constructor({ network, pollMs = PRESENCE_POLL_MS, refreshMs = PRESENCE_REFRESH_MS, now = Date.now }) {
    this.network = network;
    this.pollMs = pollMs;
    this.refreshMs = refreshMs;
    this.now = now;
    /** the count every told socket was last sent (a new socket gets newer ones) */
    this.last = null;
    /** when `last` was adopted, so it is resent to everybody at most every refreshMs */
    this.lastAt = -Infinity;
    /** sockets that already have the count */
    this.told = new WeakSet();
    this.timer = null;
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), this.pollMs);
    this.timer.unref?.();
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
  }

  frame() {
    return { t: 'sys.online', ...countPresence(this.network) };
  }

  /**
   * Send the count to every socket that does not have it yet; a changed count goes to everybody once refreshMs has
   * passed since the last time. @returns {number} sockets sent to
   */
  tick() {
    const data = encode(this.frame());
    if (!data) return 0;
    const at = this.now();
    if (data !== this.last && at - this.lastAt >= this.refreshMs) { this.last = data; this.lastAt = at; this.told = new WeakSet(); }
    let sent = 0;
    for (const ws of this.network.conns.keys()) {
      if (this.told.has(ws)) continue;
      if (sendRaw(ws, data)) { this.told.add(ws); sent++; }
    }
    return sent;
  }
}
