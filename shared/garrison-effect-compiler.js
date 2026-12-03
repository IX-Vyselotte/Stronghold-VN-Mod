// shared/garrison-effect-compiler.js — [FORGE] compile Operator Forge garrison text into records.
//
// [FORGE] The Vietnamese wording handled here is authored UI text, not an official rule. Record shapes come from
// data/garrisons.json: garrison_03_a (GAIN_BUFF, eventType IN_BATTLE, bb.atk 1.2 for "攻击力和生命值+20%"),
// garrison_05_a / garrison_07_a / garrison_11_a (act1autochess_gar_eff_attrByBond, bb.divide_num + bb.atk or
// bb.attack_speed, bbStr.key + bbStr.bond_id), and garrison_35_a (SERVER_ADD_BOND, eventType SERVER_GAIN,
// bb.count, bbStr.bond). The accepted Vietnamese lines follow those shipped translations, e.g.
// "+20% ATK và HP", "Cứ mỗi 3 Tầng ... Liên minh [Yan], Đặc vụ này nhận +1% ATK" and
// "<When obtained> +5 Tầng cho Liên minh [Yan] ... (không cần các Liên minh đang hoạt động)".
// Runtime readers: server/sim/content/garrisons/battle.js (GAIN_BUFF, attrByBond) and
// server/sim/content/garrisons/meta.js (SERVER_ADD_BOND, requireActiveOf: 无需激活 / 已激活).
//
// Plain ESM: imported by the Node server and the browser forge page; no Node APIs, clocks or randomness.

// [ASSUMED] user OK 2026-11-28: Forge-only counter-driven stat / layer handlers have no official garrison record.
// The wording parser is shared with the Bond Forge so both tools accept the same authored sentences.
import {
  FORGE_COUNTER_KEY, FORGE_LAYER_BATTLE_KEY, FORGE_LAYER_ROUND_KEY, LAYER_COUNT, STAT_WORD,
  parseCounterMetric, parseIdleExpire, parseCounterStat, parseLayerStatMetric, parseLayerStatTail,
  positiveInt, positiveNumber,
} from './forge-counter-grammar.js';

const ATTR_BB = Object.freeze({ atk: 'atk', hp: 'max_hp', def: 'def', res: 'res', aspd: 'attack_speed' });
// [FORGE] Canonical Chinese labels for the authored stat names. They are code labels for the record, not
// translated rules: every number still comes from the author's sentence.
const ATTR_ZH = Object.freeze({ atk: '攻击力', hp: '生命值', def: '防御力', res: '法术抗性', aspd: '攻击速度' }); // i18n-ignore
const NO_ACTIVE = '无需激活'; // i18n-ignore; server/sim/content/garrisons/meta.js requireActiveOf
const ACTIVE = '已激活';      // i18n-ignore; server/sim/content/garrisons/meta.js requireActiveOf
const BOND_KEY = 'act1autochess_gar_eff_attrByBond'; // data/garrisons.json garrison_05_a.bbStr.key
// [FORGE] Consumed / accumulated metrics with an official record and an existing runtime handler. The Vietnamese words
// below are authored text; the record fields are taken from the cited shipped records, never from a guessed hook.
const SPENT_COIN_KEY = 'SERVER_ADD_BOND_ROUND_COIN_COST'; // data/garrisons.json garrison_121_a
const REFRESH_KEY = 'SERVER_ADD_REFRESH_CNT_MULTIPLIER_BOND_LAYER'; // data/garrisons.json garrison_122_a
const KILL_KEY = 'act1autochess_gar_event_selfkillenemy'; // data/garrisons.json garrison_38_a
const SKILL_USE_KEY = 'act1autochess_gar_event_useskill'; // data/garrisons.json garrison_42_a / garrison_43_a
const SP_RECOVERY_KEY = 'attr_common_global_buff'; // data/garrisons.json garrison_08_a
const FREE_REFRESH_KEY = 'SERVER_GAIN_FREE_REFRESH_COUNT'; // data/garrisons.json garrison_120_a
const ONCE_GOLD_KEY = 'SERVER_ONCE_GOLD'; // data/garrisons.json garrison_21_a
const INBOARD = 'character_target_inboard'; // server/match/effectsMeta.js skips hand pieces for these prep effects
/** Split sentences without breaking authored decimals such as the SP recovery rate in garrison_84_a. */
function splitLines(text) {
  return String(text ?? '')
    .replace(/(\d)\.(?=\d)/g, '$1\u0001')
    .split(/[.\r\n]+/)
    .map((line) => line.trim().replace(/\u0001/g, '.'));
}

const norm = (value) => String(value ?? '')
  .normalize('NFKD')
  .replace(/\p{M}/gu, '')
  .toLowerCase()
  .replace(/đ/g, 'd') // U+0111 is a letter, not d + a combining mark, so NFKD alone cannot fold it
  .replace(/\s+/g, ' ')
  .trim();

const escapeRe = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// [FORGE] Operator Forge sub-layer matching does NOT require Bond Forge `N số tầng Liên minh` /
// `với mỗi ngưỡng N điểm...`. The only required name is `subLayerName`. Bond Forge uses the full
// `SUB_LAYER_EXPR` in public/tools/bond-effect-compiler.js; this shared garrison parser is for Operator Forge.
// `M` is the authored number of sub-layers; it is not a `số tầng liên minh` threshold. No number is invented.
const SUB_LAYER_COUNT_EXPR = /\b(?:tang|cong them)\s+(\d+)\s+"([^"]+)"(?:\s+de\s+kich\s+hoat\s+"([^"]+)"(?:\s*\(([^)]+)\))?\s+trong\s+(\d+)\s+giay)?/i;

function parseGarrisonSubLayer(line, key) {
  const m = SUB_LAYER_COUNT_EXPR.exec(key);
  if (!m) return null;
  const subCount = positiveInt(m[1]);
  if (subCount == null) return { error: 'số tầng phụ phải là số nguyên dương' };
  const raw = String(line).replace(/\u0001/g, '.');
  const quoted = [...raw.matchAll(/"([^"]+)"/g)].map((x) => x[1].trim());
  const subLayerName = quoted[0] || m[2].trim();
  if (!subLayerName) return { error: 'sub-layer name must not be empty' };
  const effectName = m[3] ? (quoted[1] || m[3].trim()) : '';
  const effectDescMatch = /"([^"]+)"\s*\(([^)]+)\)\s*trong\s+(\d+)/i.exec(raw);
  const effectDesc = m[4] ? (effectDescMatch?.[2]?.trim() || m[4].trim()) : '';
  const duration = m[5] ? positiveInt(m[5]) : null;
  if (effectName && duration == null) return { error: 'thời gian hiệu ứng phụ phải là số nguyên dương' };
  const source = raw;
  return {
    kind: 'subLayer',
    actionDesc: (/operator\s*\(([^)]+)\)/i.exec(raw)?.[1] || '').trim() || null,
    subCount,
    subLayerName,
    effectName: effectName || null,
    effectDesc: effectDesc || null,
    duration,
    source,
    descCanonical: source,
  };
}

/** A name must stand on its own, not be a prefix of a hand-typed id such as yanShip. */
const hasName = (text, key) => {
  const k = norm(key);
  if (!k) return false;
  return new RegExp(`(?:^|[^A-Za-z0-9_])${escapeRe(k)}(?![A-Za-z0-9_])`).test(text);
};

const optionsOf = (allies) => (Array.isArray(allies) ? allies : [])
  .filter((a) => a && typeof a.id === 'string' && a.id);

const nameKeysOf = (a, { allowIdLike = false } = {}) => [a.name, a.label, a.desc].filter((n) => {
  const k = norm(n);
  // A hand-typed id in bare text is never an alliance name; a bracketed `[Name]` is an explicit
  // name reference, so allow a localized label that happens to normalize the same as the id.
  return k && (allowIdLike || k !== norm(a.id));
});

const bondZh = (chosen) => chosen.map((a) => `【${a.name || a.id}】`).join('');

/** Parse the stat words after a shipped-style `+N% ATK và HP` / `+1 ASPD` clause. */
function parseStats(tail) {
  const t = norm(tail).replace(/\bva\b/g, ' ');
  const stats = [];
  if (/\batk\b/.test(t)) stats.push('atk');
  if (/\bhp\b/.test(t)) stats.push('hp');
  if (/\bdef\b/.test(t)) stats.push('def');
  if (/\b(?:aspd|toc\s+do\s+tan\s+cong)\b/.test(t)) stats.push('aspd');
  const extra = t.replace(/\b(?:atk|hp|def|aspd|toc\s+do\s+tan\s+cong|va)\b/g, ' ')
    .replace(/[\s%\/]+/g, '');
  return { stats, clean: extra.length === 0 };
}

const statZh = (stats) => stats.map((s) => ATTR_ZH[s]).join('和');

function statBb(stats, amount, percent, base = 0) {
  const bb = {};
  for (const s of stats) bb[ATTR_BB[s]] = s === 'aspd' || !percent ? amount : base + amount / 100;
  return bb;
}

// [FORGE] Counter variables are parsed by shared/forge-counter-grammar.js; the sourced kill → Alliance layers
// wording below still maps to its shipped handler, while the other combinations use the Forge-only handler.
/**
 * [FORGE] Resolve the `[Name]` / core-alliance words of one shipped-style sentence against `allies`. Every id comes
 * from that authoritative list; a name shared by two alliances is returned as candidates, never picked by guesswork.
 */
export function resolveAllianceNames(text = '', allies = []) {
  const optionList = optionsOf(allies);
  const found = [];
  const candidates = [];
  const unresolved = [];
  const add = (a, matched) => {
    if (found.some((x) => x.id === a.id)) return;
    found.push({ id: a.id, name: String(a.name || a.id), matched });
  };
  const addCandidate = (a, matched) => {
    if (candidates.some((x) => x.id === a.id)) return;
    candidates.push({ id: a.id, name: String(a.name || a.id), matched });
  };
  if (/lien\s+minh\s+cot\s+loi/.test(norm(text))) {
    for (const a of optionList.filter((x) => x.core)) add(a, '核心盟约'); // i18n-ignore
  }
  for (const [, raw] of String(text).matchAll(/\[([^\]]+)\]/g)) {
    const name = raw.trim();
    const key = norm(name);
    const matches = optionList.filter((a) => nameKeysOf(a, { allowIdLike: true }).some((n) => norm(n) === key));
    if (matches.length === 1) add(matches[0], name);
    else if (matches.length > 1) for (const a of matches) addCandidate(a, name);
    else unresolved.push(name);
  }
  return {
    alliances: found, candidates, unresolved,
    ok: found.length > 0 && candidates.length === 0 && unresolved.length === 0,
  };
}

const allianceProblem = (r) => [
  ...(r.candidates.length ? [`ambiguous alliance name: ${r.candidates.map((c) => c.matched).join(', ')}`] : []),
  ...(r.unresolved.length ? [`alliance name not in loaded data: ${r.unresolved.join(', ')}`] : []),
  ...(r.alliances.length ? [] : ['alliance is required for this effect']),
].join('; ');

/** Only ids already present in the authoritative /meta list can disambiguate a name. */
const selectedIdsOf = (value, allies) => {
  const known = new Set(optionsOf(allies).map((a) => a.id));
  const values = Array.isArray(value) ? value : [value];
  return [...new Set(values.map((v) => (typeof v === 'string' ? v : v?.id))
    .filter((id) => typeof id === 'string' && known.has(id)))];
};

/**
 * Resolve one authored line. Bracketed `[Name]` text wins over a bare name; a duplicate name is accepted only when the
 * dropdown (or an already-resolved line id) supplies one of its candidates. Nothing is picked by guesswork.
 */
function resolveLineAlliances(text, allies, selected = []) {
  const chosenIds = selectedIdsOf(selected, allies);
  const bracketed = resolveAllianceNames(text, allies);
  const named = resolveAllianceFromText(text, allies);
  const candidates = [...bracketed.candidates, ...named.candidates];
  const found = [];
  const problems = [];
  for (const a of bracketed.alliances) if (!found.some((x) => x.id === a.id)) found.push(a);
  // One explicit choice settles every candidate with that name; the other twins are not separate errors.
  const picked = bracketed.candidates.filter((c) => chosenIds.includes(c.id));
  if (picked.length === 1) {
    if (!found.some((x) => x.id === picked[0].id)) found.push(picked[0]);
  } else if (picked.length > 1) problems.push('multiple alliances chosen for one name');
  else for (const c of bracketed.candidates) problems.push(`ambiguous alliance name: ${c.matched}`);
  for (const name of bracketed.unresolved) problems.push(`alliance name not in loaded data: ${name}`);
  if (found.length || problems.length) return { alliances: found, problems, candidates };

  if (named.alliance && named.candidates.length === 1) {
    return { alliances: [named.alliance], problems: [], candidates };
  }
  if (named.candidates.length) {
    const picked = named.candidates.filter((c) => chosenIds.includes(c.id));
    if (picked.length === 1) return { alliances: picked, problems: [], candidates };
    problems.push(`ambiguous alliance name: ${named.candidates.map((c) => c.matched).join(', ')}`);
    return { alliances: [], problems, candidates };
  }
  return { alliances: [], problems: [], candidates };
}

/**
 * [FORGE] Compile authored lines. `allies` is the authoritative /api/operator-forge/meta bonds list; an alliance id
 * is only ever taken from that list, never parsed out of the text. `alliance` / `alliances` are already resolved ids
 * from the form. `warnings` / `unknown` hold `{ source, message|reason }` objects (`source: null` for warnings about
 * the call itself).
 */
export function compileGarrisonEffects({
  text = '', alliance = null, alliances = null, allianceLines = null, allies = [], label = '',
} = {}) {
  const warnings = [];
  const unknown = [];
  const effects = [];
  const dsl = [];
  const seen = new Set();

  const optionList = optionsOf(allies);
  const idValues = Array.isArray(alliances) && alliances.length
    ? alliances
    : (alliance != null ? [alliance] : []);
  const chosen = [];
  for (const value of idValues) {
    const id = typeof value === 'string' ? value : value?.id;
    const option = optionList.find((a) => a.id === id);
    if (option && !chosen.some((a) => a.id === option.id)) chosen.push(option);
    else if (id) warnings.push({ source: null, message: 'selected alliance id is not in the authoritative option list' });
  }
  const bondId = chosen[0]?.id || null;

  const fail = (source, reason) => unknown.push({ source, reason });
  const push = (effect, when, dslText = effect.descCanonical) => {
    effects.push(effect);
    dsl.push({ when, do: [dslText] });
  };

  const sourceLines = splitLines(text);
  for (let lineIndex = 0; lineIndex < sourceLines.length; lineIndex += 1) {
    const line = sourceLines[lineIndex];
    if (!line) continue;
    const key = norm(line);
    if (seen.has(key)) {
      warnings.push({ source: line, message: 'duplicate line ignored' });
      continue;
    }
    seen.add(key);

    // The readable DSL repeats what the author wrote after the trigger, never an invented effect label.
    const statement = line.includes(',') ? line.slice(line.indexOf(',') + 1).trim() : line;

    // The translator sends one resolved id set per authored line. Direct API callers may omit it and use the form's
    // single alliance instead. Every id is checked against the same authoritative option list before it is stored.
    const selected = Array.isArray(allianceLines?.[lineIndex]) ? allianceLines[lineIndex] : null;
    const lineChosen = [];
    let lineIdError = null;
    if (selected) {
      for (const value of selected) {
        const id = typeof value === 'string' ? value : value?.id;
        const foundOption = optionList.find((a) => a.id === id);
        if (!foundOption) lineIdError = 'selected alliance id is not in the authoritative option list';
        else if (!lineChosen.some((a) => a.id === foundOption.id)) lineChosen.push(foundOption);
      }
    } else {
      lineChosen.push(...chosen);
    }
    if (lineIdError) { fail(line, lineIdError); continue; }
    const lineOption = lineChosen[0] || null;
    const lineBondId = lineOption?.id || bondId;
    const lineDisplay = String(lineOption?.name || '');
    const resolvedNamed = () => {
      const named = resolveAllianceNames(line, optionList);
      return lineChosen.length ? { alliances: lineChosen, ok: true } : named;
    };

    // [FORGE] Sub-layer structure: translate before any shipped-record parsing; one line -> one subLayer effect.
    const subLayer = parseGarrisonSubLayer(line, key, lineBondId);
    if (subLayer) {
      if (subLayer.error) { fail(line, subLayer.error); continue; }
      push(subLayer, 'sub-layer', subLayer.source);
      continue;
    }

    // A shipped record with several clauses has several fields in one `bb`; splitting it here would change its
    // meaning. Ask for one authored effect per line instead of guessing how to merge them.
    if (key.includes(';')) {
      fail(line, 'multiple clauses in one line are not supported; write one effect per line');
      continue;
    }

    // [ASSUMED] user OK 2026-11-28: authored HP-loss / kill counters. Every number comes from the sentence; the handler
    // and its fields are Forge-only metadata. Sourced kill → Alliance layers still uses its shipped handler below.
    const counter = parseCounterMetric(key);
    if (counter) {
      if (counter.count == null) { fail(line, 'counter step must be a positive integer from the text'); continue; }
      const idle = parseIdleExpire(key);
      if (idle && idle.seconds == null) { fail(line, 'out-of-combat delay must be a positive number from the text'); continue; }
      const temporary = /tam\s+thoi/.test(key) || !!idle;
      const rest = counter.rest.replace(idle?.phrase ?? /$^/, ' ').replace(/\btam\s+thoi\b/g, ' ');
      const hasStat = STAT_WORD.test(rest);
      const hasLayer = LAYER_COUNT.test(rest);
      if (hasStat && hasLayer) { fail(line, 'one counter line cannot add a stat and Alliance layers together'); continue; }
      const stat = hasStat ? parseCounterStat(rest) : null;
      const layer = !hasStat && hasLayer ? LAYER_COUNT.exec(rest) : null;
      if (stat?.error) { fail(line, stat.error); continue; }
      if (!stat && !layer) { fail(line, 'a counter line needs an authored stat or Alliance layer target'); continue; }
      if (layer && temporary) { fail(line, 'out-of-combat cancellation applies to stat increases, not Alliance layers'); continue; }
      if (stat && temporary && !idle) { fail(line, 'a temporary stat increase needs an out-of-combat cancellation delay'); continue; }
      if (!stat && layer && !/dang\s+hoat\s+dong/.test(key)) {
        fail(line, 'the counter layer pattern requires active alliances (“đang hoạt động”)');
        continue;
      }
      // The sourced shape is deliberately left to the shipped branch below; a temporary variant is Forge-only.
      const sourcedKillLayer = counter.metric === 'kill' && !!layer && !temporary;
      if (!sourcedKillLayer) {
        const resolved = stat ? { alliances: [], ok: true } : resolvedNamed();
        if (!resolved.ok) { fail(line, allianceProblem(resolved)); continue; }
        const ids = resolved.alliances.map((a) => a.id).join(',');
        const metricPhrase = counter.metric === 'hp_lost'
          ? `每损失${counter.count}点生命` // i18n-ignore
          : `每击倒${counter.count}名敌人`; // i18n-ignore
        const bb = { metric_count: counter.count };
        const bbStr = { key: FORGE_COUNTER_KEY, metric: counter.metric };
        let descCanonical;
        if (stat) {
          Object.assign(bb, statBb(stat.stats, stat.amount, stat.percent));
          if (idle) bb.idle_expire = idle.seconds;
          bbStr.target = 'stat';
          const suffix = idle ? `（脱离战斗${idle.seconds}秒后移除）` : ''; // i18n-ignore
          descCanonical = `<战斗中>${metricPhrase}，本干员${statZh(stat.stats)}${ // i18n-ignore
            stat.percent ? `+${stat.amount}%` : `+${stat.amount}`}${suffix}`;
        } else {
          const add = positiveInt(layer[1]);
          if (add == null) { fail(line, 'layer count must be a positive integer from the text'); continue; }
          if (!resolved.alliances.length) { fail(line, 'alliance is required for this effect'); continue; }
          bb.bond_add_count = add;
          bbStr.target = 'layer';
          bbStr.bond_type = 'bond_by_id';
          bbStr.bond_id = ids;
          bbStr.bond_add_type = 'by_count';
          descCanonical = `<战斗中>${metricPhrase}，使${ACTIVE}的${bondZh(resolved.alliances)}层数+${add}`; // i18n-ignore
        }
        push({
          effectKey: FORGE_COUNTER_KEY, eventType: 'IN_BATTLE',
          bb, bbStr, descCanonical, source: line, trigger: 'battle',
        }, 'in battle', statement);
        continue;
      }
    }

    // [ASSUMED] user OK 2026-11-28: round-gained / battle-gained Alliance layers scaling a stat has no shipped
    // garrison record. `current` (total layers) falls through to the shipped attrByBond branch below.
    const layerStat = parseLayerStatMetric(key);
    if (layerStat?.error) { fail(line, layerStat.error); continue; }
    if (layerStat && layerStat.mode !== 'current') {
      const stat = parseLayerStatTail(layerStat.rest);
      if (stat?.error) { fail(line, stat.error); continue; }
      const resolved = resolvedNamed();
      if (!resolved.ok) { fail(line, allianceProblem(resolved)); continue; }
      if (!resolved.alliances.length) { fail(line, 'alliance is required for this effect'); continue; }
      const effectKey = layerStat.mode === 'battle' ? FORGE_LAYER_BATTLE_KEY : FORGE_LAYER_ROUND_KEY;
      const modeZh = layerStat.mode === 'battle' ? '战斗内新增' // i18n-ignore
        : layerStat.mode === 'round' ? '本回合新增' : '每回合永久新增'; // i18n-ignore
      const descCanonical = `<战斗中>${bondZh(resolved.alliances)}${modeZh}${layerStat.step}层，本干员${ // i18n-ignore
        statZh(stat.stats)}${stat.percent ? `+${stat.amount}%` : `+${stat.amount}`}`;
      push({
        effectKey, eventType: 'IN_BATTLE',
        bb: { divide_num: layerStat.step, ...statBb(stat.stats, stat.amount, stat.percent) },
        bbStr: { key: effectKey, mode: layerStat.mode, bond_id: resolved.alliances.map((a) => a.id).join(',') },
        descCanonical, source: line, trigger: layerStat.mode === 'battle' ? 'battle' : 'round',
      }, layerStat.mode === 'battle' ? 'in battle' : 'each round', statement);
      continue;
    }

    // Shipped-style garrison text: `<When obtained> +N Tầng cho Liên minh [X] ...`.
    if (/^<?\s*when\s+obtained\s*>?\s*\+\s*(\d+)\s+tang\s+cho\s+lien\s+minh\b/.test(key)) {
      const count = positiveInt((/^<?\s*when\s+obtained\s*>?\s*\+\s*(\d+)\s+tang\s+cho\s+lien\s+minh\b/.exec(key) || [])[1]);
      const noActive = /khong\s+can(?:\s+cac)?\s+lien\s+minh(?:\s+dang)?\s+hoat\s+dong/.test(key);
      // A bracketed alliance name sits between `liên minh` and `đang hoạt động`, so match the phrase itself here.
      const active = !noActive && /dang\s+hoat\s+dong/.test(key);
      if (count == null) { fail(line, 'layer count must be a positive integer from the text'); continue; }
      if (!noActive && !active) { fail(line, 'an activation phrase is required'); continue; }
      // A translated line brings its own resolved ids; a direct API caller can omit them and use the form's choice.
      const named = resolveAllianceNames(line, optionList);
      const resolved = lineChosen.length ? { alliances: lineChosen, ok: true } : named;
      if (!resolved.ok) { fail(line, allianceProblem(named)); continue; }
      if (!resolved.alliances.length) { fail(line, 'alliance is required for this effect'); continue; }
      const marker = noActive ? NO_ACTIVE : ACTIVE;
      const descCanonical = `<获得时>${bondZh(resolved.alliances)}层数+${count}（${marker}盟约）`; // i18n-ignore
      push({
        effectKey: 'SERVER_ADD_BOND', eventType: 'SERVER_GAIN',
        bb: { count }, bbStr: { bond: resolved.alliances.map((a) => a.id).join(',') },
        descCanonical, source: line, trigger: 'gain',
      }, 'on gain', statement);
      continue;
    }

    // Shipped-style spent-metric variables. The Vietnamese wording comes from the shipped VI translations of
    // garrison_121_a (funds spent this round) and garrison_122_a (refreshes this round); the handlers and fields are
    // those records'. No counter, cap or rate is invented: every number is copied from the authored sentence.
    const restEnd = /^<?\s*when\s+rest\s+phase\s+ends\s*>?[\s,]*\+?\s*(\d+)\s+tang\b/.exec(key);
    if (restEnd) {
      const layer = positiveInt(restEnd[1]);
      if (layer == null) { fail(line, 'layer count must be a positive integer from the text'); continue; }
      const coins = /voi\s+moi\s+(\d+)\s+tien\s+da\s+tieu\b/.exec(key);
      const refreshes = /voi\s+moi\s+lan\s+lam\s+moi\s+da\s+thuc\s+hien\s+trong\s+vong\s+nay[\s\S]*?toi\s+da\s+(\d+)\s+tang\b/.exec(key);
      if (coins && refreshes) { fail(line, 'one line cannot mix spent funds with refresh count'); continue; }
      // A plain rest-phase layer grant is the same shipped record family as garrison_69_a: no extra metric or cap is
      // written in the sentence, so none is invented here.
      const plainActive = /^<?\s*when\s+rest\s+phase\s+ends\s*>?\s*\+\s*\d+\s+(?:tang\s+cho\s+(?:cac\s+)?lien\s+minh|tang\s+lien\s+minh)\b[\s\S]*\bdang\s+hoat\s+dong\s*$/.test(key);
      if (!coins && !refreshes && !plainActive) {
        fail(line, 'this trigger needs a shipped garrison record; tick it in the Thuộc tính list');
        continue;
      }
      if (!/dang\s+hoat\s+dong/.test(key)) {
        fail(line, 'the shipped spent-metric pattern requires active alliances (“đang hoạt động”)');
        continue;
      }
      const resolved = resolvedNamed();
      if (!resolved.ok) { fail(line, allianceProblem(resolved)); continue; }
      if (!resolved.alliances.length) { fail(line, 'alliance is required for this effect'); continue; }
      const bond = resolved.alliances.map((a) => a.id).join(',');
      if (!coins && !refreshes) {
        const descCanonical = `<休整期结束时>使${ACTIVE}的${bondZh(resolved.alliances)}层数+${layer}`; // i18n-ignore
        push({
          effectKey: 'SERVER_ADD_BOND', eventType: 'SERVER_PREP_FIN',
          bb: { count: layer }, bbStr: { bond, conditionkey: INBOARD },
          descCanonical, source: line, trigger: 'prep end',
        }, 'at rest-phase end', statement);
        continue;
      }
      if (coins) {
        const spent = positiveInt(coins[1]);
        if (spent == null) { fail(line, 'funds spent must be a positive integer from the text'); continue; }
        const descCanonical = `<休整期结束时>本回合每花费${spent}资金，使${ACTIVE}的${bondZh(resolved.alliances)}层数+${layer}`; // i18n-ignore
        push({
          effectKey: SPENT_COIN_KEY, eventType: 'SERVER_PREP_FIN',
          bb: { layer, count: spent }, bbStr: { bond, conditionkey: INBOARD },
          descCanonical, source: line, trigger: 'prep end',
        }, 'at rest-phase end', statement);
      } else {
        const maxLayer = positiveInt(refreshes[1]);
        if (maxLayer == null) { fail(line, 'the refresh cap must be a positive integer from the text'); continue; }
        const descCanonical = `<休整期结束时>本回合每刷新过1次，使${ACTIVE}的${bondZh(resolved.alliances)}层数+${layer}（至多${maxLayer}层）`; // i18n-ignore
        push({
          effectKey: REFRESH_KEY, eventType: 'SERVER_PREP_FIN',
          bb: { multiplier: layer, max_layer: maxLayer }, bbStr: { bond, conditionkey: INBOARD },
          descCanonical, source: line, trigger: 'prep end',
        }, 'at rest-phase end', statement);
      }
      continue;
    }

    // These shipped triggers carry a `conditionkey` and a different `eventType`; they are not inferred from a sentence.
    if (/^<?\s*when\s+(?:rest\s+phase|entering\s+rest\s+phase)/.test(key)) {
      fail(line, 'this trigger needs a shipped garrison record; tick it in the Thuộc tính list');
      continue;
    }

    // Skill start → alliance layers, written like the shipped VI translations of garrison_43_a / garrison_42_a. The
    // `lần đầu` wording is the only source for the per-battle cap; ordinary skill starts get no invented cap.
    const skillUse = /^(?:<?\s*(?:in\s+battle|khi\s+vao\s+tran)\s*>?[\s,]*)?khi\s+kich\s+hoat\s+ky\s+nang(?:\s+lan\s+dau)?\s*,\s*\+\s*(\d+)\s+tang\s+cho\s+(?:cac\s+)?lien\s+minh\b[\s\S]*\bdang\s+hoat\s+dong\s*$/.exec(key);
    if (skillUse) {
      const add = positiveInt(skillUse[1]);
      if (add == null) { fail(line, 'layer count must be a positive integer from the text'); continue; }
      const first = /khi\s+kich\s+hoat\s+ky\s+nang\s+lan\s+dau/.test(key);
      const resolved = resolvedNamed();
      if (!resolved.ok) { fail(line, allianceProblem(resolved)); continue; }
      if (!resolved.alliances.length) { fail(line, 'alliance is required for this effect'); continue; }
      const descCanonical = `<战斗中>${first ? '首次' : ''}开启技能时，使${ACTIVE}的${bondZh(resolved.alliances)}层数+${add}`; // i18n-ignore
      push({
        effectKey: SKILL_USE_KEY, eventType: 'IN_BATTLE',
        bb: first ? { bond_add_count: add, max_add_count_per_battle: add } : { bond_add_count: add },
        bbStr: {
          key: SKILL_USE_KEY, bond_type: 'bond_by_id',
          bond_id: resolved.alliances.map((a) => a.id).join(','), bond_add_type: 'by_count',
        },
        descCanonical, source: line, trigger: 'in battle',
      }, 'in battle', statement);
      continue;
    }

    // Flat natural SP recovery, the shipped `attr_common_global_buff` of garrison_08_a. The rate is a decimal written
    // by the author; no ATK / HP multiplier is borrowed from the flat battle-stat branch above.
    const spRecovery = /^toc\s+do\s+hoi\s+sp\s*\+\s*(\d+(?:\.\d+)?)\s*\/\s*giay$/.exec(key);
    if (spRecovery) {
      const rate = positiveNumber(spRecovery[1]);
      if (rate == null) { fail(line, 'SP recovery must be a positive number from the text'); continue; }
      const descCanonical = `技力自然恢复速度+${rate}/秒`; // i18n-ignore
      push({
        effectKey: SP_RECOVERY_KEY, eventType: 'IN_BATTLE',
        bb: { sp_recovery_per_sec: rate }, bbStr: { key: SP_RECOVERY_KEY },
        descCanonical, source: line, trigger: 'in battle',
      }, 'in battle', statement);
      continue;
    }

    // Sold-record grants use the shipped prep handlers of garrison_120_a / garrison_21_a. No probability, tier or
    // extra reward is inferred: the only number is the authored count.
    const freeRefresh = /^<?\s*when\s+sold\s*>?\s*nhan\s+(\d+)\s+lan\s+lam\s+moi\s+mien\s+phi$/.exec(key);
    const onceGold = /^<?\s*when\s+sold\s*>?\s*nhan\s+them\s+(\d+)\s+tien\s+vao\s+giai\s+doan\s+nghi\s+ngoi\s+tiep\s+theo$/.exec(key);
    if (freeRefresh || onceGold) {
      const count = positiveInt((freeRefresh || onceGold)[1]);
      if (count == null) { fail(line, 'the reward count must be a positive integer from the text'); continue; }
      const effectKey = freeRefresh ? FREE_REFRESH_KEY : ONCE_GOLD_KEY;
      const descCanonical = freeRefresh
        ? `<售出时>获得${count}次免费刷新` // i18n-ignore
        : `<售出时>进入下个休整期额外获得${count}资金`; // i18n-ignore
      push({
        effectKey, eventType: 'SERVER_CHESS_SOLD', bb: { count }, bbStr: {},
        descCanonical, source: line, trigger: 'on sale',
      }, 'when sold', statement);
      continue;
    }

    // Enemies defeated → alliance layers, written like the shipped VI translation of garrison_38_a. The runtime
    // counts the holder's kills and fires every N. Both shipped VI wordings (`bị đánh bại` / `bị tiêu diệt`) and
    // the author's `đã tiêu diệt` are accepted, with or without the `<In battle>` / `Khi vào trận` prefix; the
    // handler, eventType and bb keys stay exactly those of the shipped record. No battle cap is inferred.
    const kills = /^(?:<?\s*(?:in\s+battle|khi\s+vao\s+tran)\s*>?[\s,]*)?cu\s+moi\s+(\d+)\s+(?:don\s+vi|ke\s+dich)\s+(?:bi\s+danh\s+bai|bi\s+tieu\s+diet|da\s+tieu\s+diet)\b[\s\S]*?\+\s*(\d+)\s+tang\b/.exec(key);
    if (kills) {
      const check = positiveInt(kills[1]);
      const add = positiveInt(kills[2]);
      if (check == null || add == null) { fail(line, 'kill counts must be positive integers from the text'); continue; }
      const resolved = resolvedNamed();
      if (!resolved.ok) { fail(line, allianceProblem(resolved)); continue; }
      if (!resolved.alliances.length) { fail(line, 'alliance is required for this effect'); continue; }
      const descCanonical = `<战斗中>每击倒${check}名单位时，使${ACTIVE}的${bondZh(resolved.alliances)}层数+${add}`; // i18n-ignore
      push({
        effectKey: KILL_KEY, eventType: 'IN_BATTLE',
        bb: { check_cnt: check, bond_add_count: add },
        bbStr: { key: KILL_KEY, bond_type: 'bond_by_id', bond_id: resolved.alliances.map((a) => a.id).join(','), bond_add_type: 'by_count' },
        descCanonical, source: line, trigger: 'battle',
      }, 'in battle', statement);
      continue;
    }

    // Accumulated alliance layers → HP / SP recovery per second, written like the shipped VI garrison_84_a. Both
    // numbers are authored; no instant-heal handler is inferred because no shipped garrison records one.
    const recovery = /^cu\s+moi\s+(\d+)\s+tang\s+duoc\s+cong\s+vao\s+lien\s+minh\b[\s\S]*?,\s*dac\s*vu\s*nay\s+hoi\s+(\d+)\s+hp\s*\/\s*giay\s+va\s+(?:nhan\s*)?\+?\s*(\d+(?:\.\d+)?)\s*\/\s*giay\s+toc\s+do\s+hoi\s+sp\s+tu\s+nhien\b/.exec(key);
    if (recovery) {
      const layers = positiveInt(recovery[1]);
      const hp = positiveInt(recovery[2]);
      const sp = positiveNumber(recovery[3]);
      if (layers == null || hp == null || sp == null) {
        fail(line, 'layer, HP and SP recovery values must be positive numbers from the text');
        continue;
      }
      const resolved = resolvedNamed();
      if (!resolved.ok) { fail(line, allianceProblem(resolved)); continue; }
      if (!resolved.alliances.length) { fail(line, 'alliance is required for this effect'); continue; }
      const descCanonical = `<战斗中>${bondZh(resolved.alliances)}每叠加${layers}层，本干员每秒回复${hp}生命，自然技力回复速度+${sp}/秒`; // i18n-ignore
      push({
        effectKey: BOND_KEY, eventType: 'IN_BATTLE',
        bb: { divide_num: layers, hp_recovery_per_sec: hp, sp_recovery_per_sec: sp },
        bbStr: { key: BOND_KEY, bond_id: resolved.alliances.map((a) => a.id).join(',') },
        descCanonical, source: line, trigger: 'battle',
      }, 'in battle', statement);
      continue;
    }

    // Shipped-style per-alliance battle stats: `Cứ mỗi N Tầng ... Liên minh [X], Đặc vụ này nhận +M% ATK`.
    const perBondNatural = /^cu\s+moi\s+(\d+)\s+tang\b[\s\S]*\+?\s*(\d+(?:\.\d+)?)\s*(%?)\s*([a-z\s\/]+)$/.exec(key);
    if (perBondNatural) {
      const layers = positiveInt(perBondNatural[1]);
      const amount = perBondNatural[3] ? positiveInt(perBondNatural[2]) : positiveNumber(perBondNatural[2]);
      const tail = parseStats(perBondNatural[4]);
      if (layers == null || amount == null) { fail(line, 'counts and bonuses must be positive numbers from the text'); continue; }
      if (!tail.stats.length || !tail.clean || (perBondNatural[3] && tail.stats.includes('aspd'))
        || (!perBondNatural[3] && tail.stats.some((s) => s !== 'aspd'))) {
        fail(line, 'unrecognized stat clause; only ATK / HP / DEF % and ASPD are supported');
        continue;
      }
      const named = resolveAllianceNames(line, optionList);
      const resolved = lineChosen.length ? { alliances: lineChosen, ok: true } : named;
      if (!resolved.ok) { fail(line, allianceProblem(named)); continue; }
      if (!resolved.alliances.length) { fail(line, 'alliance is required for this effect'); continue; }
      const descCanonical = `<战斗中>${bondZh(resolved.alliances)}每叠加${layers}层，本干员${statZh(tail.stats)}${ // i18n-ignore
        perBondNatural[3] ? `+${amount}%` : `+${amount}`}`;
      push({
        effectKey: BOND_KEY, eventType: 'IN_BATTLE',
        bb: { divide_num: layers, ...statBb(tail.stats, amount, !!perBondNatural[3]) },
        bbStr: { key: BOND_KEY, bond_id: resolved.alliances.map((a) => a.id).join(',') },
        descCanonical, source: line, trigger: 'battle',
      }, 'in battle', statement);
      continue;
    }

    // Shipped-style flat battle stats: `+20% ATK và HP` or `<In battle> ATK và HP +25%`.
    const simplePrefix = /^\+\s*(\d+)%\s*([a-z\s]+)$/.exec(key);
    const simpleBattle = /^<?\s*in\s+battle\s*>?\s*([a-z\s]+)\s*\+\s*(\d+)%$/.exec(key);
    if (simplePrefix || simpleBattle) {
      const percent = positiveInt(simplePrefix ? simplePrefix[1] : simpleBattle[2]);
      const tail = parseStats(simplePrefix ? simplePrefix[2] : simpleBattle[1]);
      if (percent == null || !tail.stats.length || !tail.clean || tail.stats.includes('aspd')) {
        fail(line, 'unrecognized stat clause; only ATK / HP / DEF percentages are supported');
        continue;
      }
      const descCanonical = `<战斗中>${statZh(tail.stats)}+${percent}%`; // i18n-ignore
      push({
        effectKey: 'GAIN_BUFF', eventType: 'IN_BATTLE',
        // GAIN_BUFF stores the multiplier: +20% is 1.2 (garrison_03_a), while the per-bond handler stores 0.01.
        bb: statBb(tail.stats, percent, true, 1), bbStr: {},
        descCanonical, source: line, trigger: 'battle',
      }, 'in battle');
      continue;
    }

    // The original Forge wording stays readable so saved authored operators and old tokens keep compiling.
    const nameKeys = [label, alliance?.name, lineOption?.name].filter((value) => {
      const k = norm(value);
      return k && !optionsOf(allies).some((a) => norm(a.id) === k);
    });

    if (/^khi\s+dat\s+duoc\b/.test(key)) {
      const count = positiveInt((/(?:layers?|tang|层(?:数)?)\s*\+\s*(\d+)/.exec(key) || [])[1] ?? '');
      if (count == null) { fail(line, 'layer count must be a positive integer from the text'); continue; }
      const noActive = /khong\s+can\s+kich\s+hoat/.test(key);
      const isActive = /da\s+kich\s+hoat/.test(key);
      if (noActive === isActive) { fail(line, 'an activation phrase is required'); continue; }
      if (!lineBondId || !nameKeys.some((k) => hasName(key, k))) {
        fail(line, lineBondId ? 'alliance name or label is not present in the line' : 'alliance is required for this effect');
        continue;
      }
      const marker = noActive ? NO_ACTIVE : ACTIVE;
      const descCanonical = `<获得时>【${lineDisplay}】层数+${count}（${marker}）`; // i18n-ignore
      push({
        effectKey: 'SERVER_ADD_BOND', eventType: 'SERVER_GAIN',
        bb: { count }, bbStr: { bond: lineBondId }, descCanonical, source: line, trigger: 'gain',
      }, 'on gain');
      continue;
    }

    if (/^khi\s+vao\s+tran\b/.test(key)) {
      const simple = /^khi\s+vao\s+tran\b[,\s]*(atk|hp|def)\s*\+\s*(\d+)\s*%/.exec(key);
      if (simple) {
        const percent = positiveInt(simple[2]);
        if (percent == null) { fail(line, 'percentage must be a positive integer from the text'); continue; }
        // The authored percent is stored as a ratio: 100% is the base (1), so +N% is 1 + N/100.
        const descCanonical = `<战斗中>${ATTR_ZH[simple[1]]}+${percent}%`; // i18n-ignore
        push({
          effectKey: 'GAIN_BUFF', eventType: 'IN_BATTLE',
          bb: { [ATTR_BB[simple[1]]]: 1 + percent / 100 }, bbStr: {},
          descCanonical, source: line, trigger: 'battle',
        }, 'in battle', statement);
        continue;
      }
      const perBond = /^khi\s+vao\s+tran\b[,\s]*moi\s+(\d+)\s*(?:layers?|tang|层)[^,]*?\s*,?\s*(atk|hp|def)\s*\+\s*(\d+)\s*%/.exec(key);
      if (perBond) {
        const layers = positiveInt(perBond[1]);
        const percent = positiveInt(perBond[3]);
        if (layers == null || percent == null) {
          fail(line, 'counts and percentages must be positive integers from the text');
          continue;
        }
        if (!lineBondId || !nameKeys.some((k) => hasName(key, k))) {
          fail(line, lineBondId ? 'alliance name or label is not present in the line' : 'alliance is required for this effect');
          continue;
        }
        // The authored percent is stored as a ratio: +N% is N/100 (data/garrisons.json garrison_05_a.bb.atk).
        const descCanonical = `<战斗中>【${lineDisplay}】每叠加${layers}层，${ATTR_ZH[perBond[2]]}+${percent}%`; // i18n-ignore
        push({
          effectKey: BOND_KEY, eventType: 'IN_BATTLE',
          bb: { divide_num: layers, [ATTR_BB[perBond[2]]]: percent / 100 },
          bbStr: { key: BOND_KEY, bond_id: lineBondId }, descCanonical, source: line, trigger: 'battle',
        }, 'in battle', statement);
        continue;
      }
      fail(line, 'unrecognized effect line');
      continue;
    }

    fail(line, 'unrecognized effect line');
  }

  return { ok: warnings.length === 0 && unknown.length === 0, warnings, unknown, effects, dsl };
}

/**
 * [FORGE] Resolve the linked alliance using only the words the author typed. Every id comes from `allies`, the
 * authoritative `/api/operator-forge/meta` bond list; the sentence contributes only a name to look for. A name shared
 * by two alliances is ambiguous and is returned as candidates, never picked by guesswork.
 * @param {string} text authored Vietnamese sentence(s)
 * @param {Array<{id:string,name?:string,label?:string,desc?:string}>} allies
 */
export function resolveAllianceFromText(text = '', allies = []) {
  const key = norm(text);
  const candidates = [];
  const seen = new Set();
  for (const a of optionsOf(allies)) {
    const matched = nameKeysOf(a).find((n) => hasName(key, n));
    if (!matched || seen.has(a.id)) continue;
    seen.add(a.id);
    candidates.push({ id: a.id, name: String(a.name || matched), matched: String(matched) });
  }
  return { alliance: candidates.length === 1 ? candidates[0] : null, candidates };
}

/**
 * [FORGE] The one-input translation step behind the Forge panel: paste Vietnamese, get the exact record shape. Only
 * the text is authored by the player; the alliance id still comes from the authoritative list, and every number is
 * copied out of the sentence. No handler, id, rate or layer count is ever invented here.
 */
export function translateGarrisonText({ text = '', allies = [], selectedAlliances = [] } = {}) {
  const warnings = [];
  const unknown = [];
  const effects = [];
  const dsl = [];
  const alliances = [];
  const candidates = [];
  const seenLines = new Set();
  const seenIds = new Set();
  const seenCandidates = new Set();
  const sourceLines = splitLines(text);
  // One entry per source line, including blanks, so the server recompiles each sentence with its own resolved ids.
  const allianceLines = sourceLines.map(() => []);
  // The author may paste shipped-style lines for different alliances; those ids travel per line, never as one guess.
  for (let lineIndex = 0; lineIndex < sourceLines.length; lineIndex += 1) {
    const line = sourceLines[lineIndex];
    if (!line) continue;
    const key = norm(line);
    if (seenLines.has(key)) {
      warnings.push({ source: line, message: 'duplicate line ignored' });
      continue;
    }
    seenLines.add(key);
    const resolved = resolveLineAlliances(line, allies, selectedAlliances);
    const matched = resolved.alliances;
    allianceLines[lineIndex] = matched.map((a) => a.id);
    for (const a of matched) {
      if (!seenIds.has(a.id)) { seenIds.add(a.id); alliances.push(a); }
    }
    for (const c of resolved.candidates) {
      if (seenCandidates.has(c.id)) continue;
      seenCandidates.add(c.id);
      candidates.push(c);
    }
    if (resolved.problems.length) {
      unknown.push({ source: line, reason: resolved.problems.join('; ') });
      continue;
    }
    const compiled = compileGarrisonEffects({
      text: line,
      alliance: matched[0] ? { id: matched[0].id, name: matched[0].name } : null,
      alliances: matched,
      allianceLines: [allianceLines[lineIndex]],
      allies,
      // The matched wording, which may be a localized label, must appear in the sentence to be accepted.
      label: matched[0]?.matched || '',
    });
    warnings.push(...compiled.warnings);
    unknown.push(...compiled.unknown);
    effects.push(...compiled.effects);
    dsl.push(...compiled.dsl);
  }
  return {
    ok: warnings.length === 0 && unknown.length === 0,
    warnings, unknown, effects, dsl, alliances, candidates, allianceLines,
    // The single-alliance case is the one the main Forge form can pre-select in its dropdown.
    resolved: alliances.length === 1 ? alliances[0] : null,
  };
}
