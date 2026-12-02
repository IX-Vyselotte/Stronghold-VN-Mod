// public/tools/bond-effect-compiler.js — the Bond Forge's Vietnamese → structured-effect compiler.
// Deliberately a closed grammar: it only emits shapes the game can actually execute, and reports every
// sentence it cannot understand instead of inventing a number (fork rule: no guessed values).
// Plain ESM, no DOM: the same module is imported by the browser page and by test/tools tests.

// [FORGE] Counter and Alliance-layer wording is shared with the Operator Forge so both tools accept the same sentences.
// [ASSUMED] user OK 2026-11-28: the bond runtime handlers for HP-loss / kill counters and for stats scaled by round-
// gained Alliance layers are Forge-only; no official bond record covers these combinations. Every number still comes
// from the sentence, never from game data.
import {
  parseCounterMetric, parseIdleExpire, parseCounterStat, parseLayerStatMetric, parseLayerStatTail,
  STAT_WORD, LAYER_COUNT, positiveInt,
} from '../../shared/forge-counter-grammar.js';
import { resolveAllianceNames, resolveAllianceFromText } from '../../shared/garrison-effect-compiler.js';

// [FORGE] Author-side feature, not a claim about official behaviour. Every number below is copied from
// the author's text. The mappings cite either a shipped bond's blackboard/key or an engine mod key.
export const STATS = Object.freeze({
  atk: Object.freeze({ mod: 'atkPct', bb: 'base_atk', per: 'atk_per_stack', label: 'ATK', kind: 'stat' }),
  def: Object.freeze({ mod: 'defPct', bb: 'base_def', per: 'def_per_stack', label: 'DEF', kind: 'stat' }),
  hp: Object.freeze({ mod: 'hpPct', bb: 'base_max_hp', per: 'max_hp_per_stack', label: 'HP', kind: 'stat' }),
  aspd: Object.freeze({ mod: 'aspd', bb: 'base_attack_speed', per: 'attack_speed_per_stack', label: 'ASPD', kind: 'stat' }),
  // resFlat / resMul: server/sim/buffs.js ADD_KEYS / MUL_KEYS, applied at server/sim/units.js:157.
  resFlat: Object.freeze({ mod: 'resFlat', bb: 'base_res', per: 'res_per_stack', label: 'RES', kind: 'stat' }),
  resPct: Object.freeze({ mod: 'resMul', bb: 'base_res_pct', per: 'res_pct_per_stack', label: 'RES%', kind: 'stat' }),
  // data/bonds.json preciShip: power_def_penetrate / power_magic_resist_penetrate → defIgnorePct / resIgnorePct.
  defIgnore: Object.freeze({ mod: 'defIgnorePct', bb: 'base_def_ignore', per: 'def_ignore_per_stack', label: 'DEF ignore', kind: 'stat' }),
  resIgnore: Object.freeze({ mod: 'resIgnorePct', bb: 'base_res_ignore', per: 'res_ignore_per_stack', label: 'RES ignore', kind: 'stat' }),
  // data/bonds.json emptyShip damage_resistance / victoriaShip damage_scale → taken/dealt multipliers.
  damageTaken: Object.freeze({ mod: 'physTakenMul', bb: 'base_damage_taken', per: 'damage_taken_per_stack', label: 'damage taken', kind: 'taken' }),
  damageDealt: Object.freeze({ mod: 'dmgDealtMul', bb: 'base_damage_dealt', per: 'damage_dealt_per_stack', label: 'damage dealt', kind: 'dealt' }),
});

// aspd must be tested before atk: "attack speed" contains the word "attack".
// resIgnore must be tested before res, and "damage" before plain stat words.
const WORD = {
  aspd: /\b(?:aspd|attack\s*speed|toc\s*do\s*tan\s*cong)\b/i,
  resIgnore: /\b(?:res\s*ignore|magic\s*resist\s*(?:ignore|penetrate)|xuyen\s*(?:\d+\s*%)?\s*(?:khang\s*phap|res)|bo\s*qua\s*(?:\d+\s*%)?\s*(?:khang\s*phap|res)|khang\s*phap\s*bi\s*bo\s*qua)\b/i,
  defIgnore: /\b(?:def\s*ignore|defense\s*(?:ignore|penetrate)|xuyen\s*(?:\d+\s*%)?\s*(?:phong\s*ngu|def)|bo\s*qua\s*(?:\d+\s*%)?\s*(?:phong\s*ngu|def))\b/i,
  resPct: /\b(?:res|khang\s*phap)\b/i,
  resFlat: /\b(?:res|khang\s*phap)\b/i,
  damageTaken: /\b(?:damage\s*taken|nhan\s*sat\s*thuong|sát\s*thương\s*nhận|giam\s*sat\s*thuong\s*nhan|take\s*less\s*damage)\b/i,
  damageDealt: /\b(?:damage\s*dealt|gay\s*sat\s*thuong|deal\s*more\s*damage|sat\s*thuong\s*gay\s*ra)\b/i,
  atk: /\b(?:atk|attack|tan\s*cong)\b/i,
  def: /\b(?:def|defense|defence|phong\s*ngu)\b/i,
  hp: /\b(?:hp|max\s*hp|mau|sinh\s*menh)\b/i,
};

/** Fold diacritics so "tấn công" and "tan cong" match the same rule;đ is handled separately. */
export function normalize(text) {
  return String(text ?? '')
    .replace(/đ/gi, 'd').replace(/Đ/g, 'd')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    // Shield the dot inside decimals (0.9%, 1,5%) before sentences are split on '.'.
    .replace(/(\d)[.,](\d)/g, '$1\u0001$2')
    .replace(/[\r\n;。]+/g, '.').toLowerCase();
}

const restore = (s) => String(s).replace(/\u0001/g, '.');
// [FORGE] Every sale reward with a written chance is a probability, so a standalone "Mỗi lớp +Y% xác suất"
// may attach to any of them. Lifesteal and plain stats are percentages, not probabilities, and never belong here.
const SALE_CHANCE_KINDS = new Set([
  'sellCoinChance', 'sellItemChance', 'sellChessChance', 'sellFixedTierChance',
]);
const isSaleChanceKind = (kind) => SALE_CHANCE_KINDS.has(kind);
const percent = (s, re) => {
  const m = re.exec(restore(String(s)));
  return m ? Number(m[1].replace(',', '.')) : null;
};
const pct = (s) => percent(s, /([\d]+(?:[.,]\d+)?)\s*%/);
/** Author-written sign: "-20%" is a reduction, "+20%" an increase, "Giảm 20%" flips a positive number. */
const signed = (s, flat = false) => {
  const m = (flat
    ? /(?:^|[^\d])([+-]?)\s*([\d]+(?:[.,]\d+)?)(?!\s*%)/
    : /(?:^|[^\d])([+-]?)\s*([\d]+(?:[.,]\d+)?)\s*%/
  ).exec(restore(String(s)));
  if (!m) return null;
  let v = Number(m[2].replace(',', '.')) * (m[1] === '-' ? -1 : 1);
  if (/\b(?:giam|reduce|decrease|lower|down)\b/.test(s)) v = -Math.abs(v);
  return v;
};
/** Percent → ratio, rounded only to remove binary-float dust (e.g. 0.9 / 100). */
const ratio = (v) => Math.round((v / 100) * 1e8) / 1e8;
const prob = (s) => (/\b(?:xac\s*suat|ti\s*le|ty\s*le|kh\s*ha\s*nang|chance|probability|prob|rate)\b/.test(s) ? pct(s) : null);

/**
 * [FORGE] Resolve a counter-to-layers alliance. Every id comes from the authoritative option list: the bond page's
 * `/meta` list plus (for a new bond) its own generated id. A bracketed name is matched by name/label, never by id;
 * a duplicate name is accepted only when the form's alliance picker supplied one of its candidates.
 */
function counterOptions(allies, selfBond) {
  const out = (Array.isArray(allies) ? allies : [])
    .filter((a) => a && typeof a.id === 'string' && a.id)
    .map((a) => ({ ...a }));
  if (selfBond?.id && typeof selfBond.id === 'string' && !out.some((a) => a.id === selfBond.id)) out.push({ ...selfBond });
  return out;
}

function resolveCounterAlliances(line, options, selected = []) {
  const chosen = new Set((Array.isArray(selected) ? selected : [])
    .filter((id) => typeof id === 'string' && options.some((o) => o.id === id)));
  const bracketed = resolveAllianceNames(line, options);
  const named = resolveAllianceFromText(line, options);
  const found = [];
  const add = (a) => { if (a && !found.some((x) => x.id === a.id)) found.push(a); };
  const problems = [];
  for (const a of bracketed.alliances) add(a);
  // One explicit choice settles every candidate with that name; the other twins are not separate errors.
  const picked = bracketed.candidates.filter((c) => chosen.has(c.id));
  if (picked.length === 1) add(picked[0]);
  else if (picked.length > 1) problems.push('nhiều liên minh cùng tên được chọn');
  // One authored name is one question, even when several alliances answer to it.
  else for (const name of new Set(bracketed.candidates.map((c) => c.matched))) {
    problems.push(`tên liên minh trùng nhau chưa chọn: ${name}`);
  }
  for (const name of bracketed.unresolved) problems.push(`tên liên minh không có trong dữ liệu: ${name}`);
  if (found.length || problems.length) return { ids: found.map((a) => a.id), problems };
  if (named.alliance && named.candidates.length === 1) return { ids: [named.alliance.id], problems: [] };
  if (named.candidates.length) {
    const picked = named.candidates.filter((c) => chosen.has(c.id));
    if (picked.length === 1) return { ids: [picked[0].id], problems: [] };
    problems.push(`tên liên minh trùng nhau chưa chọn: ${[...new Set(named.candidates.map((c) => c.matched))].join(', ')}`);
    return { ids: [], problems };
  }
  return { ids: [], problems };
}

/** [FORGE] One counter sentence → one executable effect. A rejected line never reaches the record. */
function counterEffectOf(line, opts) {
  const source = restore(line);
  const counter = parseCounterMetric(source);
  if (!counter) return null;
  if (counter.count == null) return { error: 'bước đếm phải là số nguyên dương trong câu' };
  const idle = parseIdleExpire(source);
  if (idle && idle.seconds == null) return { error: 'thời gian hủy bỏ phải là số dương trong câu' };
  const temporary = /\btam\s+thoi\b/.test(source) || !!idle;
  const rest = counter.rest.replace(idle?.phrase ?? /$^/, ' ').replace(/\btam\s+thoi\b/g, ' ');
  const hasStat = STAT_WORD.test(rest);
  const hasLayer = LAYER_COUNT.test(rest);
  if (hasStat && hasLayer) return { error: 'một dòng chỉ được tăng thuộc tính hoặc tầng liên minh' };
  const stat = hasStat ? parseCounterStat(rest) : null;
  const layer = !hasStat && hasLayer ? LAYER_COUNT.exec(rest) : null;
  if (stat?.error) return { error: stat.error };
  if (!stat && !layer) return { error: 'dòng đếm cần một thuộc tính hoặc số tầng liên minh' };
  if (layer && temporary) return { error: 'hủy bỏ khi hết giao tranh chỉ dùng cho thuộc tính' };
  if (stat && temporary && !idle) return { error: 'thuộc tính tạm thời cần số giây hủy bỏ trong câu' };
  if (layer && !/dang\s+hoat\s+dong/.test(source)) return { error: 'câu cộng tầng cần cụm “đang hoạt động”' };
  const effect = {
    kind: 'counter', metric: counter.metric, count: counter.count,
    target: stat ? 'stat' : 'layer', source,
  };
  if (counter.killSource) effect.killSource = counter.killSource;
  if (stat) {
    effect.stats = stat.stats;
    // A written "+P%" is P/100 in the engine, exactly like the other stat percentages in this compiler.
    effect.amount = stat.percent ? ratio(stat.amount) : stat.amount;
    effect.percent = stat.percent;
    if (idle) effect.idleExpire = idle.seconds;
    return { effect };
  }
  const add = positiveInt(layer[1]);
  if (add == null) return { error: 'số tầng phải là số nguyên dương trong câu' };
  const resolved = resolveCounterAlliances(
    source, counterOptions(opts.allies, opts.selfBond), opts.selectedAlliances,
  );
  if (resolved.problems.length) return { error: resolved.problems.join('; ') };
  if (!resolved.ids.length && opts.selfBond?.id) resolved.ids.push(opts.selfBond.id);
  if (!resolved.ids.length && opts.selfBond?.id) resolved.ids.push(opts.selfBond.id);
  if (!resolved.ids.length) return { error: 'cần tên liên minh trong câu' };
  effect.layerCount = add;
  effect.bondIds = resolved.ids;
  return { effect };
}

/**
 * [FORGE] One Alliance-layer sentence → one stat-scaling effect. `current` uses the live total layers; `permanent`
 * and `round` use the layers recorded by the prep-side layer-gain bridge; `battle` uses layers gained in this battle.
 * The alliance id still comes only from /meta (or this unsaved bond), never from a hand-typed id in the sentence.
 */
function layerStatEffectOf(line, opts) {
  const source = restore(line);
  const metric = parseLayerStatMetric(source);
  if (!metric) return null;
  if (metric.error) return { error: metric.error };
  const stat = parseLayerStatTail(metric.rest);
  if (stat?.error) return { error: stat.error };
  const resolved = resolveCounterAlliances(
    source, counterOptions(opts.allies, opts.selfBond), opts.selectedAlliances,
  );
  if (resolved.problems.length) return { error: resolved.problems.join('; ') };
  if (!resolved.ids.length) return { error: 'cần tên liên minh trong câu' };
  return {
    effect: {
      kind: 'layerStat', mode: metric.mode, step: metric.step,
      stats: stat.stats,
      // A written "+P%" is P/100 in the engine, exactly like the other bond stat percentages.
      amount: stat.percent ? ratio(stat.amount) : stat.amount,
      percent: stat.percent, bondIds: resolved.ids, source,
    },
  };
}

/** Every percent a sentence contains, in order: the sale line writes a base and a per-layer chance. */
const allPct = (s) => [...restore(String(s)).matchAll(/([\d]+(?:[.,]\d+)?)\s*%/g)]
  .map((m) => ratio(Number(m[1].replace(',', '.'))));
/** A written minus / "Giảm" is a real authored sign, never silently turned into an increase. */
const negativePct = (s) => /\b(?:giam|reduce|decrease|lower|down)\b/.test(s)
  || /(?:^|[^\d])-\s*[\d]+(?:[.,]\d+)?\s*%/.test(restore(String(s)));

function statOf(line) {
  for (const [id, re] of Object.entries(WORD)) {
    if (!re.test(line)) continue;
    if (id === 'resPct' && signed(line) == null) continue;
    if (id === 'resFlat' && signed(line) != null) continue;
    return id;
  }
  return null;
}

const triggerOf = (line) => {
  if (/\b(?:khi\s*trien\s*khai|trien\s*khai|deploy|when\s*deployed)\b/.test(line)) return 'deploy';
  if (/\b(?:khi\s*bat\s*dau\s*tran|dau\s*tran|battle\s*start)\b/.test(line)) return 'battleStart';
  if (/\b(?:ket\s*thuc\s*(?:ky\s*nang|skill)|skill\s*end)\b/.test(line)) return 'skillEnd';
  return 'passive';
};

const durationOf = (line) => {
  const m = /(?:trong|for)\s+(\d+(?:\.\d+)?)\s*(?:giay|second|s)\b/.exec(restore(line));
  return m ? Number(m[1]) : null;
};

/** A number the author wrote in "Mỗi lớp …" — never synthesised. */
const perLayerOf = (line) => /\b(?:moi\s*lop|moi\s*tang|per\s*layer|per\s*stack)\b/.test(line);

/** [FORGE] Crit ("đòn tất sát") needs an authored multiplier: ×3 / 3 lần sát thương / crit x2 / 300% sát thương. */
const critWords = /\b(?:tat\s*sat|chi\s*mang|crit(?:ical)?)\b/i;
const critMulOf = (line) => {
  const s = restore(line);
  const m = /(?:^|[\s,(:])(?:x|\u00d7|\*)\s*(\d+(?:[.,]\d+)?)\b/i.exec(s)
    || /\b(\d+(?:[.,]\d+)?)\s*(?:lan|times)\s*(?:sat\s*thuong|damage|dmg)\b/i.exec(s)
    || /\bgay\s*(\d+(?:[.,]\d+)?)\s*%\s*(?:sat\s*thuong|damage|dmg)\b/i.exec(s)
    || /\b(\d+(?:[.,]\d+)?)\s*%\s*(?:sat\s*thuong|damage|dmg)\b/i.exec(s);
  if (!m) return null;
  const n = Number(m[1].replace(',', '.'));
  // "300% sát thương" is a 3x multiplier; "3 lần sát thương" / "x3" is already a multiplier.
  const isPctMul = /%\s*(?:sat\s*thuong|damage|dmg)\b/i.test(m[0]);
  return isPctMul ? n / 100 : n;
};


// [FORGE] Skill-triggered layer gain: "Mỗi khi nhân vật thuộc liên minh kích hoạt kĩ năng, tăng N tầng liên minh"
// Reuse the garrison skill parser regex logic adapted for bond context.
const SKILL_LAYER = /(?:moi\s+khi\s+nhan\s+vat\s+thuoc\s+lien\s+minh\s+kich\s+hoat\s+k[ií]\s+nang|khi\s+kich\s+hoat\s+ky\s+nang(?:\s+lan\s+dau)?)\s*,?\s*(?:tang\s+)?(?:\+\s*(\d+)|(\d+)\s+tang)\b/i;

function parseSkillLayer(line, opts) {
  const m = SKILL_LAYER.exec(restore(line));
  if (!m) return null;
  const count = positiveInt(m[1] || m[2]);
  if (count == null) return { error: 'số tầng phải là số nguyên dương' };
  const resolved = resolveCounterAlliances(
    restore(line), counterOptions(opts.allies, opts.selfBond), opts.selectedAlliances,
  );
  if (resolved.problems.length) return { error: resolved.problems.join('; ') };
  if (!resolved.ids.length && opts.selfBond?.id) resolved.ids.push(opts.selfBond.id);
  if (!resolved.ids.length) return { error: 'cần tên liên minh trong câu' };
  return { kind: 'skillLayer', layerCount: count, bondIds: resolved.ids, source: restore(line) };
}

// [FORGE] Sub-layer threshold: accumulated alliance layers convert into named sub-layers; the optional
// sub-effect names a timed effect and carries its author-written description in parentheses.
const SUB_LAYER_EXPR = /lien\s+minh\s+\[([^\]]+)\]\s+tich\s+luy\s+so\s+tang\s+lien\s+minh\s+thong\s+qua\s+cac\s+hanh\s+dong\s+cua\s+operator\s*\(([^)]+)\)\s*,\s*voi\s+moi\s+nguong\s+(\d+)\s+diem\s+cong\s+them\s+se\s+tang\s+(\d+)\s+"([^"]+)"(?:\s+de\s+kich\s+hoat\s+"([^"]+)"(?:\s*\(([^)]+)\))?\s+trong\s+(\d+)\s+giay)?\s*,\s*sau\s+do\s+dat\s+lai\s+"([^"]+)"\s+ve\s+0/i;

function parseSubLayer(line, opts) {
  const m = SUB_LAYER_EXPR.exec(normalize(line));
  if (!m) return null;
  const threshold = positiveInt(m[3]);
  const subCount = positiveInt(m[4]);
  if (threshold == null || subCount == null) return { error: 'ngưỡng và số tầng phụ phải là số nguyên dương' };
  const raw = restore(line);
  // Structure/numbers match on the diacritic-folded text, but names keep exactly what the author typed.
  const quoted = [...raw.matchAll(/"([^"]+)"/g)].map((x) => x[1].trim());
  const subLayerName = quoted[0] || m[5].trim();
  const effectName = m[6] ? (quoted[1] || m[6].trim()) : '';
  const effectDescMatch = /"([^"]+)"\s*\(([^)]+)\)\s*trong\s+(\d+)/i.exec(raw);
  const effectDesc = m[7] ? (effectDescMatch?.[2]?.trim() || m[7].trim()) : '';
  const duration = m[8] ? positiveInt(m[8]) : null;
  if (effectName && duration == null) return { error: 'thời gian hiệu ứng phụ phải là số nguyên dương' };
  const actionDesc = (/operator\s*\(([^)]+)\)/i.exec(raw)?.[1] || m[2]).trim();
  const resolved = resolveCounterAlliances(
    raw, counterOptions(opts.allies, opts.selfBond), opts.selectedAlliances,
  );
  if (resolved.problems.length) return { error: resolved.problems.join('; ') };
  if (!resolved.ids.length && opts.selfBond?.id) resolved.ids.push(opts.selfBond.id);
  if (!resolved.ids.length) return { error: 'cần tên liên minh trong câu' };
  return {
    kind: 'subLayer',
    bondIds: resolved.ids,
    actionDesc,
    threshold,
    subCount,
    subLayerName,
    effectName: effectName || null,
    effectDesc: effectDesc || null,
    duration,
    source: raw,
  };
}
function actionOf(line) {
  // [FORGE] Lifesteal = heal for a share of damage dealt. It must be read before the HP / "máu" and damage rules,
  // or "Hồi máu theo sát thương" would be split into an HP buff and a damage-dealt buff. The official numbers live
  // in equipment/operator-Kit keys (attack@steal_hp / attack@steal_hp_max), not a bond key, so the ratio here is
  // purely author-written; the battle hook uses damageApplied + battle.heal (server/sim/professions.js:147-153).
  const namedSteal = /\b(?:hut\s*mau|lifesteal|life\s*steal)\b/.test(line);
  const steal = namedSteal
    || (/\b(?:hoi\s*mau|heal)\b/.test(line) && /\b(?:sat\s*thuong|damage|don\s*danh|attack)\b/.test(line));
  if (steal) {
    const ps = allPct(line);
    if (ps.length && !negativePct(line)) {
      const value = ps[0];
      if (perLayerOf(line)) {
        return { kind: 'lifesteal', ratio: ps.length > 1 ? value : 0, perLayer: ps.length > 1 ? ps[1] : value, source: restore(line) };
      }
      return { kind: 'lifesteal', ratio: value, perLayer: 0, source: restore(line) };
    }
    return null;
  }
  // [FORGE] Crit is a per-attack damage multiplier, not a plain stat: the `hit` hook (kroos2:32-45) can
  // multiply c.dmg.mul. Both the chance and the multiplier must be written by the author.
  // Also accept authored "X% tỉ lệ gây 300% sát thương ở đòn đánh kế tiếp" style when it clearly describes
  // a chance-based hit damage multiplier (not a plain damage-dealt stat).
  const critLike = critWords.test(line)
    || (/\b(?:ti\s*le|ty\s*le|xac\s*suat|chance|prob(?:ability)?)\b/.test(line)
      && /\b(?:don\s*danh|attack|hit|strike|next)\b/.test(line)
      && /\b(?:gay|deal|cause|inflict)\b/.test(line)
      && /\b(?:sat\s*thuong|damage|dmg)\b/.test(line));
  if (critLike) {
    const chance = prob(line);
    const mul = critMulOf(line);
    if (chance != null && Number.isFinite(mul) && mul > 0 && !negativePct(line)) {
      return { kind: 'crit', chance: ratio(chance), mul, source: restore(line) };
    }
    if (critWords.test(line)) return null;
    // fall through: not a clear crit line
  }
  // SP patterns first: "12 SP" contains no stat word, but "SP cost" must not match a stat rule.
  // [FORGE] Periodic firestorm / heatwave: moves in a fixed direction, deals damage scaled by alliance members' ATK,
  // re-summons every interval for a duration. All numbers and the direction/type come from the authored sentence.
  // [ASSUMED] user OK 2026-11-28: no shipped bond record covers a periodic directional firestorm; the runtime uses
  // the same moving-shot/damage shape as Talulah S3 (op-oxi.js) but with author-written numbers.
  if (/\b(?:bao\s*lua|bão\s*lửa|firestorm|fire\s*storm|heatwave)\b/i.test(restore(line))) {
    const s = restore(line);
    const dur = /(?:keo\s*dai|kéo\s*dài|duration|lasts?)\s*(\d+(?:[.,]\d+)?)\s*(?:giay|giây|s|sec|seconds?)\b/i.exec(s)?.[1];
    const interval = /(?:tai\s*trieu\s*hoi|tái\s*triệu\s*hồi|resummon|re-?summon|moi|mỗi|every)\s*(\d+(?:[.,]\d+)?)\s*(?:giay|giây|s|sec|seconds?)\b/i.exec(s)?.[1];
    const atk = /(\d+(?:[.,]\d+)?)\s*%\s*(?:atk|tan\s*cong|tấn\s*công)\b/i.exec(s)?.[1]
      || /(?:atk|tan\s*cong|tấn\s*công)[^\d]{0,20}(\d+(?:[.,]\d+)?)\s*%/i.exec(s)?.[1];
    const hasAllianceAtk = /\b(?:thuoc\s*lien\s*minh|thuộc\s*liên\s*minh|alliance\s*members?|belonging\s*to\s*(?:the\s*)?alliance)\b/i.test(s);
    const typeM = /\b(?:arts|phep|phap|pháp|magic|physical|vat\s*ly|vật\s*lý|phys|true|chan\s*thuc|chan\s*that|chân\s*thực|elemental|nguyen\s*to|nguyên\s*tố|burn|fire)\b/i.exec(s);
    const dirM = /\b(?:trai\s*sang\s*phai|trái\s*sang\s*phải|left\s*to\s*right|phai\s*sang\s*trai|phải\s*sang\s*trái|right\s*to\s*left|tren\s*xuong\s*duoi|trên\s*xuống\s*dưới|top\s*to\s*bottom|duoi\s*len\s*tren|dưới\s*lên\s*trên|bottom\s*to\s*top|huong\s*trien\s*khai|hướng\s*triển\s*khai|deploy(?:ment)?\s*direction)\b/i.exec(s);
    const duration = dur ? Number(dur.replace(',', '.')) : NaN;
    const every = interval ? Number(interval.replace(',', '.')) : NaN;
    const atkScale = atk ? Number(atk.replace(',', '.')) : NaN;
    if (!(duration > 0) || !(every > 0) || !(atkScale > 0) || !hasAllianceAtk || !typeM || !dirM) return null;
    const dmgWord = typeM[0].toLowerCase();
    let damageType = 'arts';
    let element = null;
    if (/phys|vat|vật/.test(dmgWord)) damageType = 'phys';
    else if (/true|chan|chân/.test(dmgWord)) damageType = 'true';
    else if (/elemental|nguyen|nguyên|burn|fire/.test(dmgWord)) { damageType = 'elemental'; element = 'burn'; }
    const dirWord = dirM[0].toLowerCase();
    let direction = 'deploy';
    if (/trai|trái|left\s*to\s*right/.test(dirWord)) direction = 'RIGHT';
    else if (/phai|phải|right\s*to\s*left/.test(dirWord)) direction = 'LEFT';
    else if (/tren|trên|top\s*to\s*bottom/.test(dirWord)) direction = 'DOWN';
    else if (/duoi|dưới|bottom\s*to\s*top/.test(dirWord)) direction = 'UP';
    return {
      kind: 'firestorm', duration, interval: every, atkScale: ratio(atkScale),
      damageType, element, direction, source: restore(line),
    };
  }
  if (/\b(?:triệu\s*hoi|trieu\s*hoi|summon)\b/i.test(line)) {
    const tokenId = /\b((?:token|enemy)_[a-z0-9_]+)\b/i.exec(line)?.[1]?.toLowerCase();
    const count = Number(/\b(?:so\s*luong|count|x)\s*(\d+)\b|\b(\d+)\s*(?:con|lan|times|units?)\b/i.exec(line)?.slice(1).find(Boolean));
    const share = pct(/\b(?:atk\s*(?:va|and)\s*hp|atk\s*\/\s*hp|stats?)\b/.test(line) ? line : '');
    return tokenId && Number.isInteger(count) && count > 0
      ? { kind: 'summon', tokenId, count, share } : null;
  }
  if (/\b(?:chi\s*phi\s*sp|sp\s*cost|cost\s*sp|tieu\s*hao\s*sp)\b/i.test(line)) {
    const v = pct(line);
    if (v == null) return null;
    return { kind: 'spCost', reduction: ratio(v), source: restore(line) };
  }
  if (/\bsp\b/i.test(line) && /\b(?:hồi|hoi|gain|recover|restore|repair|\+)\b/.test(line)) {
    const amount = Number(/(?:hoi|gain|recover|restore|repair|\+)\s*(?:them\s*)?(\d+)\s*sp\b/i.exec(restore(line))?.[1]);
    if (!Number.isInteger(amount) || amount <= 0) return null;
    if (/\b(?:ket\s*thuc|skill\s*end)\b/.test(line)) {
      const p = prob(line);
      if (p == null && !/\b(?:luon|always)\b/.test(line)) return null;
      return { kind: 'spEnd', amount, chance: p == null ? 1 : ratio(p), source: restore(line) };
    }
    if (/\b(?:trien\s*khai|deploy)\b/.test(line)) return { kind: 'spDeploy', amount, source: restore(line) };
  }
  // [FORGE] "Mỗi lớp có X% xác suất tăng N% ATK" rolls once per layer and keeps the hit; it is not a
  // deterministic bb stat (which would apply N% to every layer). Read before the plain stat rule.
  if (perLayerOf(line) && /\bxac\s*suat\b/.test(line)) {
    const stat = statOf(line);
    const ps = allPct(line);
    if (stat && ps.length >= 2 && !negativePct(line)) {
      return { kind: 'statChance', stat, chance: ps[0], amount: ps[1], source: restore(line) };
    }
  }
  const stat = statOf(line);
  if (!stat) return null;
  const value = signed(line, stat === 'resFlat');
  if (value == null) return null;
  const perLayer = perLayerOf(line);
  // "Nhận sát thương -20%" is 0.8× taken damage: the engine key is a multiplier, so the author's
  // signed percent is inverted (`reduction = -value%`). A "+20%" line therefore raises damage taken.
  if (stat === 'damageTaken') return { kind: 'stat', stat, reduction: -ratio(value), perLayer, source: restore(line) };
  if (stat === 'damageDealt') return { kind: 'stat', stat, bonus: ratio(value), perLayer, source: restore(line) };
  // resFlat is a point value (units.js clamps RES to 0..100), not a ratio.
  const amount = stat === 'resFlat' ? value : ratio(value);
  return { kind: 'stat', stat, base: perLayer ? 0 : amount, perLayer: perLayer ? amount : 0, source: restore(line) };
}

/**
 * Compile one Vietnamese effect description.
 * @param {string} text
 * @param {{tokenId?:string, meta?:Array, thresholdTemplate?:string, allies?:Array, selectedAlliances?:Array,
 *   selfBond?:object}} [opts] token id for an unnamed summon, compiled non-combat milestones, the preview
 *   activation template, and the authoritative alliance options for counter-to-layer lines
 * @returns {{ok:boolean, effects:Array, bond:object, forge:object, dsl:Array, warnings:string[], unknown:string[]}}
 */
export function compileEffect(text, opts = {}) {
  const source = String(text ?? '').trim();
  // [FORGE] Meta (non-combat) effects are compiled by compileNonCombat and passed in by the form.
  // An author may fill only that field, so an empty combat description is legal when meta exists.
  const meta = Array.isArray(opts.meta) ? opts.meta : [];
  const out = { ok: false, effects: [], bond: {}, forge: {}, dsl: [], warnings: [], unknown: [] };
  if (!source && !meta.length) { out.warnings.push('Chưa nhập mô tả hiệu ứng.'); return out; }

  const lines = source ? normalize(source).split('.').flatMap((s) => {
    const clean = s.replace(/\u0001/g, '.').trim();
    if (!clean) return [];
    // Counter / Alliance-layer lines may contain "ATK và HP" or an alliance name; splitting on "và" would break one rule.
    if (parseCounterMetric(restore(clean)) || parseLayerStatMetric(restore(clean))) return [clean];
    // The sub-layer sentence has its own commas and may describe actions with "và"; keep it whole.
    if (/lien\s+minh\s+\[[^\]]+\]\s+tich\s+luy\s+so\s+tang\s+lien\s+minh/.test(clean)) return [clean];
    // "bỏ qua 30% DEF và 30% RES" is two rules; keep summon text (which says "ATK và HP") whole.
    if (/\b(?:trieu\s*hoi|summon)\b/.test(clean)) return [clean];
    const ignore = /\b(?:bo\s*qua|xuyen|ignore|penetrate)\b/.test(clean) ? 'bo qua ' : '';
    return clean.split(/\s+(?:va|and)\s+/).map((x) => {
      const t = x.trim();
      return ignore && !/^(?:bo\s*qua|xuyen|ignore)/.test(t) ? `${ignore}${t}` : t;
    }).filter(Boolean);
  }) : [];
  for (const line of lines) {
    // [FORGE] Counter syntax is checked first: it has its own trigger, numbers and validation, and one line
    // always produces exactly one effect. A rejected counter line is reported, never passed to a stat rule.
    const counter = counterEffectOf(line, opts);
    // [FORGE] Sub-layer threshold.
    const subLayer = counter ? null : parseSubLayer(line, opts);
    if (subLayer?.error) { out.unknown.push(restore(line)); out.warnings.push(subLayer.error); continue; }
    if (counter?.error) { out.unknown.push(restore(line)); out.warnings.push(counter.error); continue; }
    // [FORGE] Skill-triggered layer gain.
    const skillLayer = counter ? null : parseSkillLayer(line, opts);
    if (skillLayer?.error) { out.unknown.push(restore(line)); out.warnings.push(skillLayer.error); continue; }
    // [FORGE] Alliance-layer stat scaling has its own trigger and validation; one sentence stays one effect.
    const layerStat = counter ? null : layerStatEffectOf(line, opts);
    if (layerStat?.error) { out.unknown.push(restore(line)); out.warnings.push(layerStat.error); continue; }
    // [FORGE] A bare "Mỗi lớp +1%" has no stat word, so actionOf() returns null. It still belongs to the
    // lifesteal line before it; keep it as its own action and attach it below instead of reporting it unknown.
    const action = counter?.effect || skillLayer || subLayer || layerStat?.effect || actionOf(line) || (perLayerOf(line)
      ? { kind: 'perLayer', perLayer: allPct(line)[0], source: restore(line) } : null);
    if (!action) { out.unknown.push(restore(line)); continue; }
    if (action.kind === 'perLayer') {
      const chanceWords = /\b(?:xac\s*suat|ti\s*le|ty\s*le|chance|rate|prob(?:ability)?)\b/;
      const isChanceLine = chanceWords.test(action.source || '');
      const prev = [...out.effects].reverse().find((e) => {
        // A per-layer chance/probability line only attaches to effects that have an authored chance.
        // Do not attach it to lifesteal ratio or plain stat amounts (they are percentages, not probabilities).
        if (isChanceLine) return e.kind === 'crit' || e.kind === 'statChance' || isSaleChanceKind(e.kind);
        return (e.kind === 'stat' && e.base) || (e.kind === 'lifesteal' && e.ratio);
      });
      if (prev && Number.isFinite(action.perLayer)) {
        if (prev.kind === 'crit' || prev.kind === 'statChance' || isSaleChanceKind(prev.kind)) {
          prev.perLayerChance = action.perLayer;
        } else prev.perLayer = action.perLayer;
        continue;
      }
      out.unknown.push(action.source);
      continue;
    }
    // "Mỗi lớp +x%" on its own line completes the last base rule of the same kind/stat/lifesteal.
    if (action.kind === 'stat' && action.perLayer && !action.base) {
      const prev = [...out.effects].reverse().find((e) => e.kind === 'stat' && e.stat === action.stat && e.base !== 0);
      if (prev) { prev.perLayer = action.perLayer; continue; }
    }
    if (action.kind === 'lifesteal' && action.perLayer && !action.ratio) {
      const prev = [...out.effects].reverse().find((e) => e.kind === 'lifesteal' && e.ratio > 0);
      if (prev) { prev.perLayer = action.perLayer; continue; }
    }
    action.trigger = counter?.effect ? 'battle'
      : layerStat?.effect ? (layerStat.effect.mode === 'battle' ? 'battle' : 'each round')
        : action.kind === 'firestorm' ? 'deploy' : triggerOf(line);
    action.duration = counter?.effect || layerStat?.effect || action.kind === 'firestorm' || action.kind === 'subLayer'
      ? action.duration ?? null
      : durationOf(line);
    out.effects.push(action);
  }

  if (out.unknown.length) out.warnings.push(`Không hiểu ${out.unknown.length} câu; chỉ hiệu ứng đã nhận diện được sinh mã.`);
  if (!out.effects.length && !meta.length) { out.warnings.push('Không tìm thấy hiệu ứng nào được hỗ trợ.'); return out; }

  const bb = {};
  const effectDescParams = [];
  let paramIndex = 0;
  const forge = { effects: [], summon: null, ...(meta.length ? { meta } : {}) };
  for (const e of out.effects) {
    if (e.kind === 'subLayer') {
      forge.effects.push({
        kind: 'subLayer',
        bondIds: e.bondIds,
        actionDesc: e.actionDesc,
        threshold: e.threshold,
        subCount: e.subCount,
        subLayerName: e.subLayerName,
        effectName: e.effectName ?? null,
        effectDesc: e.effectDesc ?? null,
        duration: e.duration ?? null,
        source: e.source,
      });
      continue;
    }
    if (e.kind === 'skillLayer') {
      forge.effects.push({ kind: 'skillLayer', layerCount: e.layerCount, bondIds: e.bondIds, source: e.source });
      continue;
    }
    if (e.kind === 'counter' || e.kind === 'layerStat') {
      const { trigger, duration, ...effect } = e; // i18n-ignore: diagnostic preview fields, not runtime data
      forge.effects.push(effect);
      continue;
    }
    if (e.kind === 'stat') {
      const spec = STATS[e.stat];
      const value = e.base || e.perLayer || e.reduction || e.bonus;
      forge.effects.push({ kind: 'stat', stat: e.stat, base: e.base || 0, perLayer: e.perLayer || 0, reduction: e.reduction || 0, bonus: e.bonus || 0 });
      if (spec.kind === 'taken' || spec.kind === 'dealt') {
        // One placeholder per multiplier, matching data/bonds.json's `{index:0%}` style.
        effectDescParams.push({ index: paramIndex++, format: '0%', base: spec.bb });
      } else {
        if (e.base) bb[spec.bb] = (bb[spec.bb] || 0) + e.base;
        if (e.perLayer) bb[spec.per] = (bb[spec.per] || 0) + e.perLayer;
        effectDescParams.push({
          index: paramIndex++, format: spec.mod === 'resFlat' ? '0' : '0%', base: spec.bb,
          ...(e.perLayer ? { perStack: spec.per } : {}),
        });
      }
      continue;
    }
    if (e.kind === 'spCost') {
      forge.effects.push({ kind: 'spCost', reduction: e.reduction });
      effectDescParams.push({ index: paramIndex++, format: '0%', base: 'sp_cost_reduction' });
      continue;
    }
    if (e.kind === 'lifesteal') {
      forge.effects.push({ kind: 'lifesteal', ratio: e.ratio, perLayer: e.perLayer || 0, source: e.source });
      // [FORGE] Auto-filled index: the description's `{i:0%}` reads its number from here, so the author
      // writes the percentage once and the card shows it scaled by live layers (like DATA.md §3).
      bb.lifesteal = (bb.lifesteal || 0) + e.ratio;
      if (e.perLayer) bb.lifesteal_per_stack = (bb.lifesteal_per_stack || 0) + e.perLayer;
      effectDescParams.push({
        index: paramIndex++, format: '0%', base: 'lifesteal',
        ...(e.perLayer ? { perStack: 'lifesteal_per_stack' } : {}),
      });
      continue;
    }
    if (e.kind === 'statChance') {
      const spec = STATS[e.stat];
      forge.effects.push({ kind: 'statChance', stat: e.stat, chance: e.chance, perLayerChance: e.perLayerChance || 0, amount: e.amount, source: e.source });
      // Authored constants: base chance, optional per-layer chance, and stat gain on hit.
      // Neither is a `base_*` bb key, so forgeMods never applies it deterministically.
      const chanceKey = `${e.stat}_prob`;
      const perKey = `${e.stat}_prob_per_stack`;
      const amountKey = `${e.stat}_chance_amount`;
      bb[chanceKey] = (bb[chanceKey] || 0) + e.chance;
      if (e.perLayerChance) bb[perKey] = (bb[perKey] || 0) + e.perLayerChance;
      bb[amountKey] = (bb[amountKey] || 0) + e.amount;
      effectDescParams.push({ index: paramIndex++, format: '0%', base: chanceKey, ...(e.perLayerChance ? { perStack: perKey } : {}) });
      effectDescParams.push({ index: paramIndex++, format: spec?.mod === 'resFlat' ? '0' : '0%', base: amountKey });
      continue;
    }
    if (e.kind === 'crit') {
      forge.effects.push({ kind: 'crit', chance: e.chance, mul: e.mul, perLayerChance: e.perLayerChance || 0, source: e.source });
      bb.crit_prob = (bb.crit_prob || 0) + e.chance;
      if (e.perLayerChance) bb.crit_prob_per_stack = (bb.crit_prob_per_stack || 0) + e.perLayerChance;
      bb.crit_mul = (bb.crit_mul || 0) + e.mul;
      effectDescParams.push({ index: paramIndex++, format: '0%', base: 'crit_prob', ...(e.perLayerChance ? { perStack: 'crit_prob_per_stack' } : {}) });
      effectDescParams.push({ index: paramIndex++, format: '0', base: 'crit_mul' });
      continue;
    }
    if (e.kind === 'firestorm') {
      // [FORGE] [ASSUMED] user OK 2026-11-28: periodic directional firestorm, no shipped bond record.
      // All numbers/direction/type are authored; runtime scales damage by deployed alliance members' ATK.
      const dur = Number(e.duration), interval = Number(e.interval), atkScale = Number(e.atkScale);
      if (!(dur > 0) || !(interval > 0) || !(atkScale > 0)) { out.unknown.push(e.source || 'bão lửa'); continue; }
      if (!['arts', 'phys', 'true', 'elemental'].includes(e.damageType)) { out.unknown.push(e.source || 'bão lửa'); continue; }
      if (!['deploy', 'RIGHT', 'LEFT', 'UP', 'DOWN'].includes(e.direction)) { out.unknown.push(e.source || 'bão lửa'); continue; }
      forge.effects.push({
        kind: 'firestorm', duration: dur, interval, atkScale,
        damageType: e.damageType, element: e.element || null, direction: e.direction, source: e.source,
      });
      bb.firestorm_atk_scale = (bb.firestorm_atk_scale || 0) + atkScale;
      bb.firestorm_duration = (bb.firestorm_duration || 0) + dur;
      bb.firestorm_interval = (bb.firestorm_interval || 0) + interval;
      effectDescParams.push({ index: paramIndex++, format: '0%', base: 'firestorm_atk_scale' });
      continue;
    }
    if (e.kind === 'summon') {
      const tokenId = e.tokenId || String(opts.tokenId || '').trim().toLowerCase();
      if (!tokenId) { out.unknown.push(e.source || 'triệu hồi'); out.warnings.push('Triệu hồi cần mã token (ví dụ token_10000_silent_healrb).'); continue; }
      forge.summon = { tokenId, count: e.count, share: ratio(e.share || 0) };
      continue;
    }
    forge.effects.push({ kind: e.kind, amount: e.amount, chance: e.chance ?? 1 });
  }
  // [FORGE] Non-combat sale chances also bind an auto-filled index: the card shows the authored chance
  // scaled by live layers, the same min(1, …) the runtime uses (richText caps `prob` keys at 1).
  for (const m of forge.meta || []) {
    if (!isSaleChanceKind(m?.kind)) continue;
    const key = m.kind === 'sellCoinChance' ? 'sell_coin_prob'
      : m.kind === 'sellItemChance' ? 'sell_item_prob'
        : m.kind === 'sellChessChance' ? 'sell_chess_prob'
          : `sell_tier${Number(m.tier) || 0}_prob`;
    const perKey = `${key}_per_stack`;
    bb[key] = (bb[key] || 0) + (Number(m.baseChance) || 0);
    if (m.perLayerChance != null) bb[perKey] = (bb[perKey] || 0) + (Number(m.perLayerChance) || 0);
    effectDescParams.push({
      index: paramIndex++, format: '0%', base: key,
      ...(m.perLayerChance != null ? { perStack: perKey } : {}),
    });
  }
  if (!forge.effects.length && !forge.summon && !Object.keys(bb).length && !forge.meta?.length) {
    out.warnings.push('Không tìm thấy hiệu ứng nào được hỗ trợ.'); return out;
  }

  const buffs = [{ key: 'bondforge:effect', bb, bbStr: { key: 'bondforge:effect' } }];
  out.bond = {
    bb, buffs, effectDescParams,
    // [FORGE] Preview follows the form's activation mode; the writer re-validates it in buildRecord.
    thresholdTemplate: opts.thresholdTemplate || 'count_threshold_upward',
    effectDesc: source,
    customForge: true,
    customForgeEffects: forge,
  };
  out.forge = forge;
  // A readable, DSL-shaped preview for the author. The executable form is `bond` (bb/buffs + customForgeEffects).
  out.dsl = out.effects.map((e) => {
    const when = e.kind === 'counter' ? `every ${e.count} ${e.metric === 'kill' ? 'kill' : 'HP lost'}`
      : e.kind === 'layerStat' ? `every ${e.step} alliance layers (${e.mode})`
        : e.kind === 'statChance' ? 'per layer' : e.kind === 'crit' ? 'on attack'
          : (e.trigger === 'passive' ? 'always' : e.trigger);
    let action;
    if (e.kind === 'counter') action = { counter: { ...e } };
    else if (e.kind === 'layerStat') action = {
      layerStat: {
        mode: e.mode, step: e.step, stats: e.stats, amount: e.amount, percent: e.percent, bondIds: e.bondIds,
      },
    };
    else if (e.kind === 'stat') action = {
      buff: { mods: { [STATS[e.stat].mod]: e.base || e.perLayer || e.reduction || e.bonus } },
      ...(e.perLayer ? { perLayer: e.perLayer } : {}),
      ...(e.duration ? { duration: e.duration } : {}),
    };
    else if (e.kind === 'statChance') action = { statChance: { stat: e.stat, chance: e.chance, amount: e.amount } };
    else if (e.kind === 'crit') action = { crit: { chance: e.chance, mul: e.mul } };
    else action = { ...e };
    return { when, do: [action] };
  });
  for (const e of forge.meta || []) out.dsl.push({ when: `every ${e.layer} layers`, do: [{ nonCombat: e }] });
  out.ok = true;
  return out;
}

/**
 * [FORGE] Non-combat grammar. Every number comes from the author's text; an unrecognised line is reported.
 * The keys mirror shipped, sourced behaviour: `bond_layer_gain_coin {layer,count}` pays funds per layers
 * (data/bonds.json visiShip/miraShip, server/sim/content/bonds/addon/meta.js:45-64); same-shop-tier rewards
 * use `ctx.rollChess({tier})` / `ctx.rollItem({tier})` (server/match/builtinMeta.js:194-200,
 * server/match/match/spDraft.js:203-237) with `ctx.shopLevel()` as that tier.
 */
export function compileNonCombat(text) {
  const source = String(text ?? '').trim();
  const out = { ok: false, effects: [], dsl: [], warnings: [], unknown: [] };
  if (!source) { out.warnings.push('Chưa nhập hiệu ứng không chiến đấu.'); return out; }
  const chanceWords = /\b(?:xac\s*suat|ti\s*le|ty\s*le|chance|rate)\b/;
  const coinWords = /\b(?:tien|coin|funds?|money|vang|gold)\b/;
  const itemWords = /\b(?:vat\s*pham|item|equipment)\b/;
  const chessWords = /\b(?:nhan\s*vat|chess|char|operator|character)\b/;
  const saleWords = /\b(?:ban\s*(?:nhan\s*vat|chess|char|operator|character)|sell\s*(?:chess|operator|character))\b/;
  const sameTierWords = /\b(?:cung\s*cap\s*cua\s*hang|same\s*(?:shop\s*)?tier)\b/;
  const fixedTierOf = (s) => Number(/\b(?:cap|tier)\s*(\d+)\b/i.exec(s)?.[1]);

  // [FORGE] One authored "Mỗi lớp +Y% xác suất" belongs to EVERY sale chance still missing its per-layer part.
  // A 100% coin chance keeps the value but the runtime's min(1, …) makes it a no-op; the 50% / 1% rewards grow.
  const attachPerLayer = (line) => {
    const ps = allPct(line);
    const targets = out.effects.filter((e) => isSaleChanceKind(e.kind) && e.perLayerChance == null);
    if (!ps.length || negativePct(line) || !targets.length) return false;
    for (const e of targets) { e.perLayerChance = ps[0]; e.source += `. ${line}`; }
    return true;
  };

  // [FORGE] A sale sentence may list several comma-separated rewards; each clause needs its own chance and count.
  // Later clauses inherit the "Bán nhân vật có … xác suất" opener, so a bare "50% …" is still one authored chance.
  const saleClause = (clause) => {
    const ps = allPct(clause);
    if (!ps.length || negativePct(clause)) return null;
    const countOf = (reward) => Number(new RegExp(
      `(?:nhan|gain|receive|them|get)(?:\\s+them)?\\s*(\\d+)\\s*(?:${reward})\\b`, 'i',
    ).exec(clause)?.[1]);
    const base = { baseChance: ps[0], perLayerChance: null, source: clause };
    if (coinWords.test(clause)) {
      const count = countOf('tien|coin|funds?|money|vang|gold');
      return Number.isInteger(count) && count > 0 ? { kind: 'sellCoinChance', ...base, count } : null;
    }
    if (itemWords.test(clause)) {
      const count = countOf('vat\\s*pham|item|equipment');
      return Number.isInteger(count) && count > 0 && sameTierWords.test(clause)
        ? { kind: 'sellItemChance', ...base, count } : null;
    }
    if (chessWords.test(clause)) {
      const count = countOf('nhan\\s*vat|chess|char|operator|character');
      if (!Number.isInteger(count) || count <= 0) return null;
      // "cùng cấp cửa hàng" uses the live shop tier; a written "cấp 6" is that exact authored tier.
      const tier = fixedTierOf(clause);
      if (Number.isInteger(tier) && tier > 0 && !sameTierWords.test(clause)) {
        return { kind: 'sellFixedTierChance', ...base, count, tier };
      }
      if (sameTierWords.test(clause)) return { kind: 'sellChessChance', ...base, count };
    }
    return null;
  };

  for (const raw of normalize(source).split('.')) {
    const normalizedLine = raw.trim(); // decimals are still shielded here, so a comma split cannot cut 0,1%
    const line = restore(normalizedLine);
    if (!line) continue;

    // [FORGE] Sale bonus: "Bán nhân vật có 10% xác suất nhận thêm 2 tiền. Mỗi lớp +1% xác suất."
    // The chance line may be written separately or in the same sentence; both percentages are authored.
    if (perLayerOf(line) && chanceWords.test(line) && !saleWords.test(line)) {
      if (attachPerLayer(line)) continue;
      out.unknown.push(line);
      continue;
    }
    if (saleWords.test(line) && (chanceWords.test(line) || allPct(line).length)) {
      const clauses = normalizedLine.split(/\s*,\s*/).map((c) => restore(c.trim())).filter(Boolean);
      let parsed = 0;
      for (const clause of clauses) {
        if (perLayerOf(clause) && (chanceWords.test(clause) || allPct(clause).length)) {
          if (attachPerLayer(clause)) continue;
          out.unknown.push(clause);
          continue;
        }
        const effect = saleClause(clause);
        if (effect) { out.effects.push(effect); parsed++; continue; }
        if (allPct(clause).length) out.unknown.push(clause);
      }
      if (parsed) continue;
    }

    // Layer milestones: every number still comes from the author's sentence.
    const layer = Number(/\b(?:moi|every)\s*(\d+)\s*(?:lop|tang|layer|stack)\b/i.exec(line)?.[1]);
    if (!Number.isInteger(layer) || layer <= 0) { out.unknown.push(line); continue; }
    const kind = itemWords.test(line) ? 'randomItem'
      : chessWords.test(line) ? 'randomChess'
        : coinWords.test(line) ? 'coin' : null;
    if (!kind) { out.unknown.push(line); continue; }
    const count = kind === 'coin'
      ? Number(/(?:nhan|gain|receive|them|get)?\s*(\d+)\s*(?:tien|coin|funds?|money|vang|gold)\b/i.exec(line)?.[1])
      : Number(/(?:nhan|gain|receive|them|get)?\s*(\d+)\s*(?:nhan\s*vat|vat\s*pham|chess|operator|character|char|item|equipment)\b/i.exec(line)?.[1]);
    if (!Number.isInteger(count) || count <= 0) { out.unknown.push(line); continue; }
    // A random reward is only authorable as "same shop tier"; other pools would need a source and an id.
    if (kind !== 'coin' && !sameTierWords.test(line)) {
      out.unknown.push(line); continue;
    }
    out.effects.push({ kind, layer, count, source: line });
  }
  // A sale sentence without an authored per-layer percentage is incomplete: report it, never fill 0 in silently.
  const incomplete = out.effects.filter((e) => isSaleChanceKind(e.kind) && e.perLayerChance == null);
  for (const e of incomplete) out.unknown.push(e.source);
  out.effects = out.effects.filter((e) => !incomplete.includes(e));
  if (out.unknown.length) out.warnings.push(`Không hiểu ${out.unknown.length} câu hiệu ứng không chiến đấu; chỉ dạng "Mỗi N lớp …" và "Bán nhân vật … xác suất …" (tiền / vật phẩm hoặc nhân vật cùng cấp cửa hàng / nhân vật cấp N) với "Mỗi lớp +Y% xác suất" được sinh mã.`);
  if (!out.effects.length) out.warnings.push('Không tìm thấy hiệu ứng không chiến đấu được hỗ trợ.');
  out.dsl = out.effects.map((e) => ({
    when: isSaleChanceKind(e.kind) ? 'on chess sold' : `every ${e.layer} layers`,
    do: [{ nonCombat: e }],
  }));
  out.ok = out.effects.length > 0;
  return out;
}

/** Compile both form fields into one record. The combined warnings/unknown keep the UI honest. */
export function compileBond({
  combat = '', nonCombat = '', tokenId = '', thresholdTemplate, allies = [], selectedAlliances = [], selfBond = null,
} = {}) {
  const nc = nonCombat.trim() ? compileNonCombat(nonCombat) : { ok: true, effects: [], warnings: [], unknown: [] };
  const c = compileEffect(combat, {
    tokenId, meta: nc.effects, thresholdTemplate, allies, selectedAlliances, selfBond,
  });
  return {
    ...c,
    warnings: [...(c.warnings || []), ...nc.warnings],
    unknown: [...(c.unknown || []), ...nc.unknown],
    nonCombat: nc,
  };
}

/** Give each level's own description global `{i}` numbers without changing its local tier payload. */
function reindexDescription(text, map) {
  return String(text ?? '').replace(/\{(\d{1,2})(:([^{}]{1,12}))?\}/g, (whole, idx, suffix = '', fmt = '') => {
    const next = map.get(Number(idx));
    return next == null ? whole : `{${next}${suffix || (fmt ? `:${fmt}` : '')}}`;
  });
}

/**
 * [FORGE] Compile one text pair per alliance level. A threshold list such as `3,6,9` means three independently
 * authored levels. The default `cumulative` mode activates levels 1..k when live tier k is reached (like a shipped
 * bond whose per-stack keys keep growing); the author can instead pick `highest` so only the highest reached level
 * applies. Nothing here invents a number: an empty level contributes no effect, and a sentence the closed grammar
 * cannot read is reported in `unknown`.
 *
 * The record's display blackboard keys are suffixed (`base_atk_t2`) so each level's placeholder shows that level's
 * authored number without colliding. `customForgeEffects.tierEffects` keeps UNSUFFIXED per-level payloads; the
 * runtime merges those by live tier. Every level is represented, including a blank/failed one, so the array indexes
 * always match the author's classification.
 */
export function compileLeveledBond({
  levels = [], tokenId = '', thresholdTemplate, allies = [], selectedAlliances = [], selfBond = null,
  tierEffectMode = 'cumulative',
} = {}) {
  const rows = Array.isArray(levels) ? levels : [];
  // [FORGE] The UI offers exactly these two author-side modes; an absent or unrecognised value keeps the shipped
  // cumulative behaviour so an old preview or API caller cannot silently change an existing bond.
  const mode = tierEffectMode === 'highest' ? 'highest' : 'cumulative';
  const out = { ok: false, levels: [], bond: {}, forge: {}, dsl: [], warnings: [], unknown: [] };
  if (!rows.length) {
    out.warnings.push('Chưa nhập mô tả hiệu ứng cho cấp nào.');
    return out;
  }
  const bb = {};
  const effectDescParams = [];
  const effects = [];
  const meta = [];
  const summons = [];
  const tierEffects = [];
  const levelTexts = [];
  const descriptions = [];
  let paramIndex = 0;

  for (const [i, row] of rows.entries()) {
    const tier = i + 1;
    const suffix = `_t${tier}`;
    const threshold = Number.isInteger(row?.threshold) && row.threshold > 0 ? row.threshold : null;
    const combat = String(row?.combat ?? row?.effect ?? '').trim();
    const nonCombat = String(row?.nonCombat ?? row?.effectMeta ?? '').trim();
    const localText = [combat, nonCombat].filter(Boolean).join('\n');
    const scope = row?.scope === 'field' ? 'field' : 'members';
    const description = String(row?.description || '').trim();
    levelTexts.push({ threshold, combat, nonCombat, scope, description });
    const entry = { minTier: tier, threshold, scope, bb: {}, effects: [], meta: [], summon: null, effectDesc: '', effectDescParams: [] };
    // An empty authored row is a deliberate no-op level, not a compiler error.
    if (!combat && !nonCombat) {
      tierEffects.push(entry);
      out.levels.push({ minTier: tier, threshold, ok: true, effects: [], meta: [], unknown: [] });
      continue;
    }
    const c = compileBond({ combat, nonCombat, tokenId, thresholdTemplate, allies, selectedAlliances, selfBond });
    out.levels.push({
      minTier: tier, threshold, ok: c.ok,
      effects: c.effects || [], meta: c.nonCombat?.effects || [], unknown: c.unknown || [],
    });
    for (const w of c.warnings || []) out.warnings.push(`Cấp ${tier}: ${w}`);
    for (const u of c.unknown || []) out.unknown.push(`Cấp ${tier}: ${u}`);
    if (!c.ok) {
      // Keep the level in the array; its payload is a no-op, so reaching this tier never shifts later levels.
      tierEffects.push(entry);
      continue;
    }

    entry.bb = { ...(c.bond.bb || {}) };
    for (const [k, v] of Object.entries(c.bond.bb || {})) bb[`${k}${suffix}`] = v;
    const localParams = [];
    const indexMap = new Map();
    for (const p of c.bond.effectDescParams || []) {
      const globalIndex = paramIndex++;
      indexMap.set(p.index, globalIndex);
      effectDescParams.push({
        ...p, index: globalIndex,
        ...(p.base ? { base: `${p.base}${suffix}` } : {}),
        ...(p.perStack ? { perStack: `${p.perStack}${suffix}` } : {}),
      });
      localParams.push({ ...p });
    }
    entry.effectDescParams = localParams;
    const displayText = description || localText;
    entry.effectDesc = displayText;
    entry.scope = scope;
    entry.bbScope = scope;
    entry.effects = (c.bond.customForgeEffects?.effects || [])
      .map((e) => {
        const base = { ...e, scope, minTier: tier };
        // `threshold` is the alliance tier for normal effects; `subLayer` has its own sub-layer `threshold`
        // (points per conversion). Keep it and expose the alliance tier as `allianceThreshold`.
        if (e.kind === 'subLayer') return { ...base, allianceThreshold: threshold };
        return { ...base, threshold };
      });
    entry.meta = (c.bond.customForgeEffects?.meta || [])
      .map((e) => ({ ...e, minTier: tier, threshold }));
    entry.summon = c.bond.customForgeEffects?.summon
      ? { ...c.bond.customForgeEffects.summon, minTier: tier, threshold } : null;
    effects.push(...entry.effects);
    meta.push(...entry.meta);
    if (entry.summon) summons.push(entry.summon);
    tierEffects.push(entry);
    descriptions.push(reindexDescription(displayText, indexMap));
    out.dsl.push({ when: `tier ${tier}${threshold != null ? ` (${threshold})` : ''}`, do: c.dsl || [] });
  }

  if (!effects.length && !meta.length && !summons.length) {
    out.warnings.push('Không tìm thấy hiệu ứng nào được hỗ trợ.');
    return out;
  }
  const forge = {
    effects, meta, summons,
    // `summon` is kept for the single-level records older previews already carry.
    summon: summons[0] || null,
    tierEffectMode: mode,
    tierEffects,
    levelTexts,
  };
  out.bond = {
    bb,
    buffs: [{ key: 'bondforge:effect', bb, bbStr: { key: 'bondforge:effect' } }],
    effectDescParams,
    thresholdTemplate: thresholdTemplate || 'count_threshold_upward',
    effectDesc: descriptions.join('\n'),
    customForge: true,
    customForgeEffects: forge,
  };
  out.forge = forge;
  out.ok = true;
  return out;
}

export default compileEffect;
