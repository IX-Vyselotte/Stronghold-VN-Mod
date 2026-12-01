// public/tools/wiki-import.js — browser tool for making a custom-operator overlay from arknights.wiki.gg data.
// Reads through the same-origin /tools/wiki proxy (the game's CSP forbids direct external fetches), parses the
// wiki page with ./../js/wiki-import/parser.js, then lets a maintainer fill in what the wiki cannot tell us
// (bond, garrison, tier, mode stats, skill bb/trigger, asset ids, source approval) before exporting a draft JSON.
// Nothing here writes data/*.json; the builder consumes the exported file later.

import { initLang } from '../js/ui/lang.js';
import { getLang, t } from '../../shared/i18n.js';
import { buildDraft } from '../js/wiki-import/parser.js';

const $ = (id) => document.getElementById(id);
const TEXT = [
  'title', 'fetch-h', 'page-l', 'fetch', 'fetch-note', 'shop-h', 'charid-l', 'chessid-l', 'tier-l',
  'rarity-l', 'prof-l', 'branch-l', 'pos-l', 'faction-l', 'bond-l', 'garrison-l', 'manual-h',
  'date-l', 'note-l', 'approve-l', 'field-l', 'field-add', 'bond-add', 'garrison-add', 'action-h',
  'validate', 'download', 'copy', 'load', 'result-h', 'json-h', 'stats-h', 'elite-h', 'trait-l',
  'assets-h', 'kit-l', 'back', 'skill-h', 'skill-note',
];

const PROFESSIONS = ['PIONEER', 'WARRIOR', 'TANK', 'SNIPER', 'CASTER', 'MEDIC', 'SUPPORT', 'SPECIAL'];
const POSITIONS = ['MELEE', 'RANGED'];
const STAT_KEYS = ['maxHp', 'atk', 'def', 'res', 'cost', 'blockCnt', 'bat', 'respawnTime'];
const ASSET_KEYS = ['avatar', 'avatarGolden', 'portrait', 'portraitGolden', 'spine', 'subProfIcon', 'skillIcon'];

const state = {
  draft: null,
  bonds: [],
  garrisons: [],
  bondList: [],
  garrisonList: [],
  manualFields: [], // { path, value }
};

function setStatus(msg, ok = false) {
  const el = $('fetch-status');
  el.textContent = msg;
  el.className = ok ? 'ok' : 'err';
}

function applyI18n() {
  document.documentElement.lang = getLang();
  for (const id of TEXT) {
    const el = $(id);
    if (!el) continue;
    const key = el.dataset.i18n;
    if (key) el.textContent = t(key);
  }
  document.title = t('角色数据导入');
}

async function loadReference() {
  try {
    const [bonds, garrisons] = await Promise.all([
      fetch('/data/bonds.json').then((r) => r.json()),
      fetch('/data/garrisons.json').then((r) => r.json()),
    ]);
    state.bondList = Object.keys(bonds).sort();
    state.garrisonList = Object.keys(garrisons).sort();
  } catch (e) {
    setStatus(t('读取本地参考数据失败：{e}', { e: String(e) }));
  }
}

function fillSelect(id, values, placeholder) {
  const sel = $(id);
  sel.innerHTML = '';
  const ph = document.createElement('option');
  ph.value = '';
  ph.textContent = placeholder;
  sel.appendChild(ph);
  for (const v of values) {
    const o = document.createElement('option');
    o.value = v;
    o.textContent = v;
    sel.appendChild(o);
  }
}

function initControls() {
  fillSelect('profession', PROFESSIONS, t('选择'));
  fillSelect('position', POSITIONS, t('选择'));
  fillSelect('bond', state.bondList, t('选择'));
  fillSelect('garrison', state.garrisonList, t('选择'));
  buildStatInputs();
  buildAssetInputs();
  buildSkillInputs();
}

function val(key) { return $(key).value.trim(); }

async function onFetch() {
  const page = val('page');
  if (!page) { setStatus(t('请输入维基页面名称')); return; }
  setStatus(t('正在从维基读取…'));
  $('fetch').disabled = true;
  try {
    const res = await fetch(`/tools/wiki?what=operator&page=${encodeURIComponent(page)}`);
    const body = await res.json();
    if (!res.ok) throw new Error(body.error ? `${body.error}${body.detail ? ': ' + body.detail : ''}` : res.status);
    const cargo = body.cargo || {};
    const draft = buildDraft({
      page: body.source.page,
      cargo,
      wikitext: body.wikitext,
      revision: body.source.revision,
      apiBase: `https://${body.source.host}`,
    });
    state.draft = draft;
    adoptDraft(draft);
    setStatus(t('已提取：{page}（修订 {rev}）', { page: body.source.page, rev: body.source.revision ?? '?' }), true);
  } catch (e) {
    setStatus(t('提取失败：{e}', { e: String(e.message || e) }));
  } finally {
    $('fetch').disabled = false;
  }
}

function adoptDraft(draft) {
  const id = draft.identity || {};
  $('charId').value = id.charId?.value || '';
  $('rarity').value = id.rarity?.value || 6;
  $('profession').value = guessProfession(id.professionName?.value);
  $('subProfession').value = id.branchName?.value || '';
  $('position').value = guessPosition(id.positionName?.value);
  $('nation').value = id.factionName?.value || '';
  $('trait-desc').value = id.trait?.value || '';
  $('kit').value = id.charId?.value || '';

  const stats = draft.stats || {};
  const normal = {}; const elite = {};
  for (const k of STAT_KEYS) {
    normal[k] = stats[`${k}E0Max`]?.value ?? stats[k]?.value ?? null;
    elite[k] = stats[`${k}E2`]?.value ?? stats[`${k}E1`]?.value ?? normal[k];
  }
  for (const k of STAT_KEYS) {
    const a = $(`n-${k}`); const b = $(`e-${k}`);
    if (a) a.value = normal[k] ?? '';
    if (b) b.value = elite[k] ?? '';
  }
  for (let i = 0; i < 3; i++) {
    const name = draft.skills?.[i]?.name?.value || '';
    for (const suffix of ['id', 'bb', 'trigger']) {
      const input = $(`skill-${i}-${suffix}`);
      if (input) input.placeholder = name;
    }
  }
  renderExtracted(draft);
  $('json').value = JSON.stringify(draft, null, 2);
}

function guessProfession(name) {
  const map = { Vanguard: 'PIONEER', Guard: 'WARRIOR', Defender: 'TANK', Sniper: 'SNIPER', Caster: 'CASTER', Medic: 'MEDIC', Supporter: 'SUPPORT', Specialist: 'SPECIAL' };
  return map[name] || '';
}
function guessPosition(name) {
  if (!name) return '';
  return /melee/i.test(name) ? 'MELEE' : /ranged/i.test(name) ? 'RANGED' : '';
}

function buildStatInputs() {
  for (const [prefix, host] of [['n', 'stats-normal'], ['e', 'stats-elite']]) {
    const box = $(host);
    box.innerHTML = '';
    for (const k of STAT_KEYS) {
      const label = document.createElement('label');
      label.textContent = k;
      const input = document.createElement('input');
      input.id = `${prefix}-${k}`;
      input.type = 'number';
      input.step = 'any';
      box.appendChild(label);
      box.appendChild(input);
    }
  }
}

function buildAssetInputs() {
  const box = $('asset-fields');
  box.innerHTML = '';
  for (const k of ASSET_KEYS) {
    const label = document.createElement('label');
    label.textContent = k;
    const input = document.createElement('input');
    input.id = `asset-${k}`;
    box.appendChild(label);
    box.appendChild(input);
  }
}

function buildSkillInputs() {
  const box = $('skill-overrides');
  box.innerHTML = '';
  for (let i = 0; i < 3; i++) {
    for (const [suffix, label] of [['id', t('技能编号')], ['bb', t('技能 BB')], ['trigger', t('触发器')]]) {
      const wrap = document.createElement('div');
      const lab = document.createElement('label');
      lab.textContent = `${t('技能')} ${i + 1} · ${label}`;
      const input = document.createElement('input');
      input.id = `skill-${i}-${suffix}`;
      wrap.appendChild(lab);
      wrap.appendChild(input);
      box.appendChild(wrap);
    }
  }
}

function src(cell) {
  if (!cell) return '—';
  return `${cell.value ?? ''}${cell.from ? ` (${cell.from})` : ''}`;
}

function renderExtracted(draft) {
  const rows = [];
  const push = (name, cell) => rows.push(`<tr><th>${esc(name)}</th><td>${esc(src(cell))}</td></tr>`);
  const id = draft.identity || {};
  push('charId', id.charId); push('rarity', id.rarity); push('profession', id.professionName);
  push('branch', id.branchName); push('faction', id.factionName); push('trait', id.trait);
  for (const [k, v] of Object.entries(draft.stats || {})) push(k, v);
  for (const talent of draft.talents || []) push(`${t('天赋')} · ${talent.name?.value || ''}`, talent.desc);
  for (const s of draft.skills || []) {
    push(`${t('技能')} · ${s.name?.value || ''}`, s.level7);
    push(`${t('技能')} · sp`, s.spType);
  }
  $('result').innerHTML = `<table><tbody>${rows.join('')}</tbody></table>`;
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function addBond() {
  const v = $('bond').value;
  if (!v || state.bonds.includes(v)) return;
  state.bonds.push(v);
  renderChips('bonds', state.bonds, (i) => { state.bonds.splice(i, 1); addBond.render(); });
  addBond.render = () => renderChips('bonds', state.bonds, (i) => { state.bonds.splice(i, 1); addBond.render(); });
}
function addGarrison() {
  const v = $('garrison').value;
  if (!v || state.garrisons.includes(v)) return;
  state.garrisons.push(v);
  renderChips('garrisons', state.garrisons, (i) => { state.garrisons.splice(i, 1); addGarrison.render(); });
  addGarrison.render = () => renderChips('garrisons', state.garrisons, (i) => { state.garrisons.splice(i, 1); addGarrison.render(); });
}
function renderChips(host, list, onRemove) {
  const box = $(host);
  box.innerHTML = '';
  list.forEach((v, i) => {
    const chip = document.createElement('span');
    chip.className = 'chip';
    chip.textContent = v;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = '×';
    btn.onclick = () => onRemove(i);
    chip.appendChild(btn);
    box.appendChild(chip);
  });
}

function addManualField() {
  const path = val('fpath'); const value = val('fvalue');
  if (!path) return;
  state.manualFields = state.manualFields.filter((f) => f.path !== path);
  state.manualFields.push({ path, value });
  $('fpath').value = ''; $('fvalue').value = '';
  renderManual();
}
function renderManual() {
  const box = $('manual-fields');
  box.innerHTML = '';
  state.manualFields.forEach((f, i) => {
    const row = document.createElement('div');
    row.className = 'row';
    const code = document.createElement('code');
    code.textContent = `${f.path} = ${f.value}`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = t('删除');
    btn.onclick = () => { state.manualFields.splice(i, 1); renderManual(); };
    row.appendChild(code); row.appendChild(btn);
    box.appendChild(row);
  });
}

function setByPath(obj, path, value) {
  const parts = path.split('.');
  let at = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!at[parts[i]] || typeof at[parts[i]] !== 'object') at[parts[i]] = {};
    at = at[parts[i]];
  }
  at[parts[parts.length - 1]] = value;
}

function buildExport() {
  const draft = state.draft;
  if (!draft) return null;
  const out = {
    schema: 1,
    generator: 'wiki-import',
    charId: val('charId'),
    chessId: val('chessId'),
    tier: Number(val('tier')) || null,
    profession: val('profession'),
    subProfessionId: val('subProfession'),
    position: val('position'),
    nationId: val('nation'),
    rarity: Number(val('rarity')) || null,
    bonds: [...state.bonds],
    garrisonIds: [...state.garrisons],
    source: {
      page: draft.source.page,
      host: draft.source.apiBase,
      revision: draft.source.revision,
      ...(val('approve-note') ? { note: val('approve-note') } : {}),
      ...(val('approve-date') ? { approvedOn: val('approve-date') } : {}),
      ...($('approve').checked ? { approved: true } : {}),
    },
    identity: draft.identity,
    forms: {
      normal: { stats: collectStats('n'), rangeGrid: draft.ranges.e0?.value || [] },
      elite: { stats: collectStats('e'), rangeGrid: draft.ranges.e1?.value || draft.ranges.e0?.value || [] },
    },
    talents: draft.talents,
    skills: (draft.skills || []).map((s, i) => ({
      ...s,
      ...Object.fromEntries(['id', 'bb', 'trigger']
        .map((suffix) => [`skill${suffix.charAt(0).toUpperCase()}${suffix.slice(1)}`, $(`skill-${i}-${suffix}`)?.value.trim()])
        .filter(([, v]) => v)),
    })),
    modules: draft.modules,
    trait: val('trait-desc'),
    assets: Object.fromEntries(ASSET_KEYS.map((k) => [k, $(`asset-${k}`).value.trim()]).filter(([, v]) => v)),
    kit: val('kit') || null,
    manual: Object.fromEntries(state.manualFields.map((f) => [f.path, f.value])),
    ...{},
  };
  for (const f of state.manualFields) setByPath(out, f.path, f.value);
  return out;
}

function collectStats(prefix) {
  const out = {};
  for (const k of STAT_KEYS) {
    const raw = $(`${prefix}-${k}`).value.trim();
    if (raw === '') continue;
    const n = Number(raw);
    out[k] = Number.isFinite(n) ? n : raw;
  }
  return out;
}

function validate() {
  const issues = [];
  if (!val('charId')) issues.push(t('缺少干员 ID'));
  if (!val('chessId')) issues.push(t('缺少卡牌 ID'));
  if (!Number(val('tier'))) issues.push(t('缺少阶数'));
  if (!state.draft) issues.push(t('尚未提取维基数据'));
  if (!state.bonds.length) issues.push(t('至少添加一个羁绊'));
  if (!state.garrisons.length) issues.push(t('至少添加一个驻守'));
  if (!$('approve').checked) issues.push(t('需要用户批准（勾选批准框）'));
  if (!val('approve-date')) issues.push(t('缺少批准日期'));
  if (!val('approve-note')) issues.push(t('缺少数值来源说明'));
  $('issues').textContent = issues.length ? issues.join('\n') : t('校验通过');
  $('issues').className = issues.length ? 'err' : 'ok';
  return !issues.length;
}

function download() {
  const data = buildExport();
  if (!data) return;
  const blob = new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${data.charId || 'operator'}.wiki-import.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 0);
}

async function copy() {
  const data = buildExport();
  if (!data) return;
  try { await navigator.clipboard.writeText(JSON.stringify(data, null, 2)); $('issues').textContent = t('已复制'); $('issues').className = 'ok'; }
  catch (e) { $('issues').textContent = t('复制失败：{e}', { e: String(e) }); $('issues').className = 'err'; }
}

function loadDraftFile(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      const source = data.source || {};
      state.draft = buildDraft({
        page: source.page || 'Unknown', cargo: {}, wikitext: '', revision: source.revision,
        apiBase: source.host || 'https://arknights.wiki.gg',
      });
      state.draft.identity = data.identity || state.draft.identity;
      state.draft.stats = {};
      state.draft.ranges = { e0: { value: data.forms?.normal?.rangeGrid || [] }, e1: { value: data.forms?.elite?.rangeGrid || [] } };
      state.draft.talents = data.talents || [];
      state.draft.skills = data.skills || [];
      state.draft.modules = data.modules || [];
      $('charId').value = data.charId || '';
      $('chessId').value = data.chessId || '';
      $('tier').value = data.tier || '';
      $('rarity').value = data.rarity || data.identity?.rarity?.value || '';
      $('profession').value = data.profession || guessProfession(data.identity?.professionName?.value);
      $('subProfession').value = data.subProfessionId || data.identity?.branchName?.value || '';
      $('position').value = data.position || guessPosition(data.identity?.positionName?.value);
      $('nation').value = data.nationId || data.identity?.factionName?.value || '';
      $('trait-desc').value = data.trait || '';
      $('kit').value = data.kit || '';
      $('approve-note').value = source.note || '';
      $('approve-date').value = source.approvedOn || '';
      $('approve').checked = !!source.approved;
      state.bonds = data.bonds || [];
      state.garrisons = data.garrisonIds || [];
      state.manualFields = Object.entries(data.manual || {}).map(([path, value]) => ({ path, value }));
      renderChips('bonds', state.bonds, (i) => { state.bonds.splice(i, 1); addBond.render(); });
      addBond.render = () => renderChips('bonds', state.bonds, (i) => { state.bonds.splice(i, 1); addBond.render(); });
      renderChips('garrisons', state.garrisons, (i) => { state.garrisons.splice(i, 1); addGarrison.render(); });
      addGarrison.render = () => renderChips('garrisons', state.garrisons, (i) => { state.garrisons.splice(i, 1); addGarrison.render(); });
      renderManual();
      for (const k of STAT_KEYS) {
        const a = $(`n-${k}`); const b = $(`e-${k}`);
        if (a) a.value = data.forms?.normal?.stats?.[k] ?? '';
        if (b) b.value = data.forms?.elite?.stats?.[k] ?? '';
      }
      for (const k of ASSET_KEYS) $(`asset-${k}`).value = data.assets?.[k] || '';
      for (let i = 0; i < 3; i++) {
        for (const suffix of ['id', 'bb', 'trigger']) {
          const input = $(`skill-${i}-${suffix}`);
          if (input) input.value = data.skills?.[i]?.[`skill${suffix.charAt(0).toUpperCase()}${suffix.slice(1)}`] || '';
        }
      }
      $('json').value = JSON.stringify(data, null, 2);
      renderExtracted(state.draft);
      setStatus(t('已载入草稿'), true);
    } catch (e) { setStatus(t('草稿读取失败：{e}', { e: String(e) })); }
  };
  reader.readAsText(file);
}

function wire() {
  $('fetch').onclick = onFetch;
  $('bond-add').onclick = () => { addBond(); $('bond').value = ''; };
  $('garrison-add').onclick = () => { addGarrison(); $('garrison').value = ''; };
  $('field-add').onclick = addManualField;
  $('validate').onclick = validate;
  $('download').onclick = download;
  $('copy').onclick = copy;
  $('load').onclick = () => $('file').click();
  $('file').onchange = (e) => { if (e.target.files[0]) loadDraftFile(e.target.files[0]); e.target.value = ''; };
  $('json').addEventListener('change', () => {
    try { const data = JSON.parse($('json').value); $('json').dataset.valid = '1'; void data; }
    catch { $('json').dataset.valid = '0'; }
  });
}

await initLang();
applyI18n();
await loadReference();
initControls();
wire();
