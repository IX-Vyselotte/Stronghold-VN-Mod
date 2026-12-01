// (fork) No setup reroll in a public Grand Alliance (user, 2026-11-13: "rerolls must be disabled ... It's intended
// as a feature for friends to play privately, or solo"): the lobby's rerollLock, the match's refusal and m.public
// rerollOff. Private rooms, locked Grand Alliances and solo keep it. Rooms are joined by key on this LAN server: no
// public room browser, matchmaking or queue remains.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Lobby } from '../../server/lobby.js';
import { SessionRegistry } from '../../server/net.js';
import { getData } from '../../server/data.js';
import { wireOptions } from '../../server/match/host/proxy.js';
import { makeMatch } from './harness.js';
import { ERR } from '../../shared/constants.js';

const quiet = { info() {}, warn() {}, error() {}, debug() {} };
const ok = (r) => assert.deepEqual(r, { ok: true });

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
  const lobby = new Lobby({ registry, log: quiet, MatchClass: Rec, content: { cs: 'a0'.repeat(32) }, getData, options: { largeRooms: true } });
  const player = (name) => {
    const s = registry.create(name);
    s.connected = true;
    s.disconnectedAt = null;
    s.ws = { readyState: 1, bufferedAmount: 0, send() {}, terminate() {} };
    return s;
  };
  /** A room of `host` with a ready guest; returns the room. */
  const room = (create) => {
    const host = player('Host');
    ok(lobby.create(host, create));
    const r = lobby.roomOf(host);
    const guest = player('Guest');
    ok(lobby.join(guest, { code: r.code, ...(r.locked ? { password: r.password } : {}) }));
    ok(lobby.ready(guest, { ready: true }));
    return { r, host, guest };
  };
  /** Start the room's match and return the lock the match got. */
  const lockAtStart = ({ r, host }) => {
    Rec.last = null;
    ok(lobby.start(host));
    assert.ok(Rec.last, 'the match started');
    return Rec.last.rerollLock ?? null;
  };
  return { lobby, player, room, lockAtStart };
}

test('a private co-op room and a solo room keep the setup reroll (no rerollLock in the match options)', () => {
  const h = harness();
  const coop = h.room({ mode: 'coop', difficulty: 'NORMAL' });
  assert.equal(h.lobby.rerollLock(coop.r), null);
  assert.equal(h.lockAtStart(coop), null);
  assert.equal('rerollLock' in Rec.last, false, 'a private room\'s opts keep their keys');
  const solo = h.player('Solo');
  ok(h.lobby.create(solo, { mode: 'solo', difficulty: 'NORMAL' }));
  ok(h.lobby.start(solo));
  assert.equal(Rec.last.rerollLock ?? null, null);
});

test('a public (unlocked) Grand Alliance has no reroll; one created locked keeps it', () => {
  const h = harness();
  assert.equal(h.lockAtStart(h.room({ mode: 'coop', capacity: 8 })), 'public');
  assert.equal(h.lockAtStart(h.room({ mode: 'coop', capacity: 8, password: 'abcd' })), null);
});

test('a Grand Alliance that was public stays without reroll after the host locks it', () => {
  const h = harness();
  const ga = h.room({ mode: 'coop', capacity: 8 });
  ok(h.lobby.setLock(ga.host, { on: true }));
  assert.equal(h.lockAtStart(ga), 'public', 'open to strangers once, even though it is locked now');
  const locked = h.room({ mode: 'coop', capacity: 8, password: 'wxyz' });
  ok(h.lobby.setLock(locked.host, { on: false }));
  ok(h.lobby.setLock(locked.host, { on: true }));
  assert.equal(h.lockAtStart(locked), 'public', 'opened to the public once');
});

test('a match host gets the lock too (wireOptions)', () => {
  assert.equal(wireOptions({ roomCode: 'ABCD', rerollLock: 'public' }).rerollLock, 'public');
  assert.equal('rerollLock' in wireOptions({ roomCode: 'ABCD' }), false);
});

test('the match refuses a reroll when locked and says why in m.public; unlocked it opens the vote', (t) => {
  const h = makeMatch({ humans: 2, rerollLock: 'public' }).start();
  t.after(() => h.m.dispose());
  const res = h.m.requestSetupReroll('p_0', 0);
  assert.equal(res.error, ERR.WRONG_PHASE);
  assert.equal(res.detail, 'setup reroll off: public');
  assert.equal(h.m.setupVote, null);
  assert.equal(h.lastBc('m.public').rerollOff, 'public');
  const free = makeMatch({ humans: 2 }).start();
  t.after(() => free.m.dispose());
  assert.equal('rerollOff' in free.lastBc('m.public'), false);
  ok(free.m.requestSetupReroll('p_0', 0));
  assert.ok(free.m.setupVote);
});

test('the client says it: the greyed briefing button and the host\'s notice, in every language', async () => {
  const { readFileSync } = await import('node:fs');
  const src = (rel) => readFileSync(new URL(`../../${rel}`, import.meta.url), 'utf8');
  const NOTICE = '公开的大同盟不能重刷本局：重刷留给好友私下游玩或单人游戏。';
  const SHORT = '公开对局不能重刷';
  assert.match(src('public/js/ui/setupReroll.js'), /pub\.rerollOff/);
  assert.ok(src('public/js/ui/setupReroll.js').includes(`t('${NOTICE}'`));
  assert.ok(src('public/js/ui/setupReroll.js').includes(`t('${SHORT}'`));
  assert.ok(src('public/js/ui/largeRooms.js').includes(`t('${NOTICE}'`));
  assert.ok(src('public/js/screens/room.js').includes(`t('${NOTICE}'`));
  for (const lang of ['en', 'ja', 'ko', 'zh-TW']) {
    const pack = JSON.parse(src(`public/i18n/${lang}.json`));
    for (const id of [NOTICE, SHORT]) assert.ok(typeof pack[id] === 'string' && pack[id].length > 0, `${lang}: ${id}`);
  }
});
