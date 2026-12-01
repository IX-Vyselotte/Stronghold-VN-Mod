// (fork) 单人模式选项 on the wire: room.create validates the saved Settings fields, a solo room keeps them and
// passes them to startMatch / wireOptions; co-op ignores them and a default create sends none of them.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { Lobby } from '../server/lobby.js';
import { SessionRegistry } from '../server/net.js';
import { getData } from '../server/data.js';
import { MatchProxy, wireOptions } from '../server/match/host/proxy.js';
import { validateC2S } from '../shared/protocol.js';

const VANILLA = 'a0'.repeat(32);
const quiet = { info() {}, warn() {}, error() {}, debug() {} };

class Rec {
  static last = null;
  constructor(opts) { this.opts = opts; Rec.last = opts; }
  start() {}
  dispose() {}
}

function harness() {
  const registry = new SessionRegistry();
  const lobby = new Lobby({ registry, log: quiet, MatchClass: Rec, content: { cs: VANILLA }, getData });
  const frames = new Map();
  const player = (name) => {
    const s = registry.create(name);
    s.connected = true;
    s.disconnectedAt = null;
    const box = [];
    frames.set(s.playerId, box);
    s.ws = { readyState: 1, bufferedAmount: 0, send(data) { box.push(JSON.parse(data)); }, terminate() {} };
    return s;
  };
  const state = (s) => [...frames.get(s.playerId)].reverse().find((m) => m.t === 'room.state');
  return { lobby, player, state };
}

const ok = (r) => assert.deepEqual(r, { ok: true });
const ALL = ['soloInfiniteFunds', 'soloUnlimitedDeploy'];

test('protocol: the solo options are optional and strictly typed', () => {
  assert.equal(validateC2S({ t: 'room.create', mode: 'solo', soloInfiniteFunds: true, soloUnlimitedDeploy: false }), null);
  assert.equal(validateC2S({ t: 'room.create', mode: 'solo' }), null);
  assert.notEqual(validateC2S({ t: 'room.create', mode: 'solo', soloInfiniteFunds: 1 }), null);
  assert.equal(validateC2S({ t: 'g.soloOptions' }), null);
  assert.equal(validateC2S({ t: 'g.soloOptions', soloInfiniteFunds: false, soloUnlimitedDeploy: true }), null);
  assert.notEqual(validateC2S({ t: 'g.soloOptions', soloInfiniteFunds: 1 }), null);
});

test('create keeps the options for a solo room only; co-op and default creates stay unchanged', () => {
  const h = harness();
  const host = h.player('Host');
  ok(h.lobby.create(host, { mode: 'solo', soloInfiniteFunds: true, soloUnlimitedDeploy: true }));
  assert.equal(h.state(host).soloInfiniteFunds, true);
  assert.equal(h.state(host).soloUnlimitedDeploy, true);
  ok(h.lobby.create(host, { mode: 'coop', soloInfiniteFunds: true, soloUnlimitedDeploy: true }));
  assert.equal(h.state(host).soloInfiniteFunds, undefined);
  assert.equal(h.state(host).soloUnlimitedDeploy, undefined);
  ok(h.lobby.create(host, { mode: 'solo' }));
  const st = h.state(host);
  assert.equal(st.soloInfiniteFunds, undefined);
  assert.equal(st.soloUnlimitedDeploy, undefined);
});

test('startMatch and wireOptions forward only the switched-on solo options', () => {
  const h = harness();
  const host = h.player('Host');
  ok(h.lobby.create(host, { mode: 'solo', soloInfiniteFunds: true }));
  const room = h.lobby.getRoom(host.roomCode);
  ok(h.lobby.contentReady(host, { cs: room.content.cs }));
  ok(h.lobby.start(host));
  assert.equal(Rec.last.soloInfiniteFunds, true);
  assert.equal(Rec.last.soloUnlimitedDeploy, undefined);
  assert.equal(wireOptions(Rec.last).soloInfiniteFunds, true);
  assert.equal(wireOptions({ roomCode: 'ABCD', mode: 'solo', hostId: 'p', test: false }).soloInfiniteFunds, undefined);
});

test('g.soloOptions is routed to the match and only an accepted change becomes the room default', () => {
  const h = harness();
  const host = h.player('Host');
  ok(h.lobby.create(host, { mode: 'solo' }));
  const room = h.lobby.getRoom(host.roomCode);
  ok(h.lobby.contentReady(host, { cs: room.content.cs }));
  ok(h.lobby.start(host));
  const seen = [];
  room.match = { handle(playerId, msg) { seen.push([playerId, msg]); return { ok: true }; } };
  ok(h.lobby.routeGame(host, { t: 'g.soloOptions', soloInfiniteFunds: true }));
  assert.equal(seen.length, 1);
  assert.equal(seen[0][0], host.playerId);
  assert.equal(h.state(host).soloInfiniteFunds, true);
  room.match.handle = () => ({ error: 'WRONG_PHASE' });
  assert.deepEqual(h.lobby.routeGame(host, { t: 'g.soloOptions', soloUnlimitedDeploy: true }), { error: 'WRONG_PHASE' });
  assert.equal(h.state(host).soloUnlimitedDeploy, undefined, 'a refused change is not saved');
});

test('MatchProxy forwards g.soloOptions to a hosted match unchanged', async (t) => {
  const sent = [];
  const p = new MatchProxy({ matchId: 'solo', host: { post: (m) => sent.push(m) }, opts: {}, requestTimeoutMs: 1000 });
  t.after(() => p.halt());
  const msg = { t: 'g.soloOptions', soloInfiniteFunds: true, soloUnlimitedDeploy: true };
  const answer = p.handle('p_0', msg);
  assert.equal(sent[0].type, 'call');
  assert.equal(sent[0].method, 'handle');
  assert.deepEqual(sent[0].args, ['p_0', msg]);
  p.deliver({ type: 'reply', matchId: 'solo', id: sent[0].id, result: { ok: true } });
  assert.deepEqual(await answer, { ok: true });
});
