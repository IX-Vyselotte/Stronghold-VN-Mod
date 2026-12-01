// Browser-safe parser for arknights.wiki.gg operator pages -> custom-overlay draft.
// No Node APIs, no clocks, no randomness: the same wikitext always yields the same draft.
// Every extracted field carries a `from` marker so the UI can show wiki vs user values.

/** Find top-level {{name ...}} blocks, including nested templates. */
export function templateBlocks(text, name) {
  const out = [];
  const needle = `{{${name.toLowerCase()}`;
  for (let i = 0; i < text.length - 2; i++) {
    if (text[i] !== '{' || text[i + 1] !== '{') continue;
    const head = text.slice(i, i + needle.length).toLowerCase();
    if (head !== needle) continue;
    const next = text[i + needle.length];
    if (next && !/[\s|}]/.test(next)) continue;
    let depth = 0;
    let end = -1;
    for (let j = i; j < text.length - 1; j++) {
      if (text[j] === '{' && text[j + 1] === '{') { depth++; j++; continue; }
      if (text[j] === '}' && text[j + 1] === '}') {
        depth--;
        j++;
        if (depth === 0) { end = j + 1; break; }
        continue;
      }
    }
    if (end > 0) { out.push(text.slice(i, end)); i = end - 1; }
  }
  return out;
}

/** Split a template body into { key, value } on top-level pipes. */
export function templateParams(block) {
  const inner = block.slice(2, -2).replace(/^\s*[A-Za-z][\w -]*\s*[\r\n]?/, '');
  const parts = [];
  let depth = 0;
  let link = 0;
  let angle = 0;
  let start = 0;
  for (let i = 0; i < inner.length; i++) {
    const two = inner.slice(i, i + 2);
    if (two === '{{' || two === '[[') { depth++; i++; continue; }
    if (two === '}}' || two === ']]') { depth--; i++; continue; }
    if (inner[i] === '<') angle++;
    if (inner[i] === '>') angle = Math.max(0, angle - 1);
    if (inner[i] === '|' && depth === 0 && angle === 0) { parts.push(inner.slice(start, i)); start = i + 1; }
    void link;
  }
  parts.push(inner.slice(start));
  const out = {};
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim().toLowerCase();
    if (!key || /^[a-z0-9 ]+$/.test(key) === false && !key.includes(' ')) continue;
    out[key] = part.slice(eq + 1).trim();
  }
  return out;
}

/** Human-readable wiki markup -> plain text used in overlay descriptions. */
export function cleanWiki(value) {
  if (value === undefined || value === null) return '';
  let s = String(value);
  s = s.replace(/\{\{\s*(?:Note|sic)\s*\|[^}]*\}\}/gi, '');
  // Wikitext templates keep their first visible argument: {{Color|+23}} → +23, {{G|Stun|nolink=true}} → Stun.
  // A few passes cover templates nested in another template's argument.
  for (let i = 0; i < 3; i++) {
    const before = s;
    s = s.replace(/\{\{\s*([^{}|]+?)\s*\|\s*([^{}|]*?)\s*(?:\|[^{}]*)?\}\}/gi, (all, name, first) => first || name);
    s = s.replace(/\{\{\s*([^{}|]+?)\s*\}\}/gi, '$1');
    if (s === before) break;
  }
  s = s.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2');
  s = s.replace(/\[\[([^\]]+)\]\]/g, '$1');
  s = s.replace(/<br\s*\/?\s*>/gi, '\n');
  s = s.replace(/<[^>]+>/g, '');
  s = s.replace(/'''|''/g, '');
  s = s.replace(/&nbsp;/g, ' ').replace(/&ndash;/g, '–').replace(/&amp;/g, '&');
  s = s.replace(/\{\{|\}\}/g, '');
  return s.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

const numOrNull = (v) => {
  if (v === undefined) return null;
  const n = Number(String(v).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : null;
};
const nums = (v) => String(v ?? '').split(',').map((x) => numOrNull(x)).filter((x) => x !== null);
const field = (value, from, note) => (value === null || value === undefined || value === '' ? null : { value, from, ...(note ? { note } : {}) });

/**
 * {{Ranges}} rows -> local [dx, dy] offsets. `s` is the operator tile (0, 0),
 * rows above it are dx > 0. Empty `p` cells are dropped. Wiki lights several
 * ranges (range0 = E0, range1 = E1+); the caller picks by phase.
 */
export function parseRanges(block) {
  // Split raw {{Ranges|…}} rows: templateParams() loses the column order of positional params,
  // so read the pipes directly. `s` marks the operator tile (0, 0), `r` a lit cell.
  const grid = (block || '').split(/\{\{\s*Ranges\s*\|/i).slice(1)
    .map((chunk) => chunk.slice(0, chunk.indexOf('}}')))
    .map((row) => row.split('|').map((x) => x.trim().toLowerCase()).filter(Boolean));
  if (!grid.length) return [];
  const selfRow = grid.findIndex((row) => row.includes('s'));
  const selfCol = selfRow < 0 ? 0 : grid[selfRow].indexOf('s');
  const cells = [];
  for (let r = 0; r < grid.length; r++) {
    for (let c = 0; c < grid[r].length; c++) {
      if (grid[r][c] !== 'r' && grid[r][c] !== 's') continue;
      cells.push([selfRow - r, c - selfCol]);
    }
  }
  return cells;
}

function statBlock(data, from) {
  const out = {};
  const put = (k, params, name, transform = numOrNull) => {
    const v = transform(params[name]);
    if (v !== null) out[k] = field(v, from);
  };
  put('maxHpE0Min', data, 'hp0', (v) => nums(v)[0] ?? null);
  put('maxHpE0Max', data, 'hp0', (v) => nums(v)[1] ?? null);
  put('maxHpE1', data, 'hp1');
  put('maxHpE2', data, 'hp2');
  put('atkE0Min', data, 'atk0', (v) => nums(v)[0] ?? null);
  put('atkE0Max', data, 'atk0', (v) => nums(v)[1] ?? null);
  put('atkE1', data, 'atk1');
  put('atkE2', data, 'atk2');
  put('defE0Min', data, 'def0', (v) => nums(v)[0] ?? null);
  put('defE0Max', data, 'def0', (v) => nums(v)[1] ?? null);
  put('defE1', data, 'def1');
  put('defE2', data, 'def2');
  put('res', data, 'res');
  put('cost', data, 'cost0');
  put('costE2', data, 'cost12');
  put('blockCnt', data, 'block');
  put('bat', data, 'itvl');
  put('respawnTime', data, 'rdp');
  put('trustAtk', data, 'atk trust');
  put('trustDef', data, 'def trust');
  put('e1Level', data, 'e1 level');
  put('e2Level', data, 'e2 level');
  return out;
}

function parseOperatorData(wikitext, from) {
  const block = templateBlocks(wikitext, 'Operator data')[0];
  if (!block) return null;
  const p = templateParams(block);
  return {
    stats: statBlock(p, from),
    // Most pages have range0/range1; some (e.g. Siege) have only one `range` used at every phase.
    range0: field(parseRanges(p.range0 || p.range1 || p.range), from),
    range1: field(parseRanges(p.range1 || p.range0 || p.range), from),
    potentials: ['pot2', 'pot3', 'pot4', 'pot5', 'pot6'].map((k) => field(cleanWiki(p[k]), from)).filter((x) => x?.value),
    promotions: { e1: field(cleanWiki(p.e1), from), e2: field(cleanWiki(p.e2), from) },
  };
}

function parseTalents(wikitext, from) {
  return templateBlocks(wikitext, 'Talent').map((block, index) => {
    const p = templateParams(block);
    const desc = p.desc1 || p.desc2 || p.desc1a || p.desc2a;
    const descElite = p.desc2 || p.desc2a || desc;
    return {
      index: field(index, from),
      name: field(cleanWiki(p.name), from),
      desc: field(cleanWiki(desc), from),
      descElite: field(cleanWiki(descElite), from),
      potential: field(numOrNull(p.pot), from),
      range: field(parseRanges(p.range), from),
      condition: field(cleanWiki(p.cond1 || p.cond2), from),
    };
  }).filter((t) => t.name.value);
}

function parseSkillCells(block) {
  const out = [];
  for (const cell of templateBlocks(block, 'Skill cell')) {
    const p = templateParams(cell);
    out.push({ level: numOrNull(p.level), sp: String(p.sp || ''), effect: cleanWiki(p.effect), duration: cleanWiki(p.duration), raw: p });
  }
  return out;
}

function parseSkills(wikitext, from) {
  const out = [];
  for (const block of templateBlocks(wikitext, 'Skill head')) {
    // Skill head/cell/end are siblings; collect cells after this head until the next head.
    const start = wikitext.indexOf(block);
    const next = wikitext.indexOf('{{Skill head', start + block.length);
    const section = wikitext.slice(start, next < 0 ? wikitext.length : next);
    const p = templateParams(block);
    const cells = parseSkillCells(section);
    const cell = cells.find((c) => c.level === 7) || cells[cells.length - 1];
    out.push({
      name: field(cleanWiki(p.name), from),
      icon: field(cleanWiki(p.icon), from),
      spType: field(cleanWiki(p.sp), from),
      skillType: field(cleanWiki(p.type), from),
      range: field(parseRanges(p.range), from),
      level7: cell ? field({ sp: cell.sp, effect: cell.effect, duration: cell.duration }, from) : null,
      levels: field(cells.map((c) => ({ level: c.level, sp: c.sp, effect: c.effect })), from),
    });
  }
  return out;
}

function parseModules(wikitext, from) {
  return templateBlocks(wikitext, 'Operator module').map((block, index) => {
    const p = templateParams(block);
    const attrs = {};
    for (const [key, value] of Object.entries(p)) {
      const m = /^att(\d+)$/.exec(key);
      if (!m) continue;
      const pair = String(value).split(',').map((x) => x.trim());
      const map = { atk: 'atk', def: 'def', max_hp: 'maxHp', hp: 'maxHp', res: 'res', aspd: 'aspd' };
      const k = map[pair[0]];
      const n = numOrNull(pair[1]);
      if (k && n !== null) attrs[k] = (attrs[k] || 0) + n;
    }
    return {
      index: field(index, from),
      title: field(cleanWiki(p.title), from),
      type: field(cleanWiki(p.type), from),
      name: field(cleanWiki(p['module name'] || p.module), from),
      effect: field(cleanWiki(p.effect1 || p.effect), from),
      attrs: field(attrs, from),
      talent: field(cleanWiki(p.talent), from),
    };
  }).filter((m) => m.title.value !== 'Original');
}

function parseInfobox(wikitext, from) {
  const block = templateBlocks(wikitext, 'Operator infobox')[0];
  if (!block) return {};
  const p = templateParams(block);
  const images = String(p.image || '').split(';').map((x) => x.trim()).filter(Boolean).map((x) => x.split(':')[0].trim());
  return {
    charId: field(cleanWiki(p.filename), from),
    nameZh: field(cleanWiki(p.cnname), from),
    nameJp: field(cleanWiki(p.jpname), from),
    nameKr: field(cleanWiki(p.krname), from),
    nameTw: field(cleanWiki(p.twname), from),
    filenames: field(images, from),
    illustrator: field(cleanWiki(p.illustrator), from),
  };
}

/** Build a draft from one cargo row + the page wikitext. */
export function buildDraft({ page, cargo = {}, wikitext = '', revision = null, apiBase = 'https://arknights.wiki.gg' }) {
  const from = `wiki:${page}`;
  const info = parseInfobox(wikitext, from);
  const data = parseOperatorData(wikitext, from);
  const cargoRow = cargo && typeof cargo === 'object' ? cargo : {};
  const source = { page, apiBase, ...(revision ? { revision } : {}), from };
  return {
    schema: 1,
    source,
    identity: {
      nameEn: field(cleanWiki(cargoRow.name || page), from),
      nameZh: info.nameZh,
      nameJp: info.nameJp,
      nameKr: info.nameKr,
      nameTw: info.nameTw,
      charId: info.charId,
      rarity: field(numOrNull(cargoRow.rarity), from),
      professionName: field(cleanWiki(cargoRow.class), from),
      branchName: field(cleanWiki(cargoRow.branch), from),
      positionName: field(cleanWiki(cargoRow.position), from),
      factionName: field(cleanWiki(cargoRow.faction), from),
      trait: field(cleanWiki(cargoRow.trait), from),
      filenames: info.filenames,
    },
    stats: data?.stats || {},
    ranges: { e0: data?.range0 || null, e1: data?.range1 || null },
    talents: parseTalents(wikitext, from),
    skills: parseSkills(wikitext, from),
    modules: parseModules(wikitext, from),
    promotions: data?.promotions || {},
    potentials: data?.potentials || [],
    // Fields the wiki cannot supply. The UI must fill these before export.
    manual: {
      chessId: null, tier: null, bonds: [], garrisonIds: [], nationId: null,
      profession: null, subProfessionId: null, position: null,
      statsNormal: {}, statsElite: {}, traitBb: {}, skillBb: {}, talentBb: {},
      assetRefs: {}, kit: null, sourceNote: '', approvedOn: '',
    },
  };
}
