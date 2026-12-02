// shared/forge-counter-grammar.js — [FORGE] the Vietnamese counter wording shared by both Forge tools.
//
// This is author-facing grammar, not an official rule. Both compilers receive already-normalised text
// (lower case, no diacritics); every number returned here was written in the author's sentence.
// [ASSUMED] user OK 2026-11-28: no shipped record covers HP-loss / kill counters driving stats or layers
// through a Forge-only handler; the wording and the runtime fields are tool conventions, never sourced data.
// [ASSUMED] user OK 2026-11-28: stat scaling by layers ADDED after a round / during a battle is Forge-only wording too.

export const FORGE_COUNTER_KEY = 'forge_gar_event_counter_gain'; // i18n-ignore
export const FORGE_LAYER_ROUND_KEY = 'forge_gar_event_round_layer_stat'; // i18n-ignore
export const FORGE_LAYER_BATTLE_KEY = 'forge_gar_event_battle_layer_stat'; // i18n-ignore

const BATTLE_PREFIX = /^<?\s*(?:in\s+battle|khi\s+vao\s+tran|trong\s+(?:tran(?:\s+dau)?|vong\s+dau))\s*>?[\s,]*/;
const ROUND_PREFIX = /^(?:sau\s+moi\s+vong|moi\s+vong)\b[\s,]*/;
const HP_LOST_METRIC = /^(?:cu\s+moi|moi)\s+(\d+)\s*(?:diem\s*)?hp\s+(?:da\s+mat|mat|ton\s+that|bi\s+mat|ton\s+thuong)\b/;
const KILL_METRIC = /^(?:cu\s+moi|moi)\s+(\d+)\s+(?:don\s+vi|ke\s+dich)\s+(?:bi\s+danh\s+bai|bi\s+tieu\s+diet|da\s+tieu\s+diet)\b/;
// `Khi tiêu diệt địch bằng kỹ năng` is a kill counter with `count=1`; `killSource` records that the kill was by skill.
const SKILL_KILL_METRIC = /^khi\s+tieu\s+diet\s+(?:ke\s+dich|don\s+vi|dich)(?:\s+bang\s+(?:ky\s+nang|ki\s+nang|skill))\s*,?/;
const IDLE_EXPIRE = [
  /huy\s+bo\s+sau\s+khi\s+khong\s+o\s+trang\s+thai\s+giao\s+tranh\s*(?:trong)?\s+(\d+(?:\.\d+)?)\s+giay\b/,
  /huy\s+bo\s+sau\s+(\d+(?:\.\d+)?)\s+giay\s+khong\s+(?:o\s+trang\s+thai\s+)?giao\s+tranh\b/,
  /khong\s+(?:o\s+trang\s+thai\s+)?giao\s+tranh\s+trong\s+(\d+(?:\.\d+)?)\s+giay\s+thi\s+huy\s+bo\b/,
];

export const STAT_WORD = /\b(?:atk|hp|def|res|khang\s+phap|aspd|toc\s+do\s+tan\s+cong)\b/;
export const LAYER_COUNT = /\+?\s*(\d+)\s+tang\b/;

const positiveInt = (digits) => {
  if (!/^\d+$/.test(String(digits ?? ''))) return null;
  const n = Number(digits);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};
const positiveNumber = (digits) => {
  if (!/^\d+(?:\.\d+)?$/.test(String(digits ?? ''))) return null;
  const n = Number(digits);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** Read the optional in-battle prefix and one counter variable from the start of the line. */
export function parseCounterMetric(text) {
  const body = String(text ?? '').replace(BATTLE_PREFIX, '');
  const hp = HP_LOST_METRIC.exec(body);
  if (hp) return { metric: 'hp_lost', count: positiveInt(hp[1]), rest: body.slice(hp[0].length) };
  const kill = KILL_METRIC.exec(body);
  if (kill) return { metric: 'kill', count: positiveInt(kill[1]), rest: body.slice(kill[0].length) };
  const skillKill = SKILL_KILL_METRIC.exec(body);
  if (skillKill) return { metric: 'kill', count: 1, rest: body.slice(skillKill[0].length), killSource: 'skill' };
  return null;
}

/** Every delay comes from the sentence; `tạm thời` without one cannot be implemented. */
export function parseIdleExpire(text) {
  const key = String(text ?? '');
  for (const pattern of IDLE_EXPIRE) {
    const found = pattern.exec(key);
    if (!found) continue;
    return { phrase: found[0], seconds: positiveNumber(found[1]) };
  }
  return null;
}

/** Parse the stat words after a counter; only ATK / HP / DEF % and ASPD are supported. */
export function parseCounterStat(rest) {
  if (/\bhoi\b/.test(rest)) return { error: 'healing from a counter has no Forge handler; write an ATK / HP / DEF percentage instead' };
  let tail = String(rest ?? '').replace(/^[\s,]*/, '').replace(/[\s,]+$/, '')
    .replace(/^(?:dac\s+vu\s*nay|ban\s+than|this\s+operator)[\s,]+/, '')
    .replace(/^(?:nhan|tang\s+them|tang|duoc\s+tang|duoc)[\s,]+/, '');
  let raw;
  let mark;
  let statsText;
  const amountFirst = /^\+?\s*(\d+(?:\.\d+)?)\s*(%?)\s*([a-z\s\/]+)$/.exec(tail);
  if (amountFirst) {
    [, raw, mark, statsText] = amountFirst;
  } else {
    const statFirst = /^([a-z\s\/]+?)\s*\+\s*(\d+(?:\.\d+)?)\s*(%?)$/.exec(tail);
    if (!statFirst) return null;
    [, statsText, raw, mark] = statFirst;
  }
  const percent = mark === '%';
  const stats = [];
  const t = statsText.replace(/\bva\b/g, ' ');
  if (/\batk\b/.test(t)) stats.push('atk');
  if (/\bhp\b/.test(t)) stats.push('hp');
  if (/\bdef\b/.test(t)) stats.push('def');
  if (/\b(?:res|khang\s+phap)\b/.test(t)) stats.push('res');
  if (/\b(?:aspd|toc\s+do\s+tan\s+cong)\b/.test(t)) stats.push('aspd');
  const clean = t.replace(/\b(?:atk|hp|def|res|khang\s+phap|aspd|toc\s+do\s+tan\s+cong|va)\b/g, ' ')
    .replace(/[\s%\/]+/g, '').length === 0;
  const amount = percent ? positiveInt(raw) : positiveNumber(raw);
  if (!stats.length || !clean || amount == null
    || (percent && (stats.includes('aspd') || stats.includes('res')))
    || (!percent && stats.some((s) => !['aspd', 'res'].includes(s)))) {
    return { error: 'unrecognized counter stat; only ATK / HP / DEF %, RES flat and ASPD are supported' };
  }
  return { stats, amount, percent };
}

// -------------------------------------------------------------------------------------------------------------------
// Alliance-layer stat wording. `current` maps to the shipped attrByBond reader; the other three modes are
// [ASSUMED] user OK 2026-11-28 Forge-only variables. Every step, percent and flat value comes from the sentence.
// -------------------------------------------------------------------------------------------------------------------

const LAYER_STEP = /^(?:cu\s+moi|moi)\s+(\d+)\s+tang\b/;
const ROUND_GAIN = /\bduoc\s+cong\s+(?:them|vao)\b/;
const BATTLE_GAIN = /\bduoc\s+cong\s+them\s+trong\s+(?:tran(?:\s+dau)?|vong\s+dau)\b/;
const PERMANENT = /\b(?:vinh\s+vien|permanent|luon\s+luon)\b/;
const ROUND_ONLY = /\b(?:trong\s+vong\s+nay|chi\s+trong\s+vong|trong\s+vong\s+tiep\s+theo|tam\s+thoi\s+trong\s+vong|this\s+round\s+only)\b/;
const MODE_PHRASES = /\b(?:duoc\s+cong\s+them\s+trong\s+vong\s+nay|duoc\s+cong\s+them\s+trong\s+(?:tran(?:\s+dau)?|vong\s+dau)|duoc\s+cong\s+them|duoc\s+cong\s+vao|chi\s+trong\s+vong\s+tiep\s+theo|tam\s+thoi\s+trong\s+vong|vinh\s+vien|permanent|luon\s+luon)\b/g;

/**
 * Read one authored alliance-layer sentence. Returns `{mode, step, rest}` with modes:
 *   current   — `Cứ mỗi M Tầng Liên minh [X] …` (total layers, shipped reader)
 *   permanent — round gains that stay counted (the persistent total)
 *   round     — layers gained in this round, only for this round's battle
 *   battle    — layers gained during the current battle
 * A round-gain line without an explicit duration word is rejected instead of being given a guessed meaning.
 */
export function parseLayerStatMetric(text) {
  const body = String(text ?? '').trim();
  const round = ROUND_PREFIX.exec(body);
  const battlePrefix = BATTLE_PREFIX.exec(body);
  const cursor = body.slice((round || battlePrefix)?.[0].length ?? 0);
  const step = LAYER_STEP.exec(cursor);
  if (!step) return null;
  const count = positiveInt(step[1]);
  if (count == null) return { error: 'layer step must be a positive integer from the text' };
  const battleGain = BATTLE_GAIN.test(body);
  const roundGain = ROUND_GAIN.test(body) && (!!round || /\b(?:sau\s+moi\s+vong|moi\s+vong)\b/.test(body));
  let mode;
  if (battleGain && !roundGain && !PERMANENT.test(body)) mode = 'battle';
  else if (roundGain && !battleGain) {
    if (ROUND_ONLY.test(body)) mode = 'round';
    else if (PERMANENT.test(body)) mode = 'permanent';
    else return { error: 'a round layer-gain line needs “chỉ trong vòng tiếp theo” or “vĩnh viễn” in the sentence' };
  } else if (!battleGain && !roundGain && /\blien\s+minh\b/.test(body)) mode = 'current';
  else return null;
  return { mode, step: count, rest: cursor.slice(step[0].length), phrase: body };
}

/** The authored stat clause after a layer metric: ATK / HP / DEF % or a flat ASPD number. */
export function parseLayerStatTail(rest) {
  let tail = String(rest ?? '').replace(MODE_PHRASES, ' ').replace(/\[[^\]]*\]/g, ' ');
  const comma = tail.lastIndexOf(',');
  if (comma >= 0) tail = tail.slice(comma + 1);
  tail = tail.replace(/^[\s,]+/, '').replace(/[\s,]+$/, '')
    .replace(/^(?:dac\s+vu\s+nay|ban\s+than|this\s+operator)[\s,]+/, '')
    .replace(/^(?:nhan|tang|duoc\s+tang|duoc)[\s,]+/, '');
  let raw;
  let mark;
  let statsText;
  const amountFirst = /^\+?\s*(\d+(?:\.\d+)?)\s*(%?)\s+([a-z\s\/]+?)\s*$/.exec(tail);
  if (amountFirst) {
    [, raw, mark, statsText] = amountFirst;
  } else {
    const statFirst = /^([a-z\s\/]+?)\s*\+\s*(\d+(?:\.\d+)?)\s*(%?)\s*$/.exec(tail);
    if (!statFirst) return { error: 'unrecognized layer stat clause; only ATK / HP / DEF % and ASPD are supported' };
    [, statsText, raw, mark] = statFirst;
  }
  const percent = mark === '%';
  const stats = [];
  const t = statsText.replace(/\bva\b/g, ' ');
  if (/\batk\b/.test(t)) stats.push('atk');
  if (/\bhp\b/.test(t)) stats.push('hp');
  if (/\bdef\b/.test(t)) stats.push('def');
  if (/\b(?:aspd|toc\s+do\s+tan\s+cong)\b/.test(t)) stats.push('aspd');
  const clean = t.replace(/\b(?:atk|hp|def|aspd|toc\s+do\s+tan\s+cong|va)\b/g, ' ')
    .replace(/[\s%\/]+/g, '').length === 0;
  const amount = percent ? positiveInt(raw) : positiveNumber(raw);
  if (!stats.length || !clean || !amount
    || (percent && stats.includes('aspd'))
    || (!percent && stats.some((s) => s !== 'aspd'))) {
    return { error: 'unrecognized layer stat clause; only ATK / HP / DEF % and ASPD are supported' };
  }
  return { stats, amount, percent };
}

export { positiveInt, positiveNumber };
