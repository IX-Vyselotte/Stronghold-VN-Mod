// public/tools/add-operator.js — browser UI for the Operator Forge.
// The page keeps the game's Chinese data and asks the same-origin /api/operator-forge API to resolve a wiki page,
// build a normal/elite chess pair, download its Spine art and (after review) write the server's overlay files.
// All visible text goes through t()/the language packs; this file is external so the site CSP can allow it.

import { initLang, htmlLang, switchLang } from '../js/ui/lang.js';
import { getLang, onLangChange, N_, tc, t } from '../../shared/i18n.js';
import { data } from '../js/data.js';
import { forgeLabel, forgeOption } from './forge-labels.js';
import { translateGarrisonText } from '../../shared/garrison-effect-compiler.js';

const $ = (id) => document.getElementById(id);
const API = '/api/operator-forge';
const VOICE_TEXT = Object.freeze({
  all: N_('全部'), cn: N_('中文'), jp: N_('日语'), en: N_('英语'), kr: N_('韩语'), native: N_('本土语言'),
});
const TEXT = [
  'title', 'subtitle', 'lang-l', 'back', 'source-h', 'query-l', 'tier-l', 'skill-l', 'module-l',
  'tribes-s', 'systems-s', 'garrisons-s', 'garrison-alliance-l',
  'attr-translate-h', 'attr-translate-l', 'attr-translate-help', 'attr-translate', 'attr-translate-use',
  'attr-guide-s', 'attr-guide-general', 'attr-guide-stat', 'attr-guide-layer', 'attr-guide-layer-stat',
  'attr-guide-shipped', 'attr-guide-temp', 'attr-guide-rules', 'attr-guide-skill-kill', 'attr-guide-sublayer',
  'voices-l', 'voice-lang-l', 'voice-variety-l',
  'preview', 'apply', 'cancel-edit', 'export-apk', 'save-apk', 'result-h', 'result-empty', 'added-h', 'entry-filter-l',
  'shipped-h', 'shipped-filter-l', 'apk-device-l', 'apk-refresh', 'apk-install-l',
];
const VOICE_LANG_OPTIONS = Object.freeze([
  ['all', VOICE_TEXT.all], ['cn', VOICE_TEXT.cn], ['jp', VOICE_TEXT.jp], ['en', VOICE_TEXT.en], ['kr', VOICE_TEXT.kr], ['native', VOICE_TEXT.native],
]);
let meta = null, token = null, current = null, searchTimer = 0;
/** The /meta entry being edited. Set only from the added-operator list; null means "add a new operator". */
let editingEntry = null;
/** ADB devices and the last polled job progress, kept so language changes can redraw them. */
let apkDevices = [], apkProgress = null;
let lastApkJobId = null;
/** Display translations returned by the last preview, keyed by the Chinese source string. */
const preview = {};
/** Last Vietnamese-only Attribute translation, kept so a language switch can redraw its status lines. */
let translated = null;
/** List collapse state is UI-only: it survives redraws and language switches but is not persisted. */
let addedCollapsed = false, shippedCollapsed = false, garrisonsCollapsed = false;

/** Rebuild the display dictionary from the last preview when the UI language changes. */
function refreshPreview() {
  for (const k of Object.keys(preview)) delete preview[k];
  if (!current) return;
  // The selected pack is authoritative: a missing translation falls back to the source text through data.localeName(),
  // never to English. Chinese is the source language and needs no preview dictionary.
  const lang = getLang();
  if (lang !== 'zh') Object.assign(preview, current.translations?.[lang] || {});
}

/** Redraw the preview's skill / module options in a language; the caller supplies the values to keep. */
function renderPreviewSelects(skillValue, moduleValue) {
  // A shipped preview is a read-only plan: it has no skill/module option lists. Keep the disabled selects exactly as
  // beginEdit() loaded them instead of clearing them to the empty placeholder.
  if (!current || current.shipped) return;
  fillSelect($('skill'), current.skillOptions.map((s) => ({ value: s.index, label: `[${s.index}] ${tr(s.name)} (${s.skillId})` })), skillValue);
  fillSelect($('module'), [
    { value: 'none', label: t('无模块') },
    ...current.moduleOptions.map((m) => ({ value: m.id, label: `${tr(m.name)} (${tr(m.type)}) · ${t('最高等级 {n}', { n: m.maxLevel })}` })),
  ], moduleValue);
}

/** A game-data name (operator, bond, skill) in the player's language, falling back to the source string. */
const tr = (s) => forgeLabel(s, { preview, localeName: (zh) => data.localeName(zh), translate: (zh) => t(zh) });
/** Authored effect lines are data, not markup: escape them before they enter a preview's innerHTML. */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const log = (m) => { $('log').textContent += (m || '') + '\n'; $('log').scrollTop = $('log').scrollHeight; };
const fail = (e) => { $('error').textContent = e?.message || String(e); log('[error] ' + (e?.message || e)); };
const clear = () => { $('error').textContent = ''; $('done').hidden = true; };

/** Redraw a list's toggle label and visibility; the buttons live outside the lists so a redraw keeps their state. */
function renderListToggles() {
  for (const [id, collapsed, listId] of [
    ['added-toggle', addedCollapsed, 'added'], ['shipped-toggle', shippedCollapsed, 'shipped'],
    ['garrisons-toggle', garrisonsCollapsed, 'garrisons'],
  ]) {
    const button = $(id);
    if (!button) continue;
    button.textContent = t(collapsed ? '展开列表' : '收起列表');
    button.setAttribute('aria-expanded', String(!collapsed));
    const list = $(listId);
    if (list) list.hidden = collapsed;
  }
}

function applyI18n() {
  document.documentElement.lang = htmlLang(getLang());
  $('lang').value = getLang();
  if ($('bond-link')) $('bond-link').href = `/tools/add-bond.html?lang=${encodeURIComponent(getLang())}`;
  refreshPreview();
  for (const id of TEXT) {
    const el = $(id);
    const key = el?.dataset.i18n;
    if (key) el.textContent = t(key);
  }
  // Translate every data-i18n label, not only the ids listed in TEXT.
  for (const el of document.querySelectorAll('[data-i18n]')) {
    const key = el.dataset.i18n;
    if (key) el.textContent = t(key);
  }
  $('query').placeholder = t('例如：Weedy, Amiya (Guard)');
  $('apply').textContent = editingEntry ? t('更新') : t('应用');
  $('cancel-edit').textContent = t('取消');
  $('cancel-edit').hidden = !editingEntry;
  for (const id of ['skill', 'module']) {
    const first = $(id).options[0];
    if (first) first.textContent = t('自动选择');
  }
  document.title = t('添加干员');
  fillVoiceLangSelect();
  renderTierOptions();
  renderGarrisonAllianceOptions();
  if ($('attr-translate-text').value.trim()) currentTranslation();
  renderAttrTranslation();
  renderPreviewSelects($('skill').value, $('module').value);
  syncVoiceOptions();
  renderChips();
  if (meta) { renderEntries(); renderShipped(); }
  if (current) render(current);
  renderDeviceOptions();
  if (apkProgress) renderProgress(apkProgress);
  renderListToggles();
  syncSubLayerFields();
}

async function api(path, body) {
  const res = await fetch(API + path, body === undefined
    ? {}
    : { method: 'POST', headers: { 'content-type': 'application/json', 'X-SP-Forge': '1' }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({ ok: false, error: 'HTTP ' + res.status }));
  if (!res.ok || !j.ok) throw new Error(j.error || 'HTTP ' + res.status);
  return j;
}

function deviceLabel(d) {
  return t('设备 {name}（{serial}，{state}）', {
    name: d.model || d.product || d.serial, serial: d.serial, state: d.state,
  });
}

function selectedDevice() {
  const serial = $('apk-device').value;
  return apkDevices.find((d) => d.serial === serial && d.state === 'device') || null;
}

/** Device options are data, not msgids; redraw whenever the ADB list or the language changes. */
function renderDeviceOptions() {
  const sel = $('apk-device');
  if (!sel) return;
  const prior = sel.value;
  sel.innerHTML = '';
  const available = apkDevices.filter((d) => d.state === 'device');
  if (!available.length) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = apkDevices.length ? t('没有可用的 ADB 设备') : t('未检测到 ADB 设备');
    sel.appendChild(opt);
  } else {
    for (const d of apkDevices) {
      const opt = document.createElement('option');
      opt.value = d.serial;
      opt.textContent = deviceLabel(d);
      opt.disabled = d.state !== 'device';
      sel.appendChild(opt);
    }
    if (available.some((d) => d.serial === prior)) sel.value = prior;
    else sel.value = available[0].serial;
  }
  renderDeviceStatus();
}

function renderDeviceStatus() {
  const box = $('apk-device-status');
  if (!box) return;
  if (!$('apk-install').checked) box.textContent = t('仅导出 APK，不安装。');
  else {
    const d = selectedDevice();
    box.textContent = d ? t('将安装到：{device}', { device: deviceLabel(d) }) : t('请先连接并选中一台 ADB 设备。');
  }
}

async function loadDevices() {
  const res = await fetch(`${API}/apk/devices`);
  const j = await res.json().catch(() => ({ ok: false, error: 'HTTP ' + res.status }));
  if (!res.ok || !j.ok) throw new Error(j.error || 'HTTP ' + res.status);
  apkDevices = j.devices || [];
  renderDeviceOptions();
}

const formatMs = (ms) => Number.isFinite(ms) ? Math.max(0, Math.round(ms / 1000)) + 's' : t('计算中');

function renderProgress(jobOrProgress) {
  // Accept a whole status job while polling, or the stored progress object when only the language changed.
  const p = jobOrProgress?.progress || jobOrProgress || null;
  apkProgress = p;
  const box = $('apk-progress');
  if (!box) return;
  box.hidden = !apkProgress;
  if (!apkProgress) return;
  const pct = Number.isFinite(p.percent) ? p.percent : 0;
  $('apk-phase').textContent = t('阶段：{phase}（{percent}%）', {
    phase: p.label || p.id || '—', percent: p.percent == null ? t('计算中') : String(p.percent),
  });
  $('apk-bar').style.width = pct + '%';
  $('apk-eta').textContent = t('已用时 {elapsed}；预计剩余 {eta}', {
    elapsed: formatMs(p.elapsedMs), eta: formatMs(p.etaMs),
  });
  $('apk-steps').textContent = (p.steps || []).map((s) => s.label + (Number.isFinite(s.durationMs) ? ` (${formatMs(s.durationMs)})` : '')).join('\n');
}

function chip(container, item, kind, selected) {
  const el = document.createElement('span');
  el.className = 'chip' + (selected.has(item.id) ? ' on' : '');
  el.dataset.id = item.id;
  const { text, title } = forgeOption(kind, item, { label: tr, lookup: (k, id) => data.lookup(k, id) });
  el.textContent = text;
  el.title = title;
  el.onclick = () => { selected.has(item.id) ? selected.delete(item.id) : selected.add(item.id); el.classList.toggle('on'); };
  container.appendChild(el);
}

/** The option chips are data texts, not msgids: redraw them whenever the UI language or a locale overlay settles. */
function renderChips() {
  if (!meta) return;
  for (const [id, kind, key] of [
    ['tribes', 'bonds', 'tribes'], ['systems', 'bonds', 'systems'], ['garrisons', 'garrisons', 'garrisons'],
  ]) {
    const container = $(id);
    if (!container) continue;
    const chosen = new Set(pickedIds(id));
    container.innerHTML = '';
    for (const item of meta[key] || []) chip(container, item, kind, chosen);
  }
  renderListToggles();
}

function setChips(container, ids) {
  const want = new Set(ids || []);
  for (const el of container.querySelectorAll('.chip')) el.classList.toggle('on', want.has(el.dataset.id));
}

// The server stores one bondIds array; the form splits it by bondType: SEASON = origin bonds, REGULAR = effect bonds.
const pickedIds = (id) => [...$(id).querySelectorAll('.chip.on')].map((e) => e.dataset.id);
const bondIdsOfType = (type) => (meta?.bonds || []).filter((b) => b.type === type).map((b) => b.id);

function fillSelect(sel, options, currentValue, placeholder) {
  sel.innerHTML = '';
  const first = document.createElement('option');
  first.value = ''; first.textContent = placeholder || t('自动选择'); sel.appendChild(first);
  for (const o of options) {
    const el = document.createElement('option');
    el.value = o.value; el.textContent = o.label; sel.appendChild(el);
  }
  sel.value = currentValue ?? '';
}

/** The dub to download is a plain value; no trailing empty option — "全部" is the default first entry. */
function fillVoiceLangSelect() {
  const sel = $('voice-lang');
  const value = sel.value || 'all';
  sel.innerHTML = '';
  for (const [key, label] of VOICE_LANG_OPTIONS) {
    const el = document.createElement('option');
    el.value = key; el.textContent = key === 'native' ? tc('voice-lang', VOICE_TEXT.native) : t(label); sel.appendChild(el);
  }
  sel.value = value;
}

function syncVoiceOptions() {
  const on = $('voices').checked;
  $('voice-lang').disabled = !on;
  $('voice-variety').disabled = !on;
}

// [FORGE] Sub-layer / sub-effect authoring for Operator Forge. The fields only compose one Vietnamese
// sub-layer sentence the shared garrison compiler translates into a `subLayer` structure. No number is invented.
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

/** The alliance named in `[Tên]`: the linked alliance's canonical name from loaded data. */
function subLayerAllianceName() {
  const sel = $('garrison-alliance')?.value || '';
  const a = (meta?.bonds || []).find((x) => x.id === sel);
  return (a?.name || '').trim();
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

function subLayerValidate() {
  if (!subLayerEnabled()) return t('未启用副层。');
  const name = ($('sublayer-name')?.value || '').trim();
  const subCount = Number($('sublayer-count')?.value);
  const action = ($('sublayer-action')?.value || '').trim();
  // Operator Forge does NOT require `số tầng Liên minh` / `N số tầng liên minh`; only match `subLayerName`.
  if (!name) return t('副层名称不能为空。');
  if (SUB_LAYER_FORBIDDEN.test(name)) return t('名称不能包含句号、分号、引号、括号或方括号。');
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
  const subCount = Number($('sublayer-count')?.value);
  const action = ($('sublayer-action')?.value || '').trim() || DEFAULT_SUBLAYER_ACTION;
  // No `số tầng Liên minh` / `N` threshold and no `số tầng liên minh` needed for Operator Forge.
  const condition = `Operator (${action}), `;
  const head = `${condition}tăng ${subCount} "${name}"`;
  let effect = '';
  if (subEffectEnabled()) {
    const effName = ($('subeffect-name')?.value || '').trim();
    const effDesc = ($('subeffect-desc')?.value || '').trim();
    const duration = Number($('subeffect-duration')?.value);
    effect = ` để kích hoạt "${effName}"${effDesc ? ` (${effDesc})` : ''} trong ${duration} giây`;
  }
  return `${head}${effect}.`;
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
  const area = $('attr-translate-text');
  if (!area) { fail(t('找不到目标属性文本字段。')); return; }
  const cur = area.value.trim();
  area.value = cur ? `${cur}\n${sentence}` : sentence;
  translated = null;
  currentTranslation();
  renderAttrTranslation();
  log(t('已插入副层句子到属性文本。'));
}

/** Compile the one Vietnamese input lazily, so Preview/Apply use the same result the panel showed. */
function currentTranslation() {
  const text = $('attr-translate-text').value.trim();
  if (!text) { translated = null; return null; }
  const selected = $('garrison-alliance').value || '';
  // `selected` resolves a duplicate name; `getLang()` makes a language switch re-read localized alliance labels.
  const stamp = `${getLang()}|${selected}|${text}`;
  if (!translated || translated.stamp !== stamp) {
    translated = {
      ...translateGarrisonText({
        text, allies: translationAllies(), selectedAlliances: selected ? [selected] : [],
      }),
      stamp,
    };
  }
  return translated;
}

/** The exact options shown in the form. An edit sends empty bonds explicitly so "clear" is not "infer". */
function formOptions() {
  const bonds = [...new Set([...pickedIds('tribes'), ...pickedIds('systems')])];
  // One Thuộc tính field: ticked shipped records and the authored sentences travel in the same spec. Authored ids are
  // regenerated from the textarea, never re-ticked as source records — otherwise clearing the text would keep them.
  const picked = pickedIds('garrisons').filter((id) => !id.startsWith('garrison_x_bf_'));
  const result = currentTranslation();
  const resolvedIds = result?.ok ? [...new Set(result.allianceLines.flat())] : [];
  const garrisonSpec = {
    picked,
    text: $('attr-translate-text').value.trim(),
    alliances: resolvedIds,
    // Each line keeps its own set; the flat ids remain for older callers and the single-alliance dropdown.
    allianceLines: result?.ok ? result.allianceLines : [],
    alliance: resolvedIds[0] || $('garrison-alliance').value || null,
    label: result?.ok ? (result.alliances[0]?.matched || '') : '',
  };
  const body = {
    query: $('query').value.trim(), tier: Number($('tier').value || 4),
    bonds: editingEntry || bonds.length ? bonds : null,
    garrisonSpec,
    garrisons: garrisonSpec.picked,
    garrisonText: garrisonSpec.text,
    garrisonAlliance: garrisonSpec.alliance,
    garrisonLabel: garrisonSpec.label,
    voices: $('voices').checked,
    voiceLang: $('voice-lang').value || 'all',
    voiceVariety: $('voice-variety').checked,
  };
  if (editingEntry?.shipped) {
    body.shipped = true;
    body.chessId = editingEntry.chessId || editingEntry.baseId;
  }
  if ($('skill').value !== '') body.defaultSkillIndex = Number($('skill').value);
  // `none` is a real choice (remove the module); the empty placeholder means "auto".
  if ($('module').value !== '') body.moduleId = $('module').value;
  return body;
}

/** The tier labels are UI text, so redraw them with the rest of the form on a language switch. */
function renderTierOptions() {
  const value = $('tier').value;
  fillSelect($('tier'), (meta?.tiers || [1, 2, 3, 4, 5, 6]).map((x) => ({ value: x, label: t('阶数 {n}', { n: x }) })), value, '');
}

/** Alliance names are game texts; redraw the authoritative option list on a language switch. */
function renderGarrisonAllianceOptions() {
  const value = $('garrison-alliance').value;
  fillSelect($('garrison-alliance'), (meta?.bonds || []).map((b) => ({ value: b.id, label: `${tr(b.name)} · ${b.id}` })), value, '');
}

/** The panel's only input is Vietnamese: the alliance names come from the same authoritative /meta list as the form. */
function translationAllies() {
  return (meta?.bonds || []).map((b) => ({
    // `name` stays the authoritative source name so the preview's canonical desc matches the server's record;
    // the localized wording goes in `label`, which is what the author actually sees and types in the sentence.
    id: b.id, name: b.name || b.id, label: tr(b.name), desc: b.desc || '', core: !!b.core,
  }));
}

/** Show the exact records a paste produces; the status lines follow the UI language, the record itself is code data. */
function renderAttrTranslation() {
  const out = $('attr-translate-result');
  const use = $('attr-translate-use');
  if (!use || !out) return;
  if (!translated) { out.textContent = ''; use.disabled = true; return; }
  if (!translated.ok) {
    const problems = [
      ...translated.unknown.map((u) => `${u.source}: ${u.reason}`),
      ...translated.warnings.map((w) => `${w.source || ''}: ${w.message}`),
    ];
    out.textContent = [
      t('翻译失败：句子不符合支持的句式。'),
      ...(translated.candidates.length
        ? [t('同名盟约：{name}', { name: translated.candidates.map((a) => `${a.matched} (${a.id})`).join(', ') })]
        : []),
      ...problems,
    ].join('\n');
    use.disabled = true;
    return;
  }
  out.textContent = [
    t('翻译成功：点击“填入驻守”把句子与盟约送到表单。'),
    ...(translated.alliances.length
      ? [t('关联盟约：{name}', { name: translated.alliances.map((a) => `${a.matched} (${a.id})`).join(', ') })]
      : []),
    // Vietnamese is the authored source, so show the author's exact line even before a preview dictionary exists.
    // Every other pack resolves the canonical record label through the selected language's dictionary.
    ...translated.effects.map((e, i) => `${i + 1}. ${getLang() === 'vi' ? e.source : tr(e.descCanonical)}  ${
      JSON.stringify({ effectKey: e.effectKey, eventType: e.eventType, bb: e.bb, bbStr: e.bbStr })}`),
  ].join('\n');
  use.disabled = false;
}

function doTranslate() {
  clear();
  if (!currentTranslation()) {
    $('attr-translate-result').textContent = t('请先输入越南语属性文本。');
    $('attr-translate-use').disabled = true;
    return;
  }
  renderAttrTranslation();
}

/** Confirm the resolved alliance in the dropdown; the Vietnamese box itself is the only Thuộc tính text input. */
function useTranslation() {
  const result = currentTranslation();
  if (!result?.ok) return;
  if (result.resolved) $('garrison-alliance').value = result.resolved.id;
  log(t('翻译结果已填入驻守表单。'));
}

async function loadMeta() {
  meta = await api('/meta');
  renderTierOptions();
  // The id is authoritative: the form never lets the author type one, only choose from /meta's bond list.
  renderGarrisonAllianceOptions();
  renderChips();
  renderEntries();
  renderShipped();
  // A late /meta response must not disable an edit that is already in progress.
  $('apply').disabled = !editingEntry;
  $('export-apk').disabled = false;
  if (meta.entries?.length) log(t('已添加 {n} 个自定义干员：{names}', { n: meta.entries.length, names: meta.entries.map((e) => tr(e.name)).join(', ') }));
  if (meta.i18n?.entries) log(t('自定义词典：{n} 条（{ops}）', { n: meta.i18n.entries, ops: (meta.i18n.operators || []).join(', ') }));
}

/** Return the form to "add" mode without touching the success/error panels unless asked. */
function resetForm({ keepDone = false } = {}) {
  editingEntry = null;
  token = null; current = null;
  for (const k of Object.keys(preview)) delete preview[k];
  $('query').value = '';
  $('tier').value = '4';
  fillSelect($('skill'), [], null, t('自动选择'));
  fillSelect($('module'), [], null, t('自动选择'));
  for (const id of ['tribes', 'systems', 'garrisons']) setChips($(id), []);
  $('attr-translate-text').value = '';
  translated = null;
  $('attr-translate-result').textContent = '';
  $('attr-translate-use').disabled = true;
  $('garrison-alliance').value = '';
  // Sub-layer / sub-effect authoring resets to a clean, disabled section.
  if ($('sublayer-enabled')) $('sublayer-enabled').checked = false;
  if ($('subeffect-enabled')) $('subeffect-enabled').checked = false;
  for (const id of ['sublayer-name', 'sublayer-count', 'sublayer-action',
    'subeffect-name', 'subeffect-desc', 'subeffect-duration']) {
    if ($(id)) $(id).value = '';
  }
  persistSubLayerPref(SUBLAYER_NAME_KEY, '');
  persistSubLayerPref(SUBEFFECT_NAME_KEY, '');
  syncSubLayerFields();
  $('voices').checked = false;
  $('voice-lang').value = 'all';
  $('voice-variety').checked = false;
  for (const id of ['query', 'skill', 'module', 'voices', 'voice-lang', 'voice-variety']) $(id).disabled = false;
  syncVoiceOptions();
  $('apply').disabled = true;
  $('apply').textContent = t('应用');
  $('cancel-edit').hidden = true;
  if (!keepDone) clear();
}

/** Authored Vietnamese lines live on the Forge garrison records; /meta only sends a shipped row's ids. */
async function authoredTextOf(e) {
  if (!e.shipped) return '';
  await data.load('garrisons').catch(() => {});
  return (e.garrisonIds || [])
    .filter((id) => id.startsWith('garrison_x_bf_'))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    .map((id) => data.lookupRaw('garrisons', id)?.forgeText || '')
    .filter(Boolean)
    .join('\n');
}

/** Load an existing entry into the same form used for adding, including its exact option choices. */
async function beginEdit(e) {
  clear();
  editingEntry = e;
  token = null; current = null;
  for (const k of Object.keys(preview)) delete preview[k];
  $('query').value = e.wikiTitle || e.query || e.charId;
  $('tier').value = String(e.tier ?? 4);
  const hasSkill = Number.isInteger(e.skillIndex);
  fillSelect($('skill'), hasSkill ? [{ value: e.skillIndex, label: `[${e.skillIndex}]` }] : [],
    hasSkill ? String(e.skillIndex) : '', t('自动选择'));
  const moduleChoice = e.moduleChoice ?? (e.moduleId ? e.moduleId : 'auto');
  const moduleOpts = [];
  if (moduleChoice === 'none') moduleOpts.push({ value: 'none', label: t('无模块') });
  else if (e.moduleId) moduleOpts.push({ value: e.moduleId, label: e.moduleId });
  fillSelect($('module'), moduleOpts, moduleChoice === 'auto' ? '' : moduleChoice, t('自动选择'));
  // The entry stores one bondIds array; tick only the chips of the matching type so the two groups stay honest.
  const season = new Set(bondIdsOfType('SEASON'));
  const regular = new Set(bondIdsOfType('REGULAR'));
  const bonds = e.bonds || [];
  setChips($('tribes'), bonds.filter((id) => season.has(id)));
  setChips($('systems'), bonds.filter((id) => regular.has(id)));
  const garrison = e.garrison || {};
  // A shipped record keeps its own _a/_b garrison pair; prefill the normal form so the server can re-derive the elite one.
  // Forge-authored ids are deliberately not ticks: they are rebuilt from the Vietnamese text on the next apply.
  const shippedPicked = (e.garrisonIds || []).map((id) => {
    if (!id.endsWith('_b')) return id;
    const normal = `${id.slice(0, -2)}_a`;
    return (meta?.garrisons || []).some((g) => g.id === normal) ? normal : id;
  }).filter((id) => !id.startsWith('garrison_x_bf_'));
  const picked = garrison.picked || (e.shipped ? shippedPicked : e.garrisons) || [];
  setChips($('garrisons'), picked.filter((id) => !id.startsWith('garrison_x_bf_')));
  const authoredText = await authoredTextOf(e);
  $('attr-translate-text').value = garrison.text || e.garrisonText || authoredText;
  // Restore the manual tie-breaker before translating so a duplicate name keeps its original alliance.
  $('garrison-alliance').value = garrison.alliance || e.garrisonAlliance || '';
  translated = null;
  currentTranslation();
  $('voices').checked = e.voices ?? !!e.hasWikiVoices;
  $('voice-lang').value = e.voiceLang || 'all';
  $('voice-variety').checked = !!e.voiceVariety;
  if (e.shipped) {
    // A shipped pair keeps its art, skill, module and voice; only tier / bonds / Thuộc tính are editable here.
    for (const id of ['query', 'skill', 'module', 'voices', 'voice-lang', 'voice-variety']) $(id).disabled = true;
    log(t('正在编辑官方干员 {name}（{id}）：将生成替换记录；可修改阶数、羁绊与属性，原版会另行保存。', { name: tr(e.name), id: e.chessId }));
  } else {
    for (const id of ['query', 'skill', 'module', 'voices']) $(id).disabled = false;
    log(t('正在编辑：{name}', { name: tr(e.name) }));
  }
  syncVoiceOptions();
  $('apply').disabled = false;
  $('apply').textContent = t('更新');
  $('cancel-edit').hidden = false;
  const p = document.createElement('p');
  p.className = 'muted';
  p.textContent = e.shipped
    ? t('官方干员无需维基名称；技能、模块与语音选项不可修改。')
    : t('修改选项后点击预览查看，或直接点击更新保存。');
  $('result').replaceChildren(p);
}

function renderEntries() {
  const box = $('added');
  box.hidden = addedCollapsed;
  box.innerHTML = '';
  const q = ($('entry-filter')?.value || '').trim().toLocaleLowerCase();
  const entries = (meta?.entries || []).filter((e) => !q || [
    e.charId, e.baseId, e.goldenId, e.wikiTitle, e.query, e.name, tr(e.name),
  ].some((v) => String(v ?? '').toLocaleLowerCase().includes(q)));
  if (!entries.length) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = q ? t('没有匹配的干员。') : t('尚未添加干员。');
    box.appendChild(p);
    return;
  }
  for (const e of entries) {
    const row = document.createElement('div');
    row.className = 'added-row';
    if (editingEntry?.charId === e.charId) row.style.borderColor = 'var(--mint)';
    const who = document.createElement('span');
    who.className = 'who';
    const tier = e.tier == null ? '—' : t('阶数 {n}', { n: e.tier });
    const skill = e.skillIndex == null ? t('自动选择') : t('技能 {n}', { n: e.skillIndex });
    who.textContent = `${tr(e.name)} · ${tier}`;
    const info = document.createElement('span');
    info.className = 'info';
    info.textContent = `${e.baseId} / ${e.goldenId} · ${skill}${e.moduleId ? ' · ' + e.moduleId : ''} · ${e.appliedAt ? new Date(e.appliedAt).toLocaleString(getLang()) : ''}`;
    info.title = [e.charId, e.wikiTitle || '', ...(e.bonds || []), ...(e.garrisons || [])].filter(Boolean).join(' · ');
    const edit = document.createElement('button');
    edit.dataset.testid = 'forge-edit';
    edit.textContent = t('编辑');
    edit.onclick = () => beginEdit(e);
    const del = document.createElement('button');
    del.className = 'danger';
    del.dataset.testid = 'forge-delete';
    del.textContent = t('删除');
    del.onclick = () => removeEntry(e);
    row.append(who, info, edit, del);
    box.appendChild(row);
  }
}

/** Shipped operators get an id-preserving replacement record; an updated row can also restore its saved original. */
function renderShipped() {
  const box = $('shipped');
  if (!box) return;
  box.hidden = shippedCollapsed;
  box.innerHTML = '';
  const q = ($('shipped-filter')?.value || '').trim().toLocaleLowerCase();
  const rows = (meta?.shipped || []).filter((e) => !q || [
    e.chessId, e.charId, e.name, tr(e.name), ...(e.bonds || []),
  ].some((v) => String(v ?? '').toLocaleLowerCase().includes(q)));
  if (!rows.length) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = q ? t('没有匹配的官方干员。') : t('尚未找到官方干员。');
    box.appendChild(p);
    return;
  }
  for (const e of rows) {
    const row = document.createElement('div');
    row.className = 'added-row';
    if (editingEntry?.shipped && editingEntry.chessId === e.chessId) row.style.borderColor = 'var(--mint)';
    const who = document.createElement('span');
    who.className = 'who';
    who.textContent = `${tr(e.name)} · ${t('阶数 {n}', { n: e.tier })}${e.updated ? ` <span class="pill">${t('已更新')}</span>` : ''}`;
    const info = document.createElement('span');
    info.className = 'info';
    info.textContent = `${e.chessId} / ${e.goldenId} · ${(e.bonds || []).join(', ') || '—'}`;
    info.title = [e.charId, ...(e.garrisonIds || [])].filter(Boolean).join(' · ');
    const edit = document.createElement('button');
    edit.dataset.testid = 'forge-shipped-edit';
    edit.textContent = t('编辑');
    edit.onclick = () => beginEdit({ ...e, shipped: true });
    row.append(who, info, edit);
    if (e.updated) {
      const revert = document.createElement('button');
      revert.className = 'danger';
      revert.dataset.testid = 'forge-shipped-revert';
      revert.textContent = t('撤销更新');
      revert.onclick = () => revertShipped(e);
      row.append(revert);
    }
    box.appendChild(row);
  }
}

async function removeEntry(e) {
  if (!confirm(t('确认删除干员 {name}（{base} / {elite}）？相关文件会先备份。', { name: tr(e.name), base: e.baseId, elite: e.goldenId }))) return;
  if (editingEntry?.charId === e.charId) resetForm();
  clear();
  try {
    const j = await api('/delete', { charId: e.charId });
    log(t('已删除 {name}：{chess} 张卡牌、{tokens} 个召唤物、{assets} 个素材；请刷新页面。', {
      name: tr(e.name), chess: j.removedChess.length, tokens: j.removedTokens.length, assets: j.deletedAssets,
    }));
    if (current && (current.charId === e.charId || current.ids?.baseId === e.baseId)) {
      token = null; current = null;
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = t('该干员已被删除。选择其他干员后再次预览。');
      $('result').replaceChildren(p);
    }
    await loadMeta();
  } catch (err) { fail(err); }
}

/** Remove a shipped replacement and restore the snapshot saved when it was first updated. */
async function revertShipped(e) {
  const message = t('确认撤销官方干员 {name}（{base} / {elite}）的更新并恢复原版？当前替换记录会被删除，数据会先备份。', {
    name: tr(e.name), base: e.chessId, elite: e.goldenId,
  });
  if (!confirm(message)) return;
  if (editingEntry?.shipped && editingEntry.chessId === e.chessId) resetForm();
  clear();
  try {
    const j = await api('/revert', { chessId: e.chessId });
    $('done').hidden = false;
    $('done').innerHTML = [
      t('已撤销 {name}（{base} / {elite}）的更新并恢复原版；请刷新游戏页面并开始新对局。', {
        name: tr(j.name), base: j.baseId, elite: j.goldenId,
      }),
      t('备份：{backup}', { backup: j.backup }),
    ].map(esc).join('<br>');
    log(t('应用成功：{files}', { files: (j.files || []).join(', ') }));
    await loadMeta();
  } catch (err) { fail(err); }
}

async function search() {
  const q = $('query').value.trim();
  const box = $('suggest');
  if (q.length < 2) { box.style.display = 'none'; box.innerHTML = ''; return; }
  try {
    const j = await api('/search?q=' + encodeURIComponent(q));
    box.innerHTML = '';
    for (const title of j.titles || []) {
      const d = document.createElement('div');
      d.textContent = title;
      d.onclick = () => { $('query').value = title; box.style.display = 'none'; doPreview(); };
      box.appendChild(d);
    }
    box.style.display = box.childElementCount ? 'block' : 'none';
  } catch (e) { box.style.display = 'none'; }
}

async function doPreview() {
  clear();
  const body = formOptions();
  if (!body.query) { fail(new Error(t('请输入干员名称'))); return; }
  log(body.shipped ? t('正在检查官方干员的改动……') : t('正在读取维基与官方数据并下载素材……'));
  $('preview').disabled = true;
  try {
    // Shipped edits have no prepared operator dictionary; ask the server to translate only the authored Attribute
    // lines for this preview so the compiled result follows the selected interface language too.
    const j = await api('/preview', body.shipped ? { ...body, withI18n: true } : body);
    token = j.token; current = j;
    refreshPreview();
    const st = j.translations?.stats;
    if (st) {
      let line = t('翻译：{strings} 条 · EN 官方 {officialEn} / 自动 {machineEn} · VI 自动 {machineVi}', {
        strings: st.strings, officialEn: st.officialEn, machineEn: st.machineEn, machineVi: st.machineVi,
      });
      if (st.viFallbackEn) line += t('，其中 {n} 条回退到 EN', { n: st.viFallbackEn });
      if (st.unresolved) line += t('，{n} 条未翻译', { n: st.unresolved });
      log(line);
    }
    $('apply').disabled = false;
    renderPreviewSelects(j.selectedSkillIndex, j.moduleChoice === 'none' ? 'none' : j.selectedModuleId);
    // An empty selection lets the forge infer both lists; either way the preview's single bondIds array is split back.
    // A shipped DTO carries the planned bonds inside after.normal; an added-operator DTO has the flat bonds array.
    const previewBonds = j.bonds || j.after?.normal?.bonds || [];
    setChips($('tribes'), previewBonds);
    setChips($('systems'), previewBonds);
    // Only tick source records the author can pick. Authored ids are regenerated from the textarea and must stay
    // unticked, or clearing the Vietnamese text would leave their old effects in the next saved plan.
    const garrisonIds = (j.garrison?.picked || j.garrisons || [])
      .filter((id) => !id.startsWith('garrison_x_bf_'));
    setChips($('garrisons'), garrisonIds);
    render(j);
    log(t('检查上方技能/模块后点击应用。'));
  } catch (e) { fail(e); $('apply').disabled = true; }
  finally { $('preview').disabled = false; }
}

function kv(k, v) { return kvHtml(k, esc(v)); }
function kvHtml(k, v) { return `<div class="kv"><b>${esc(k)}</b><div>${v}</div></div>`; }
function voiceSummary(v) {
  if (!v || v.enabled === false) return t('未获取');
  if (v.error) return t('未获取：{error}', { error: v.error });
  let line = t('{rows} 句 · {files} 个文件 · {langs}', {
    rows: v.rows || 0, files: v.files || 0, langs: (v.languages || []).join(' / ') || '—',
  });
  if (v.voiceLang && v.voiceLang !== 'all') {
    const label = VOICE_LANG_OPTIONS.find(([key]) => key === v.voiceLang)?.[1] || v.voiceLang;
    line += ' · ' + t(label);
  }
  if (v.voiceVariety) line += ' · ' + t('战斗语音使用维基全部台词');
  return line;
}
function render(j) {
  if (j.shipped) {
    const fmt = (s) => s ? Object.entries(s).map(([k, v]) => `${k}: ${v}`).join(' · ') : '—';
    const before = j.before?.normal || {}, after = j.after?.normal || {};
    $('result').innerHTML = [
      kvHtml(t('名称 / 干员 ID'), `${esc(tr(j.name))} <span class="pill">${esc(j.charId)}</span>`),
      kvHtml(t('编号'), `${esc(j.ids.baseId)} / ${esc(j.ids.goldenId)} <span class="pill">${esc(t('保持不变'))}</span>`),
      kv(t('阶数'), `${t('阶数 {n}', { n: before.tier })} → ${t('阶数 {n}', { n: after.tier })} · ${t('价格')} ${before.price} → ${after.price} · ${t('售价')} ${before.sellPrice} → ${after.sellPrice}`),
      kv(t('羁绊'), `${(before.bonds || []).join(', ') || '—'} → ${(after.bonds || []).join(', ') || '—'}`),
      kv(t('驻守'), `${(before.garrisonIds || []).join(', ') || '—'} → ${(after.garrisonIds || []).join(', ') || '—'}`),
      kv(t('普通 · E1 / 技能 7'), `${fmt(before.status)} → ${fmt(after.status)}`),
      ...((j.garrisonEffects?.dsl || []).length ? [kvHtml(t('编译结果'),
        j.garrisonEffects.dsl.map((d) => `${esc(d.when)}: ${(d.do || []).map((x) => esc(typeof x === 'string' ? tr(x) : JSON.stringify(x))).join(' · ')}`).join('<br>'))] : []),
    ].join('');
    return;
  }
  const fmt = (s) => s ? Object.entries(s).map(([k, v]) => `${k}: ${v}`).join(' · ') : '—';
  const tribeSet = new Set(bondIdsOfType('SEASON'));
  const systemSet = new Set(bondIdsOfType('REGULAR'));
  const bondIds = (set) => (j.bonds || []).filter((id) => set.has(id)).join(', ') || '—';
  const sk = (x) => x ? `${esc(tr(x.name || x.skillId))} <span class="pill">${esc(x.skillId)} · ${esc(t('等级 {n}', { n: x.level }))} · ${esc(t('序号 {n}', { n: x.index }))}${x.prefabId && x.prefabId !== x.skillId ? ' · ' + esc(t('预制 {id}', { id: x.prefabId })) : ''}</span>` : '—';
  const mod = (x) => x ? `${esc(tr(x.name || x.id || '—'))} <span class="pill">${esc(x.id || t('无'))} · ${esc(t('等级 {n}', { n: x.level }))} · ${esc(x.active ? t('生效') : t('未生效'))}</span>` : '—';
  $('result').innerHTML = [
    kvHtml(t('名称 / 干员 ID'), `${esc(tr(j.name))} <span class="pill">${esc(j.charId)}</span><br><span class="muted">${esc(t('维基'))}: ${esc(j.wiki?.title || '—')}${j.wiki?.redirectedFrom ? ' ← ' + esc(j.wiki.redirectedFrom) : ''} · ${esc(t('文件名'))}: ${esc(j.wiki?.filename || '—')}</span>`),
    kv(t('阶数 / 职业'), `${t('阶数 {n}', { n: j.tier })} · ${j.profession || '—'} · ${j.subProfessionId || '—'}`),
    kv(t('编号'), `${j.ids.baseId} / ${j.ids.goldenId}`),
    kv(t('阵营'), bondIds(tribeSet)),
    kv(t('效果'), bondIds(systemSet)),
    kv(t('驻守'), (j.garrisons || []).join(', ') || '—'),
    ...((j.garrisonEffects?.dsl || []).length ? [kvHtml(t('编译结果'),
      j.garrisonEffects.dsl.map((d) => `${esc(d.when)}: ${(d.do || []).map((x) => esc(typeof x === 'string' ? tr(x) : JSON.stringify(x))).join(' · ')}`).join('<br>'))] : []),
    kvHtml(t('普通 · E1 / 技能 7'), `${esc(fmt(j.normal?.status))}<br>${sk(j.normal?.skill)}`),
    kvHtml(t('精英 · E2 / M3'), `${esc(fmt(j.golden?.status))}<br>${sk(j.golden?.skill)}<br>${esc(t('模块'))}: ${mod(j.golden?.module)}`),
    kvHtml(t('属性'), `${esc(t('普通'))}: ${esc(fmt(j.normal?.stats))}<br>${esc(t('精英'))}: ${esc(fmt(j.golden?.stats))}`),
    kv(t('素材'), `${j.assets?.files || 0} · ${t('角色')}: ${(j.assets?.chars || []).join(', ')}`),
    kv(t('战斗语音'), voiceSummary(j.voice)),
  ].filter(Boolean).join('') + (j.warnings?.length ? '<p class="warn">' + esc(t('警告')) + '：' + esc(j.warnings.join('；')) + '</p>' : '');
}

async function updateEntry() {
  const entry = editingEntry;
  if (!entry) return;
  const shipped = !!entry.shipped;
  const message = shipped
    ? t('确认为官方干员 {name}（{base} / {elite}）创建替换记录？原版会另行保存并可撤销，数据会先备份。', {
      name: tr(entry.name), base: entry.chessId, elite: entry.goldenId,
    })
    : t('确认修改干员 {name}（{base} / {elite}）？现有数据会被替换并先备份。', {
      name: tr(entry.name), base: entry.baseId, elite: entry.goldenId,
    });
  if (!confirm(message)) return;
  clear(); $('apply').disabled = true;
  log(t('正在写入数据……'));
  try {
    // Post the options currently shown, not an old preview token: changing chips after a preview must still be saved.
    // A shipped edit still needs a fresh preview solely to translate its authored Attribute lines into every pack.
    const options = shipped
      ? { shipped: true, chessId: entry.chessId, ...formOptions() }
      : { charId: entry.charId, ...formOptions() };
    if (shipped) {
      const plan = await api('/preview', { ...options, withI18n: true });
      options.token = plan.token;
      options.garrisonI18n = plan.translations;
    }
    const j = await api('/edit', options);
    $('done').hidden = false;
    $('done').innerHTML = [
      shipped
        ? t('已为官方干员 {name}（{base} / {elite}）创建替换记录，阶数 {tier}；原 ID 保持不变，原版已另存。', { name: tr(j.name), base: j.baseId, elite: j.goldenId, tier: j.tier })
        : t('已修改干员 {name}（{base} / {elite}），阶数 {tier}。', { name: tr(j.name), base: j.baseId, elite: j.goldenId, tier: j.tier }),
      t('备份：{backup}', { backup: j.backup }),
      t('服务器数据已重新加载。请刷新游戏页面并开始新对局，干员才会出现在同阶商店中。'),
    ].map(esc).join('<br>');
    log(t('应用成功：{files}', { files: (j.files || []).join(', ') }));
    resetForm({ keepDone: true });
    await loadMeta();
  } catch (e) { fail(e); $('apply').disabled = false; }
}

async function apply() {
  if (editingEntry) return updateEntry();
  if (!token || !current) return;
  clear(); $('apply').disabled = true;
  log(t('正在写入数据……'));
  try {
    const j = await api('/apply', { token });
    token = null;
    $('done').hidden = false;
    $('done').innerHTML = [
      t('已添加 {name}（{base} / {elite}），阶数 {tier}。', { name: tr(j.name), base: j.baseId, elite: j.goldenId, tier: j.tier }),
      t('备份：{backup}', { backup: j.backup }),
      t('服务器数据已重新加载。请刷新游戏页面并开始新对局，干员才会出现在同阶商店中。'),
    ].map(esc).join('<br>');
    log(t('应用成功：{files}', { files: (j.files || []).join(', ') }));
    await loadMeta();
  } catch (e) { fail(e); $('apply').disabled = false; }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Export the current data/art set as an APK and, if asked, install it on the explicitly selected ADB device. */
async function buildApk() {
  const install = $('apk-install').checked;
  const device = install ? selectedDevice() : null;
  if (install && !device) {
    fail(new Error(t('请先连接并选中一台 ADB 设备，或取消自动安装。')));
    return;
  }
  if (device && !confirm(t('将把 APK 安装到设备 {device}。继续？', { device: deviceLabel(device) }))) return;
  clear();
  $('export-apk').disabled = true;
  $('save-apk').disabled = true;
  $('apk-status').hidden = true;
  renderProgress(null);
  log(install ? t('正在打包 APK，目标设备：{device}…', { device: deviceLabel(device) }) : t('正在打包 APK…'));
  try {
    const started = await api('/apk', { install, serial: device?.serial || '' });
    const id = started.job?.id;
    log(t('APK 构建任务已开始：{id}', { id: id || '—' }));
    for (;;) {
      await sleep(1000);
      const s = await api('/apk/status?id=' + encodeURIComponent(id || ''));
      const job = s.job;
      if (!job) throw new Error(t('APK 构建任务不存在。'));
      renderProgress(job);
      if (job.state === 'error') throw new Error(t('APK 构建失败：{error}', { error: job.error || '—' }));
      if (job.state !== 'done') continue;
      const r = job.result || {};
      const box = $('apk-status');
      box.replaceChildren();
      const line = (text) => { const p = document.createElement('p'); p.textContent = text; box.appendChild(p); };
      line(t('APK 已导出：{path}', { path: r.apkPath || '—' }));
      if (r.reused) line(t('输入未变化：复用了上次已签名的 APK，无需重新打包。'));
      if (r.installed) line(t('已自动安装到：{device}', { device: deviceLabel(r.targetDevice || { serial: r.installedTo || '—' }) }));
      if (r.sha256) line(t('SHA-256：{hash}', { hash: r.sha256 }));
      if (id) {
        const a = document.createElement('a');
        a.href = `${API}/apk/download?id=${encodeURIComponent(id)}`;
        a.textContent = t('下载 APK');
        box.appendChild(a);
      }
      box.hidden = false;
      log(t('APK 已导出：{path}', { path: r.apkPath || '—' }));
      await loadDevices().catch(() => {});
      return;
    }
  } catch (e) { fail(e); }
  finally { $('export-apk').disabled = false; renderDeviceStatus(); }
}

$('query').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(search, 280); });
$('query').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('suggest').style.display = 'none'; doPreview(); } });
$('preview').onclick = doPreview;
$('apply').onclick = apply;
$('cancel-edit').onclick = () => resetForm();
$('export-apk').onclick = buildApk;
$('save-apk').onclick = async () => {
  if (!lastApkJobId) return;
  clear();
  $('save-apk').disabled = true;
  try {
    const r = await fetch(`${API}/apk/download?id=${encodeURIComponent(lastApkJobId)}`);
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      throw new Error(j.error || 'HTTP ' + r.status);
    }
    const blob = await r.blob();
    const name = 'stronghold-offline-forge.apk';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    log(t('APK 已保存到导出目录：{path}', { path: 'exports/operator-forge-apk/latest.apk' }));
    $('apk-status').hidden = false;
  } catch (e) { fail(e); }
  finally { $('save-apk').disabled = !lastApkJobId; }
};
$('entry-filter').oninput = () => renderEntries();
$('shipped-filter').oninput = () => renderShipped();
$('added-toggle').onclick = () => { addedCollapsed = !addedCollapsed; renderListToggles(); };
$('shipped-toggle').onclick = () => { shippedCollapsed = !shippedCollapsed; renderListToggles(); };
$('garrisons-toggle')?.addEventListener('click', () => { garrisonsCollapsed = !garrisonsCollapsed; renderListToggles(); });
$('lang').addEventListener('change', (e) => { switchLang(e.target.value).catch(fail); });
// A manual choice is only needed when a sentence's alliance name is ambiguous; re-run the translation with it.
$('garrison-alliance').onchange = () => {
  if ($('attr-translate-text').value.trim()) doTranslate();
};
// Sub-layer / sub-effect authoring: toggles gate fields; edits refresh the preview only.
$('sublayer-insert')?.addEventListener('click', insertSubLayerSentence);
$('sublayer-enabled')?.addEventListener('change', () => syncSubLayerFields());
$('subeffect-enabled')?.addEventListener('change', () => syncSubLayerFields());
for (const id of ['sublayer-name', 'sublayer-count', 'sublayer-action',
  'subeffect-name', 'subeffect-desc', 'subeffect-duration']) {
  $(id)?.addEventListener('input', renderSubLayerPreview);
  $(id)?.addEventListener('change', renderSubLayerPreview);
}
$('sublayer-name')?.addEventListener('input', () => persistSubLayerPref(SUBLAYER_NAME_KEY, $('sublayer-name').value));
$('subeffect-name')?.addEventListener('input', () => persistSubLayerPref(SUBEFFECT_NAME_KEY, $('subeffect-name').value));
$('garrison-alliance')?.addEventListener('change', renderSubLayerPreview);
$('attr-translate').onclick = doTranslate;
$('attr-translate-use').onclick = useTranslation;
$('apk-refresh').onclick = () => loadDevices().catch(fail);
$('apk-install').onchange = renderDeviceStatus;
$('apk-device').onchange = renderDeviceStatus;
$('voices').onchange = syncVoiceOptions;
$('skill').onchange = () => { if (current) doPreview(); };
$('module').onchange = () => { if (current) doPreview(); };
onLangChange(() => applyI18n());
// Bond / garrison names are game texts. Their overlays may settle after the first paint (the Settings link opens this
// page with no pack of its own yet), so redraw the chips and the preview when either file finishes loading.
data.subscribe((name) => {
  if (name !== 'bonds' && name !== 'garrisons') return;
  // A locale switch or a late overlay changes localized alliance names and the compiled Attribute text. Re-resolve
  // the one textarea with the chosen language before redrawing the chips, result panel and preview.
  refreshPreview();
  translated = null;
  if ($('attr-translate-text').value.trim()) currentTranslation();
  renderAttrTranslation();
  renderChips();
  if (meta) { renderEntries(); renderShipped(); }
  if (current) render(current);
});
await initLang();
applyI18n();
Promise.all([data.load('bonds'), data.load('garrisons')]).catch(() => {});
loadMeta().catch(fail);
loadDevices().catch(fail);

