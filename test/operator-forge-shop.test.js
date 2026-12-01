// test/operator-forge-shop.test.js — a forge write must reach the shop of a match started afterwards.
//
// §37.115 made a forge chess record eligible for SharedPool; §37.116 fixes the path that actually fed the Lobby: the
// session stack used to close over the boot data value, so onApplied's replacement refreshed /healthz and the browser
// Loadout but left every new match's GameData/SharedPool on the old roster. This test writes a chess record into a
// temporary data dir, calls the same reload the forge API calls, then starts a real solo match and checks its pool.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { startServer } from '../server/index.js';
import { createRng } from '../server/sim/rng.js';
import { TestClient } from './helpers/wsClient.js';

const read = (p) => JSON.parse(readFileSync(p, 'utf8'));

test('a forge-added chess is in the live match pool after the data reload', async (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'sp-forge-shop-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dataDir = path.join(root, 'data');
  cpSync(path.join(process.cwd(), 'data'), dataDir, { recursive: true });

  const chessPath = path.join(dataDir, 'chess.json');
  const chess = read(chessPath);
  const template = Object.values(chess).find((c) =>
    c.tier === 1 && c.visible && c.chessType === 'PRESET' && !c.isHidden && !c.isDiy && !c.isGolden);
  assert.ok(template, 'a shipped tier-1 shop chess to copy the production shape from');
  const id = 'chess_9999_forge_a';
  chess[id] = {
    ...template,
    chessId: id,
    baseId: id,
    goldenId: undefined,
    charId: 'char_9999_forge',
    name: 'Forge Test',
    custom: true,
    bonds: [],
    garrisonIds: [],
  };
  delete chess[id].goldenId;
  writeFileSync(chessPath, JSON.stringify(chess));

  const srv = await startServer({
    port: 0, host: '127.0.0.1', quiet: true, studio: false, dataDir,
    pluginsDir: path.join(root, 'plugins'), assetIndex: false,
    seedFn: () => 2, // a fixed unbanned seed: §37.115's ban proxy may ban this bondless forge chess on other seeds
  });
  let client;
  try {
    client = await TestClient.connect(`ws://127.0.0.1:${srv.port}/ws`);
    await client.hello('Doctor');
    client.clearInbox();

    srv.reloadGameData();
    const frame = await client.waitFor('sys.data.changed', (m) => m.generation === 1, 10000);
    assert.deepEqual(frame, { t: 'sys.data.changed', generation: 1 });
    assert.equal(srv.dataGeneration, 1);
    assert.ok(srv.lobby.safeData().chess[id], 'the Lobby sees the replacement snapshot');

    const ok = async (msg) => {
      const r = await client.request(msg, 10000);
      assert.equal(r.t, 'ok', `${msg.t}: ${JSON.stringify(r)}`);
      return r;
    };
    await ok({ t: 'room.create', mode: 'solo', difficulty: 'FUNNY', soloInfiniteFunds: true });
    await client.waitFor('room.state');
    await ok({ t: 'room.start' });
    await client.waitFor('m.public', (p) => p.phase === 'INFO_CHECK', 10000);
    await ok({ t: 'g.infoReady' });
    await client.waitFor('m.public', (p) => p.phase === 'BAND_DRAFT', 10000);
    await ok({ t: 'g.band', bandId: 'band_sarkazb' });
    await client.waitFor('m.public', (p) => p.phase === 'PREP' && p.round === 1, 15000);

    const room = [...srv.lobby.rooms.values()][0];
    assert.ok(room?.match, 'the match was created');
    assert.ok(room.match.gd.visibleChess.includes(id), 'the match data includes the forge chess');
    assert.ok(room.match.pool.cap(id) > 0, 'the match shop pool stocks the forge chess');
    const peer = room.match.gd.visibleChess.find((other) =>
      other !== id && room.match.gd.tierOf(other) === 1 && room.match.gd.chess(other).custom !== true);
    assert.equal(room.match.pool.cap(id), room.match.pool.cap(peer), 'same tier cap as a shipped peer');

    // The pool the shop rolls is the one just checked; a copy-weighted roll must be able to name the forge chess.
    let seen = false;
    for (let seed = 1; seed <= 200 && !seen; seed++) {
      const r = createRng(seed);
      for (let i = 0; i < 40 && !seen; i++) seen = room.match.pool.roll(r, { maxTier: 1 }) === id;
    }
    assert.ok(seen, 'the live pool can roll the forge chess');
  } finally {
    await client?.close();
    await srv.close();
  }
});
