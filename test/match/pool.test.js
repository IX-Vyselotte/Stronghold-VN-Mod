// Shared pool accounting, copy-weighted odds, per-match bans (research 00-INDEX §3, §6).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GameData } from '../../server/match/gamedata.js';
import { SharedPool, drawDisabledBonds } from '../../server/match/pool.js';
import { createRng } from '../../server/sim/rng.js';
import { DATA, makeMatch, give, checkInvariants, chessOfTier } from './harness.js';

const gdOf = (modeId = 'mode_multi_normal') => new GameData(DATA, modeId);

test('co-op pool doubles the measured single-player capacities; only visible, unbanned chess enter', () => {
  const gd = gdOf();
  const pool = new SharedPool(gd, { banned: [] });
  const caps = { 1: 12, 2: 14, 3: 18, 4: 16, 5: 8, 6: 5 };
  assert.equal(pool.entries.size, gd.visibleChess.length);
  for (const [id, e] of pool.entries) {
    const expect = 2 * (DATA.config.economy.poolCopiesOverrides[id] ?? caps[e.tier]);
    assert.equal(e.cap, expect, id);
    assert.equal(e.left, e.cap);
    assert.ok(DATA.chess[id].visible && !DATA.chess[id].isGolden);
  }
  const banned = [gd.visibleChess[0], gd.visibleChess[5]];
  const p2 = new SharedPool(gd, { banned });
  assert.equal(p2.entries.size, gd.visibleChess.length - banned.length);
  assert.ok(!p2.has(banned[0]) && p2.left(banned[0]) === 0 && p2.take(banned[0]) === 0);
});

// (fork, §37.115) The shop needs no special case: a forge record is a visible PRESET chess, so its copies enter
// the same shared stock with the same tier cap as a shipped peer and every slot roll weights it by those copies.
test('a forge-added chess has the same shop odds as a shipped chess of its tier at every level', () => {
  const overrides = DATA.config.economy.poolCopiesOverrides || {};
  for (let tier = 1; tier <= 6; tier++) {
    const id = `chess_char_${tier}_98_a`;
    const peer = chessOfTier(tier).find((c) => !overrides[c]);
    assert.ok(peer, `tier ${tier} has an un-overridden shipped peer`);
    const template = DATA.chess[peer];
    const data = { ...DATA, chess: { ...DATA.chess, [id]: { ...template, chessId: id, baseId: id, tier,
      visible: true, isGolden: false, isDiy: false, isHidden: false, price: null, custom: true,
      chessType: 'PRESET', bonds: ['emptyShip'] } } };
    const gd = new GameData(data, 'mode_multi_normal');
    assert.ok(gd.visibleChess.includes(id));
    assert.equal(gd.tierOf(id), tier);
    assert.equal(gd.chessPrice(id), gd.chessPrice(peer), 'null price falls back to the tier price');
    const pool = new SharedPool(gd, { banned: [] });
    assert.ok(pool.has(id));
    assert.equal(pool.cap(id), pool.cap(peer), `tier ${tier} forge cap equals the shipped cap`);
    assert.equal(pool.cap(id), gd.poolCopies(peer));
    if (tier > 1) {
      const below = createRng(800 + tier);
      for (let i = 0; i < 500; i++) assert.notEqual(pool.roll(below, { maxTier: tier - 1 }), id, 'tier gate');
    }
    for (let level = tier; level <= 6; level++) {
      const eligible = pool._eligible({ maxTier: level });
      const mine = eligible.find(([x]) => x === id);
      const theirs = eligible.find(([x]) => x === peer);
      assert.ok(mine && theirs, `tier ${tier} is eligible at level ${level}`);
      assert.equal(mine[1], pool.cap(id));
      assert.equal(theirs[1], pool.cap(peer));
      const total = eligible.reduce((s, [, n]) => s + n, 0);
      const expected = mine[1] / total;
      const rng = createRng(1000 + tier * 10 + level);
      const draws = 4000;
      let seen = 0;
      for (let i = 0; i < draws; i++) if (pool.roll(rng, { maxTier: level }) === id) seen++;
      assert.ok(Math.abs(seen / draws - expected) < 0.025, `T${tier} L${level}: ${seen / draws} vs ${expected}`);
    }
  }
});

// (fork, §37.114) The shop itself never hides a custom operator: once a NEW match has the reloaded data, a refresh
// frame can carry the forged id. A match opened before Apply keeps its boot-time snapshot, which is why the forge
// makes open pages reload; no amount of refreshing that old match can add the operator.
test('a forge tier-1 chess reaches the private shop frame on refresh; tier 2 waits for shop level 2', () => {
  const template = DATA.chess[chessOfTier(1)[0]];
  const withTier = (id, tier) => {
    const goldenId = id.replace(/_a$/, '_b');
    return { ...DATA, chess: { ...DATA.chess,
      [id]: { ...template, chessId: id, baseId: id, tier, visible: true, isGolden: false, isDiy: false, isHidden: false, price: null, custom: true },
      [goldenId]: { ...template, chessId: goldenId, baseId: id, tier, visible: true, isGolden: true, isDiy: false, isHidden: false, price: null, custom: true },
    } };
  };
  const id1 = 'chess_char_1_98_a', id2 = 'chess_char_2_98_a';
  const h = makeMatch({ mode: 'solo', test: true, seed: 7, data: withTier(id1, 1) });
  h.start(); h.toPrep();
  const p = h.ps('p_0');
  assert.ok(h.m.gd.visibleChess.includes(id1));
  assert.equal(h.m.gd.chessPrice(id1), 2);
  const layout = h.m.gd.shopSlots(p.shop.level);
  const other = chessOfTier(1)[0], item = Object.keys(DATA.items)[0];
  p._testShopNext = [
    ...Array(layout.chess).fill(null).map((_, i) => ({ kind: 'chess', id: i === 0 ? id1 : other })),
    ...Array(layout.item).fill(null).map(() => ({ kind: 'item', id: item })),
  ];
  p.refresh();
  const slot = p.privateView().shop.slots.find((s) => s?.id === id1);
  assert.ok(slot, 'the id is in the private shop frame the client renders');
  assert.equal(slot.kind, 'chess');
  assert.equal(slot.price, 2);

  const gd2 = new GameData(withTier(id2, 2), 'mode_single_normal');
  const pool2 = new SharedPool(gd2, { banned: [] });
  const rng = createRng(19);
  for (let i = 0; i < 500; i++) assert.notEqual(pool2.roll(rng, { maxTier: 1 }), id2, 'level 1 cannot roll tier 2');
  let seen2 = 0;
  for (let i = 0; i < 2000; i++) if (pool2.roll(rng, { maxTier: 2 }) === id2) seen2++;
  assert.ok(seen2 > 0, 'level 2 can roll it');
  assert.ok(!gd2.visibleChess.includes('chess_char_2_98_b'), 'the elite row is never sold directly');
});

test('take/give never go below 0 or above the cap', () => {
  const pool = new SharedPool(gdOf());
  const id = chessOfTier(6)[0];
  const cap = pool.cap(id);
  assert.equal(pool.take(id, 3), 3);
  assert.equal(pool.left(id), cap - 3);
  assert.equal(pool.take(id, 100), cap - 3, 'take clamps at what is left');
  assert.equal(pool.left(id), 0);
  assert.equal(pool.take(id, 1), 0);
  assert.equal(pool.give(id, 100), cap, 'give clamps at the cap');
  assert.equal(pool.left(id), cap);
  assert.equal(pool.give(id, 1), 0);
  assert.equal(pool.take('nope', 1), 0);
  assert.equal(pool.give('nope', 1), 0);
  assert.equal(pool.take(id, -1), 0);
  assert.equal(pool.take(id, NaN), 0);
});

test('odds sanity: level L rolls only tiers ≤ L; level 1 only tier 1; shares ≈ research table', () => {
  const pool = new SharedPool(gdOf());
  const rng = createRng(12345);
  for (let level = 1; level <= 6; level++) {
    const seen = {};
    for (let i = 0; i < 4000; i++) {
      const id = pool.roll(rng, { maxTier: level });
      const t = DATA.chess[id].tier;
      assert.ok(t <= level, `level ${level} rolled tier ${t}`);
      seen[t] = (seen[t] || 0) + 1;
    }
    if (level === 1) assert.deepEqual(Object.keys(seen), ['1']);
    const shares = pool.tierShares(level);
    for (const [t, n] of Object.entries(seen)) assert.ok(Math.abs(n / 4000 - shares[t]) < 0.035, `L${level} T${t} ${n / 4000} vs ${shares[t]}`);
  }
  // research table (full pools, no bans): L6 ≈ 14.0 / 17.4 / 25.0 / 25.7 / 11.1 / 6.9 %
  const s6 = pool.tierShares(6);
  const want = { 1: 0.14, 2: 0.174, 3: 0.25, 4: 0.257, 5: 0.111, 6: 0.069 };
  for (const t of Object.keys(want)) assert.ok(Math.abs(s6[t] - want[t]) < 0.01, `T${t} ${s6[t]}`);
  const s2 = pool.tierShares(2);
  assert.ok(Math.abs(s2[1] - 0.447) < 0.01 && Math.abs(s2[2] - 0.553) < 0.01);
});

test('rolls are copy-weighted: an exhausted chess never rolls; tier/filter options work', () => {
  const pool = new SharedPool(gdOf());
  const rng = createRng(7);
  const t1 = chessOfTier(1);
  for (const id of t1.slice(1)) pool.take(id, 100);
  for (let i = 0; i < 200; i++) assert.equal(pool.roll(rng, { maxTier: 1 }), t1[0]);
  pool.take(t1[0], 100);
  assert.equal(pool.roll(rng, { maxTier: 1 }), null, 'empty tier → null');
  for (let i = 0; i < 100; i++) assert.equal(DATA.chess[pool.roll(rng, { tier: 3 })].tier, 3);
  const f = pool.roll(rng, { maxTier: 6, filter: (id) => id === chessOfTier(5)[2] });
  assert.equal(f, chessOfTier(5)[2]);
});

test('item slot: tier ≤ level, shop-eligible normal equipment only', () => {
  const gd = gdOf();
  const pool = new SharedPool(gd);
  const rng = createRng(99);
  for (let level = 1; level <= 6; level++) {
    for (let i = 0; i < 300; i++) {
      const id = pool.rollItem(rng, level);
      const it = DATA.items[id];
      assert.ok(it && it.itemType === 'EQUIP' && !it.isGolden && !it.hideInShop && !it.shopExcluded, id);
      assert.ok(it.tier <= level, `L${level} item tier ${it.tier}`);
    }
  }
});

// user playtest #4 item 5: the special 维式重锤 (维多利亚 25-layer reward / 洛洛's 定制品) and 突变细胞 (strategy 昆图斯)
// are never sold although the official shop table lists them (tools/build-data.mjs SHOP_EXCLUDED_ITEMS)
const EFFECT_ONLY = ['chess_item_2_03_e_a', 'chess_item_3_09_e_a', 'chess_item_3_10_e_a', 'chess_item_4_09_e_a', 'chess_item_5_08_e_a'];

test('effect-only items are never shop items: not in shopItemsByTier, never in the item slot, the pools or the 机变 supply', () => {
  for (const id of EFFECT_ONLY) {
    assert.equal(DATA.items[id].shopExcluded, true, `${id} (${DATA.items[id].name}) marked`);
    assert.equal(DATA.items[id].hideInShop, false, `${id}: the official table does not hide it`);
    assert.ok(DATA.items[id.replace(/_a$/, '_b')].shopExcluded, `${id}: the golden too`);
  }
  assert.equal(DATA.items.chess_item_1_01_e_a.shopExcluded, false, 'the plain 维式重锤 is sold');
  const gd = gdOf();
  const listed = new Set(Object.values(gd.shopItemsByTier).flat());
  assert.equal(listed.size, 51, '56 normal equipment − 5 effect-only');
  for (const id of EFFECT_ONLY) assert.ok(!listed.has(id), `${id} not a shop item`);
  assert.ok(listed.has('chess_item_1_01_e_a'));
  // the shop item slot at every level
  const pool = new SharedPool(gd);
  const rng = createRng(4);
  for (let level = 1; level <= 6; level++) for (let i = 0; i < 400; i++) assert.ok(!EFFECT_ONLY.includes(pool.rollItem(rng, level)));
  // shop-eligible pools other than 凯瑟琳, and the plain "random item" roll, never draw an effect-only item.
  // 凯瑟琳's pool is shop-eligible equipment plus 突变细胞 (maintainer 2026-10-14, #631); the four hammers stay out.
  const CELL = 'chess_item_5_08_e_a';
  const HAMMERS = EFFECT_ONLY.filter((id) => id !== CELL);
  const m = makeMatch({ mode: 'coop', seed: 3, fake: true }).m;
  for (const pid of ['pool_equip_normal', 'pool_equip_shop_1', 'pool_equip_narant']) {
    for (let i = 0; i < 300; i++) assert.ok(!EFFECT_ONLY.includes(m.rollItemId({ pool: pid, shopLevel: 6 })), pid);
  }
  for (let i = 0; i < 300; i++) {
    const id = m.rollItemId({ pool: 'pool_equip_kathe', shopLevel: 1 });
    assert.ok(id && !HAMMERS.includes(id), id);
  }
  for (let i = 0; i < 300; i++) assert.ok(!EFFECT_ONLY.includes(m.rollItemId({ maxTier: 6 })));
  const kathe = DATA.choices.pools.pool_equip_kathe;
  assert.equal(kathe.rule, 'shopEligible');
  assert.equal(kathe.maxTier, undefined);
  assert.deepEqual(kathe.also, [CELL]);
  const orig = m.itemPool.canGain.bind(m.itemPool);
  m.itemPool.canGain = (id) => m.gd.baseIdOf(id) === CELL;
  try {
    assert.equal(m.rollItemId({ pool: 'pool_equip_kathe', shopLevel: 1 }), CELL, '定向投放 can draw 突变细胞 at shop level 1');
    assert.equal(m.rollItemId({ pool: 'pool_equip_narant', shopLevel: 6 }), null);
    assert.equal(m.rollItemId({ maxTier: 6 }), null);
    assert.equal(m.pool.rollItem(createRng(1), 6, m.itemPool), null, 'the shop item slot still cannot roll it');
  } finally {
    m.itemPool.canGain = orig;
  }
  m.dispose();
});

test('维多利亚 25-layer reward: the 4 special 维式重锤 (and nothing else)', () => {
  const special = ['chess_item_2_03_e_a', 'chess_item_3_09_e_a', 'chess_item_3_10_e_a', 'chess_item_4_09_e_a'];
  const m = makeMatch({ mode: 'coop', seed: 3, fake: true }).m;
  for (const pid of ['pool_equip_vict']) {
    assert.deepEqual([...DATA.choices.pools[pid].items].sort(), special, pid);
    const seen = new Set();
    for (let i = 0; i < 200; i++) seen.add(m.rollPool(pid).id);
    assert.deepEqual([...seen].sort(), special, `${pid}: every special hammer can come, nothing else`);
  }
  m.dispose();
});

test('洛洛 and 焰尾 use the measured eight-item and 10/10/3 subsets; exhausted shop items are excluded', () => {
  const m = makeMatch({ mode: 'coop', seed: 3, fake: true }).m;
  const rock = DATA.choices.pools.pool_equip_rockr.weighted;
  assert.deepEqual(rock.map(([id, n]) => [m.gd.item(id).name, n]), [
    ['维式重锤', 10], ['战栗维式重锤', 2], ['坚固维式重锤', 2], ['加速维式重锤', 2], ['灼燃维式重锤', 2],
    ['有限加速器', 1], ['护盾无人机', 4], ['激光发射器', 4],
  ]);
  assert.deepEqual(DATA.choices.pools.pool_char_pinus.weighted.map(([id, n]) => [m.gd.chess(id).name, n]), [['野鬃', 10], ['灰毫', 10], ['远牙', 3]]);
  const seen = new Set();
  for (let i = 0; i < 300; i++) seen.add(m.rollPool('pool_equip_rockr').id);
  assert.deepEqual([...seen].sort(), rock.map(x => x[0]).sort());
  const normal = rock[0][0], ps = m.order[0];
  for (let i = 0; i < m.itemPool.cap(normal); i++) assert.ok(ps.acquireItem(normal));
  assert.equal(m.itemPool.left(normal), 0);
  for (let i = 0; i < 100; i++) assert.notEqual(m.rollPool('pool_equip_rockr').id, normal);
  m.dispose();
});

test('per-match disabled bonds: 3 core + 4 add-on (NORMAL+), FUNNY static + 0 + 1; weight-0 never drawn; subset ban rule', () => {
  for (const [modeId, core, addon] of [['mode_multi_hard', 3, 4], ['mode_single_abyss', 3, 4], ['mode_multi_funny', 0, 1], ['mode_single_normal', 3, 4]]) {
    const gd = new GameData(DATA, modeId);
    for (let seed = 1; seed <= 20; seed++) {
      const { drawn, staticOff, banned } = drawDisabledBonds(gd, createRng(seed));
      const nCore = drawn.filter((b) => DATA.bonds[b].isCore).length;
      assert.equal(nCore, core, `${modeId} core`);
      assert.equal(drawn.length - nCore, addon, `${modeId} addon`);
      for (const b of drawn) {
        assert.ok(DATA.bonds[b].weight > 0, `${b} has weight 0`);
        assert.ok(!staticOff.includes(b));
      }
      const off = new Set([...drawn, ...staticOff]);
      for (const id of gd.visibleChess) {
        const c = DATA.chess[id];
        const bonds = c.bonds;
        const ruleCanBan = bonds.length > 0 && bonds.every((b) => {
          const bond = DATA.bonds[b];
          return !!bond && (Number(bond.weight) > 0 || gd.modeInactiveBonds.has(b));
        });
        // (fork, §37.115) an unbannable-by-rule forge record uses the shipped same-tier proxy below
        if (c.custom === true && !ruleCanBan) continue;
        assert.equal(banned.includes(id), bonds.length > 0 && bonds.every((b) => off.has(b)), id);
      }
    }
  }
  // FUNNY: the static list alone removes many operators
  const f = drawDisabledBonds(new GameData(DATA, 'mode_multi_funny'), createRng(1));
  assert.equal(f.staticOff.length, 10);
  assert.ok(f.banned.length >= 20);
});

// (fork, §37.115) A forge pair built by tools/operator-forge.mjs: same visible PRESET shape, custom:true.
const forgePairData = (baseId, tier, bonds) => {
  const peer = chessOfTier(tier).find((c) => !DATA.config.economy.poolCopiesOverrides?.[c]);
  const goldenId = baseId.replace(/_a$/, '_b');
  const mk = (id, isGolden) => ({ ...DATA.chess[peer], chessId: id, baseId, goldenId, tier,
    visible: true, isGolden, isDiy: false, isHidden: false, price: null, custom: true,
    chessType: 'PRESET', bonds });
  return { ...DATA, chess: { ...DATA.chess, [baseId]: mk(baseId, false), [goldenId]: mk(goldenId, true) } };
};

test('a forge chess with ban-capable bonds keeps the official "all bonds disabled" rule', () => {
  const id = 'chess_char_1_96_a';
  const gd = new GameData(forgePairData(id, 1, ['yanShip']), 'mode_multi_normal');
  for (let seed = 1; seed <= 40; seed++) {
    const { drawn, staticOff, banned } = drawDisabledBonds(gd, createRng(seed));
    assert.equal(banned.includes(id), new Set([...drawn, ...staticOff]).has('yanShip'), `seed ${seed}`);
  }
});

test('a forge chess with no ban-capable bond has the shipped same-tier ban rate, without moving the setup rng', () => {
  const gdBase = new GameData(DATA, 'mode_multi_normal');
  for (const [suffix, bonds] of [['97', []], ['95', ['emptyShip']], ['94', ['yanShip', 'emptyShip']]]) {
    const id = `chess_char_1_${suffix}_a`;
    const gd = new GameData(forgePairData(id, 1, bonds), 'mode_multi_normal');
    const shipped = gd.visibleChess.filter((x) => gd.chess(x).custom !== true && gd.tierOf(x) === 1);
    let bans = 0;
    let expectedSum = 0;
    const n = 600;
    for (let seed = 1; seed <= n; seed++) {
      const rng = createRng(seed);
      const { drawn, staticOff, banned } = drawDisabledBonds(gd, rng);
      const baseline = createRng(seed);
      const plain = drawDisabledBonds(gdBase, baseline);
      assert.deepEqual(drawn, plain.drawn, `seed ${seed}: the bond draw is unchanged`);
      assert.deepEqual(staticOff, plain.staticOff);
      assert.equal(rng.state(), baseline.state(), `seed ${seed}: no extra setup rng draws`);
      const off = new Set([...drawn, ...staticOff]);
      expectedSum += shipped.filter((x) => {
        const b = gd.chess(x).bonds;
        return b.length > 0 && b.every((v) => off.has(v));
      }).length / shipped.length;
      if (banned.includes(id)) bans++;
    }
    assert.ok(Math.abs(bans / n - expectedSum / n) < 0.04, `${JSON.stringify(bonds)}: ${bans / n} vs ${expectedSum / n}`);
  }
});

test('the match pool excludes banned chess; m.public lists disabled bonds and banned chess', () => {
  const h = makeMatch({ mode: 'coop', difficulty: 'HARD', humans: 1, bots: 1, seed: 3 }).start();
  const pub = h.lastBc('m.public');
  assert.equal(pub.drawnDisabledBonds.length, 7);
  assert.ok(pub.bannedChess.length > 0);
  for (const id of pub.bannedChess) assert.ok(!h.m.pool.has(id), `${id} should not be in the pool`);
  assert.equal(h.m.pool.entries.size + pub.bannedChess.length, h.m.gd.visibleChess.length);
  checkInvariants(h.m);
  h.m.dispose();
});

test('selling and elimination return copies; elites return 3', () => {
  const h = makeMatch({ mode: 'coop', humans: 1, bots: 1, seed: 5 }).start();
  h.toPrep(1);
  const m = h.m;
  const ps = h.ps('p_0');
  const id = chessOfTier(2).find((c) => m.pool.has(c));
  const cap = m.pool.cap(id);
  const a = give(m, ps, id);
  assert.equal(m.pool.left(id), cap - 1);
  assert.deepEqual(m.handle('p_0', { t: 'g.sell', uid: a.uid }), { ok: true });
  assert.equal(m.pool.left(id), cap);
  const golden = DATA.chess[id].goldenId;
  const e = give(m, ps, golden);
  assert.equal(e.poolCopies, 3);
  assert.equal(m.pool.left(id), cap - 3);
  checkInvariants(m);
  m.handle('p_0', { t: 'g.sell', uid: e.uid });
  assert.equal(m.pool.left(id), cap);
  // elimination returns everything
  const ids = chessOfTier(1).filter((c) => m.pool.has(c)).slice(0, 4);
  for (const c of ids) give(m, ps, c);
  const before = ids.map((c) => m.pool.left(c));
  ps.eliminate(1);
  ids.forEach((c, i) => assert.equal(m.pool.left(c), before[i] + 1));
  checkInvariants(m);
  m.dispose();
});
