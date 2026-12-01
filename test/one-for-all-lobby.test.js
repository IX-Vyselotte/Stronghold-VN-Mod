// (fork) One for All (一策同心, a Grand Alliance strategy mode): the lobby side — the room flag at create and through
// room.setOneForAll (host only, before the match, Grand Alliances only), room.state and the match option. Rooms are
// joined by key on this LAN-only server: no public browser, matchmaking, queue or cross-region pool.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { Lobby } from '../server/lobby.js';
import { SessionRegistry } from '../server/net.js';
import { getData } from '../server/data.js';
import { ERR } from '../shared/constants.js';
import { validateC2S } from '../shared/protocol.js';

const VANILLA = 'a0'.repeat(32);
const quiet = { info() {}, warn() {}, error() {}, debug() {} };

class Rec {
  static last = null;
  constructor(opts) { this.opts = opts; Rec.last = opts; }
  start() {}
  dispose() {}
  onLeave() {}
  onDisconnect() {}
}

function harness() {
  const registry = new SessionRegistry();
  const clock = { t: 1_000_000 };
  const lobby = new Lobby({ registry, log: quiet, MatchClass: Rec, content: { cs: VANILLA }, getData, now: () => clock.t,
    options: { largeRooms: true } });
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
  const last = (s, t) => [...frames.get(s.playerId)].reverse().find((m) => m.t === t);
  return { lobby, player, last, clock, close: () => lobby.shutdown() };
}

const ok = (r) => assert.deepEqual(r, { ok: true });
const refused = (r, code) => assert.equal(r?.error, code, JSON.stringify(r));
const roomOf = (h, s) => h.lobby.rooms.get(s.roomCode);

test('protocol: room.create oneForAll and room.setOneForAll { on } — booleans only', () => {
  assert.equal(validateC2S({ t: 'room.create', mode: 'coop', capacity: 8, oneForAll: true }), null);
  assert.notEqual(validateC2S({ t: 'room.create', mode: 'coop', capacity: 8, oneForAll: 'yes' }), null);
  assert.equal(validateC2S({ t: 'room.setOneForAll', on: true }), null);
  assert.equal(validateC2S({ t: 'room.setOneForAll', on: false }), null);
  assert.notEqual(validateC2S({ t: 'room.setOneForAll' }), null);
  assert.notEqual(validateC2S({ t: 'room.setOneForAll', on: 1 }), null);
});

test('create: a Grand Alliance may start in One for All; a normal room may not; room.state carries the flag on Grand Alliances only', () => {
  const h = harness();
  try {
    const a = h.player('A');
    ok(h.lobby.create(a, { mode: 'coop', capacity: 8, oneForAll: true }));
    assert.equal(h.last(a, 'room.state').oneForAll, true);
    assert.equal(roomOf(h, a).oneForAll, true);
    const b = h.player('B');
    ok(h.lobby.create(b, { mode: 'coop', capacity: 8 }));
    assert.equal(h.last(b, 'room.state').oneForAll, false, 'Free pick by default');
    const c = h.player('C');
    refused(h.lobby.create(c, { mode: 'coop', oneForAll: true }), ERR.BAD_MSG);
    assert.equal(c.roomCode, null, 'no room made');
    ok(h.lobby.create(c, { mode: 'coop' }));
    assert.equal('oneForAll' in h.last(c, 'room.state'), false, 'a normal room.state stays as it was');
  } finally { h.close(); }
});

test('room.setOneForAll: host only, before the match, Grand Alliances only; nobody is un-readied', () => {
  const h = harness();
  try {
    const host = h.player('Host');
    const mate = h.player('Mate');
    const outsider = h.player('Out');
    refused(h.lobby.setOneForAll(outsider, { on: true }), ERR.NOT_IN_ROOM);
    ok(h.lobby.create(host, { mode: 'coop', capacity: 8 }));
    const r = roomOf(h, host);
    ok(h.lobby.join(mate, { code: r.code }));
    ok(h.lobby.ready(mate, { ready: true }));
    refused(h.lobby.setOneForAll(mate, { on: true }), ERR.NOT_HOST);
    assert.equal(r.oneForAll, false);
    ok(h.lobby.setOneForAll(host, { on: true }));
    assert.equal(r.oneForAll, true);
    assert.equal(h.last(mate, 'room.state').oneForAll, true, 'everyone sees it');
    assert.equal(r.seatOf(mate.playerId).ready, true, 'the mate stays ready');
    ok(h.lobby.setOneForAll(host, { on: true }), 'the same again is a no-op');
    ok(h.lobby.setOneForAll(host, { on: false }));
    assert.equal(h.last(mate, 'room.state').oneForAll, false);
    ok(h.lobby.setOneForAll(host, { on: true }));
    ok(h.lobby.start(host));
    refused(h.lobby.setOneForAll(host, { on: false }), ERR.WRONG_PHASE);
    assert.equal(r.oneForAll, true);
    // a normal room has no strategy mode
    const solo = h.player('Normal');
    ok(h.lobby.create(solo, { mode: 'coop' }));
    refused(h.lobby.setOneForAll(solo, { on: true }), ERR.BAD_MSG);
  } finally { h.close(); }
});

test('the match gets oneForAll beside largeRoom; a Free-pick Grand Alliance and a normal room do not', () => {
  const h = harness();
  try {
    const a = h.player('A');
    ok(h.lobby.create(a, { mode: 'coop', capacity: 8, oneForAll: true }));
    ok(h.lobby.start(a));
    assert.equal(Rec.last.largeRoom, true);
    assert.equal(Rec.last.oneForAll, true);
    const b = h.player('B');
    ok(h.lobby.create(b, { mode: 'coop', capacity: 8 }));
    ok(h.lobby.start(b));
    assert.equal(Rec.last.largeRoom, true);
    assert.equal(Rec.last.oneForAll, undefined, 'a Free-pick match opts object does not grow the key');
    const c = h.player('C');
    ok(h.lobby.create(c, { mode: 'coop' }));
    ok(h.lobby.start(c));
    assert.equal(Rec.last.oneForAll, undefined);
  } finally { h.close(); }
});
