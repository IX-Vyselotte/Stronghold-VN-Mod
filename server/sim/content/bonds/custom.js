// server/sim/content/bonds/custom.js — battle and prep sides of bonds made with the browser Bond Forge.
//
// These are not official rules: a custom record carries `customForge: true`, a single buff keyed
// `bondforge:effect`, and (for actions that are not plain stat percentages) a `customForgeEffects`
// field. The numbers come from the author's form (never guessed here). This installer only reads
// them and applies the same engine keys and hooks the shipped bonds use.
// [FORGE] Author-side feature, not a claim about official behaviour.

import * as S from '../support/index.js';
import { dirVec } from '../../dir.js';
import { msg, dn } from '../../../../shared/i18n.js';
// [src: shared/plugins/limits.js PLUGIN_GAIN_COUNT_MAX] one dispatch never grants more than this many pieces.
import { PLUGIN_GAIN_COUNT_MAX } from '../../../../shared/plugins/limits.js';

const KEY = 'bondforge:effect';
// [FORGE] All four authored sale probabilities are chances; together they decide which payout rolls on `onSold`.
const SALE_CHANCE_KINDS = new Set([
  'sellCoinChance', 'sellItemChance', 'sellChessChance', 'sellFixedTierChance',
]);
/**
 * [src: server/sim/content/bonds/addon/meta.js:32] The same catch-up hooks shipped coin milestones use.
 * `onLayers` is handled separately so a layer gain settles only the bond that changed.
 */
const META_HOOKS = Object.freeze([
  'onActiveBonds', 'onRoundStart', 'onPrepStart', 'onPrepEnd', 'onBuy', 'onGain', 'onSold', 'onMerge',
]);

const val = (bb, base, per, layers) => S.num(bb[base], 0) + S.num(bb[per], 0) * layers;

/**
 * `{base_atk, atk_per_stack, …}` + live layers → engine mods.
 * [src: data/bonds.json preciShip power_def_penetrate / power_magic_resist_penetrate] → defIgnorePct / resIgnorePct
 * (server/sim/content/bonds/addon/battle.js:136-144); emptyShip damage_resistance → physTakenMul / artsTakenMul
 * (addon/battle.js:200-205); victoriaShip damage_scale → dmgDealtMul (core.js:278-296).
 * resFlat / resMul are engine keys (server/sim/buffs.js:21-33, server/sim/units.js:157), not a shipped bond.
 */
export function forgeMods(bb = {}, layers = 0, effects = [], bonus = {}) {
  const L = Math.max(0, Math.floor(S.num(layers, 0)));
  const atk = val(bb, 'base_atk', 'atk_per_stack', L) + S.num(bonus.atk, 0);
  const def = val(bb, 'base_def', 'def_per_stack', L) + S.num(bonus.def, 0);
  const hp = val(bb, 'base_max_hp', 'max_hp_per_stack', L) + S.num(bonus.hp, 0);
  const aspd = val(bb, 'base_attack_speed', 'attack_speed_per_stack', L) + S.num(bonus.aspd, 0);
  const extra = {};
  if (aspd) extra.aspd = aspd;
  const resFlat = val(bb, 'base_res', 'res_per_stack', L) + S.num(bonus.resFlat, 0);
  if (resFlat) extra.resFlat = (extra.resFlat || 0) + resFlat;
  const resPct = val(bb, 'base_res_pct', 'res_pct_per_stack', L) + S.num(bonus.resPct, 0);
  if (resPct) extra.resMul = (extra.resMul || 1) * (1 + resPct);
  const defIgnore = val(bb, 'base_def_ignore', 'def_ignore_per_stack', L) + S.num(bonus.defIgnore, 0);
  if (defIgnore) extra.defIgnorePct = (extra.defIgnorePct || 0) + defIgnore;
  const resIgnore = val(bb, 'base_res_ignore', 'res_ignore_per_stack', L) + S.num(bonus.resIgnore, 0);
  if (resIgnore) extra.resIgnorePct = (extra.resIgnorePct || 0) + resIgnore;
  // The multipliers live in customForgeEffects, not in bb: their "%" is a reduction/bonus, not a ratio.
  for (const e of Array.isArray(effects) ? effects : []) {
    if (!e || e.kind !== 'stat') continue;
    const v = S.num(e.base, 0) + S.num(e.perLayer, 0) * L;
    if (e.stat === 'damageTaken') {
      const m = Math.max(0, 1 - S.num(e.reduction, 0) - v);
      extra.physTakenMul = (extra.physTakenMul ?? 1) * m;
      extra.artsTakenMul = (extra.artsTakenMul ?? 1) * m;
    } else if (e.stat === 'damageDealt') {
      extra.dmgDealtMul = (extra.dmgDealtMul ?? 1) * (1 + S.num(e.bonus, 0) + v);
    }
  }
  return S.directMods({ atk, def, hp }, Object.keys(extra).length ? extra : null);
}

/**
 * [src: data/bonds.json suntShip sp_ratio] skill cost ×0.7 (addon/battle.js:215-231).
 * The `mem` guard is the same one suntSpCost uses: a passive re-applied on every layer change must not
 * multiply the cost again.
 */
function applySpCost(u, id, effects) {
  if (!u?.skill || !Array.isArray(effects)) return;
  const memo = `bondforge:sp:${id}`;
  if (u.mem[memo]) return;
  let mul = 1;
  for (const e of effects) if (e?.kind === 'spCost') mul *= Math.max(0, 1 - S.num(e.reduction, 0));
  if (mul === 1) return;
  u.mem[memo] = true;
  u.skill.spCostMul = S.num(u.skill.spCostMul, 1) * mul;
}

/** [src: data/bonds.json swiftShip] skill-end SP gift: one deterministic roll per member (addon/battle.js:541-556). */
function skillEndSp(battle, pid, effects, union) {
  for (const e of effects) {
    if (e?.kind !== 'spEnd') continue;
    const amount = S.num(e.amount, 0);
    if (amount <= 0) continue;
    for (const u of S.playerOps(battle, pid, { fieldOnly: true })) {
      if (!u || !u.alive || !u.skill || !effectAffects(union, u, e)) continue;
      if (battle.rng() >= Math.max(0, Math.min(1, S.num(e.chance, 1)))) continue;
      const got = u.skill.gainSp(amount, 'bond');
      if (got > 0) S.fxOn(battle, 'sp', u, `bondforge:${union.id}`, 'proc', { n: got });
    }
  }
}

/** [src: data/bonds.json soloShip] initial SP on deployment (addon/battle.js:558-571). */
function deploySp(union, u, effects) {
  if (!u?.skill) return;
  for (const e of effects) if (e?.kind === 'spDeploy' && effectAffects(union, u, e) && S.num(e.amount, 0) > 0) u.skill.gainSp(S.num(e.amount), 'init');
}

/**
 * [FORGE] Lifesteal = heal the damage dealer for a share of the damage it actually dealt.
 * The official numbers live in equipment / operator-Kit keys (attack@steal_hp, attack@steal_hp_max),
 * not a bond key, so both percentages here are the author's own (tools/bond-forge.mjs validates 0..1).
 * There is no cap: healing more than the damage dealt is a valid author choice, and the card's
 * `{i:0%}` display is uncapped too (richText.js caps only `prob` keys).
 * [src: server/sim/professions.js:147-153] `damageApplied` + `battle.heal` is the damage -> heal hook;
 * `c.amount` is post-mitigation damage, so a resisted hit heals less.
 */
function lifestealHeal(battle, union, unit, amount) {
  if (!unit?.alive || !(amount > 0)) return 0;
  const L = S.bondLayers(battle, union.pid, union.id);
  let ratio = 0;
  for (const e of union.effects) {
    if (e?.kind !== 'lifesteal' || !effectAffects(union, unit, e)) continue;
    ratio += S.num(e.ratio, 0) + S.num(e.perLayer, 0) * L;
  }
  return Math.max(0, ratio) * amount;
}

/** A tier can target the Alliance's own operators or every one of its owner's deployed operators. */
function effectAffects(union, unit, effect) {
  if (!unit || unit.kind !== 'op' || unit.ownerId !== union.pid) return false;
  return effect?.scope === 'field' ? S.onField(unit) : union.members.has(unit);
}

/**
 * [FORGE] "Mỗi lớp có X% xác suất tăng N% ATK" rolls once per layer and keeps the hit. The tally lives on the
 * battle-local union: a layerGain-driven refresh reads it instead of re-rolling layers already decided.
 */
function rollStatChance(union, layers, rng) {
  // Rolls per gained layer. Chance can scale by total layers at roll time via perLayerChance.
  if (!(layers > 0) || typeof rng !== 'function') return;
  for (const e of union.effects) {
    if (e?.kind !== 'statChance') continue;
    const baseChance = S.num(e.chance, 0);
    const per = S.num(e.perLayerChance, 0);
    const amount = S.num(e.amount, 0);
    if (!(amount > 0) || typeof e.stat !== 'string') continue;
    if (!(baseChance > 0) && !(per > 0)) continue;
    const key = e.forgeKey || `${e.stat}:${e.source || ''}`;
    const tally = union.statHits[key] || (union.statHits[key] = { hits: 0, amount: 0, stat: e.stat, scope: e.scope, rolledLayers: 0 });
    tally.amount = amount;
    const start = Math.max(0, Math.floor(S.num(tally.rolledLayers, 0)));
    for (let i = 0; i < layers; i++) {
      const L = start + i + 1;
      const chance = Math.max(0, Math.min(1, baseChance + per * L));
      if (chance > 0 && rng() < chance) tally.hits++;
    }
    tally.rolledLayers = start + layers;
  }
}

/** Accumulated stat-chance bonuses, keyed the way forgeMods reads them. */
function statChanceBonus(union, unit) {
  const out = {};
  for (const t of Object.values(union.statHits || {})) {
    if (t?.hits > 0 && t?.stat && effectAffects(union, unit, { scope: t.scope })) out[t.stat] = (out[t.stat] || 0) + t.hits * t.amount;
  }
  return out;
}

// [ASSUMED] user OK 2026-11-28: Forge-only counter-driven bonds. HP actually lost / kills made by an operator in
// the alliance add stacked stats to that operator, or Alliance layers through the same gainLayers path the core
// alliances use. A temporary stat is removed after the holder neither deals nor takes damage for the authored delay.
const COUNTER_MOD = Object.freeze({ atk: 'atkPct', hp: 'hpPct', def: 'defPct', res: 'resFlat', aspd: 'aspd' }); // i18n-ignore

// [ASSUMED] user OK 2026-11-28: stat scaling by Alliance layers added after a round or during a battle has no
// shipped bond record. Prep-side round/total gains arrive in `contentInfo` (support/meta.js); battle gains are read
// from the live layer state minus the snapshot taken at battle setup. Every step and value is authored.
function layerStatSteps(battle, pid, effect, union) {
  const bonds = Array.isArray(effect.bondIds) ? effect.bondIds : [];
  const div = Math.max(1, Math.floor(S.num(effect.step, 1)));
  let sum = 0;
  if (effect.mode === 'current') {
    // The shipped attrByBond reader counts live layers of active alliances, not layers gained this match.
    for (const id of bonds) {
      if (S.bondActive(battle, pid, id)) sum += S.bondLayers(battle, pid, id);
    }
  } else if (effect.mode === 'battle') {
    for (const id of bonds) sum += Math.max(0, S.bondLayers(battle, pid, id) - S.num(union.layerStarts?.get(id), 0));
  } else {
    const ci = S.contentInfo(battle, pid);
    const map = effect.mode === 'round' ? ci.roundLayerGains : ci.totalLayerGains;
    for (const id of bonds) sum += Math.max(0, S.num(map?.[id], 0));
  }
  return Math.floor(sum / div);
}

/** Authored ratio keys for `forgeMods()` (which turns them into engine buff mods once, for the whole union). */
function layerStatBonus(battle, pid, effects, union, unit) {
  const out = {};
  for (const e of Array.isArray(effects) ? effects : []) {
    if (e?.kind !== 'layerStat' || !effectAffects(union, unit, e)) continue;
    const k = layerStatSteps(battle, pid, e, union);
    if (!(k > 0)) continue;
    const amount = S.num(e.amount, 0) * k;
    for (const stat of Array.isArray(e.stats) ? e.stats : []) {
      if (!(stat in COUNTER_MOD)) continue;
      out[stat] = S.num(out[stat], 0) + amount;
    }
  }
  return out;
}

/** One authored counter line per forgeKey, with an independent tally for each alliance member. */
function counterStates(effects) {
  const out = new Map();
  for (const [i, e] of (Array.isArray(effects) ? effects : []).entries()) {
    if (e?.kind !== 'counter') continue;
    out.set(e.forgeKey || `counter:${i}`, { key: e.forgeKey || `counter:${i}`, effect: e, byUnit: new Map() });
  }
  return out;
}

function counterBuffKey(union, key) {
  return `bondforge:${union.id}:counter:${key}`;
}

function counterMods(effect, stacks, extra = {}) {
  const mods = { ...extra };
  const amount = S.num(effect.amount, 0) * stacks;
  for (const stat of Array.isArray(effect.stats) ? effect.stats : []) {
    const mod = COUNTER_MOD[stat];
    if (mod) mods[mod] = S.num(mods[mod], 0) + amount;
  }
  return mods;
}

function counterIdle(counter) {
  return S.num(counter.effect.idleExpire, 0);
}

function counterBuffApply(battle, union, counter, unit, state) {
  const key = counterBuffKey(union, counter.key);
  state.lastCombatAt = S.num(battle.time, 0);
  if (!(state.stacks > 0)) { battle.removeBuff(unit, key); return; }
  const mods = counterMods(counter.effect, state.stacks);
  if (counterIdle(counter) > 0) battle.addBuff(unit, { key, refresh: 'replace', mods });
  else S.passiveBuff(battle, unit, key, mods);
}

function counterStateOf(counter, unit, now) {
  let state = counter.byUnit.get(unit);
  if (!state) {
    state = { counter: 0, stacks: 0, lastCombatAt: now };
    counter.byUnit.set(unit, state);
  }
  return state;
}

function advanceCounter(battle, union, counter, unit, amount) {
  if (!(amount > 0) || !S.onField(unit) || !effectAffects(union, unit, counter.effect)) return;
  const step = Math.max(1, Math.floor(S.num(counter.effect.count, 1)));
  const state = counterStateOf(counter, unit, S.num(battle.time, 0));
  state.counter += amount;
  while (state.counter >= step) {
    state.counter -= step;
    if (counter.effect.target === 'layer') {
      const added = S.gainLayers(battle, {
        playerId: union.pid, bonds: counter.effect.bondIds || [], n: S.num(counter.effect.layerCount, 0),
        requireActive: true, source: unit, reason: 'bond',
      });
      if (added > 0) S.fxOn(battle, 'bond', unit, `bondforge:${union.id}`, counter.key, { n: added });
    } else {
      state.stacks += 1;
      counterBuffApply(battle, union, counter, unit, state);
    }
  }
}

/** Dealing or taking non-element damage refreshes every temporary counter buff this operator holds. */
function touchCounter(battle, union, unit) {
  if (!unit) return;
  const now = S.num(battle.time, 0);
  for (const counter of union.counters.values()) {
    if (counter.effect.target !== 'stat' || !(counterIdle(counter) > 0)) continue;
    const state = counter.byUnit.get(unit);
    if (state) state.lastCombatAt = now;
  }
}

function expireCounter(battle, union, counter, unit, state) {
  const idle = counterIdle(counter);
  if (!(state.stacks > 0) || !(idle > 0)) return;
  if (S.num(battle.time, 0) - state.lastCombatAt + 1e-9 < idle) return;
  state.stacks = 0;
  state.counter = 0;
  battle.removeBuff(unit, counterBuffKey(union, counter.key));
}

/**
 * [FORGE] [ASSUMED] user OK 2026-11-28: periodic directional firestorm. No shipped bond record; every number,
 * damage type and direction come from the authored sentence. Damage is X ATK of deployed alliance members,
 * re-summoned every interval for duration seconds. Movement/collision follows Talulah S3's heatwave shape.
 */
function firestormDir(battle, union, e) {
  if (['RIGHT', 'LEFT', 'UP', 'DOWN'].includes(e.direction)) return e.direction;
  for (const u of S.playerOps(battle, union.pid, { fieldOnly: true })) {
    if (effectAffects(union, u, e) && u.dir) return u.dir;
  }
  return 'RIGHT';
}

function firestormAllianceAtk(battle, union, effect) {
  let sum = 0;
  for (const u of S.playerOps(battle, union.pid, { fieldOnly: true })) {
    if (!u?.alive || !effectAffects(union, u, effect)) continue;
    sum += Math.max(0, S.num(u.s?.atk, 0));
  }
  return sum;
}

function firestormVolley(battle, union, st) {
  const e = st.effect;
  // "Hướng triển khai": capture deployment/facing direction once when the storm starts, like Talulah S3 cast dir.
  st.dir ??= firestormDir(battle, union, e);
  const dir = st.dir;
  const [fr, fc] = dirVec(dir);
  const R = battle.rect;
  if (!R) return;
  const across = fr === 0;
  const lo = across ? R.r0 : R.c0;
  const hi = across ? R.r1 : R.c1;
  const centre = across ? Math.floor((R.r0 + R.r1) / 2) : Math.floor((R.c0 + R.c1) / 2);
  const sign = across ? fc : fr;
  const at = across ? Math.floor((R.c0 + R.c1) / 2) : Math.floor((R.r0 + R.r1) / 2);
  const back = sign > 0 ? (across ? R.c0 : R.r0) : (across ? R.c1 : R.r1);
  const edge = sign > 0 ? (across ? R.c1 : R.r1) : (across ? R.c0 : R.r0);
  const from = sign > 0 ? Math.max(back, at - 11) : Math.min(back, at + 11);
  const to = edge + sign * 5;
  const amountBase = firestormAllianceAtk(battle, union, e) * Math.max(0, S.num(e.atkScale, 0));
  if (!(amountBase > 0)) return;
  const wave = { hit: new Set() };
  st.shots ??= [];
  const lanes = [];
  for (let lane = lo; lane <= hi; lane++) {
    const shot = {
      x: across ? from : lane, y: across ? lane : from, dx: across ? sign : 0, dy: across ? 0 : sign,
      left: Math.abs(to - from), age: 0, wait: 0, wave, amount: amountBase,
    };
    st.shots.push(shot);
    lanes.push([shot.x, shot.y, 0, st.shots.length]);
  }
  battle.fx('heatwave', {
    x: across ? from : centre, y: across ? centre : from, dir, n: lanes.length, id: `bondforge:${union.id}`,
    skill: 'bondforge:firestorm', lanes, dx: across ? sign : 0, dy: across ? 0 : sign,
    len: Math.abs(to - from), speed: 2.3,
  });
}

function firestormTick(battle, union, dt) {
  const storms = union.firestorms;
  if (!storms?.length) return;
  for (const st of storms) {
    st.elapsed += dt;
    st.next -= dt;
    let guard = 0;
    while (st.next <= 1e-9 && st.elapsed <= st.effect.duration + 1e-9 && guard++ < 8) {
      firestormVolley(battle, union, st);
      st.next += Math.max(0.1, S.num(st.effect.interval, 1));
    }
  }
  for (const st of storms) {
    const shots = st.shots;
    if (!shots?.length) continue;
    const speed = 2.3;
    const reach = 0.5;
    const r = 1.5;
    for (const s of shots) {
      if (s.done) continue;
      const step = Math.min(speed * dt, s.left);
      s.x += s.dx * step;
      s.y += s.dy * step;
      s.left -= step;
      s.age += dt;
      let hit = null;
      let best = Infinity;
      for (const en of battle.foesInColliderRadius(s.x, s.y, reach)) {
        if (!en?.alive || en.hidden || en.s?.flags?.untargetable) continue;
        const d = S.bodyDist(en, s.x, s.y);
        if (d < best - 1e-9 || (Math.abs(d - best) <= 1e-9 && en.spawnSeq < hit.spawnSeq)) { best = d; hit = en; }
      }
      if (hit) {
        s.done = true;
        const foes = [hit, ...battle.foesInRadius(hit.x, hit.y, r).filter((en) => en !== hit && en?.alive && !en.hidden && !en.s?.flags?.untargetable)];
        battle.fx('blast', { x: hit.x, y: hit.y, r, id: `bondforge:${union.id}`, element: st.effect.element || 'burn', skill: 'bondforge:firestorm', target: hit.id });
        for (const en of foes) {
          if (!en.alive) continue;
          // [ASSUMED] user OK 2026-11-28: same-wave repeat hit deals 15%, matching Talulah S3's authored rule.
          const amt = s.amount * (s.wave.hit.has(en) ? 0.15 : 1);
          if (st.effect.damageType === 'elemental') {
            // [FORGE] [ASSUMED] user OK 2026-11-28: "elemental burn" is HP element damage, like Talulah S3 burst.
            battle.dealDamage({ source: null, credit: null, target: en, amount: amt, type: 'elemental', element: st.effect.element || 'burn', isSkill: true, applyWay: 'RANGED', calculation: 'precomputed', tags: ['bondforge', 'firestorm'] });
          } else {
            battle.dealDamage({ source: null, credit: null, target: en, amount: amt, type: st.effect.damageType, isSkill: true, applyWay: 'RANGED', calculation: 'precomputed', tags: ['bondforge', 'firestorm'] });
          }
          s.wave.hit.add(en);
        }
      } else if (s.left <= 1e-9 || s.age >= 25 - 1e-9) s.done = true;
    }
    st.shots = shots.filter((s) => !s.done);
  }
  union.firestorms = storms.filter((st) => st.elapsed <= st.effect.duration + 1e-9 || st.shots?.length);
}

/**
 * [FORGE] Crit / "đòn tất sát" multiplies attack damage on the `hit` hook, the same stage kroos2 uses
 * (server/sim/content/kits/ops/chess_char_4_06-kroos2.js:32-45). Skills keep the operator as `source`.
 */
function applyCrit(battle, union, c) {
  if (!c?.dmg || !c.dmg.isAttack || c.target?.side !== 'enemy') return;
  if (!c.source || !union.effects.some((e) => e?.kind === 'crit' && effectAffects(union, c.source, e))) return;
  const L = S.bondLayers(battle, union.pid, union.id);
  let mul = 1;
  for (const e of union.effects) {
    if (e?.kind !== 'crit' || !effectAffects(union, c.source, e)) continue;
    const chance = Math.max(0, Math.min(1, S.num(e.chance, 0) + S.num(e.perLayerChance, 0) * L));
    if (!(chance > 0) || typeof battle.rng !== 'function' || battle.rng() >= chance) continue;
    mul *= Math.max(0, S.num(e.mul, 1));
  }
  if (mul !== 1) c.dmg.mul = S.num(c.dmg.mul, 1) * mul;
}

/**
 * [FORGE] Summon a token the author picked from data/tokens.json. The token id, count and stat share
 * all come from the form. Placement is the one deliberate simplification: shipped yanShip picks a free
 * air tile nearest the half's centre (server/sim/content/tokens.js:1395-1415); here we pick the nearest
 * free tile around the member so the author need not supply a map-specific spawn position.
 */
function summonTokens(battle, pid, summon, members) {
  const rec = S.gameData()?.tokens?.[summon.tokenId];
  if (!rec) return;
  const base = rec.stats || {};
  const n = Math.max(1, Math.min(Math.floor(S.num(summon.count, 1)), Math.max(1, Math.floor(S.num(base.deployLimit, 1)))));
  const share = S.num(summon.share, 0);
  const stats = share > 0 ? {
    atk: S.num(base.atk, 0) + S.num(members[0]?.s?.atk, 0) * share,
    maxHp: S.num(base.maxHp, 0) + S.num(members[0]?.s?.maxHp, 0) * share,
  } : null;
  for (const u of members) {
    if (!u?.alive) continue;
    const taken = new Set();
    for (let i = 0; i < n; i++) {
      const tile = freeTileNear(battle, u, taken);
      if (!tile) break;
      taken.add(tile[0] * 100 + tile[1]);
      battle.spawnToken(u, summon.tokenId, tile[0], tile[1], {
        anySource: true, ...(stats ? { stats } : {}), dir: u.dir,
      });
    }
  }
}

function freeTileNear(battle, u, taken) {
  const R = battle.rect;
  if (!R || !u) return null;
  let best = null, dist = Infinity;
  for (let r = R.r0; r <= R.r1; r++) {
    for (let c = R.c0; c <= R.c1; c++) {
      if (taken.has(r * 100 + c) || !battle.grid.inRect(r, c) || battle.unitAt(r, c)) continue;
      const t = battle.grid.tile(r, c);
      const dr = r - u.tileR, dc = c - u.tileC;
      const d = dr * dr + dc * dc;
      const cls = t?.build === 'NONE' ? 0 : 1;
      // [FORGE] deterministic order: free tiles, then nearest to the summoner, then by position.
      const score = cls * 10000 + d;
      if (score < dist) { dist = score; best = [r, c]; }
    }
  }
  return best;
}

/** Ids with a Bond Forge effect in the current data. Read at battle setup, so a reload needs no restart. */
function forgeIds() {
  const bonds = S.gameData()?.bonds || {};
  return Object.keys(bonds).filter((id) => bonds[id] && bonds[id].customForge === true && S.buffParams(bonds[id], KEY));
}

/**
 * [FORGE] Payload reaching a given tier. A tiered record stores one UNSUFFIXED payload per authored level. The
 * default `cumulative` mode activates levels 1..k, so stats add and actions accumulate; `highest` uses only the
 * highest reached level's own payload. Legacy records keep their flat payload. A global index is stamped on every
 * action so counters/hit tallies stay stable when a higher tier joins.
 */
function activePayload(forge, tier) {
  const summons = [];
  if (!Array.isArray(forge?.tierEffects)) {
    return {
      bb: null,
      effects: (forge?.effects || []).map((e, i) => ({ ...e, forgeKey: `flat:${i}` })),
      meta: (forge?.meta || []).map((e, i) => ({ ...e, metaIndex: i })),
      summons: forge?.summon ? [forge.summon] : summons,
    };
  }
  // [FORGE] Only the author's explicit opt-in changes the rule; an old record without this field stays cumulative.
  const mode = forge.tierEffectMode === 'highest' ? 'highest' : 'cumulative';
  const reached = forge.tierEffects.filter((t) => t && Math.max(1, Math.floor(S.num(t.minTier, 1))) <= tier);
  const levels = mode === 'highest' ? reached.slice(-1) : reached;
  const scopedBb = { members: {}, field: {} };
  const effects = [];
  const meta = [];
  let metaIndex = 0;
  for (const tierEffect of levels) {
    const min = Math.max(1, Math.floor(S.num(tierEffect.minTier, 1)));
    const scope = tierEffect.scope === 'field' || tierEffect.bbScope === 'field' ? 'field' : 'members';
    const bbTarget = scopedBb[scope];
    if (mode === 'highest') Object.assign(bbTarget, tierEffect.bb || {});
    else for (const [k, v] of Object.entries(tierEffect.bb || {})) bbTarget[k] = (bbTarget[k] || 0) + S.num(v, 0);
    for (const [i, e] of (tierEffect.effects || []).entries()) {
      effects.push({ ...e, scope: e.scope || scope, forgeKey: `${min}:${i}` });
    }
    // [FORGE] A higher tier is a different authored milestone: keep its counter key distinct without changing the
    // numeric indexes cumulative records already use.
    for (const [i, e] of (tierEffect.meta || []).entries()) {
      meta.push({ ...e, metaIndex: mode === 'highest' ? `${min}:${i}` : metaIndex++ });
    }
    if (tierEffect.summon) summons.push(tierEffect.summon);
  }
  return { bb: null, scopedBb, effects, meta, summons };
}

/** Preparations read the same tier the view does; legacy flat meta deliberately keeps its tier-independent rule. */
function payloadFor(ctxOrBattle, forge, id, battle = null) {
  if (battle) return activePayload(forge, S.bondTier(battle, ctxOrBattle, id));
  if (!Array.isArray(forge?.tierEffects)) return activePayload(forge, 1);
  return activePayload(forge, Math.max(0, Math.floor(S.num(ctxOrBattle?.bond?.(id)?.tier, 0))));
}

export function install(battle) {
  if (!battle || !Array.isArray(battle.players)) return;
  const ids = forgeIds();
  if (!ids.length) return;
  const st = S.battleStore(battle, 'bonds:forge', () => ({ hooked: false, unions: new Map(), pending: new Set() }));
  for (const p of battle.players) {
    const pid = p.playerId;
    if (pid == null) continue;
    for (const id of ids) {
      if (!S.bondActive(battle, pid, id)) continue;
      const record = S.bondRecord(id);
      const forge = record.customForgeEffects || {};
      const payload = payloadFor(pid, forge, id, battle);
      const bb = payload.bb || S.buffParams(record, KEY);
      const scopedBb = payload.scopedBb || null;
      const effects = payload.effects;
      const summons = payload.summons;
      const members = new Set(S.bondMembers(battle, pid, id).filter((u) => u && u.kind === 'op'));
      const targetsField = effects.some((e) => e?.scope === 'field')
        || Object.keys(scopedBb?.field || {}).length > 0;
      if (!members.size && !summons.length && !targetsField) continue;
      const startLayers = S.bondLayers(battle, pid, id);
      // [ASSUMED] user OK 2026-11-28: `battle` counts only layers gained after setup; `current` reads the live
      // total. Both refresh when one of their alliances gains a layer.
      const layerStats = (Array.isArray(effects) ? effects : []).filter((e) => e?.kind === 'layerStat');
      const liveLayerIds = [...new Set(layerStats
        .filter((e) => e.mode === 'current' || e.mode === 'battle')
        .flatMap((e) => (Array.isArray(e.bondIds) ? e.bondIds : [])))];
      const battleLayerIds = new Set(layerStats
        .filter((e) => e.mode === 'battle')
        .flatMap((e) => (Array.isArray(e.bondIds) ? e.bondIds : [])));
      const layerStarts = new Map([...battleLayerIds].map((bid) => [bid, S.bondLayers(battle, pid, bid)]));
      const union = {
        pid, id, bb, scopedBb, effects, summons, members, refresh: null, layerStarts, liveLayerIds,
        statHits: {}, lastLayers: startLayers, counters: counterStates(effects),
        firestorms: [],
      };
      const refresh = () => {
        for (const u of S.playerOps(battle, pid)) {
          const isMember = members.has(u);
          const onField = S.onField(u);
          if (!isMember && !onField) continue;
          const unitEffects = effects.filter((e) => effectAffects(union, u, e));
          const unitBb = scopedBb
            ? { ...(isMember ? scopedBb.members : {}), ...(onField ? scopedBb.field : {}) }
            : isMember ? bb : {};
          const bonus = {
            ...statChanceBonus(union, u),
            ...layerStatBonus(battle, pid, unitEffects, union, u),
          };
          const mods = forgeMods(unitBb, S.bondLayers(battle, pid, id), unitEffects, bonus);
          if (isMember || onField) S.passiveBuff(battle, u, `bondforge:${id}`, mods);
          applySpCost(u, id, unitEffects);
        }
      };
      const key = `${pid}|${id}`;
      union.refresh = refresh;
      st.unions.set(key, union);
      // [FORGE] Layers already held at battle start are rolled once here, before the first buff is written.
      rollStatChance(union, startLayers, battle.rng);
      refresh();
    }
  }
  if (st.hooked || !st.unions.size) return;
  st.hooked = true;
  const unions = [...st.unions.values()];
  // The gain is recorded after the hook: re-read the live layers next tick, as the core bonds do.
  battle.on('layerGain', (c) => {
    const key = `${c.playerId}|${c.bondId}`;
    const u = st.unions.get(key);
    if (!u || st.pending.has(key)) return;
    st.pending.add(key);
    // The layer is written after the hook: re-read it next tick, as the core bonds do. Only the new
    // layers are rolled; already-decided layers are kept in `statHits` and never re-rolled by refresh.
    battle.after(0, () => {
      st.pending.delete(key);
      const now = S.bondLayers(battle, u.pid, u.id);
      rollStatChance(u, Math.max(0, now - u.lastLayers), battle.rng);
      u.lastLayers = now;
      u.refresh();
    });
  }, { priority: -100 });
  // [ASSUMED] user OK 2026-11-28: live-total and in-battle layer-stat sentences refresh when one of their alliances
  // gains a layer. Like the shipped layer readers, the live layer is read after the gain hook rather than trusting
  // its event delta; round/permanent sentences keep the contentInfo snapshot taken at battle setup.
  const liveLayerUnions = unions.filter((u) => u.liveLayerIds.length);
  if (liveLayerUnions.length) battle.on('layerGain', (c) => {
    const waiting = liveLayerUnions.filter((u) => u.pid === c.playerId && u.liveLayerIds.includes(c.bondId));
    if (!waiting.length) return;
    battle.after(0, () => { for (const u of waiting) u.refresh(); });
  }, { priority: -99 });
  // [src: addon/battle.js:541-556, 558-571, 215-231] SP hooks use the same events as swiftShip / soloShip / suntShip.
  battle.on('skillEnd', (c) => {
    if (!c.unit || c.reason === 'death') return;
    for (const u of unions) if (u.pid === c.unit.ownerId) skillEndSp(battle, u.pid, u.effects, u);
  });


  // [FORGE] Sub-layer threshold: when alliance layers reach threshold, convert to named sub-layers, then reset.
  // The accumulator is per union + sub-layer name; leftover progress persists across multiple gain events.
  battle.on('layerGain', (c) => {
    for (const union of unions) {
      if (union.pid !== c.playerId) continue;
      for (const e of union.effects) {
        if (e?.kind !== 'subLayer' || !e.bondIds?.includes(c.bondId)) continue;
        const threshold = S.num(e.threshold, 0);
        if (!(threshold > 0)) continue; // a malformed record never crashes the tick
        const store = S.battleStore(battle, `bondforge:${union.id}:sublayer_acc:${e.subLayerName}`, () => ({ acc: 0 }));
        const delta = S.num(c.n, 0);
        if (delta <= 0) continue;

        store.acc += delta;
        if (store.acc < threshold) continue;
        const triggers = Math.floor(store.acc / threshold);
        store.acc %= threshold; // reset sub-layer progress to 0, keeping the remainder

        const subGain = triggers * S.num(e.subCount, 1);
        const key = `bondforge:${union.id}:sublayer:${e.subLayerName}`;
        // The optional sub-effect activates for `duration` seconds when it is named; otherwise only the sub-layer counts.
        if (e.effectName) {
          const duration = S.num(e.duration, 0);
          if (duration > 0) {
            for (const u of S.playerOps(battle, union.pid, { fieldOnly: true })) {
              if (!effectAffects(union, u, e)) continue;
              // [FORGE] named timed sub-effect; no official modifier table exists, so no stat mods are added.
              battle.addBuff(u, { key, duration, mods: {}, stacks: subGain });
            }
          }
        }
        S.fxOn(battle, 'bond', null, `bondforge:${union.id}`, 'subLayer', {
          name: e.subLayerName,
          effect: e.effectName || null,
          desc: e.effectDesc || null,
          n: subGain,
        });
      }
    }
  });

  // [FORGE] Skill-triggered layer gain: "Mỗi khi nhân vật thuộc liên minh kích hoạt kĩ năng, tăng N tầng liên minh"
  battle.on('skillStart', (c) => {
    if (!c.unit || c.reason === 'death') return;
    for (const union of unions) {
      if (union.pid !== c.unit.ownerId) continue;
      for (const e of union.effects) {
        if (e?.kind !== 'skillLayer' || !effectAffects(union, c.unit, e)) continue;
        const added = S.gainLayers(battle, {
          playerId: union.pid, bonds: e.bondIds || [], n: S.num(e.layerCount, 0),
          requireActive: true, source: c.unit, reason: 'bond',
        });
        if (added > 0) S.fxOn(battle, 'bond', c.unit, `bondforge:${union.id}`, 'skillLayer', { n: added });
      }
    }
  });

  battle.on('deploy', (c) => {
    if (!c.unit) return;
    for (const u of unions) if (u.pid === c.unit.ownerId) {
      u.refresh();
      deploySp(u, c.unit, u.effects);
      applySpCost(c.unit, u.id, u.effects.filter((e) => effectAffects(u, c.unit, e)));
    }
  });
  // [FORGE] Lifesteal only answers damage dealt BY a member of the union. Damage from a skill still has
  // the operator as `source`, so skills heal too; self-inflicted HP loss and ally damage do not.
  battle.on('damageApplied', (c) => {
    if (!c.source || c.target?.side !== 'enemy' || !(c.amount > 0)) return;
    for (const u of unions) {
      if (u.pid !== c.source.ownerId) continue;
      const heal = lifestealHeal(battle, u, c.source, c.amount);
      if (heal > 0) battle.heal(c.source, c.source, heal, { tags: ['bondforge', u.id] });
    }
  });
  // [FORGE] Crit is rolled per attack, before mitigation, so the authored multiplier feeds `c.dmg.mul`.
  battle.on('hit', (c) => { for (const u of unions) applyCrit(battle, u, c); });
  // [FORGE] Counter metrics. `credit` owns attributed source-less damage (server/sim/AGENTS.md), so both the actual
  // source and the crediting operator refresh an out-of-combat timer. Element gauge damage is not "sát thương".
  if (unions.some((u) => u.counters.size)) {
    battle.on('hpChanged', ({ target, delta }) => {
      if (!(delta < 0)) return;
      for (const u of unions) {
        for (const counter of u.counters.values()) {
          if (counter.effect.metric === 'hp_lost') advanceCounter(battle, u, counter, target, -delta);
        }
      }
    });
    battle.on('kill', ({ killer, victim }) => {
      if (!killer || victim?.side !== 'enemy') return;
      for (const u of unions) {
        for (const counter of u.counters.values()) {
          if (counter.effect.metric === 'kill') advanceCounter(battle, u, counter, killer, 1);
        }
      }
    });
    battle.on('damaged', ({ source, credit, target, type }) => {
      if (type === 'element') return;
      for (const u of unions) {
        touchCounter(battle, u, source);
        touchCounter(battle, u, credit);
        touchCounter(battle, u, target);
      }
    });
    battle.on('tick', () => {
      for (const u of unions) {
        for (const counter of u.counters.values()) {
          if (counter.effect.target !== 'stat' || !(counterIdle(counter) > 0)) continue;
          for (const [unit, state] of counter.byUnit) expireCounter(battle, u, counter, unit, state);
        }
      }
    });
  }
  if (unions.some((u) => u.effects.some((e) => e?.kind === 'firestorm'))) {
    battle.on('tick', ({ dt }) => {
      for (const u of unions) firestormTick(battle, u, S.num(dt, 0));
    });
  }
  battle.on('battleStart', () => {
    for (const u of unions) {
      for (const summon of u.summons) {
        const members = S.bondMembers(battle, u.pid, u.id).filter((m) => m?.alive && m.kind === 'op');
        if (members.length) summonTokens(battle, u.pid, summon, members);
      }
      for (const e of u.effects) {
        if (e?.kind !== 'firestorm') continue;
        u.firestorms.push({ effect: e, elapsed: 0, next: 0, shots: [] });
      }
    }
  }, { once: true });
}

// -------------------------------------------------------------------------------------------------
// Prep side: non-combat effects. They are layer milestones, NOT board-presence gates: [FORGE] the author
// asked that they still fire with no operator on the field, and the sourced analogue is
// [src: data/bonds.json visiShip bond_layer_gain_coin {layer:10,count:2}] read by
// server/sim/content/bonds/addon/meta.js:45-64 (which additionally requires the bond to be active —
// deliberately not copied here). Counters pay each milestone once, just like that handler.
// -------------------------------------------------------------------------------------------------

function metaIds(ctx) {
  const bonds = ctx?.data?.bonds || {};
  return Object.keys(bonds).filter((id) => {
    const rec = bonds[id];
    if (!rec || rec.customForge !== true) return false;
    const forge = rec.customForgeEffects || {};
    if (Array.isArray(forge.meta) && forge.meta.length) return true;
    return (forge.tierEffects || []).some((t) => (t?.meta || []).length);
  });
}

/** Current shop tier used by same-tier rewards: [src: effectsMeta.js:545, builtinMeta.js:194-200]. */
const shopTier = (ctx) => Math.max(1, Math.min(6, Math.floor(S.num(ctx.shopLevel(), 1))));

function settleMeta(ctx, id) {
  const rec = ctx?.data?.bonds?.[id];
  const effects = payloadFor(ctx, rec?.customForgeEffects || {}, id).meta;
  if (!effects.length) return;
  const layers = Math.max(0, Math.floor(S.num(ctx.layers(id), 0)));
  // [src: addon/meta.js:19] Funds earned after onPrepEnd are credited at the next round start.
  const pending = ctx.phase === 'PREP' && ctx.counter('bondaddon:prepEndedRound') === ctx.round;
  for (const [i, e] of effects.entries()) {
    const step = Math.floor(S.num(e?.layer, 0));
    const per = Math.floor(S.num(e?.count, 0));
    if (!(step > 0) || !(per > 0)) continue;
    const due = Math.floor(layers / step);
    const key = `bondforge:${id}:meta:${e.metaIndex ?? i}`;
    const paid = ctx.counter(key);
    if (due <= paid) continue;
    ctx.setCounter(key, due);
    const name = rec.name || id;
    if (e.kind === 'coin') {
      const gain = (due - paid) * per;
      if (pending) {
        ctx.addPendingFunds(gain);
        ctx.toast(msg('【{label}】层数达成，下回合开始时获得{gain}资金', { label: dn(name), gain }), 'info');
      } else {
        ctx.addFunds(gain, `bond:${id}`);
        ctx.toast(msg('【{label}】层数达成，获得{gain}资金', { label: dn(name), gain }), 'info');
      }
      continue;
    }
    // [FORGE] Same shop tier, capped by the shared per-dispatch grant limit. Items use rollItem's tier
    // (server/match/match/spDraft.js:203-237); operators fall back to lower tiers like 信标
    // (server/match/builtinMeta.js:194-200). Both grants toast their own name via effectsMeta.js.
    const total = Math.min((due - paid) * per, PLUGIN_GAIN_COUNT_MAX);
    for (let k = 0; k < total; k++) {
      if (e.kind === 'randomItem') {
        const itemId = ctx.rollItem({ tier: shopTier(ctx) });
        if (itemId) ctx.grantItem(itemId, { source: `bond:${id}` });
      } else if (e.kind === 'randomChess') {
        const found = [];
        let chessId = null;
        for (let t = shopTier(ctx); t >= 1 && !chessId; t--) {
          chessId = ctx.rollChess({ tier: t, filter: (x) => !found.includes(x) });
        }
        if (chessId) { found.push(chessId); ctx.grantChess(chessId, { source: `bond:${id}` }); }
      }
    }
  }
}

/** [FORGE] Operator sale rewards: same-tier falls back like 信标; a written "cấp 6" stays that exact authored tier. */
function grantSaleChess(ctx, id, e, gain) {
  const fixed = e.kind === 'sellFixedTierChance';
  const tier = fixed ? Math.floor(S.num(e.tier, 0)) : shopTier(ctx);
  if (!(tier > 0)) return;
  const found = [];
  const total = Math.min(gain, PLUGIN_GAIN_COUNT_MAX);
  for (let k = 0; k < total; k++) {
    let chessId = null;
    if (fixed) {
      chessId = ctx.rollChess({ tier, filter: (x) => !found.includes(x) });
    } else {
      // [src: server/match/builtinMeta.js:194-200] operator grants fall back from the shop tier to lower pools.
      for (let t = tier; t >= 1 && !chessId; t--) {
        chessId = ctx.rollChess({ tier: t, filter: (x) => !found.includes(x) });
      }
    }
    if (chessId) { found.push(chessId); ctx.grantChess(chessId, { source: `bond:${id}` }); }
  }
}

/**
 * [FORGE] Each written "Bán nhân vật có X% xác suất …" clause pays on its own roll per sale: coins, an item
 * of the current shop tier, an operator of the current shop tier, or an operator of a written fixed tier.
 * Like the milestone handler it ignores activation (the author asked for no board-presence gate) and reads
 * live layers; each chance is clamped to 1 exactly as the card's `{i:0%}` display does. `grantItem` / `grantChess`
 * toast their own names, so only the funds path needs an explicit message.
 * [src: server/sim/content/bonds/addon/meta.js:142-144] the shipped chance roll uses `ctx.rng()`.
 */
function settleSale(ctx, ev, id) {
  const rec = ctx?.data?.bonds?.[id];
  const effects = payloadFor(ctx, rec?.customForgeEffects || {}, id).meta;
  if (!effects.length || !ev) return;
  const layers = Math.max(0, Math.floor(S.num(ctx.layers(id), 0)));
  const pending = ctx.phase === 'PREP' && ctx.counter('bondaddon:prepEndedRound') === ctx.round;
  for (const e of effects) {
    if (!SALE_CHANCE_KINDS.has(e?.kind)) continue;
    const chance = Math.max(0, Math.min(1, S.num(e.baseChance, 0) + S.num(e.perLayerChance, 0) * layers));
    if (!(chance > 0) || ctx.rng() >= chance) continue;
    const gain = Math.floor(S.num(e.count, 0));
    if (!(gain > 0)) continue;
    if (e.kind === 'sellItemChance') {
      const total = Math.min(gain, PLUGIN_GAIN_COUNT_MAX);
      for (let k = 0; k < total; k++) {
        const itemId = ctx.rollItem({ tier: shopTier(ctx) });
        if (itemId) ctx.grantItem(itemId, { source: `bond:${id}` });
      }
      continue;
    }
    if (e.kind === 'sellChessChance' || e.kind === 'sellFixedTierChance') {
      grantSaleChess(ctx, id, e, gain);
      continue;
    }
    const label = dn(rec.name || id);
    if (pending) {
      ctx.addPendingFunds(gain);
      ctx.toast(msg('【{label}】出售触发，下回合开始时获得{gain}资金', { label, gain }), 'info');
    } else {
      ctx.addFunds(gain, `bond:${id}`);
      ctx.toast(msg('【{label}】出售触发，获得{gain}资金', { label, gain }), 'info');
    }
  }
}

/** Prep-side registration runs at server boot; globals read the live data, so a bond added later works at once. */
export function registerMeta(registry) {
  const handler = { onLayers(ctx, ev) {
    const id = ev?.bondId;
    if (typeof id === 'string') { if (metaIds(ctx).includes(id)) settleMeta(ctx, id); return; }
    for (const bondId of metaIds(ctx)) settleMeta(ctx, bondId);
  } };
  for (const hook of META_HOOKS) {
    // onSold needs the sale event for the chance roll; the other hooks only settle milestones.
    if (hook === 'onSold') continue;
    handler[hook] = (ctx) => {
      for (const bondId of metaIds(ctx)) settleMeta(ctx, bondId);
    };
  }
  handler.onSold = (ctx, ev) => {
    for (const bondId of metaIds(ctx)) {
      settleMeta(ctx, bondId);
      settleSale(ctx, ev, bondId);
    }
  };
  registry.global('bondforge_meta', handler);
}
