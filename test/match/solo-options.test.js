// (fork) 单人模式选项 — the solo-only conveniences on the authoritative match (settings → room.create → Match.opts):
// infinite funds, unlimited deployment and the covenant overrides (shared count and per-covenant map). Every default /
// co-op match keeps the official rules. [ASSUMED] maintainer-requested aids, not official rules; user OK 2026-11-24.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { makeMatch, DATA, give } from './harness.js';
import { FIELD, canPlace, tileKey } from '../../server/match/board.js';
import { ERR } from '../../shared/constants.js';

const atPrep = (opts) => {
  const h = makeMatch({ mode: 'solo', difficulty: 'FUNNY', seed: 7, fake: true, ...opts });
  h.start();
  assert.ok(h.drive(() => h.m.phase === 'PREP' && h.m.round === 1, { ready: false }), 'reached PREP R1');
  return h;
};

test('infinite funds: prices never bite and the purse survives the prep end; co-op is untouched', () => {
  const h = atPrep({ soloInfiniteFunds: true });
  const ps = h.ps('p_0');
  assert.equal(ps.soloCheats.infiniteFunds, true);
  assert.equal(ps.privateView().infiniteFunds, true, 'the client shop mirror gets the authoritative flag');
  const level = ps.shop.level;
  ps.funds = 0;
  assert.equal(ps.hasFunds(9999), true);
  assert.equal(ps.spend(500), true);
  assert.equal(ps.funds, 0, 'the purse is not debited');
  assert.equal(ps.stats.gold, 500, 'the statistics still count the spend');
  assert.deepEqual(ps.levelUp(), { ok: true }, 'the server accepts an upgrade at 0 funds');
  assert.equal(ps.shop.level, level + 1);
  assert.equal(ps.funds, 0, 'levelUp does not debit the purse');
  ps.funds = 17;
  ps.endPrep();
  assert.equal(ps.funds, 17, 'endPrep does not clear it');
  h.invariants();

  const co = makeMatch({ mode: 'coop', difficulty: 'FUNNY', humans: 1, bots: 1, seed: 7, fake: true, soloInfiniteFunds: true });
  co.start();
  assert.ok(co.drive(() => co.m.phase === 'PREP' && co.m.round === 1, { ready: false }));
  const plain = co.ps('p_0');
  assert.equal(plain.soloCheats, null);
  assert.equal(plain.privateView().infiniteFunds, undefined, 'ordinary frames carry no cheat flag');
  plain.funds = 0;
  assert.equal(plain.hasFunds(1), false);
  assert.equal(plain.spend(1), false);
});

test('unlimited deployment: any in-field tile is legal, the cap is the tile count, and the client gets freeDeploy', () => {
  const h = atPrep({ soloUnlimitedDeploy: true });
  const ps = h.ps('p_0');
  const tiles = (FIELD.r1 - FIELD.r0 + 1) * (FIELD.c1 - FIELD.c0 + 1);
  assert.equal(ps.deployCap, tiles);
  assert.equal(ps.privateView().freeDeploy, true);

  // find a tile the stage refuses for an ordinary chess; the same tile is legal with the option on
  const chessId = Object.keys(DATA.chess).find((id) => id.endsWith('_a'));
  assert.ok(chessId, 'a base chess exists');
  const piece = { kind: 'chess', id: chessId };
  const cls = ps._placementOf(piece);
  let blocked = null;
  for (let r = FIELD.r0; r <= FIELD.r1 && !blocked; r++) {
    for (let c = FIELD.c0; c <= FIELD.c1; c++) if (!canPlace(ps.deployMap(), cls, r, c)) { blocked = [r, c]; break; }
  }
  assert.ok(blocked, 'the stage has a non-deployable tile');
  assert.equal(ps._legal(piece, ...blocked), true);
  // inField is checked by _moveChessToBoard before _legal, so a tile outside the board is still refused
  const outside = ps._moveChessToBoard({ area: 'hand', idx: 0, piece }, FIELD.r0 - 1, FIELD.c0);
  assert.ok(outside.error, 'out-of-field is still refused');

  // a range-bound summon still needs its owner's range even when every tile is deployable
  const tok = { kind: 'token', id: Object.keys(DATA.tokens).find((id) => !!DATA.tokens[id]?.ownerRange), ownerUid: 1 };
  assert.ok(tok.id, 'a range-bound summon exists');
  const [br, bc] = blocked;
  ps.summonRange = () => new Set([tileKey(br, bc)]);
  assert.equal(ps._legal(tok, br, bc), true);
  const other = br === FIELD.r0 && bc === FIELD.c1 ? [FIELD.r1, FIELD.c0] : [FIELD.r0, FIELD.c1];
  assert.equal(ps._legal(tok, ...other), false, 'summonRange still applies');

  const plain = atPrep({});
  assert.equal(plain.ps('p_0').privateView().freeDeploy, undefined, 'an ordinary private view is unchanged');
  const p = plain.ps('p_0');
  assert.equal(p._legal(piece, ...blocked), false);
});

// Bond customization feature removed; solo options cover funds/deploy only.
