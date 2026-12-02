// test/forge-language.test.js — the two standalone Forge pages follow the browser's chosen language.
// The pages cannot be mounted in Node, so these are source contracts plus the shared i18n check.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');
/** The HTML escapes angle brackets inside data-i18n attributes; t() receives the decoded msgid. */
const htmlKey = (id) => id.replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const bondJs = read('public/tools/add-bond.js');
const bondHtml = read('public/tools/add-bond.html');
const opJs = read('public/tools/add-operator.js');
const opHtml = read('public/tools/add-operator.html');

const MSGIDS = [
  '阶数 {n}', '技能 {n}', '等级 {n}', '最高等级 {n}', '序号 {n}', '预制 {id}',
  '生效', '未生效', '文件名', '角色', '编号', '前往盟约工坊 →',
];

/** The Vietnamese-only Attribute translation panel: one textarea, one button, one result. */
const TRANSLATE_MSGIDS = [
  '属性翻译（只需越南语输入）', '越南语属性文本（每行一句）', '翻译', '填入驻守',
  '按已有属性译文的写法输入；盟约名从已加载数据中识别，重名时请在下方选择。数字必须写在句子里。',
  '翻译成功：点击“填入驻守”把句子与盟约送到表单。', '翻译失败：句子不符合支持的句式。',
  '请先输入越南语属性文本。', '关联盟约：{name}', '同名盟约：{name}', '翻译结果已填入驻守表单。',
];

/** The localized Attribute syntax shared by the Bond Forge index and the Operator Forge panel. */
const SHARED_GUIDE_MSGIDS = [
  '每行写一句越南语：先写触发与计数，再写效果。所有数字与百分比都由作者写在句子里；盟约名只从已加载的数据中识别，手写 ID 不会被接受。',
  'HP 已损失 / 击倒敌人增加属性：Khi vào trận, mỗi N HP đã mất, Đặc vụ này nhận +P% ATK（或 HP / DEF）；换成 A ASPD 则写 +A ASPD，不加百分号。',
  'HP 已损失增加盟约层数：Khi vào trận, mỗi N HP đã mất, +L Tầng cho Liên minh [Tên] đang hoạt động。击倒敌人增加层数使用已有记录：Cứ mỗi E kẻ địch bị tiêu diệt, +L Tầng cho Liên minh [Tên] đang hoạt động。',
  '按联盟层数增加属性：当前总层数写“Cứ mỗi N tầng Liên minh [Tên], Đặc vụ này nhận +P% ATK”；本回合新增层数只在本回合有效写“Sau mỗi vòng, mỗi N tầng Liên minh [Tên] được cộng thêm trong vòng này, ATK +P%”；新增层数永久累计写“Sau mỗi vòng, mỗi N tầng Liên minh [Tên] được cộng thêm vĩnh viễn, ATK +P%”；战斗内新增层数写“Khi vào trận, mỗi N tầng Liên minh [Tên] được cộng thêm trong trận, ATK +P%”。ATK / HP / DEF 用百分比，ASPD 写数值不加 %；新增层数的句子必须写明作用范围，没写会被拒绝。',
  '更多有原版记录的写法：+N Tầng cho Liên minh [Tên] đang hoạt động（休整期结束时）；Khi kích hoạt kỹ năng / Khi kích hoạt kỹ năng lần đầu, +N Tầng cho Liên minh [Tên] đang hoạt động（只有“首次”才写每场上限，普通开启不写）；Tốc độ hồi SP +R/giây；Nhận C lần Làm mới miễn phí 或 Nhận thêm C Tiền vào Giai đoạn nghỉ ngơi tiếp theo（售出时）。数字都由作者写出，盟约名只从已加载数据中识别。',
  '临时增伤：在属性句末加“, tạm thời, huỷ bỏ sau khi không ở trạng thái giao tranh trong S giây”。造成或承受伤害会刷新计时；S 秒内都没有才移除增益并重置层数。临时只用于属性；“tạm thời”没有秒数会被拒绝。',
  '一行只写一个效果；属性支持 ATK / HP / DEF 百分比、RES 数值、ASPD 数值；层数与百分比必须是正整数。未识别的句子、重名未选择、以及一行同时写属性和层数都会被拒绝。',
  'Khi tiêu diệt địch bằng kỹ năng, tăng thêm +P% ATK（或 HP / DEF）；+R RES（不加百分号）；+A ASPD；+L Tầng cho Liên minh [Tên] đang hoạt động；或 tăng M "Tầng phụ" / cộng thêm M "Tầng phụ"。`Khi tiêu diệt địch bằng kỹ năng` `khi tieu diet ke dich bang ky nang` -> metric=kill, count=1, killSource=skill；现有 `Cứ mỗi E kẻ địch bị tiêu diệt` -> count=E；RES/ASPD 不加百分号；数字必须写出，不猜。',
];

/** Only the Operator Forge panel has a collapsible Attribute index; the Bond Forge index keeps its own summary key. */
const OPERATOR_GUIDE_MSGIDS = ['属性写法索引（点开查看）'];

/** Shared list-collapse labels and the wider shipped-edit status line. */
const LIST_MSGIDS = ['收起列表', '展开列表', '正在编辑官方干员 {name}（{id}）：将生成替换记录；可修改阶数、羁绊与属性，原版会另行保存。'];

/** Shipped replacement / rollback wording must follow the selected interface language too. */
const REVERT_MSGIDS = [
  '已更新', '撤销更新',
  '确认为官方干员 {name}（{base} / {elite}）创建替换记录？原版会另行保存并可撤销，数据会先备份。',
  '已为官方干员 {name}（{base} / {elite}）创建替换记录，阶数 {tier}；原 ID 保持不变，原版已另存。',
  '确认撤销官方干员 {name}（{base} / {elite}）的更新并恢复原版？当前替换记录会被删除，数据会先备份。',
  '已撤销 {name}（{base} / {elite}）的更新并恢复原版；请刷新游戏页面并开始新对局。',
];

/** The Bond Forge index uses the same counter wording natively, with an authoritative duplicate-name picker. */
const BOND_GUIDE_MSGIDS = [
  '14 · 属性 / 驻守计数（两个工坊通用）',
  '计数句现在可直接写在本页的战斗效果框里，两个工坊共用同一套写法；同名盟约用上方下拉框确定。',
  '计数句里的同名盟约（仅从已加载数据中选择）',
  '等级效果生效方式', '累积所有已达等级', '仅最高已达等级',
  '这些驻守属性写法只适用于添加干员的工坊；盟约工坊只使用上面两套共用计数写法。',
  '打开添加干员的属性写法 →',
];

test('Bond Forge changes language through the pack loader and remembers the choice', () => {
  assert.match(bondJs, /import \{ initLang, htmlLang, switchLang \} from '\.\.\/js\/ui\/lang\.js'/);
  assert.doesNotMatch(bondJs, /setLang\(/, 'setLang() alone never loads or saves another pack');
  assert.match(bondJs, /\$\('lang'\)\.addEventListener\('change', \(e\) => \{ switchLang\(e\.target\.value\)/);
  assert.match(bondJs, /onLangChange\(applyI18n\)/);
  assert.match(bondHtml, /<option value="zh">中文<\/option>/, 'the source language is selectable too');
  assert.match(bondJs, /\$\('lang'\)\.value = getLang\(\)/);
});

test('Bond Forge carries its language to the Operator Forge and localizes token names', () => {
  assert.match(bondHtml, /<a id="operator-link" href="\/tools\/add-operator\.html"/);
  assert.match(bondJs, /\$\('operator-link'\)\.href = `\/tools\/add-operator\.html\?lang=\$\{encodeURIComponent\(getLang\(\)\)\}`/);
  assert.match(bondJs, /forgeLabel\(tk\.name, \{ localeName: \(zh\) => data\.localeName\(zh\), translate: \(zh\) => t\(zh\) \}\)/);
  assert.match(bondJs, /data\.subscribe\(\(name\) => \{[\s\S]*?if \(name === 'tokens'\) renderTokenOptions\(\);/);
  assert.match(bondJs, /data\.load\('tokens'\)/);
});

test('Bond Forge accepts counter sentences natively with authoritative alliance ids', () => {
  assert.match(bondHtml, /id="counter-alliance"/);
  assert.match(bondJs, /function translationAllies\(\)/);
  assert.match(bondJs, /allies: translationAllies\(\),[\s\S]*?selectedAlliances: \$\('counter-alliance'\)\?\.value \? \[\$\('counter-alliance'\)\.value\] : \[\],[\s\S]*?selfBond: selfBondOption\(\)/);
  assert.match(bondJs, /\(meta\?\.bonds \|\| \[\]\)\.map\(\(b\) => \(\{[\s\S]*?id: b\.id,[\s\S]*?name: b\.name \|\| b\.id/,
    'the id and canonical name come from /meta; only the visible label follows the UI language');
  assert.match(bondJs, /function selfBondOption\(\)/);
  assert.match(bondJs, /bond_x_bf_\$\{slug\.replaceAll\('-'|name: vi \|\| localized/,
    'the unsaved bond uses tools/bond-forge.mjs bondId(slug) and author-written names');
  assert.match(bondJs, /selfBond: selfBondOption\(\)/);
  assert.match(bondJs, /name === 'bonds'\) renderCounterAllianceOptions\(\)/);
  assert.match(bondJs, /data\.load\('bonds'\)/);
});

test('Bond Forge stores the author-chosen tier effect mode', () => {
  assert.match(bondHtml, /id="tier-effect-mode"/);
  assert.match(bondHtml, /<option value="cumulative" data-i18n="累积所有已达等级">/);
  assert.match(bondHtml, /<option value="highest" data-i18n="仅最高已达等级">/);
  assert.match(bondJs, /tierEffectMode: \$\('tier-effect-mode'\)\?\.value \|\| 'cumulative'/);
  assert.match(bondJs, /if \(\$\('tier-effect-mode'\)\) \$\('tier-effect-mode'\)\.value = forge\.tierEffectMode === 'highest' \? 'highest' : 'cumulative'/);
  assert.match(bondJs, /if \(\$\('tier-effect-mode'\)\) \$\('tier-effect-mode'\)\.value = 'cumulative'/);
  assert.match(bondJs, /\$\('tier-effect-mode'\)\?\.addEventListener\('change', \(\) => \{ if \(compiled\) currentEffect\(\); \}\);/);
});

test('Operator Forge has the same in-page language control', () => {
  assert.match(opJs, /import \{ initLang, htmlLang, switchLang \} from '\.\.\/js\/ui\/lang\.js'/);
  assert.match(opHtml, /<span id="lang-l" data-i18n="语言">/);
  assert.match(opHtml, /<select id="lang" style="width:auto"><option value="zh">中文<\/option>/);
  assert.match(opJs, /'title', 'subtitle', 'lang-l', 'back'/);
  assert.match(opJs, /\$\('lang'\)\.value = getLang\(\)/);
  assert.match(opJs, /\$\('lang'\)\.addEventListener\('change', \(e\) => \{ switchLang\(e\.target\.value\)/);
});

test('Operator Forge carries its language back to Bond Forge and redraws alliance names', () => {
  assert.match(opHtml, /<a id="bond-link" href="\/tools\/add-bond\.html" data-i18n="前往盟约工坊 →">/);
  assert.match(opJs, /\$\('bond-link'\)\.href = `\/tools\/add-bond\.html\?lang=\$\{encodeURIComponent\(getLang\(\)\)\}`/);
  assert.match(opJs, /function renderGarrisonAllianceOptions\(\)/);
  assert.match(opJs, /renderGarrisonAllianceOptions\(\);[\s\S]*?if \(\$\('attr-translate-text'\)\.value\.trim\(\)\) currentTranslation\(\);\s+renderAttrTranslation\(\);\s+renderPreviewSelects/);
  assert.match(opJs, /tr\(b\.name\)/, 'the authoritative alliance list uses localized game text');
});

test('Operator Forge redraws language-dependent values, not just the static labels', () => {
  assert.match(opJs, /function refreshPreview\(\)/);
  assert.match(opJs, /refreshPreview\(\);/, 'applyI18n rebuilds the preview dictionary');
  assert.match(opJs, /current\.translations\?\.\[lang\]/);
  assert.match(opJs, /if \(lang !== 'zh'\) Object\.assign\(preview, current\.translations\?\.\[lang\] \|\| \{\}\)/,
    'the selected language wins; a missing label never silently becomes English');
  assert.match(opJs, /renderPreviewSelects\(\$\('skill'\)\.value, \$\('module'\)\.value\)/);
  assert.match(opJs, /renderTierOptions\(\)/);
  assert.match(opJs, /renderGarrisonAllianceOptions\(\)/);
  assert.match(opJs, /d\.do \|\| \[\]\)\.map\(\(x\) => esc\(typeof x === 'string' \? tr\(x\) : JSON\.stringify\(x\)\)\)/,
    'the compiled Attribute preview is redrawn in the selected language');
  assert.ok(opJs.includes('getLang() === \'vi\' ? e.source : tr(e.descCanonical)'),
    'the Attribute panel keeps the author’s exact VI line and localizes the canonical label elsewhere');
  assert.match(opJs, /out\.textContent = \[[\s\S]*?\.\.\.translated\.effects\.map/,
    'the result panel is plain text, so labels are not HTML-escaped twice');
  assert.match(opJs, /data\.subscribe\(\(name\) => \{[\s\S]*?refreshPreview\(\);/,
    'late game-text overlays re-resolve the Attribute preview too');
});

test('Operator Forge no longer leaves dynamic labels in English', () => {
  for (const literal of [
    "'Tier ' +", 'Tier ${j.tier}', "kv('IDs'", 'filename:', 'chars:',
    "'active' : 'inactive'", 'lv${x.level}', ' · prefab ', 'max ${m.maxLevel}',
  ]) assert.doesNotMatch(opJs, new RegExp(literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), literal);
  for (const call of [
    "t('阶数 {n}'", "t('技能 {n}'", "t('等级 {n}'", "t('最高等级 {n}'", "t('序号 {n}'", "t('预制 {id}'",
    "t('生效')", "t('未生效')", "t('文件名')", "t('角色')", "t('编号')",
  ]) assert.ok(opJs.includes(call), call);
});

test('Operator Forge has a Vietnamese-only Attribute translation panel before the shipped picker', () => {
  assert.match(opHtml, /id="attr-translate-text"/);
  assert.ok(opHtml.indexOf('id="attr-translate-text"') < opHtml.indexOf('id="garrisons"'),
    'the auto-fill box comes before the self-selected garrison chips');
  assert.doesNotMatch(opHtml, /id="garrison-text"|id="garrison-label"/, 'the old authored-text box is gone');
  assert.match(opHtml, /id="attr-translate" data-i18n="翻译"/);
  assert.match(opHtml, /id="attr-translate-use" data-i18n="填入驻守" disabled/);
  assert.match(opHtml, /id="attr-translate-result" class="attr-result"/);
  assert.match(opJs, /import \{ translateGarrisonText \} from '\.\.\/\.\.\/shared\/garrison-effect-compiler\.js'/);
  assert.match(opJs, /\$\('attr-translate'\)\.onclick = doTranslate;/);
  assert.match(opJs, /\$\('attr-translate-use'\)\.onclick = useTranslation;/);
  assert.match(opJs, /translateGarrisonText\(\{[\s\S]*?text, allies: translationAllies\(\),[\s\S]*?selectedAlliances: selected \? \[selected\] : \[\]/,
    'the dropdown resolves a duplicate alliance name instead of guessing');
  assert.match(opJs, /text: \$\('attr-translate-text'\)\.value\.trim\(\)/,
    'the translation box is the single Thuộc tính text input');
  assert.match(opJs, /allianceLines: result\?\.ok \? result\.allianceLines : \[\]/,
    'each translated line carries its own resolved alliance ids to the server');
  assert.match(opJs, /\(meta\?\.bonds \|\| \[\]\)\.map\(\(b\) => \(\{[\s\S]*?id: b\.id, name: b\.name \|\| b\.id, label: tr\(b\.name\), desc: b\.desc \|\| '', core: !!b\.core/,
    'the id and canonical name come from /meta; only the matched label follows the UI language');
});

test('both Forge pages translate their list toggles and the wider shipped-edit status line', () => {
  assert.ok(opJs.includes(`t(collapsed ? '展开列表' : '收起列表')`), 'add-operator.js uses the shared labels');
  assert.ok(bondJs.includes(`t(bondListCollapsed ? '展开列表' : '收起列表')`), 'add-bond.js uses the shared labels');
  assert.ok(opJs.includes(LIST_MSGIDS[2]), 'the shipped edit no longer claims only tier and bonds are editable');
  for (const lang of ['en', 'vi', 'ja', 'ko', 'zh-TW']) {
    const pack = JSON.parse(read(`public/i18n/${lang}.json`));
    assert.notEqual(pack[LIST_MSGIDS[2]], undefined, `${lang}: ${LIST_MSGIDS[2]}`);
  }
});

test('shipped replacement and revert wording exists in every interface pack', () => {
  for (const lang of ['en', 'vi', 'ja', 'ko', 'zh-TW']) {
    const pack = JSON.parse(read(`public/i18n/${lang}.json`));
    for (const id of REVERT_MSGIDS) assert.equal(typeof pack[id], 'string', `${lang}: ${id}`);
  }
  assert.ok(opJs.includes(`t('撤销更新')`), 'the shipped row exposes the localized revert action');
  assert.ok(opJs.includes(`api('/revert', { chessId: e.chessId })`));
});

test('both Forge pages show the shared Attribute guide in the selected language', () => {
  for (const id of SHARED_GUIDE_MSGIDS) {
    assert.ok(bondHtml.includes(`data-i18n="${htmlKey(id)}"`), `add-bond.html: ${id}`);
    assert.ok(opHtml.includes(`data-i18n="${htmlKey(id)}"`), `add-operator.html: ${id}`);
  }
  for (const id of BOND_GUIDE_MSGIDS) assert.ok(bondHtml.includes(`data-i18n="${htmlKey(id)}"`), `add-bond.html: ${id}`);
  for (const id of OPERATOR_GUIDE_MSGIDS) assert.ok(opHtml.includes(`data-i18n="${htmlKey(id)}"`), `add-operator.html: ${id}`);
  assert.match(bondHtml, /<a href="#guide-attr">14<\/a>/);
  assert.match(bondJs, /\$\('operator-guide-link'\)\.href = `\/tools\/add-operator\.html\?lang=\$\{encodeURIComponent\(getLang\(\)\)\}#attr-guide`/);
  assert.match(opHtml, /<details id="attr-guide">/);
  assert.match(opJs, /'attr-guide-s', 'attr-guide-general', 'attr-guide-stat', 'attr-guide-layer', 'attr-guide-layer-stat',[\s\S]*?'attr-guide-shipped', 'attr-guide-temp', 'attr-guide-rules'/);
  assert.match(opJs, /for \(const id of TEXT\)[\s\S]*?el\.textContent = t\(key\)/,
    'the guide labels are redrawn on every language change');
});

test('the Bond Forge effect guide renders every msgid in the selected language', () => {
  const start = bondHtml.indexOf('<details id="effect-guide">');
  const end = bondHtml.indexOf('</details>', start);
  const guide = bondHtml.slice(start, end);
  const decode = (s) => s.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&amp;', '&');
  const keys = [...guide.matchAll(/data-i18n="([^"]*)"/g)].map((m) => decode(m[1]));
  assert.ok(keys.length > 10, 'the guide carries its own msgids');
  for (const lang of ['en', 'vi', 'ja', 'ko', 'zh-TW']) {
    const pack = JSON.parse(read(`public/i18n/${lang}.json`));
    for (const key of keys) assert.equal(typeof pack[key], 'string', `${lang}: ${key}`);
  }
  // A raw double quote inside data-i18n ends the attribute early and leaks the rest as bogus attributes.
  assert.doesNotMatch(guide, /data-i18n="[^"]*"[^ \t\n/>]/, 'escape quotes inside data-i18n as &quot;');
});

test('all five language packs carry the new Forge labels with their placeholders', () => {
  for (const lang of ['en', 'vi', 'ja', 'ko', 'zh-TW']) {
    const pack = JSON.parse(read(`public/i18n/${lang}.json`));
    const keys = [...MSGIDS, ...TRANSLATE_MSGIDS, ...SHARED_GUIDE_MSGIDS, ...OPERATOR_GUIDE_MSGIDS, ...BOND_GUIDE_MSGIDS, ...LIST_MSGIDS];
    for (const id of keys) assert.equal(typeof pack[id], 'string', `${lang}: ${id}`);
    for (const id of keys.filter((k) => k.includes('{'))) {
      const placeholders = [...id.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
      for (const name of placeholders) assert.ok(pack[id].includes(`{${name}}`), `${lang}: ${id} drops {${name}}`);
    }
  }
});
