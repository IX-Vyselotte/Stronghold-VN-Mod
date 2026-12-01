// server/sim/content/prefab.js — reuse the official "common effect" prefabs for operators added by the browser forge.
//
// skill_table's `prefabId` is provenance for skill effects shared by many operators (atk_up, quickattack, heal_up…).
// The hand-authored kits implement those effects per operator, so a forge-added operator (which has no kit entry)
// would otherwise fall back to the blackboard-only generic kit. This module resolves the well-known skcom_* prefabs to
// their existing SkillSpec, using the selected skill's own blackboard — no new FX key or new simulator behaviour.
// It only applies to records marked `custom: true` by tools/operator-forge.mjs; shipped operators keep their authored kits.

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : (typeof v === 'string' && v !== '' && Number.isFinite(+v) ? +v : undefined));
const atk = (bb) => num(bb.atk) ?? 0;
const def = (bb) => num(bb.def) ?? 0;
const hp = (bb) => num(bb.max_hp) ?? 0;
const aspd = (bb) => num(bb.attack_speed) ?? num(bb.speed) ?? 0;

/** Official prefab id → SkillSpec builder. The keys are the prefab names stored in data/chess.json skills[]. */
export const PREFAB_SPECS = Object.freeze({
  // 攻击力强化 / Attack Up — plain ATK% multiplier for the skill's duration.
  skcom_atk_up: (bb) => ({ kind: 'duration', mods: { atkPct: atk(bb) } }),
  // 法术强化 / Attack Speed Up (魔法 rage prefab) — ASPD for the duration.
  skcom_magic_rage: (bb) => ({ kind: 'duration', mods: { aspd: aspd(bb) } }),
  skcom_attack_speed_up: (bb) => ({ kind: 'duration', mods: { aspd: aspd(bb) } }),
  // 防御力强化 / Defense Up.
  skcom_def_up: (bb) => ({ kind: 'duration', mods: { defPct: def(bb) } }),
  // 生命强化 / Max HP Up (rare; kept for completeness).
  skcom_hp_up: (bb) => ({ kind: 'duration', mods: { hpPct: hp(bb) } }),
  // 治疗强化 / Healing Up — medic skill, ATK% increases heal amount.
  skcom_heal_up: (bb) => ({ kind: 'duration', heal: true, mods: { atkPct: atk(bb) } }),
  // 快速攻击 / Quick Attack — both ATK% and ASPD.
  skcom_quickattack: (bb) => ({ kind: 'duration', mods: { atkPct: atk(bb), aspd: aspd(bb) } }),
  // 冲锋号令 / Charge Cost — instant DP grant (Texas/ARMY annoy).
  skcom_charge_cost: (bb) => ({
    kind: 'instant', trigger: 'SP_FULL',
    onStart({ battle, unit }) {
      const n = num(bb.cost) ?? 0;
      if (!n || !battle) return;
      battle.addDp?.(unit.ownerId, n);
      battle.fx?.('dp', { x: unit.x, y: unit.y, n, id: unit.id });
    },
  }),
});

/** `skcom_atk_up[3]` → `skcom_atk_up`; unknown prefabs return null. */
export function prefabSpec(prefabId, bb = {}) {
  if (!prefabId) return null;
  const base = String(prefabId).replace(/\[\d+\]$/, '');
  const make = PREFAB_SPECS[base];
  if (typeof make !== 'function') return null;
  try { return make(bb || {}) || null; } catch { return null; }
}

/**
 * Kit for a forge-added operator: one SkillSpec per skill whose official prefab we recognise.
 * Returns null for shipped operators and when no skill has a known prefab, so the caller falls back to its kit/generic.
 */
export function prefabEffectKit(raw) {
  if (!raw || raw.custom !== true) return null;
  const skills = {};
  for (const s of (Array.isArray(raw.skills) ? raw.skills : [raw.skill]).filter(Boolean)) {
    const id = s.skillId ?? s.id;
    const spec = prefabSpec(s.prefabId, s.bb);
    if (id && spec) skills[id] = spec;
  }
  const own = prefabSpec(raw.skill?.prefabId, raw.skill?.bb);
  if (!Object.keys(skills).length && !own) return null;
  return { skills, ...(own ? { skill: own } : {}), prefabEffect: true };
}
