// test/presence.test.js — sys.online (server/presence.js): the local WebSocket connection count only.
import { describe, test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { startServer } from '../server/index.js';
import { Presence, PRESENCE_REFRESH_MS } from '../server/presence.js';
import { StubMatch } from '../server/match/StubMatch.js';
import { S2C } from '../shared/protocol.js';
import { TestClient } from './helpers/wsClient.js';

describe('sys.online', () => {
  let srv;
  const open = new Set();
  const player = async (name) => {
    const c = await TestClient.connect(`ws://127.0.0.1:${srv.port}/ws`);
    open.add(c);
    c.id = (await c.hello(name)).playerId;
    return c;
  };
  before(async () => {
    srv = await startServer({ port: 0, host: '127.0.0.1', quiet: true, noticeFile: null, MatchClass: StubMatch,
      presencePollMs: 30, presenceRefreshMs: 0, matchTickMs: 30 });
  });
  afterEach(async () => {
    await Promise.all([...open].map((c) => c.terminate().catch(() => {})));
    open.clear();
    await new Promise((r) => setTimeout(r, 80));
  });
  after(async () => { await srv?.close(); });

  test('is a documented server → client type', () => {
    assert.ok(S2C.includes('sys.online'));
  });

  test('a socket gets the count before its hello (the title screen), and again when it changes', async () => {
    const pre = await TestClient.connect(`ws://127.0.0.1:${srv.port}/ws`);
    open.add(pre);
    await pre.waitFor('sys.online', (m) => m.online === 1, 1000);
    await pre.terminate();
    open.delete(pre);
    await new Promise((r) => setTimeout(r, 80));
    const a = await player('A');
    const first = await a.waitFor('sys.online', (m) => m.online === 1, 1000);
    assert.deepEqual(Object.keys(first).sort(), ['online', 't'], 'only the local count is sent');
    await player('B');
    await a.waitFor('sys.online', (m) => m.online === 2, 1000);
  });

  test('rooms and bots do not change the connection count', async () => {
    const h = await player('Host');
    await h.waitFor('sys.online', (m) => m.online === 1, 1000);
    const r = await h.request({ t: 'room.create', mode: 'coop', difficulty: 'NORMAL' });
    assert.equal(r.t, 'ok');
    await h.request({ t: 'room.addBot' });
    await new Promise((res) => setTimeout(res, 100));
    const seen = h.log.filter((m) => m.t === 'sys.online');
    assert.deepEqual(seen.map((m) => m.online), [1], 'no other count was sent');
  });

  test('ui/presence.js passes t() params as an object', () => {
    const src = readFileSync(new URL('../public/js/ui/presence.js', import.meta.url), 'utf8');
    assert.deepEqual([...src.matchAll(/\bt\('[^']*\{[^}]+\}[^']*',\s*([^{\s][^)]*)\)/g)].map((m) => m[0]), []);
  });
});

describe('sys.online rate (fork)', () => {
  test('a new socket gets the counts at once; one that has them gets changes at most once per refresh', () => {
    let clock = 0;
    const sock = () => ({ readyState: 1, bufferedAmount: 0, got: [], send(d) { this.got.push(JSON.parse(d).online); } });
    const a = sock();
    const conns = new Map([[a, {}]]);
    const network = { conns, connectionCount: 1 };
    const pre = new Presence({ network, refreshMs: PRESENCE_REFRESH_MS, now: () => clock });
    assert.equal(pre.tick(), 1);
    assert.deepEqual(a.got, [1]);
    // the count changes: a new socket hears the new number, the old one waits for the refresh
    clock = 2000;
    const b = sock();
    conns.set(b, {});
    network.connectionCount = 2;
    assert.equal(pre.tick(), 1);
    assert.deepEqual([a.got, b.got], [[1], [2]]);
    clock = PRESENCE_REFRESH_MS - 1;
    network.connectionCount = 3;
    assert.equal(pre.tick(), 0);
    clock = PRESENCE_REFRESH_MS;
    assert.equal(pre.tick(), 2);
    assert.deepEqual([a.got, b.got], [[1, 3], [2, 3]]);
    // no change, no frame, however long it has been
    clock += 10 * PRESENCE_REFRESH_MS;
    assert.equal(pre.tick(), 0);
  });
});
