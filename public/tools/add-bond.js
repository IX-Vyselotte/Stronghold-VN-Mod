// public/tools/add-bond.js — standalone Bond Forge page.
// It talks only to /api/bond-forge; the compiled effect is the same structured bb/buffs shape the shipped bonds use.
// All UI strings go through t() and the five language packs.

import { initLang, htmlLang, switchLang } from '../js/ui/lang.js';
import { getLang, onLangChange, N_, t } from '../../shared/i18n.js';
import { data } from '../js/data.js';
import { forgeLabel } from './forge-labels.js';
import { compileLeveledBond } from './bond-effect-compiler.js';

const $ = (id) => document.getElementById(id);
const API = '/api/bond-forge';
const MAX_LEVELS = 16;
const UI_TEXT = Object.freeze({ none: N_('无'), auto: N_('自动选择') });
let compiled = null;
let iconData = null;
let meta = null;
let editingId = null;
/** Cache-bust the Edit preview only; the stored icon URL itself is content-addressed (tools/bond-forge.mjs). */
let previewSeq = 0;
/** Keep authored per-level text even while the threshold list is being edited. */
const levelDrafts = new Map();
/** Keep the per-tier display sentence and target scope while rebuilding the tier editor. */
const levelDescriptions = new Map();
const levelScopes = new Map();
/** The added-alliance list collapse is UI-only and survives redraws / language switches. */
let bondListCollapsed = false;

const log = (m) => { $('log').textContent += `${m || ''}\n`; $('log').scrollTop = $('log').scrollHeight; };
const fail = (e) => { $('error').textContent = e?.message || String(e); log(`[error] ${e?.message || e}`); };
const clear = () => { $('error').textContent = ''; };

function renderBondListToggle() {
  const button = $('bond-list-toggle');
  if (!button) return;
  button.textContent = t(bondListCollapsed ? '展开列表' : '收起列表');
  button.setAttribute('aria-expanded', String(!bondListCollapsed));
  const box = $('bond-list');
  if (box) box.hidden = bondListCollapsed;
}

async function api(path, body) {
  const res = await fetch(API + path, body === undefined
    ? {}
    : { method: 'POST', headers: { 'content-type': 'application/json', 'X-SP-Forge': '1' }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  if (!res.ok || !j.ok) throw new Error(j.error || `HTTP ${res.status}`);
  return j;
}

function applyI18n() {
  document.documentElement.lang = htmlLang(getLang());
  $('lang').value = getLang();
  if ($('operator-link')) $('operator-link').href = `/tools/add-operator.html?lang=${encodeURIComponent(getLang())}`;
  if ($('operator-guide-link')) $('operator-guide-link').href = `/tools/add-operator.html?lang=${encodeURIComponent(getLang())}#attr-guide`;
  syncLevelFields();
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  document.title = t('盟约工坊');
  $('drop').textContent = t('把 PNG / JPEG / WebP 拖到这里，或点击选择');
  if (meta) { renderTokenOptions(); renderCounterAllianceOptions(); }
  renderBondList();
  $('apply').textContent = editingId ? t('更新盟约') : t('创建盟约');
  $('cancel-edit').hidden = !editingId;
  $('slug').disabled = !!editingId;
  if (compiled) renderCompiled();
  renderBondListToggle();
}

const i18n = () => {
  const out = {};
  for (const lang of meta?.languages || ['vi', 'en', 'ja', 'ko', 'zh-TW']) {
    const name = $(`name-${lang}`)?.value?.trim() || '';
    const desc = $(`desc-${lang}`)?.value?.trim() || '';
    if (name || desc) out[lang] = { name, desc };
  }
  return out;
};

const activationMode = () => ($('activation-mode')?.value === 'exact' ? 'exact' : 'upward');
const slugFromId = (id) => String(id || '').replace(/^bond_x_bf_/, '').replace(/_one$/, '').replaceAll('_', '-');

/** The custom catalogue is the authoritative list: every row can be loaded back or removed by its stable id. */
function renderBondList() {
  const box = $('bond-list');
  if (!box) return;
  box.hidden = bondListCollapsed;
  const list = (meta?.customList || []).filter((b) => b?.id);
  box.replaceChildren();
  if (!list.length) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = t('还没有自定义盟约。');
    box.appendChild(p);
    return;
  }
  for (const bond of list) {
    const row = document.createElement('div');
    row.className = 'bond-row';
    row.dataset.testid = `bond-row-${bond.id}`;
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = bond.i18n?.[getLang()]?.name || bond.name || bond.id;
    const id = document.createElement('span');
    id.className = 'id';
    id.textContent = `${bond.id} · ${(bond.thresholds || []).join(', ')}`;
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.dataset.action = 'edit';
    edit.dataset.id = bond.id;
    edit.dataset.testid = `bond-edit-${bond.id}`;
    edit.textContent = t('编辑');
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'danger';
    del.dataset.action = 'delete';
    del.dataset.id = bond.id;
    del.dataset.testid = `bond-delete-${bond.id}`;
    del.textContent = t('删除');
    row.append(name, id, edit, del);
    box.appendChild(row);
  }
}

/** The comma list is the full 2..16 tier form; the two plain inputs remain the quick default. */
function readThresholds() {
  if (activationMode() === 'exact') return [Number($('exact-count').value)].filter((v) => Number.isInteger(v) && v > 0);
  const fromList = ($('tiers')?.value || '').split(',').map((s) => Number(s.trim())).filter((v) => Number.isInteger(v) && v > 0);
  return fromList.length ? fromList : [Number($('basic').value), Number($('enhanced').value)]
    .filter((v) => Number.isInteger(v) && v > 0);
}

/** One combat / non-combat pair per alliance level; the select is the author's explicit classification. */
function levelCount() {
  const n = Number($('level-count')?.value);
  return Number.isInteger(n) && n > 0 ? Math.min(MAX_LEVELS, n) : Math.max(1, readThresholds().length);
}

/**
 * Rebuild the per-level textareas. `capture` saves what is currently on screen before redrawing, which is right for a
 * user edit or a language switch — but wrong while loading a stored bond, when the screen still holds the previous
 * form and would overwrite the drafts just restored from the record.
 */
function syncLevelFields(count = levelCount(), { capture = true } = {}) {
  const container = $('level-effects');
  if (!container) return;
  if (capture) {
    for (const el of container.querySelectorAll('textarea')) levelDrafts.set(`${el.dataset.level}:${el.dataset.kind}`, el.value);
  }
  const thresholds = readThresholds();
  const rows = [];
  for (let i = 0; i < count; i++) {
    const level = i + 1;
    const threshold = thresholds[i];
    const wrap = document.createElement('div');
    wrap.className = 'level-effect';
    const combatLabel = document.createElement('label');
    combatLabel.textContent = threshold != null
      ? t('第 {n} 级（达到 {threshold} 人）：战斗效果', { n: level, threshold })
      : t('第 {n} 级：战斗效果', { n: level });
    const combat = document.createElement('textarea');
    combat.dataset.level = level;
    combat.dataset.kind = 'combat';
    combat.value = levelDrafts.get(`${level}:combat`) || '';
    combat.placeholder = 'Tăng 30% ATK. Mỗi lớp +0.9% ATK.';
    const scopeLabel = document.createElement('label');
    scopeLabel.textContent = t('第 {n} 级盟约的生效范围', { n: level });
    const scope = document.createElement('select');
    scope.dataset.level = level;
    scope.dataset.kind = 'scope';
    scope.add(new Option(t('盟约成员'), 'members'));
    scope.add(new Option(t('战场上的所有干员'), 'field'));
    scope.value = levelScopes.get(String(level)) || 'members';
    const nonCombatLabel = document.createElement('label');
    nonCombatLabel.textContent = threshold != null
      ? t('第 {n} 级（达到 {threshold} 人）：非战斗效果', { n: level, threshold })
      : t('第 {n} 级：非战斗效果', { n: level });
    const nonCombat = document.createElement('textarea');
    nonCombat.dataset.level = level;
    nonCombat.dataset.kind = 'nonCombat';
    nonCombat.value = levelDrafts.get(`${level}:nonCombat`) || '';
    nonCombat.placeholder = 'Mỗi 10 lớp nhận 2 tiền.';
    const descriptionLabel = document.createElement('label');
    descriptionLabel.textContent = t('第 {n} 级盟约效果说明', { n: level });
    const description = document.createElement('textarea');
    description.dataset.level = level;
    description.dataset.kind = 'description';
    description.placeholder = t('编号占位符可按 {0}、{1} 的顺序显示本级计算值。');
    description.value = levelDescriptions.get(String(level)) || '';
    wrap.append(combatLabel, combat, nonCombatLabel, nonCombat, scopeLabel, scope, descriptionLabel, description);
    rows.push(wrap);
  }
  container.replaceChildren(...rows);
  syncFirestormLevels(count);
  syncSubLayerLevels(count);
  syncSubLayerFields();
}

function readLevelTexts() {
  const thresholds = readThresholds();
  const container = $('level-effects');
  const at = (level, kind) => container?.querySelector(`textarea[data-level="${level}"][data-kind="${kind}"]`)?.value?.trim() || '';
  return Array.from({ length: levelCount() }, (_, i) => ({
    threshold: thresholds[i] ?? null,
    combat: at(i + 1, 'combat'),
    nonCombat: at(i + 1, 'nonCombat'),
    scope: levelScopes.get(String(i + 1)) || 'members',
    description: at(i + 1, 'description'),
  }));
}

function syncActivation({ capture = true } = {}) {
  const exact = activationMode() === 'exact';
  for (const id of ['exact-count']) { const el = $(id); if (el) el.disabled = !exact; }
  for (const id of ['basic', 'enhanced', 'tiers']) { const el = $(id); if (el) el.disabled = exact; }
  const sel = $('level-count');
  if (sel) {
    if (!sel.options.length) for (let i = 1; i <= MAX_LEVELS; i++) sel.add(new Option(String(i), String(i)));
    // The tier list is the classification: 3,6,9 always means exactly three authored level pairs.
    sel.value = String(Math.max(1, Math.min(MAX_LEVELS, readThresholds().length)));
  }
  syncLevelFields(levelCount(), { capture });
}

function spec() {
  const mode = activationMode();
  const levels = readLevelTexts();
  return {
    slug: $('slug').value.trim().toLowerCase(),
    name: $('name-vi').value.trim(),
    desc: $('desc-vi').value.trim(),
    activationMode: mode,
    thresholds: readThresholds(),
    levelClass: levelCount(),
    countMode: $('count-mode').value,
    // SEASON = Liên minh cốt lõi / Core Alliance; REGULAR = Liên minh phụ thêm / Add-on Alliance.
    isCore: ($('bond-type')?.value || 'REGULAR') === 'SEASON',
    members: $('members').value.split(',').map((s) => s.trim()).filter(Boolean),
    i18n: i18n(),
    effect: compiled?.bond || {},
    // The text is retained for the record / review; the structured `effect` is what the runtime executes.
    levelTexts: compiled?.forge?.levelTexts || levels,
    effectText: levels.map((l) => l.combat).filter(Boolean).join('\n'),
    effectMetaText: levels.map((l) => l.nonCombat).filter(Boolean).join('\n'),
  };
}

function renderCompiled() {
  $('compiled').textContent = JSON.stringify({
    ok: compiled.ok,
    warnings: compiled.warnings,
    unsupported: compiled.unknown,
    levels: compiled.levels,
    bond: compiled.bond,
    nonCombat: compiled.nonCombat?.effects || [],
    readableDsl: compiled.dsl,
  }, null, 2);
}

function syncFirestormLevels(count = levelCount()) {
  const sel = $('firestorm-level');
  if (!sel) return;
  const chosen = sel.value;
  sel.replaceChildren();
  for (let i = 1; i <= count; i++) sel.add(new Option(t('第 {n} 级', { n: i }), String(i)));
  sel.value = chosen && Number(chosen) <= count ? chosen : '1';
  renderFirestormPreview();
}

function firestormDirectionLabel(dir) {
  return ({
    deploy: t('部署方向'),
    RIGHT: t('从左到右'),
    LEFT: t('从右到左'),
    DOWN: t('从上到下'),
    UP: t('从下到上'),
  })[dir] || t('部署方向');
}

function firestormTypeLabel(type) {
  return ({
    arts: t('法术'),
    phys: t('物理'),
    true: t('真实'),
    elemental: t('元素灼燃'),
  })[type] || t('法术');
}

function firestormSentence() {
  const duration = Number($('firestorm-duration')?.value);
  const interval = Number($('firestorm-interval')?.value);
  const atk = Number($('firestorm-atk')?.value);
  const type = $('firestorm-type')?.value || 'arts';
  const dir = $('firestorm-direction')?.value || 'deploy';
  if (!(duration > 0) || !(interval > 0) || !(atk > 0)) return '';
  const dirWord = ({
    deploy: 'hướng triển khai',
    RIGHT: 'từ trái sang phải',
    LEFT: 'từ phải sang trái',
    DOWN: 'từ trên xuống dưới',
    UP: 'từ dưới lên trên',
  })[dir] || 'hướng triển khai';
  const dmgWord = ({ arts: 'sát thương pháp', phys: 'sát thương vật lý', true: 'sát thương chân thực', elemental: 'sát thương nguyên tố thiêu đốt' })[type] || 'sát thương pháp';
  return `Bão lửa, kéo dài ${duration} giây, tái triệu hồi mỗi ${interval} giây, gây sát thương bằng ${atk}% ATK của các đặc vụ thuộc Liên minh này, ${dmgWord}, ${dirWord}.`;
}

function renderFirestormPreview() {
  const p = $('firestorm-preview');
  if (!p) return;
  const sentence = firestormSentence();
  p.textContent = sentence ? `${t('预览：')} ${sentence}` : t('填写持续秒数、间隔、ATK 百分比、伤害类型和方向后可插入句子。');
}

function insertFirestormSentence() {
  clear();
  const sentence = firestormSentence();
  if (!sentence) { fail(t('火风暴属性不完整：需要持续秒数、间隔、ATK 百分比、伤害类型和方向。')); return; }
  const level = Number($('firestorm-level')?.value || 1);
  const area = document.querySelector(`textarea[data-level="${level}"][data-kind="combat"]`);
  if (!area) { fail(t('找不到目标战斗效果字段。')); return; }
  const cur = area.value.trim();
  area.value = cur ? `${cur} ${sentence}` : sentence;
  levelDrafts.set(`${level}:combat`, area.value);
  currentEffect();
  log(t('已插入火风暴句子到第 {n} 级战斗效果。', { n: level }));
}

// [FORGE] Sub-layer / sub-effect authoring. The fields only compose one Vietnamese sub-layer sentence
// the existing compiler already parses into a `subLayer` effect; no number or name is invented.
const SUB_LAYER_FORBIDDEN = /["().;。[\]]/;
const DEFAULT_SUBLAYER_ACTION = 'kích hoạt kĩ năng, đánh được đòn, hạ được kẻ địch, mất HP';

const subLayerEnabled = () => !!$('sublayer-enabled')?.checked;
const subEffectEnabled = () => !!$('subeffect-enabled')?.checked;

// [FORGE] Share authored names across Bond Forge + Operator Forge. `localStorage` failure must never break editing.
const SUBLAYER_NAME_KEY = 'forge.sublayer-name';
const SUBEFFECT_NAME_KEY = 'forge.subeffect-name';
function persistSubLayerPref(key, value) {
  try {
    if (value && value.trim()) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch { /* private mode / quota */ }
}
function restoreSubLayerPrefs() {
  try {
    const name = localStorage.getItem(SUBLAYER_NAME_KEY);
    const eff = localStorage.getItem(SUBEFFECT_NAME_KEY);
    if (name && $('sublayer-name') && !$('sublayer-name').value) $('sublayer-name').value = name;
    if (eff && $('subeffect-name') && !$('subeffect-name').value) $('subeffect-name').value = eff;
  } catch { /* ignore */ }
}

/** The alliance named in `[Tên]`: the picker's canonical name, else the bond's own Vietnamese name. */
function subLayerAllianceName() {
  const sel = $('counter-alliance')?.value || '';
  if (sel) {
    const a = translationAllies().find((x) => x.id === sel);
    if (a) return (a.name || a.label || '').trim();
  }
  return ($('name-vi')?.value || '').trim();
}

/** Toggles disable the sub-layer fields; the sub-effect fields also need the sub-effect toggle. */
function syncSubLayerFields() {
  restoreSubLayerPrefs();
  const on = subLayerEnabled();
  const eff = on && subEffectEnabled();
  const group = $('sublayer-fields');
  if ($('subeffect-enabled')) $('subeffect-enabled').disabled = !on;
  if (group) group.querySelectorAll('[data-sublayer-field]').forEach((el) => { el.disabled = !on; });
  if (group) group.querySelectorAll('[data-subeffect-field]').forEach((el) => { el.disabled = !eff; });
  renderSubLayerPreview();
}

function syncSubLayerLevels(count = levelCount()) {
  const sel = $('sublayer-level');
  if (!sel) return;
  const chosen = sel.value;
  sel.replaceChildren();
  for (let i = 1; i <= count; i++) sel.add(new Option(t('第 {n} 级', { n: i }), String(i)));
  sel.value = chosen && Number(chosen) <= count ? chosen : '1';
}

function subLayerValidate() {
  if (!subLayerEnabled()) return t('未启用副层。');
  const name = ($('sublayer-name')?.value || '').trim();
  const threshold = Number($('sublayer-threshold')?.value);
  const subCount = Number($('sublayer-count')?.value);
  const action = ($('sublayer-action')?.value || '').trim();
  const alliance = subLayerAllianceName();
  if (!name) return t('副层名称不能为空。');
  if (SUB_LAYER_FORBIDDEN.test(name)) return t('名称不能包含句号、分号、引号、括号或方括号。');
  if (!alliance) return t('请先填写本盟约名称或选择一个已加载的盟约。');
  if (SUB_LAYER_FORBIDDEN.test(alliance) || alliance.includes(']') || alliance.includes('[')) return t('盟约名称不能包含句号、分号、引号、括号或方括号。');
  if (!Number.isInteger(threshold) || threshold <= 0) return t('每 N 点盟约层数（N）必须是正整数。');
  if (!Number.isInteger(subCount) || subCount <= 0) return t('每次增加的副层数（M）必须是正整数。');
  if (action && SUB_LAYER_FORBIDDEN.test(action)) return t('累积动作不能包含句号、分号、引号、括号或方括号。');
  if (subEffectEnabled()) {
    const effName = ($('subeffect-name')?.value || '').trim();
    const effDesc = ($('subeffect-desc')?.value || '').trim();
    const duration = Number($('subeffect-duration')?.value);
    if (!effName) return t('副效果名称不能为空。');
    if (SUB_LAYER_FORBIDDEN.test(effName)) return t('名称不能包含句号、分号、引号、括号或方括号。');
    if (effDesc && SUB_LAYER_FORBIDDEN.test(effDesc)) return t('副效果内容不能包含句号、分号、引号、括号或方括号。');
    if (!Number.isInteger(duration) || duration <= 0) return t('副效果持续时间（秒）必须是正整数。');
  }
  return '';
}

function subLayerSentence() {
  if (!subLayerEnabled()) return '';
  const name = ($('sublayer-name')?.value || '').trim();
  const threshold = Number($('sublayer-threshold')?.value);
  const subCount = Number($('sublayer-count')?.value);
  const action = ($('sublayer-action')?.value || '').trim() || DEFAULT_SUBLAYER_ACTION;
  const alliance = subLayerAllianceName();
  const head = `Liên minh [${alliance}] tích lũy số tầng Liên minh thông qua các hành động của Operator (${action}), với mỗi ngưỡng ${threshold} điểm cộng thêm sẽ tăng ${subCount} "${name}"`;
  let effect = '';
  if (subEffectEnabled()) {
    const effName = ($('subeffect-name')?.value || '').trim();
    const effDesc = ($('subeffect-desc')?.value || '').trim();
    const duration = Number($('subeffect-duration')?.value);
    effect = ` để kích hoạt "${effName}"${effDesc ? ` (${effDesc})` : ''} trong ${duration} giây`;
  }
  return `${head}${effect}, sau đó đặt lại "${name}" về 0.`;
}

function renderSubLayerPreview() {
  const p = $('sublayer-preview');
  if (!p) return;
  if (!subLayerEnabled()) { p.textContent = t('启用副层后可填写并插入句子。'); return; }
  const problem = subLayerValidate();
  if (problem) { p.textContent = problem; return; }
  p.textContent = `${t('预览：')} ${subLayerSentence()}`;
}

function insertSubLayerSentence() {
  clear();
  if (!subLayerEnabled()) { fail(t('未启用副层。')); return; }
  const problem = subLayerValidate();
  if (problem) { fail(problem); return; }
  const sentence = subLayerSentence();
  if (!sentence) { fail(t('副层信息不完整。')); return; }
  const level = Number($('sublayer-level')?.value || 1);
  const area = document.querySelector(`textarea[data-level="${level}"][data-kind="combat"]`);
  if (!area) { fail(t('找不到目标战斗效果字段。')); return; }
  const cur = area.value.trim();
  area.value = cur ? `${cur} ${sentence}` : sentence;
  levelDrafts.set(`${level}:combat`, area.value);
  currentEffect();
  log(t('已插入副层句子到第 {n} 级战斗效果。', { n: level }));
}

/** Recompile every level pair with the chosen summon token and activation template. */
function currentEffect() {
  const mode = activationMode();
  compiled = compileLeveledBond({
    levels: readLevelTexts(),
    tokenId: $('summon-token')?.value || '',
    thresholdTemplate: mode === 'exact' ? 'count_threshold_downward' : 'count_threshold_upward',
    // [FORGE] Counter layers resolve only through the authoritative /meta list; this dropdown picks a duplicate name.
    allies: translationAllies(),
    selectedAlliances: $('counter-alliance')?.value ? [$('counter-alliance').value] : [],
    selfBond: selfBondOption(),
    tierEffectMode: $('tier-effect-mode')?.value || 'cumulative',
  });
  renderCompiled();
  return compiled;
}

function doCompile() {
  clear();
  const out = currentEffect();
  if (!out.ok) fail(out.warnings.join(' '));
}

function setIcon(data) {
  iconData = data;
  $('icon-preview').src = data;
}

async function chooseFile(file) {
  if (!file) return;
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { fail(t('图标必须是 PNG / JPEG / WebP')); return; }
  if (file.size > 4 * 1024 * 1024) { fail(t('图标最大 4 MB')); return; }
  const data = await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
  setIcon(data);
}

/** Token names are game data: redraw them whenever the UI language or the tokens overlay changes. */
function renderTokenOptions() {
  const sel = $('summon-token');
  if (!sel || !meta) return;
  const chosen = sel.value;
  const none = new Option(t(UI_TEXT.none), '');
  none.dataset.i18n = UI_TEXT.none;
  sel.replaceChildren(none);
  for (const tk of meta.tokens || []) {
    const name = forgeLabel(tk.name, { localeName: (zh) => data.localeName(zh), translate: (zh) => t(zh) });
    sel.add(new Option(`${tk.id} — ${name}`, tk.id));
  }
  sel.value = chosen;
  if (compiled) currentEffect();
}

/**
 * [FORGE] The bond being authored is not in `/meta` until it is applied. Its generated id matches tools/bond-forge.mjs
 * `bondId(slug)`; the Vietnamese and current-language names are the only words a counter sentence may use for it.
 */
function selfBondOption() {
  const slug = $('slug')?.value?.trim().toLowerCase();
  if (!slug) return null;
  const vi = $('name-vi')?.value?.trim() || '';
  const localized = $(`name-${getLang()}`)?.value?.trim() || '';
  if (!vi && !localized) return null;
  return {
    id: `bond_x_bf_${slug.replaceAll('-', '_')}_one`,
    name: vi || localized,
    label: localized || vi,
    desc: '',
    core: ($('bond-type')?.value || 'REGULAR') === 'SEASON',
  };
}

/**
 * [FORGE] The counter grammar shares one rule with the Operator Forge: ids and canonical names come from `/meta`,
 * while the label the author can type is the localized game name. A hand-written id in the sentence never resolves.
 */
function translationAllies() {
  const out = (meta?.bonds || []).map((b) => ({
    id: b.id,
    name: b.name || b.id,
    label: forgeLabel(b.name, { localeName: (zh) => data.localeName(zh), translate: (zh) => t(zh) }),
    desc: b.desc || '',
    core: !!b.core,
  }));
  const self = selfBondOption();
  if (self && !out.some((a) => a.id === self.id)) out.push(self);
  return out;
}

/** One dropdown is enough: a counter sentence can only be disambiguated by one explicitly chosen alliance id. */
function renderCounterAllianceOptions() {
  const sel = $('counter-alliance');
  if (!sel || !meta) return;
  const chosen = sel.value;
  const none = new Option(t(UI_TEXT.auto), '');
  none.dataset.i18n = UI_TEXT.auto;
  sel.replaceChildren(none);
  for (const a of translationAllies()) sel.add(new Option(`${a.label} · ${a.id}`, a.id));
  sel.value = chosen;
}

async function loadMeta() {
  meta = await api('/meta');
  const list = $('result');
  list.textContent = JSON.stringify({
    bonds: meta.bonds.length, custom: meta.custom, customList: (meta.customList || []).length, languages: meta.languages,
  }, null, 2);
  // [FORGE] The server only offers token ids that exist in data/tokens.json; the author still chooses one.
  renderTokenOptions();
  renderCounterAllianceOptions();
  renderBondList();
}

/** Restore the full authoring form from the stored record and its overlays. The id stays fixed. */
async function beginEdit(id) {
  clear();
  const entry = await api(`/entry?id=${encodeURIComponent(id)}`);
  const record = entry.record || {};
  const i18nFromServer = entry.i18n || {};
  editingId = id;
  compiled = null;
  // No new upload means "keep the current icon": the server leaves the manifest URL alone when `icon` is null.
  // Show that icon in the preview so an edit does not silently present a blank icon slot.
  iconData = null;
  const currentIcon = typeof entry.icon === 'string' ? entry.icon : null;
  if (currentIcon) $('icon-preview').src = `${currentIcon}${currentIcon.includes('?') ? '&' : '?'}edit=${++previewSeq}`;
  else $('icon-preview').removeAttribute('src');
  $('slug').value = slugFromId(id);
  for (const lang of meta?.languages || ['vi', 'en', 'ja', 'ko', 'zh-TW']) {
    const translated = i18nFromServer[lang] || {};
    const name = $(`name-${lang}`);
    const desc = $(`desc-${lang}`);
    if (name) name.value = translated.name || (lang === 'vi' ? (record.name || '') : '');
    if (desc) desc.value = translated.desc || (lang === 'vi' ? (record.desc || '') : '');
  }
  const exact = record.maxCount != null;
  $('activation-mode').value = exact ? 'exact' : 'upward';
  $('exact-count').value = String(record.maxCount || 1);
  $('tiers').value = exact ? '' : (record.thresholds || []).join(',');
  $('count-mode').value = record.countMode || 'BOARD';
  $('bond-type').value = record.bondType === 'SEASON' ? 'SEASON' : 'REGULAR';
  $('members').value = (record.members || []).join(', ');
  const forge = record.customForgeEffects || {};
  const tiers = Array.isArray(forge.tierEffects) ? forge.tierEffects : [];
  // New records keep the exact authored lines. Older ones only stored the compiled payload; each effect's `source`
  // is still the sentence the author typed, so Edit refills the boxes instead of asking for a fresh entry.
  const texts = Array.isArray(record.levelTexts) ? record.levelTexts : tiers.map((tier, i) => ({
    threshold: tier?.threshold ?? record.thresholds?.[i] ?? null,
    combat: (tier?.effects || []).map((e) => e?.source || '').filter(Boolean).join('\n'),
    nonCombat: (tier?.meta || []).map((e) => e?.source || '').filter(Boolean).join('\n'),
    scope: tier?.scope,
    description: tier?.effectDesc || '',
  }));
  levelDrafts.clear();
  for (const [i, level] of texts.entries()) {
    levelDrafts.set(`${i + 1}:combat`, level.combat || '');
    levelDrafts.set(`${i + 1}:nonCombat`, level.nonCombat || '');
    levelScopes.set(String(i + 1), level.scope === 'field' ? 'field' : 'members');
    levelDescriptions.set(String(i + 1), level.description || '');
  }
  // Do not capture the old form's textareas here: levelDrafts already holds the stored bond's authored lines.
  syncActivation({ capture: false });
  if ($('level-count')) {
    const count = record.levelClass || (record.thresholds || []).length || 1;
    if (!$('level-count').options.length) {
      for (let i = 1; i <= MAX_LEVELS; i++) $('level-count').add(new Option(String(i), String(i)));
    }
    $('level-count').value = String(Math.min(MAX_LEVELS, count));
    syncLevelFields(levelCount(), { capture: false });
  }
  if ($('tier-effect-mode')) $('tier-effect-mode').value = forge.tierEffectMode === 'highest' ? 'highest' : 'cumulative';
  const tokenId = forge.summons?.[0]?.tokenId || forge.summon?.tokenId
    || forge.tierEffects?.find((t) => t?.summon?.tokenId)?.summon?.tokenId || '';
  if ($('summon-token')) $('summon-token').value = tokenId;
  applyI18n();
  currentEffect();
  log(`[edit] ${id}`);
  $('result').textContent = JSON.stringify({ id, name: record.name, thresholds: record.thresholds }, null, 2);
}

/** Return to the create form without changing the selected UI language. */
function resetForm() {
  editingId = null;
  compiled = null;
  iconData = null;
  levelDrafts.clear();
  levelDescriptions.clear();
  levelScopes.clear();
  for (const id of ['slug', 'name-vi', 'name-en', 'name-ja', 'name-ko', 'name-zh-TW',
    'desc-vi', 'desc-en', 'desc-ja', 'desc-ko', 'desc-zh-TW', 'tiers', 'members', 'wiki-file', 'counter-alliance']) {
    if ($(id)) $(id).value = '';
  }
  $('basic').value = '3';
  $('enhanced').value = '6';
  $('exact-count').value = '1';
  $('activation-mode').value = 'upward';
  $('count-mode').value = 'BOARD';
  $('bond-type').value = 'REGULAR';
  if ($('tier-effect-mode')) $('tier-effect-mode').value = 'cumulative';
  $('icon-preview').removeAttribute('src');
  // Sub-layer / sub-effect authoring resets to a clean, disabled section.
  if ($('sublayer-enabled')) $('sublayer-enabled').checked = false;
  if ($('subeffect-enabled')) $('subeffect-enabled').checked = false;
  for (const id of ['sublayer-name', 'sublayer-threshold', 'sublayer-count', 'sublayer-action',
    'subeffect-name', 'subeffect-desc', 'subeffect-duration']) {
    if ($(id)) $(id).value = '';
  }
  persistSubLayerPref(SUBLAYER_NAME_KEY, '');
  persistSubLayerPref(SUBEFFECT_NAME_KEY, '');
  // The drafts were just cleared; capturing the old textareas here would resurrect the bond being left behind.
  syncActivation({ capture: false });
  syncSubLayerFields();
  for (const id of ['sublayer-name', 'subeffect-name']) if ($(id)) $(id).value = '';
  $('compiled').textContent = t('尚未翻译。');
  applyI18n();
}

$('activation-mode')?.addEventListener('change', () => { syncActivation(); if (compiled) currentEffect(); });
$('tier-effect-mode')?.addEventListener('change', () => { if (compiled) currentEffect(); });
for (const id of ['basic', 'enhanced', 'tiers', 'exact-count']) {
  $(id)?.addEventListener('input', () => { syncActivation(); if (compiled) currentEffect(); });
}
$('level-count')?.addEventListener('change', () => { syncLevelFields(); if (compiled) currentEffect(); });
$('counter-alliance')?.addEventListener('change', () => { if (compiled) currentEffect(); });
// The unsaved bond's generated id / names can change while authoring; keep the counter picker and preview in sync.
for (const id of ['slug', 'name-vi', 'name-en', 'name-ja', 'name-ko', 'name-zh-TW', 'bond-type']) {
  $(id)?.addEventListener('change', () => {
    if (meta) renderCounterAllianceOptions();
    if (compiled) currentEffect();
  });
}
$('level-effects')?.addEventListener('input', (e) => {
  const el = e.target;
  if (!el?.dataset?.level || !el?.dataset?.kind) return;
  if (el.dataset.kind === 'description') levelDescriptions.set(el.dataset.level, el.value);
  else levelDrafts.set(`${el.dataset.level}:${el.dataset.kind}`, el.value);
});
$('level-effects')?.addEventListener('change', (e) => {
  const el = e.target;
  if (el?.dataset?.kind === 'scope') {
    levelScopes.set(el.dataset.level, el.value === 'field' ? 'field' : 'members');
    if (compiled) currentEffect();
  }
});
$('firestorm-insert')?.addEventListener('click', insertFirestormSentence);
for (const id of ['firestorm-duration', 'firestorm-interval', 'firestorm-atk', 'firestorm-type', 'firestorm-direction']) {
  $(id)?.addEventListener('input', renderFirestormPreview);
  $(id)?.addEventListener('change', renderFirestormPreview);
}
// Sub-layer / sub-effect authoring: toggles gate fields; edits refresh the preview only.
$('sublayer-insert')?.addEventListener('click', insertSubLayerSentence);
$('sublayer-enabled')?.addEventListener('change', () => { syncSubLayerFields(); renderSubLayerPreview(); });
$('subeffect-enabled')?.addEventListener('change', () => { syncSubLayerFields(); renderSubLayerPreview(); });
$('sublayer-level')?.addEventListener('change', renderSubLayerPreview);
for (const id of ['sublayer-name', 'sublayer-threshold', 'sublayer-count', 'sublayer-action',
  'subeffect-name', 'subeffect-desc', 'subeffect-duration']) {
  $(id)?.addEventListener('input', renderSubLayerPreview);
  $(id)?.addEventListener('change', renderSubLayerPreview);
}
$('sublayer-name')?.addEventListener('input', () => persistSubLayerPref(SUBLAYER_NAME_KEY, $('sublayer-name').value));
$('subeffect-name')?.addEventListener('input', () => persistSubLayerPref(SUBEFFECT_NAME_KEY, $('subeffect-name').value));
for (const id of ['counter-alliance', 'slug', 'name-vi']) $(id)?.addEventListener('change', renderSubLayerPreview);
syncActivation();
renderFirestormPreview();
syncSubLayerFields();
$('compile').addEventListener('click', doCompile);
$('preview').addEventListener('click', async () => {
  clear();
  try {
    if (!currentEffect().ok) { fail(compiled.warnings.join(' ')); return; }
    const j = await api('/preview', { spec: spec() });
    $('result').textContent = JSON.stringify(j.record, null, 2);
  } catch (e) { fail(e); }
});
$('apply').addEventListener('click', async () => {
  clear();
  try {
    if (!currentEffect().ok) { fail(compiled.warnings.join(' ')); return; }
    const body = { spec: spec(), icon: iconData ? { data: iconData } : null };
    const j = await api(editingId ? '/edit' : '/apply', editingId ? { id: editingId, ...body } : body);
    $('result').textContent = JSON.stringify(j, null, 2);
    log(`[ok] ${j.id} → ${t('现在可以在“添加干员”工具中选择它。')}`);
    resetForm();
    await loadMeta();
  } catch (e) { fail(e); }
});
$('remove').addEventListener('click', async () => {
  clear();
  try {
    const id = editingId || `bond_x_bf_${$('slug').value.trim().toLowerCase().replaceAll('-', '_')}_one`;
    const j = await api('/delete', { id });
    $('result').textContent = JSON.stringify(j, null, 2);
    resetForm();
    await loadMeta();
  } catch (e) { fail(e); }
});
$('cancel-edit').addEventListener('click', () => { clear(); resetForm(); });
$('bond-list-toggle').addEventListener('click', () => { bondListCollapsed = !bondListCollapsed; renderBondListToggle(); });
$('bond-list').addEventListener('click', async (e) => {
  const button = e.target.closest('button[data-action]');
  if (!button) return;
  clear();
  try {
    if (button.dataset.action === 'edit') await beginEdit(button.dataset.id);
    else {
      const j = await api('/delete', { id: button.dataset.id });
      $('result').textContent = JSON.stringify(j, null, 2);
      if (editingId === button.dataset.id) resetForm();
      await loadMeta();
    }
  } catch (err) { fail(err); }
});
$('wiki-icon').addEventListener('click', async () => {
  clear();
  try {
    const file = $('wiki-file').value.trim();
    if (!file.startsWith('File:')) { fail(t('请输入 File: 开头的维基文件名')); return; }
    const j = await api(`/wiki-icon?file=${encodeURIComponent(file)}`);
    setIcon(j.data);
    log(`[icon] ${j.source.host} · ${j.source.file}`);
  } catch (e) { fail(e); }
});
$('file').addEventListener('change', (e) => chooseFile(e.target.files?.[0]));
const drop = $('drop');
drop.addEventListener('click', () => $('file').click());
drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', (e) => {
  e.preventDefault(); drop.classList.remove('over');
  chooseFile(e.dataTransfer?.files?.[0]).catch(fail);
});
$('lang').addEventListener('change', (e) => { switchLang(e.target.value).catch(fail); });
onLangChange(applyI18n);
// Token and alliance names come from localized game data; overlays can settle after the first paint.
data.subscribe((name) => {
  if (!meta) return;
  if (name === 'tokens') renderTokenOptions();
  if (name === 'bonds') renderCounterAllianceOptions();
});

await initLang();
applyI18n();
Promise.all([data.load('tokens'), data.load('bonds')]).catch(() => {});
await loadMeta().catch(fail);
