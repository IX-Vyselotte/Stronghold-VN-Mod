// In-page server boot for the offline Android build. Canonical source lives in
// tools/android/base-template/local-boot.js; rebuild-base.mjs installs it as
// apk-base-v13/assets/local/boot.js. build-android-local.cjs then rewrites the two
// contract lines below while staging (prepending ./shims/global.js and substituting
// the real data file list) — do not reformat them.
//
// This module is awaited (via js/ui/compat.js) before main.js builds the client net,
// so everything here is top-level awaited: data injected, in-page server running,
// and a loopback WebSocket installed before the import resolves.
import { setSimData } from './sim/simdata.js';
import { Network, SessionRegistry } from './net.js';
import { Lobby } from './lobby.js';

const FALLBACK_DATA_FILES = Object.freeze(['assets', 'avatars', 'backups', 'bands', 'bonds', 'bosses', 'chess', 'choices', 'clip-bounds', 'config', 'custom-bonds', 'custom-i18n', 'custom-operators', 'effects', 'emotes', 'enemies', 'factions', 'garrisons', 'items', 'outfits', 'stages', 'terms', 'tokens', 'tuning', 'waves']);

if (!globalThis.__spLocalBootInstalled) {
  globalThis.__spLocalBootInstalled = true;

  // 1. Load every staged data file (assets/data/<name>.json beside this module's
  //    parent directory) and inject them as the single source of truth.
  const entries = await Promise.all(FALLBACK_DATA_FILES.map(async (name) => {
    const url = new URL(`../data/${name}.json`, import.meta.url);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`[local-boot] missing data file ${name}.json (${res.status})`);
    return [name, await res.json()];
  }));
  setSimData(Object.fromEntries(entries));

  // 2. Run the real lobby/network server in-page over the staged copies.
  const registry = new SessionRegistry({});
  const lobby = new Lobby({ registry, log: console });
  const network = new Network({ registry, handler: lobby, log: console });

  // 3. Loopback WebSocket: the client (public/js/net.js) speaks the DOM flavour
  //    (onopen/onmessage/onclose properties), the server (server/net.js) speaks the
  //    `ws` flavour (on('message'|'pong'|'close'), send(data, cb), ping, terminate).
  class LocalWebSocket {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSING = 2;
    static CLOSED = 3;

    constructor(url) {
      this.url = String(url);
      this.readyState = 0;
      this.bufferedAmount = 0;
      this.binaryType = 'blob';
      this.onopen = null;
      this.onmessage = null;
      this.onclose = null;
      this.onerror = null;
      this._listeners = new Map();
      this._closed = false;
      const client = this;
      const fireClient = (type, ev) => {
        try { client[`on${type}`]?.(ev); } catch { /* handler errors are the client's */ }
        for (const fn of client._listeners.get(type) || []) { try { fn(ev); } catch { /* ignore */ } }
      };
      const closePair = (code = 1000, reason = '') => {
        if (client._closed) return;
        client._closed = true;
        client.readyState = 3;
        server.readyState = 3;
        queueMicrotask(() => {
          server.emit('close');
          fireClient('close', { code, reason: String(reason), wasClean: true });
        });
      };
      const server = {
        readyState: 1,
        bufferedAmount: 0,
        _handlers: new Map(),
        on(event, fn) {
          const list = this._handlers.get(event) || [];
          list.push(fn);
          this._handlers.set(event, list);
          return this;
        },
        emit(event, ...args) {
          for (const fn of this._handlers.get(event) || []) fn(...args);
        },
        send(data, cb) {
          queueMicrotask(() => fireClient('message', { data: String(data) }));
          if (typeof cb === 'function') queueMicrotask(cb);
        },
        ping() {
          queueMicrotask(() => server.emit('pong'));
        },
        terminate() { closePair(1006, ''); },
        close(code, reason) { closePair(code ?? 1000, reason ?? ''); },
      };
      client._closePair = closePair;
      client._serverSend = (data) => server.emit('message', String(data), false);
      network.handleConnection(server, undefined);
      queueMicrotask(() => {
        if (client._closed) return;
        client.readyState = 1;
        fireClient('open', {});
      });
    }

    send(data) {
      if (this.readyState !== 1) throw new Error('LocalWebSocket is not open');
      queueMicrotask(() => { if (!this._closed) this._serverSend(data); });
    }

    close(code, reason) {
      if (this.readyState === 1) this.readyState = 2;
      this._closePair(code ?? 1000, reason ?? '');
    }

    addEventListener(type, fn) {
      const list = this._listeners.get(type) || [];
      list.push(fn);
      this._listeners.set(type, list);
    }

    removeEventListener(type, fn) {
      const list = this._listeners.get(type) || [];
      this._listeners.set(type, list.filter((f) => f !== fn));
    }
  }

  globalThis.WebSocket = LocalWebSocket;
  console.info('[local-boot] in-page server ready,', FALLBACK_DATA_FILES.length, 'data files injected');
}
