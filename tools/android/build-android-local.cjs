/* Build the assets for the offline Android WebView APK from the current repository. */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');
const { resolvePaths } = require('./paths.cjs');

const { root: ROOT, cache: CACHE, out: OUT, assets: ASSETS, boot: BOOT_JS } = resolvePaths();
const LITE = process.env.SP_APK_LITE === '1';
// The APK forces Japanese voice for every operator (the patches below), so the EN / KR / native trees are never
// selected. The desktop package already treats these dubs as optional: a missing line falls back to Chinese at play
// time [src: tools/package.mjs:163-173; public/js/audio.js:412-439]. CN is kept for that fallback; JP is kept for play.
const OPTIONAL_VOICE_DIRS = [
  'public/assets/audio/voice/en/', 'public/assets/audio/voice/kr/', 'public/assets/audio/voice/native/',
];
// Lite = JP/CN voice + no outfit art (public/assets/outfit/); default portraits remain.
const LITE_SKIP_DIRS = [...OPTIONAL_VOICE_DIRS, 'public/assets/outfit/'];
const skipForLite = (p) => {
  if (!LITE) return false;
  const rel = path.relative(ROOT, p).replace(/\\/g, '/');
  return LITE_SKIP_DIRS.some((d) => rel === d.slice(0, -1) || rel.startsWith(d));
};
const MANIFEST = path.join(CACHE, 'stage-manifest.json');
const CRC_MANIFEST = path.join(CACHE, 'stage-crc.tsv');
const MANIFEST_VERSION = 2;
// These staged copies are rewritten below; hard-linking them to the source would corrupt the checkout.
const PATCHED = new Set([
  'index.html', 'dev/uikit.html', 'js/ui/compat.js', 'js/ui/settings.js',
  'js/ui/gameLogic/settings.js', 'js/voicePrefs.js', 'js/audio.js',
]);

/** Metadata-only source signature: enough to skip an unchanged 1.4 GB asset copy, no art hashing on every export. */
function sourceManifest() {
  const files = {};
  const add = (p, key) => {
    const st = fs.statSync(p);
    files[key || path.relative(ROOT, p).replace(/\\/g, '/')] = `${st.size}:${Math.round(st.mtimeMs)}`;
  };
  const walk = (dir, skip) => {
    if (!fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (!skip || !skip(p)) walk(p, skip);
      } else if (e.isFile() && (!skip || !skip(p))) add(p);
    }
  };
  walk(path.join(ROOT, 'public'), (p) => p === path.join(ROOT, 'public', 'tools') || skipForLite(p));
  for (const rel of ['data', 'shared', 'server/sim']) walk(path.join(ROOT, rel));
  for (const rel of [
    'server/net.js', 'server/lobby.js',
    'tools/android/build-android-local.cjs', 'tools/android/paths.cjs', 'tools/packs.mjs',
  ]) add(path.join(ROOT, rel));
  add(BOOT_JS, 'native/local/boot.js');
  const sorted = {};
  for (const key of Object.keys(files).sort()) sorted[key] = files[key];
  return { version: MANIFEST_VERSION, files: sorted };
}

const rmrf = (p) => fs.rmSync(p, { recursive: true, force: true });
const readJson = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };
const write = (rel, text) => {
  const p = path.join(ASSETS, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
};

/** Source key -> staged file. Tool inputs have no staged copy; they only invalidate the manifest. */
function stagedDest(key) {
  const slash = (p) => p.replace(/\\/g, '/');
  if (key.startsWith('public/')) return path.join(ASSETS, slash(key.slice('public/'.length)));
  if (key.startsWith('data/')) return path.join(ASSETS, slash(key));
  if (key.startsWith('shared/')) return path.join(ASSETS, slash(key));
  if (key.startsWith('server/sim/')) return path.join(ASSETS, 'sim', slash(key.slice('server/sim/'.length)));
  return null;
}
const sourcePath = (key) => path.join(ROOT, key.replace(/\//g, path.sep));
const stagedName = (dest) => path.relative(ASSETS, dest).replace(/\\/g, '/');

function crc32File(p) {
  let crc = 0;
  const table = crc32File.table || (crc32File.table = Array.from({ length: 256 }, (_, i) => {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  }));
  const fd = fs.openSync(p, 'r');
  const buf = Buffer.allocUnsafe(1 << 18);
  try {
    let n;
    while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      crc = typeof zlib.crc32 === 'function'
        ? zlib.crc32(buf.subarray(0, n), crc)
        : (() => { for (let i = 0; i < n; i++) crc = table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8); return crc >>> 0; })();
    }
  } finally { fs.closeSync(fd); }
  return (crc >>> 0);
}

const previous = readJson(MANIFEST);
const current = sourceManifest();
const previousFiles = previous?.version === MANIFEST_VERSION ? previous.files || {} : {};
const previousCrc = {};
for (const line of (fs.existsSync(CRC_MANIFEST) ? fs.readFileSync(CRC_MANIFEST, 'utf8') : '').split(/\r?\n/)) {
  const [name, size, value] = line.split('\t');
  if (name && size && value) previousCrc[name] = `${size}:${value}`;
}
const crc = {};
const bootPresent = fs.existsSync(path.join(ASSETS, 'local', 'boot.js'));
if (!bootPresent || previous?.version !== MANIFEST_VERSION) rmrf(OUT);
fs.mkdirSync(ASSETS, { recursive: true });

/** Game art is read-only in this build, so NTFS hard links avoid copying 1.4 GB on a full restage. */
function placeSource(key, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.rmSync(dest, { force: true });
  const src = sourcePath(key);
  const linkable = key.startsWith('public/assets/') && !PATCHED.has(key.replace(/^public\//, ''));
  if (linkable) {
    try { fs.linkSync(src, dest); return; } catch (e) {
      if (!['EEXIST', 'EPERM', 'EXDEV', 'ENOSYS', 'EOPNOTSUPP'].includes(e.code)) throw e;
    }
  }
  fs.copyFileSync(src, dest);
}

let copied = 0;
let linked = 0;
const keys = Object.keys(current.files);
for (const key of Object.keys(previousFiles)) {
  if (Object.hasOwn(current.files, key)) continue;
  const dest = stagedDest(key);
  if (dest) rmrf(dest); // a source file was removed; its staged copy must not ship
}
for (const key of keys) {
  const dest = stagedDest(key);
  if (!dest) continue;
  const name = stagedName(dest);
  if (Object.hasOwn(previousCrc, name)) crc[name] = previousCrc[name];
  if (previousFiles[key] === current.files[key] && fs.existsSync(dest)) continue;
  placeSource(key, dest);
  if (key.startsWith('public/assets/') && fs.existsSync(dest) && fs.statSync(dest).ino === fs.statSync(sourcePath(key)).ino) linked++;
  crc[name] = `${fs.statSync(dest).size}:${crc32File(dest)}`;
  copied++;
}
for (const [name, value] of Object.entries(crc)) {
  if (!fs.existsSync(path.join(ASSETS, name))) delete crc[name];
}
console.log(`apk stage: ${copied} of ${keys.length} source files copied`);

// The offline WebView has no server-side pack registry: ship the same index GET /packs/index.json would answer, so
// Tiếng Việt is a real selectable language (the PC build hardcoded it; this client discovers languages from the index).
execFileSync(process.execPath, [
  path.join(ROOT, 'tools', 'packs.mjs'), 'index', '--root', ROOT, '--out', path.join(ASSETS, 'packs', 'index.json'),
], { cwd: ROOT, stdio: 'inherit' });

// Hide the Operator Forge entry in this copy only.
const settingsPath = path.join(ASSETS, 'js/ui/settings.js');
let settings = fs.readFileSync(settingsPath, 'utf8');
const forgeConst = `  // The forge is a separate page with its own language boot: carry the player's current choice so it does not start\n  // in Chinese while waiting for the pack index (docs/I18N.md §1; §37.114).\n  const forgeHref = \`/tools/add-operator.html?lang=\${encodeURIComponent(getLang())}\`;\n`;
if (settings.includes(forgeConst)) settings = settings.replace(forgeConst, '');
const forgeRows = `      <div class="set-row" data-testid="operator-forge-link">\n        <span class="set-row__label">\${t('添加干员')}<\${MicroLabel}>OPERATOR FORGE<//></span>\n        <a class="btn btn--secondary" href=\${forgeHref} target="_blank" rel="noopener noreferrer">\${t('从维基添加干员')}</a>\n      </div>\n      <p class="set-hint">\${t('通过本工具添加可游玩的干员：读取维基与官方数据、下载素材并写入服务器；仅允许本机或局域网访问。')}</p>\n`;
if (settings.includes(forgeRows)) settings = settings.replace(forgeRows, '');
fs.writeFileSync(settingsPath, settings);

// (fork) APK-only voice policy: every character speaks Japanese. The desktop/server keeps its English default;
// this patch is applied to the staged copy only so saved profiles and per-operator picks cannot select another dub.
const patch = (rel, from, to) => {
  const p = path.join(ASSETS, rel);
  let src = fs.readFileSync(p, 'utf8');
  if (src.includes(to)) return; // already patched by an earlier incremental stage
  if (!src.includes(from)) throw new Error(`voice patch not found in ${rel}`);
  src = src.replace(from, to);
  fs.writeFileSync(p, src);
};
patch('js/ui/gameLogic/settings.js', "voiceLang: 'en',", "voiceLang: 'jp',");
patch('js/ui/gameLogic/settings.js',
  '    voiceLang: VOICE_LANGS.includes(r.voiceLang) ? r.voiceLang : DEFAULT_SETTINGS.voiceLang,\n' +
  '    voiceNative: r.voiceNative === true,\n' +
  '    voiceOverrides: sanitizeVoiceOverrides(r.voiceOverrides),',
  "    voiceLang: 'jp',\n    voiceNative: false,\n    voiceOverrides: {},");
patch('js/voicePrefs.js',
  'export function voiceLangFor(charId, globalLang, overrides, opts) {\n',
  "export function voiceLangFor(charId, globalLang, overrides, opts) {\n" +
  '  // (apk) Forced Japanese: saved dubs and per-operator overrides are ignored in the offline build.\n' +
  "  return 'jp';\n");
patch('js/audio.js', "const pick = voiceLangFor(charId, pref?.default ?? 'en',", "const pick = voiceLangFor(charId, pref?.default ?? 'jp',");
patch('js/audio.js', "    this.voiceLang = 'cn';", "    this.voiceLang = 'jp';");

// True offline: the web-font CDN is optional on the web build but must never be contacted here.
// The shipped /fonts/fonts.css and system fallbacks cover the same faces.
for (const rel of ['index.html', 'dev/uikit.html']) {
  const p = path.join(ASSETS, rel);
  if (!fs.existsSync(p)) continue;
  let html = fs.readFileSync(p, 'utf8');
  html = html.replace(/^\s*<link rel="preconnect" href="https:\/\/fonts\.(?:googleapis|gstatic)\.com"[^>]*>\r?\n/gim, '');
  html = html.replace(/^\s*<link rel="stylesheet" media="print" data-web-fonts[\s\S]*?\/>\r?\n/im, '');
  fs.writeFileSync(p, html);
}

// Boot the in-page server before main.js constructs the net singleton.
const compatPath = path.join(ASSETS, 'js/ui/compat.js');
let compat = fs.readFileSync(compatPath, 'utf8');
if (!compat.includes('../../local/boot.js')) {
  compat += `\n// Self-hosted Android build: boot the in-page server before main.js evaluates net.js.\n// Guarded by \`location\` so the Node test suite can import this module unchanged.\nif (typeof location !== 'undefined' && new URLSearchParams(location.search).has('local')) {\n  await import('../../local/boot.js');\n}\n`;
  fs.writeFileSync(compatPath, compat);
}

// ---------------------------------------------------------------- server -> local (browser-ified)
const seen = new Set();
const queue = ['server/net.js', 'server/lobby.js'];
// Kit files are loaded by computed dynamic imports (KIT_FILES), so static closure analysis cannot discover them.
// Stage the whole shared simulation tree; only this generated copy gets the Node shims.
const queueSim = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) queueSim(p);
    else if (p.endsWith('.js')) queue.push(path.relative(ROOT, p).replace(/\\/g, '/'));
  }
};
queueSim(path.join(ROOT, 'server/sim'));
const specRe = /(?:from\s*|import\s*\(\s*|require\(\s*)['"]([^'"]+)['"]/g;
while (queue.length) {
  const rel = queue.shift();
  if (seen.has(rel)) continue;
  seen.add(rel);
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) continue;
  const src = fs.readFileSync(abs, 'utf8');
  for (const m of src.matchAll(specRe)) {
    const spec = m[1];
    if (spec.startsWith('node:') || (!spec.startsWith('.') && !spec.startsWith('/'))) continue;
    let p = path.resolve(path.dirname(abs), spec);
    if (!path.extname(p)) p += '.js';
    if (!fs.existsSync(p) && fs.existsSync(p.replace(/\.js$/, '/index.js'))) p = p.replace(/\.js$/, '/index.js');
    if (!fs.existsSync(p)) continue;
    const r = path.relative(ROOT, p).replace(/\\/g, '/');
    if (r.startsWith('server/')) queue.push(r);
  }
}

const SHIMS = {
  'node:crypto': 'crypto.js',
  'node:net': 'net.js',
  'node:fs': 'fs.js',
  'node:fs/promises': 'fs.js',
  'node:path': 'path.js',
  'node:url': 'url.js',
  'node:os': 'os.js',
};
for (const rel of seen) {
  const destRel = 'local/' + rel.slice('server/'.length);
  const dest = path.join(ASSETS, destRel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  let src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  src = src.replace(/(from\s*|import\s*\(\s*|require\(\s*)['"]([^'"]+)['"]/g, (whole, prefix, spec) => {
    const shim = SHIMS[spec];
    if (!shim) return whole;
    let r = path.relative(path.dirname(dest), path.join(ASSETS, 'local/shims', shim)).replace(/\\/g, '/');
    if (!r.startsWith('.')) r = './' + r;
    return `${prefix}'${r}'`;
  });
  fs.writeFileSync(dest, src);
}

// ---------------------------------------------------------------- local shims / data / boot
write('local/shims/global.js', `// Browser-only globals the server modules assume. Imported first by boot.js.\n(function () {\n  const g = globalThis;\n  if (typeof g.setImmediate !== 'function') g.setImmediate = (fn, ...args) => setTimeout(() => fn(...args), 0);\n  if (typeof g.clearImmediate !== 'function') g.clearImmediate = (id) => clearTimeout(id);\n  if (typeof g.process === 'undefined') {\n    g.process = Object.freeze({\n      env: Object.freeze({}),\n      versions: Object.freeze({}),\n      platform: 'android',\n      cwd: () => '/',\n      nextTick: (fn, ...args) => queueMicrotask(() => fn(...args)),\n    });\n  } else {\n    if (!g.process.env) g.process.env = {};\n    // This generated tree is always the browser build, even when the boot is probed from Node by the\n    // packaging checks. Hiding the Node version keeps simdata.js on the injected-data path and avoids\n    // its dynamic import of nodeData.js -> local/data.js -> simdata.js cycle.\n    try { Object.defineProperty(g.process, 'versions', { value: Object.freeze({}), configurable: true }); } catch {}\n  }\n  if (typeof g.Buffer === 'undefined') {\n    g.Buffer = {\n      from: (v) => {\n        if (v instanceof Uint8Array) return v;\n        if (typeof v === 'string') return new TextEncoder().encode(v);\n        return new Uint8Array(0);\n      },\n      byteLength: (s) => new TextEncoder().encode(String(s)).length,\n      isBuffer: (v) => v instanceof Uint8Array,\n    };\n  }\n})();\n`);

write('local/shims/crypto.js', `// Minimal node:crypto shim for the in-page server (room codes, player ids, reconnect tokens).\nconst MAX_U32 = 0x100000000;\nfunction bytes(n) {\n  const out = new Uint8Array(Math.max(0, Math.floor(Number(n) || 0)));\n  const c = globalThis.crypto;\n  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(out);\n  else for (let i = 0; i < out.length; i++) out[i] = Math.floor(Math.random() * 256);\n  Object.defineProperty(out, 'toString', {\n    value: function (encoding) {\n      if (encoding === 'hex') return [...this].map((b) => b.toString(16).padStart(2, '0')).join('');\n      return [...this].map((b) => String.fromCharCode(b)).join('');\n    }, writable: true, configurable: true,\n  });\n  return out;\n}\nexport function randomBytes(n) { return bytes(n); }\nexport function randomInt(max) {\n  const m = Math.floor(Number(max));\n  if (!Number.isFinite(m) || m <= 0) return 0;\n  const c = globalThis.crypto;\n  if (c && typeof c.getRandomValues === 'function') {\n    const limit = Math.floor(MAX_U32 / m) * m, buf = new Uint32Array(1);\n    let x; do { c.getRandomValues(buf); x = buf[0]; } while (x >= limit);\n    return x % m;\n  }\n  return Math.floor(Math.random() * m);\n}\nexport function randomUUID() {\n  const b = bytes(16);\n  const h = b.toString('hex');\n  return \`\${h.slice(0,8)}-\${h.slice(8,12)}-4\${h.slice(13,16)}-a\${h.slice(17,20)}-\${h.slice(20)}\`;\n}\nexport function createHash() {\n  return { update() { return this; }, digest() { return bytes(32); } };\n}\nexport function createHmac() { return createHash(); }\nexport function timingSafeEqual(a, b) { return String(a) === String(b); }\nexport const webcrypto = globalThis.crypto;\nexport default { randomBytes, randomInt, randomUUID, createHash };\n`);

write('local/shims/net.js', `// Minimal node:net shim: the in-page server only needs isIP() for address classification.\nconst V4 = /^(?:\\d{1,3}\\.){3}\\d{1,3}$/;\nconst V6 = /^[\\da-fA-F:]+$/;\nexport function isIP(s) {\n  if (typeof s !== 'string' || !s) return 0;\n  if (V4.test(s)) return s.split('.').every((p) => Number(p) >= 0 && Number(p) <= 255) ? 4 : 0;\n  return s.includes(':') && V6.test(s) ? 6 : 0;\n}\nexport default { isIP };\n`);

write('local/shims/path.js', `// Minimal posix path shim for browser-ified server modules.\nconst joinParts = (parts) => {\n  const out = [];\n  for (const p of parts) for (const bit of String(p).split('/')) {\n    if (!bit || bit === '.') continue;\n    if (bit === '..') out.pop(); else out.push(bit);\n  }\n  return out.join('/');\n};\nexport function join(...parts) { return joinParts(parts); }\nexport function resolve(...parts) { return '/' + joinParts(parts); }\nexport function dirname(p) { const s = String(p).replace(/\\/+$/, ''); const i = s.lastIndexOf('/'); return i < 0 ? '.' : (i === 0 ? '/' : s.slice(0, i)); }\nexport function basename(p) { const s = String(p).replace(/\\/+$/, ''); return s.slice(s.lastIndexOf('/') + 1); }\nexport function extname(p) { const b = basename(p), i = b.lastIndexOf('.'); return i <= 0 ? '' : b.slice(i); }\nexport const sep = '/';\nexport const delimiter = ':';\nconst api = { join, resolve, dirname, basename, extname, sep, delimiter };\nexport default api;\n`);

write('local/shims/url.js', `// Minimal node:url shim. The local server never reads files; these keep module evaluation happy.\nexport function fileURLToPath(url) {\n  const s = String(url);\n  try { return decodeURIComponent(new URL(s).pathname); } catch { return s.replace(/^file:\\/\\//, ''); }\n}\nexport function pathToFileURL(p) { return { href: 'file://' + String(p) }; }\n`);

write('local/shims/fs.js', `// Empty node:fs / node:fs/promises shim. All data is fetched by boot.js, no disk is needed.\nexport function existsSync() { return false; }\nexport function readFileSync() { return ''; }\nexport function readdirSync() { return []; }\nexport function statSync() { return { isFile: () => false, isDirectory: () => false, size: 0 }; }\nexport function mkdirSync() {}\nexport function rmSync() {}\nexport function writeFileSync() {}\nexport const readFile = async () => '';\nexport const promises = { readFile, mkdir: async () => {}, rm: async () => {}, writeFile: async () => {} };\nexport default { existsSync, readFileSync, readdirSync, statSync, mkdirSync, rmSync, writeFileSync, readFile, promises };\n`);

write('local/shims/os.js', `// Minimal node:os shim. Test rooms are off in the offline build, so no interface scan is needed.\nconst api = {\n  networkInterfaces: () => ({}),\n  cpus: () => [],\n  totalmem: () => 0,\n  freemem: () => 0,\n  availableParallelism: () => 1,\n  platform: () => 'android',\n  homedir: () => '/',\n};\nexport default api;\nexport const availableParallelism = api.availableParallelism;\n`);

write('local/data.js', `// Browser stand-in for server/data.js, used only by the generated /local/ server copy.\nimport { getSimData } from './sim/simdata.js';\nexport const ROOT = '/';\nexport const DATA_DIR = '/data';\nexport const DATA_FILES = Object.freeze(['config','chess','bonds','garrisons','items','bands','effects','choices','enemies','factions','waves','stages','bosses','tokens','assets','backups']);\nexport const UNLOADED_DATA = Object.freeze(['local-fx.json', 'clip-bounds.json']);\nexport const VERSION_DATA_FILES = DATA_FILES.filter((f) => f !== 'assets');\nexport const INDEXED_FILES = Object.freeze({\n  chess: 'getChess', bonds: 'getBond', garrisons: 'getGarrison', items: 'getItem', bands: 'getBand',\n  effects: 'getEffect', enemies: 'getEnemy', waves: 'getWave', stages: 'getStage', bosses: 'getBoss', tokens: 'getToken',\n});\nexport const getData = () => getSimData() || {};\nexport const deepFreeze = (root) => root;\nexport const loadData = () => getData();\nexport const resetData = () => {};\nexport const setData = () => {};\nexport const resetVersionData = () => {};\nexport const versionDataDir = () => DATA_DIR;\nexport const getVersionData = () => getData();\nfunction ownRecord(map, id) {\n  if (typeof id !== 'string' || !id) return null;\n  if (!map || typeof map !== 'object' || Array.isArray(map) || !Object.hasOwn(map, id)) return null;\n  const rec = map[id];\n  return rec !== null && typeof rec === 'object' ? rec : null;\n}\nexport function lookup(file, id, data = getData()) {\n  if (!data || typeof data !== 'object' || typeof file !== 'string' || !Object.hasOwn(data, file)) return null;\n  return ownRecord(data[file], id);\n}\nexport const getChess = (id, data) => lookup('chess', id, data);\nexport const getBond = (id, data) => lookup('bonds', id, data);\nexport const getGarrison = (id, data) => lookup('garrisons', id, data);\nexport const getItem = (id, data) => lookup('items', id, data);\nexport const getBand = (id, data) => lookup('bands', id, data);\nexport const getEffect = (id, data) => lookup('effects', id, data);\nexport const getEnemy = (id, data) => lookup('enemies', id, data);\nexport const getWave = (id, data) => lookup('waves', id, data);\nexport const getStage = (id, data) => lookup('stages', id, data);\nexport const getBoss = (id, data) => lookup('bosses', id, data);\nexport const getToken = (id, data) => lookup('tokens', id, data);\nexport function getConfig(data = getData()) {\n  const cfg = data && typeof data === 'object' && Object.hasOwn(data, 'config') ? data.config : null;\n  return cfg !== null && typeof cfg === 'object' && !Array.isArray(cfg) ? cfg : null;\n}\nexport function getMode(modeId, data = getData()) {\n  const cfg = getConfig(data);\n  return cfg ? ownRecord(cfg.modes, modeId) : null;\n}\n`);

write('data.js', `// Same browser stand-in of server/data.js that server/index.js normally generates at /data.js.\n// sim/content modules import ../../../data.js; there is no Node HTTP handler in this build.\nimport { getSimData } from './sim/simdata.js';\nexport function getData() { return getSimData() || {}; }\nexport function resetData() {}\n`);

const dataFiles = fs.readdirSync(path.join(ROOT, 'data')).filter((f) => /^[\w.-]+\.json$/.test(f) && fs.statSync(path.join(ROOT, 'data', f)).isFile())
  .map((f) => f.slice(0, -'.json'.length)).sort();
write('local/data-manifest.json', JSON.stringify(dataFiles, null, 2) + '\n');

const boot = fs.readFileSync(BOOT_JS, 'utf8');
const boot2 = boot
  .replace("import { setSimData } from './sim/simdata.js';", "import './shims/global.js';\nimport { setSimData } from './sim/simdata.js';")
  .replace(/const FALLBACK_DATA_FILES = Object\.freeze\(\[[\s\S]*?\]\);/, `const FALLBACK_DATA_FILES = Object.freeze(${JSON.stringify(dataFiles)});`);
write('local/boot.js', boot2);

write('sp-android.json', JSON.stringify({
  local: true,
  lite: LITE,
  files: {
    public: fs.readdirSync(ASSETS).length,
    data: dataFiles.length,
    shared: fs.readdirSync(path.join(ASSETS, 'shared')).length,
    sim: fs.readdirSync(path.join(ASSETS, 'sim')).length,
  },
  generated: process.env.SP_APK_STAMP || '1980-01-01T00:00:00.000Z',
}, null, 2) + '\n');

fs.mkdirSync(CACHE, { recursive: true });
fs.writeFileSync(MANIFEST, JSON.stringify(current, null, 2) + '\n');
const crcLines = Object.keys(crc).sort().map((name) => `${name}\t${crc[name]}`);
fs.writeFileSync(CRC_MANIFEST, crcLines.length ? crcLines.join('\n') + '\n' : '');
console.log(`staged ${copied} of ${keys.length} source files (${linked} hard-linked), ${seen.size} server modules, ${dataFiles.length} data files, ${fs.readdirSync(ASSETS).length} root entries`);
