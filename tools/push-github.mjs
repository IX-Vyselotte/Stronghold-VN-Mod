#!/usr/bin/env node
// tools/push-github.mjs — đẩy thay đổi dữ liệu/cấu hình lên GitHub bằng HTTPS, chạy lại nhiều lần an toàn.
//
// Cách chạy: đúp chuột push-github.bat ở thư mục gốc, hoặc:
//   node tools/push-github.mjs [--url https://github.com/<owner>/<repo>.git] [--branch <n>] [--yes]
//   node tools/push-github.mjs --dry-run     (chỉ in kế hoạch, không commit/push)
//   node tools/push-github.mjs --help        (danh sách tùy chọn)
//
// Nguyên tắc an toàn (quan trọng):
//   * KHÔNG đụng vào worktree hay index thật của bạn. Script dựng một index tạm (GIT_INDEX_FILE) đặt trên
//     cây của remote branch mới fetch, overlay các file thuộc diện đẩy vào đó, rồi commit bằng
//     `commit-tree` (cha = tip remote) và push bằng `--force-with-lease` neo đúng tip đã fetch:
//     remote có người đẩy chen vào giữa chừng thì push bị từ chối thay vì ghi đè mù.
//   * File thuộc diện LOẠI TRỪ (path/pattern/ID ở CONFIG bên dưới) không bao giờ vào cây được đẩy;
//     ID nhân vật/liên minh MỚI còn bị bóc khỏi các file JSON hỗn hợp (data/*.json) trong bản staged,
//     nên dữ liệu mới không rò qua chess.json/bonds.json/assets.json... Bản trên đĩa không đổi.
//   * File ngôn ngữ cộng tác viên (mặc định public/i18n/*.json): chừng nào bản local còn khác bản
//     remote thì GIỮ bản remote (không đẩy thay đổi local của file đó) và báo rõ — rule này giữ
//     nguyên qua các lần chạy lại. File chưa có trên remote thì vẫn đẩy như file mới bình thường.
//     Các file khác xung đột thì mặc định lấy bản local ("ours") như yêu cầu, nhưng luôn liệt kê trước.
//   * Không lưu token/mật khẩu trong mã: URL nhúng userinfo bị từ chối; xác thực HTTPS do Git
//     Credential Manager / `gh` của máy đảm nhiệm (GIT_TERMINAL_PROMPT=0 để không treo chờ nhập).
//   * Địa chỉ API/host của CHÍNH dự án bị che mờ trong bản staged trước khi đẩy (xem
//     CONFIG.apiHosts / apiHostEnvVars): host thuộc các domain đó ở mọi dạng (URL http/wss,
//     host:port, chữ trần, dạng escape `\.`), host nằm trong giá trị gán cho SP_REGIONS /
//     SP_REGION_SOCKETS và host của URL gắn endpoint nội bộ /_peer/ đều thành placeholder;
//     URL/API của bên thứ ba (github.com, CDN...) không đụng tới. File trên đĩa giữ nguyên,
//     địa chỉ thật không bao giờ được in ra màn hình/log.

import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

// ===================================================================================================
// ⚙ CẤU HÌNH — sửa ở đây. Mọi danh sách đều là đường dẫn tương đối tính từ thư mục gốc repo,
// dùng "/" kể cả trên Windows. Thêm/bớt thoải mái; script chạy lại bao nhiêu lần cũng được.
// ===================================================================================================
const CONFIG = {
  // Phạm vi ĐẨY: dữ liệu + cấu hình hiện có, công cụ thêm nhân vật/liên minh (tools/** gồm
  // operator-forge/bond-forge/build-data và tools/android/** là tài nguyên tạo APK), launcher APK
  // ở gốc, các file ngôn ngữ và cấu hình gốc repo. Muốn đẩy thêm thư mục nào thì thêm vào đây
  // (ví dụ 'server', 'shared', 'docs') — mặc định KHÔNG tự đẩy để tránh lấn các phần khác.
  includePaths: [
    'data',
    'tools',
    'public/i18n',
    'changes',
    'build-android.bat',
    'push-github.bat',
    'package.json',
    'package-lock.json',
    '.gitignore',
    'eslint.config.js',
    'jsconfig.json',
    'clean.bat',
    'cleanup-project-size.bat',
    'cleanup-safe.bat',
    'cleanup.ps1',
  ],

  // LOẠI TRỪ TOÀN BỘ theo path: file forge chỉ chứa nhân vật/liên minh tự thêm, đẩy lên sẽ làm
  // remote có dữ liệu mới (và kéo theo tài nguyên bản quyền) — nên không bao giờ đẩy.
  excludePaths: [
    'data/custom-operators.json',
    'data/custom-bonds.json',
    'data/custom-i18n.json',
  ],

  // LOẠI TRỪ theo pattern (glob, '*' khớp trong một thư mục). Thêm khi bạn thêm nhân vật/liên minh
  // mới tạo ra file riêng, ví dụ: 'data/custom-*.json', 'tools/android/base-template/res/...'.
  excludePatterns: [
    // 'data/ten-file-moi-cua-nhan-vat-moi.json',
  ],

  // LOẠI TRỪ theo ID: char_*/chess_*/bond_*/token_*/garrison_* của nhân vật & liên minh MỚI THÊM.
  // Các ID này bị bóc khỏi mọi file JSON hỗn hợp ở scrubPaths trước khi đẩy. Để trống thì script
  // TỰ SUY từ data/custom-operators.json + data/custom-bonds.json của bạn so với bản trên remote:
  // ID chỉ có ở máy bạn = mới thêm = bị loại; ID remote đã có (preset shipped) = giữ nguyên.
  // Khai ID ở đây khi muốn loại một nhân vật/liên minh cụ thể kể cả khi nó đã có trên remote.
  excludeIds: [
    // 'char_0000_vi_du',
    // 'bond_x_bf_vi_du',
  ],

  // File JSON hỗn hợp bị scrub ID đã loại trừ (xóa entry theo key/id, xóa string-id trong mảng).
  // Sau scrub mà file vẫn còn chứa ID đã loại (dạng lạ script không bóc được) thì file đó bị
  // LOẠI khỏi lần đẩy này thay vì đẩy lên — an toàn hơn là rò rỉ, và script sẽ báo rõ.
  scrubPaths: ['data/*.json'],

  // GIỮ BẢN REMOTE ("preserve theirs"): các file ngôn ngữ do cộng tác viên sửa. File trong danh sách
  // này không bao giờ bị bản local ghi đè khi hai bản còn khác nhau (kể cả chạy lại nhiều lần);
  // muốn tự đẩy sửa đổi ngôn ngữ của chính mình cho file nào thì bỏ file đó khỏi danh sách.
  // Thêm path/pattern file ngôn ngữ khác của cộng tác viên vào đây, ví dụ:
  // 'public/i18n/vi.json' (chỉ file này), hoặc 'data/custom-i18n.json' nếu không loại toàn bộ nó.
  preserveTheirsPaths: ['public/i18n/*.json'],

  // CHE MỜ địa chỉ API/host của CHÍNH DỰ ÁN trong bản staged (bản trên đĩa không đổi):
  // host thuộc các domain ở apiHosts (kể cả subdomain) ở mọi dạng đều bị thay bằng
  // apiPlaceholder; mọi host nằm trong giá trị gán cho apiHostEnvVars (SP_REGIONS /
  // SP_REGION_SOCKETS — giá trị chính là host các vùng server của dự án) cũng bị che dù
  // dùng domain nào, và host của URL gắn endpoint nội bộ /_peer/ luôn bị che. URL/API
  // của bên thứ ba (github.com, CDN asset, wiki...) KHÔNG bị đụng tới. Domain thật ở
  // dòng dưới chỉ tồn tại trong bản local trên đĩa của maintainer: bản được đẩy lên sẽ bị
  // chính lớp lọc này che mờ ngay dòng đó. Muốn thêm domain (kể cả domain mới khi đổi tên
  // miền) thì sửa ở đây, hoặc truyền --api-host <domain> / đặt PUSH_GITHUB_API_HOSTS=a,b
  // trong môi trường chạy script (không nằm trong repo). Mặc định bật; --no-api-redact
  // tắt hẳn lớp này (không khuyến khích — địa chỉ có thể lọt lên remote).
  apiRedact: true,
  apiHosts: ['redacted-api-host'],
  apiHostEnvVars: ['SP_REGIONS', 'SP_REGION_SOCKETS'],
  apiPlaceholder: 'redacted-api-host',

  remoteName: 'origin',
  defaultBranch: 'main', // chỉ dùng khi không suy ra được từ máy/remote
  defaultMessage: 'Sync data/config: forge tooling, APK resources, i18n',
  logFile: 'logs/push-github.log', // gitignored sẵn qua logs/ + *.log; '' hoặc --no-log để tắt
};
// ===================================================================================================

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
const USAGE = `Sử dụng: node tools/push-github.mjs [tùy chọn]
  --url <https-url>      URL HTTPS của repo (hỏi/xác nhận trước khi đẩy; mặc định lấy remote origin)
  --branch <ten>         branch đích (mặc định: branch hiện tại, hoặc branch mặc định của remote)
  --message <chuỗi>      nội dung commit (mặc định: cấu hình sẵn trong CONFIG)
  --dry-run              chỉ in kế hoạch (file sẽ đẩy / loại trừ / giữ bản remote), không push
  --yes, -y              không hỏi xác nhận (cho chạy tự động/CI)
  --exclude <pattern>    loại thêm path/pattern này (lặp lại được)
  --exclude-id <id>      loại ID nhân vật/liên minh này khỏi data/*.json (lặp lại được)
  --preserve <pattern>   thêm file giữ bản remote khi xung đột (lặp lại được)
  --api-host <domain>    che mờ thêm host thuộc domain này (địa chỉ API của dự án; lặp lại được)
  --no-api-redact        tắt lớp che mờ địa chỉ API/host của dự án trong bản đẩy (không khuyến khích)
  --init                 tự git init nếu thư mục chưa là repo
  --remote <tên>         tên remote (mặc định origin)
  --no-log               không ghi logs/push-github.log
  --help, -h             hiện hướng dẫn này
Biến môi trường: PUSH_GITHUB_URL, PUSH_GITHUB_BRANCH, PUSH_GITHUB_MESSAGE, PUSH_GITHUB_YES=1,
  PUSH_GITHUB_API_HOSTS=<domain>[,<domain>...] thêm domain API của dự án cần che mờ.
Mã thoát: 0 = thành công/không có gì để đẩy, 1 = lỗi git/auth/push, 2 = cấu hình/thiếu điều kiện.`;

// ---------------- tham số dòng lệnh ----------------
function parseArgs(argv) {
  const opts = { exclude: [], excludeIds: [], preserve: [], apiHosts: [], noApiRedact: false, dryRun: false, yes: false, init: false, noLog: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const take = (name) => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`thiếu giá trị cho ${name}`);
      return v;
    };
    if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--yes' || a === '-y') opts.yes = true;
    else if (a === '--init') opts.init = true;
    else if (a === '--no-log') opts.noLog = true;
    else if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--url') opts.url = take(a);
    else if (a === '--branch') opts.branch = take(a);
    else if (a === '--message' || a === '-m') opts.message = take(a);
    else if (a === '--remote') opts.remote = take(a);
    else if (a === '--exclude') opts.exclude.push(take(a));
    else if (a === '--exclude-id') opts.excludeIds.push(take(a));
    else if (a === '--preserve') opts.preserve.push(take(a));
    else if (a === '--api-host') opts.apiHosts.push(take(a));
    else if (a === '--no-api-redact') opts.noApiRedact = true;
    else if (a.startsWith('--url=')) opts.url = a.slice(6);
    else if (a.startsWith('--branch=')) opts.branch = a.slice(9);
    else if (a.startsWith('--message=')) opts.message = a.slice(10);
    else if (a.startsWith('--remote=')) opts.remote = a.slice(9);
    else if (a.startsWith('--exclude-id=')) opts.excludeIds.push(a.slice(13));
    else if (a.startsWith('--exclude=')) opts.exclude.push(a.slice(10));
    else if (a.startsWith('--preserve=')) opts.preserve.push(a.slice(11));
    else if (a.startsWith('--api-host=')) opts.apiHosts.push(a.slice(11));
    else if (a.startsWith('https://') && !opts.url) opts.url = a;
    else throw new Error(`không hiểu tham số: ${a}`);
  }
  return opts;
}

// ---------------- log + terminal ----------------
const logLines = [];
let logEnabled = true;
function say(line = '') {
  logLines.push(line);
  process.stdout.write(`${line}\n`);
}
function flushLog() {
  if (!logEnabled || !CONFIG.logFile) return;
  try {
    const p = join(ROOT, CONFIG.logFile);
    mkdirSync(dirname(p), { recursive: true });
    appendFileSync(p, `\n===== ${new Date().toISOString()} =====\n${logLines.join('\n')}\n`);
  } catch { /* ghi log hỏng không được làm hỏng lần chạy */ }
}
const redact = (s) => String(s || '')
  .replace(/https:\/\/[^@\s/]+@/g, 'https://***@')
  .replace(/\b(ghp|gho|github_pat)_[A-Za-z0-9_]+/g, '***');

// ---------------- git ----------------
function git(args, { index = null, input = undefined, timeout = 120000 } = {}) {
  const r = spawnSync('git', args, {
    cwd: ROOT,
    encoding: 'utf8',
    input,
    timeout,
    maxBuffer: 256 * 1024 * 1024,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...(index ? { GIT_INDEX_FILE: index } : {}) },
  });
  return { ok: !r.error && r.status === 0, out: r.stdout || '', err: redact(r.stderr || r.error?.message || '') };
}
const gitOut = (args, opts) => { const r = git(args, opts); return r.ok ? r.out.trim() : null; };
function mustGit(args, what, opts) {
  const r = git(args, opts);
  if (!r.ok) throw new Error(`${what} thất bại:\n${redact(r.err || r.out).trim()}`);
  return r.out;
}

// ---------------- glob tối giản cho path/pattern của CONFIG ----------------
function globRe(pattern) {
  let re = '^';
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '*') {
      if (pattern[i + 1] === '*') { re += '.*'; i++; if (pattern[i + 1] === '/') i++; }
      else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else re += c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`${re}$`);
}
const matchAny = (path, patterns) => patterns.some((p) => globRe(p).test(path));

// ---------------- URL HTTPS ----------------
function parseHttpsUrl(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;
  let u;
  try { u = new URL(text); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password) return null;
  if (!u.hostname || !u.pathname || u.pathname === '/') return null;
  return text.replace(/\/+$/, '');
}
function maskUrl(url) {
  try { const u = new URL(url); return `https://${u.hostname}${u.pathname}`; } catch { return '(không hợp lệ)'; }
}

// ---------------- scrub ID khỏi JSON hỗn hợp ----------------
const ID_FIELDS = ['charId', 'chessId', 'bondId', 'tokenId', 'id'];
function isExcludedKey(key, ids) {
  if (ids.has(key)) return true;
  const head = key.split(/[@/]/)[0]; // char_xxx@skin#, token/... của nhân vật đã loại
  if (ids.has(head)) return true;
  if (key.startsWith('bondforge_') && ids.has(key.slice('bondforge_'.length))) return true;
  return false;
}
// Trả { drop, value }; drop=true nghĩa là object trong mảng tự mô tả một ID đã loại.
function scrubValue(value, ids, counter) {
  if (Array.isArray(value)) {
    const out = [];
    for (const item of value) {
      if (typeof item === 'string' && ids.has(item)) { counter.n++; continue; }
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        if (ID_FIELDS.some((f) => typeof item[f] === 'string' && ids.has(item[f]))) { counter.n++; continue; }
      }
      out.push(scrubValue(item, ids, counter));
    }
    return out;
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (isExcludedKey(k, ids)) { counter.n++; continue; }
      out[k] = scrubValue(v, ids, counter);
    }
    return out;
  }
  return value;
}
function serializeLike(original, value) {
  const trailing = original.endsWith('\n') ? '\n' : '';
  const m = original.slice(0, 4000).match(/\n([ ]+)"/); // file compact hay indent 1 giống dữ liệu repo
  return (m ? JSON.stringify(value, null, m[1].length) : JSON.stringify(value)) + trailing;
}
function idSetOf(...values) {
  const set = new Set();
  const add = (v) => { if (typeof v === 'string' && v) set.add(v); };
  const fromListOrMap = (v) => {
    if (Array.isArray(v)) v.forEach(add);
    else if (v && typeof v === 'object') Object.keys(v).forEach(add);
  };
  for (const v of values) {
    if (!v || typeof v !== 'object') continue;
    fromListOrMap(v.operators);
    fromListOrMap(v.entries);
    fromListOrMap(v.bonds);
    fromListOrMap(v.chess);
    fromListOrMap(v.tokens);
    fromListOrMap(v.garrisons);
    fromListOrMap(v.shippedReplacements);
    for (const rec of Object.values(v.chess || {})) {
      if (rec && typeof rec === 'object') { add(rec.charId); add(rec.backup?.charId); }
    }
    for (const b of Object.keys(v.bonds || {})) add(`bondforge_${b}`); // effect của liên minh mới
  }
  return set;
}
const readLocalJson = (rel) => {
  try { return JSON.parse(readFileSync(join(ROOT, rel), 'utf8')); } catch { return null; }
};
const readBaseJson = (base, rel) => {
  if (!base) return null;
  const r = git(['show', `${base}:${rel}`]);
  if (!r.ok) return null;
  try { return JSON.parse(r.out); } catch { return null; }
};

// ---------------- che mờ địa chỉ API/host CỦA DỰ ÁN trong văn bản ----------------
// Chỉ ba dạng sau bị đụng tới; URL/host của bên thứ ba (github.com, CDN, wiki, localhost...)
// được giữ nguyên:
//   1. Giá trị gán cho các biến môi trường chứa host server của dự án (apiHostEnvVars,
//      mặc định SP_REGIONS/SP_REGION_SOCKETS): mọi hostname/IP trong giá trị đó bị che,
//      <id>= và dấu phân cách được giữ.
//   2. URL http/https/wss/ws gắn endpoint nội bộ /_peer/ của dự án: che host (bất kể domain).
//   3. Host thuộc các domain dự án đã khai (apiHosts, gồm cả subdomain) ở mọi dạng:
//      URL, host:port trần, chữ trần, hay dạng escape `\.` trong regex literal.
// Trả { text, counts: { env, peer, host, total } }; địa chỉ thật không bao giờ xuất hiện
// trong kết quả trả về ngoài placeholder.
const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const HOST_TOKEN_SRC = String.raw`(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}(?::\d+)?|\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?`;
function normalizeApiHost(raw) {
  let text = String(raw || '').trim().toLowerCase();
  if (!text) return null;
  if (text.includes('://')) {
    try { text = new URL(text).hostname; } catch { return null; }
  } else {
    text = text.split(/[\s/'"`,;}\]]/)[0].replace(/:\d+$/, '').replace(/^\.+|\.+$/g, '');
  }
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(text) ? text : null;
}
function hostsFromRegionEnv(env = {}) {
  const out = new Set();
  for (const name of ['SP_REGIONS', 'SP_REGION_SOCKETS']) {
    const value = String(env[name] || '');
    for (const m of value.matchAll(new RegExp(HOST_TOKEN_SRC, 'gi'))) {
      const host = normalizeApiHost(m[0]);
      if (host) out.add(host);
    }
  }
  return [...out];
}
function projectHostRe(host) {
  const sep = String.raw`(?:\\?\.)`; // dấu chấm trần hoặc dạng escape \. trong regex literal
  const labels = host.split('.').map(escapeRe).join(sep);
  return new RegExp(String.raw`(?<![A-Za-z0-9.-])((?:[A-Za-z0-9-]+${sep})*${labels})(?::\d+)?(?![A-Za-z0-9-])`, 'gi');
}
function redactApiHosts(text, { hosts = [], envVars = [], placeholder = 'redacted-api-host' } = {}) {
  const counts = { env: 0, peer: 0, host: 0, total: 0 };
  let out = String(text);
  // 1) Giá trị gán cho biến môi trường chứa host server của dự án (SP_REGIONS=sg=host,... không cần biết domain).
  const hostTokenRe = new RegExp(HOST_TOKEN_SRC, 'gi');
  for (const name of envVars) {
    const re = new RegExp(String.raw`(\b${escapeRe(name)}\b["']?\s*[:=]\s*)(["']?)([^\s"'` + '`' + String.raw`;}\]\r\n]+)`, 'g');
    out = out.replace(re, (m, pre, quote, value) => {
      const cleaned = value.replace(hostTokenRe, () => { counts.env++; return placeholder; });
      return cleaned === value ? m : pre + quote + cleaned;
    });
  }
  // 2) URL gắn endpoint nội bộ /_peer/ của dự án: che host dù dùng domain nào.
  out = out.replace(new RegExp(String.raw`\b((?:https?|wss?):\/\/)(?:${HOST_TOKEN_SRC})(?=\/_peer\/)`, 'gi'),
    (m, scheme) => { counts.peer++; return scheme + placeholder; });
  // 3) Host thuộc domain của dự án ở mọi dạng (kể cả subdomain, host:port, dạng escape \.).
  for (const host of new Set(hosts.map(normalizeApiHost).filter(Boolean))) {
    out = out.replace(projectHostRe(host), () => { counts.host++; return placeholder; });
  }
  counts.total = counts.env + counts.peer + counts.host;
  return { text: out, counts };
}
const BINARY_EXTS = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'ico', 'bmp', 'pdf', 'zip', 'gz', 'tar', '7z', 'rar',
  'apk', 'woff', 'woff2', 'ttf', 'otf', 'eot', 'mp3', 'ogg', 'wav', 'flac', 'mp4', 'webm',
  'exe', 'dll', 'so', 'dylib', 'bin', 'dat', 'wasm',
]);
const isBinaryPath = (rel) => BINARY_EXTS.has(rel.slice(rel.lastIndexOf('.') + 1).toLowerCase());

// ---------------- cây của một commit thành Map<path, sha> ----------------
function treeMap(treeSha) {
  const map = new Map();
  if (!treeSha) return map;
  const r = git(['ls-tree', '-r', '-z', treeSha]);
  if (!r.ok) return map;
  for (const entry of r.out.split('\0')) {
    const m = entry.match(/^\d+ \w+ ([0-9a-f]+)\t(.+)$/);
    if (m) map.set(m[2], m[1]);
  }
  return map;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) { process.stdout.write(`${USAGE}\n`); return 0; }
  logEnabled = !opts.noLog;
  const remote = opts.remote || process.env.PUSH_GITHUB_REMOTE || CONFIG.remoteName;
  const interactive = !!process.stdin.isTTY;
  const rl = interactive ? createInterface({ input: process.stdin, output: process.stdout }) : null;
  const ask = async (q, fallback = '') => {
    if (!rl) return fallback;
    return (await rl.question(q)).trim() || fallback;
  };
  const confirm = async (q) => {
    if (!rl) return true;
    const a = (await rl.question(q)).trim().toLowerCase();
    return !['n', 'no', 'hủy', 'huy'].includes(a); // Enter = đồng ý
  };
  const tempIndexes = [];
  const cleanup = () => {
    for (const p of tempIndexes) { try { rmSync(p, { force: true }); rmSync(`${p}.lock`, { force: true }); } catch { /* bỏ qua */ } }
    rl?.close();
  };

  try {
    say('=== Đẩy dữ liệu/cấu hình lên GitHub (push-github) ===');

    // 1) Repo Git: có chưa, đúng thư mục gốc này không?
    let top = gitOut(['rev-parse', '--show-toplevel']);
    const sameRoot = top && resolve(top).toLowerCase() === ROOT.toLowerCase();
    if (!sameRoot) {
      const wantInit = opts.init || (interactive && await confirm(
        `[!] ${ROOT} chưa là git repo (hoặc nằm trong repo khác). git init tại đây? [Enter = có, n = không] `));
      if (!wantInit) {
        say(`LỖI: chưa có git repo trong ${ROOT}. Khởi tạo một lần bằng:\n  cd "${ROOT}"\n  git init -b ${opts.branch || CONFIG.defaultBranch}`);
        return 2;
      }
      mustGit(['init', '-b', opts.branch || process.env.PUSH_GITHUB_BRANCH || CONFIG.defaultBranch], 'git init');
      say('[ok] Đã git init.');
      top = gitOut(['rev-parse', '--show-toplevel']);
    }

    // 2) URL HTTPS: --url > PUSH_GITHUB_URL > xác nhận remote hiện tại > hỏi nhập. Không lưu token.
    // Đọc URL cấu hình thô (remote get-url sẽ áp insteadOf và làm méo URL để hiển thị/xác nhận).
    const existingUrl = gitOut(['config', '--get', `remote.${remote}.url`]);
    let url = parseHttpsUrl(opts.url || process.env.PUSH_GITHUB_URL);
    if ((opts.url || process.env.PUSH_GITHUB_URL) && !url) {
      say('LỖI: URL không hợp lệ hoặc chứa thông tin đăng nhập (user:token@).');
      say('Dùng URL HTTPS thuần, ví dụ https://github.com/<owner>/<repo>.git — đăng nhập để Git tự quản lý credential, script không lưu token.');
      return 2;
    }
    if (!url && existingUrl && parseHttpsUrl(existingUrl)) {
      const kept = existingUrl.replace(/\/+$/, '');
      const typed = await ask(`Dùng remote "${remote}" hiện tại ${maskUrl(kept)}? Enter = dùng, hoặc nhập/dán (Ctrl+V, chuột phải) URL HTTPS khác để ghi đè: `);
      url = typed ? parseHttpsUrl(typed) : kept;
      if (!url) { say('LỖI: URL mới không hợp lệ (cần https:// và không chứa user:password@).'); return 2; }
    }
    if (!url) {
      const typed = await ask(`Nhập/dán (Ctrl+V hoặc chuột phải) URL HTTPS của repo GitHub, kiểm tra lại rồi Enter (ví dụ https://github.com/<owner>/<repo>.git): `);
      url = parseHttpsUrl(typed || opts.url || process.env.PUSH_GITHUB_URL);
      if (!url) { say('LỖI: chưa có URL HTTPS hợp lệ. Chạy lại với --url https://github.com/<owner>/<repo>.git'); return 2; }
    }
    if (existingUrl && existingUrl.replace(/\/+$/, '') !== url) {
      if (interactive && !await confirm(`Ghi đè URL của remote "${remote}" bằng ${maskUrl(url)}? [Enter = có] `)) {
        say('Đã hủy, không thay đổi gì.'); return 1;
      }
      if (gitOut(['config', '--get', `remote.${remote}.url`]) === null) mustGit(['remote', 'add', remote, url], 'git remote add');
      else mustGit(['remote', 'set-url', remote, url], 'git remote set-url');
      say(`[ok] Remote "${remote}" -> ${maskUrl(url)} (lưu trong cấu hình git của máy, không có trong mã nguồn).`);
    } else if (!existingUrl) {
      mustGit(['remote', 'add', remote, url], 'git remote add');
      say(`[ok] Đã thêm remote "${remote}" -> ${maskUrl(url)}.`);
    }

    // 3) Branch đích + kiểm tra nhanh với remote (đây cũng là lần kiểm tra xác thực HTTPS).
    const localBranch = gitOut(['symbolic-ref', '--short', '-q', 'HEAD']);
    const symref = gitOut(['ls-remote', '--symref', remote, 'HEAD'], { timeout: 120000 });
    if (symref === null) {
      say('LỖI: không kết nối được tới remote để kiểm tra xác thực HTTPS / mạng.');
      say('Kiểm tra: đã đăng nhập GitHub chưa (Git Credential Manager hoặc `gh auth login`)? Mạng có chặn github.com không?');
      say('Script không lưu token/mật khẩu — hãy đăng nhập bằng trình quản lý credential của máy rồi chạy lại.');
      return 1;
    }
    const remoteDefault = symref.match(/ref:\s+refs\/heads\/(\S+)\s+HEAD/)?.[1];
    const branch = opts.branch || process.env.PUSH_GITHUB_BRANCH || localBranch || remoteDefault || CONFIG.defaultBranch;
    if (!git(['check-ref-format', '--branch', branch]).ok) { say(`LỖI: tên branch không hợp lệ: ${branch}`); return 2; }
    const headRef = gitOut(['ls-remote', remote, `refs/heads/${branch}`]);
    if (headRef === null) { say(`LỖI: ls-remote tới ${maskUrl(url)} thất bại (xác thực/mạng).`); return 1; }
    const remoteTip = headRef.split(/\s+/)[0] && /^[0-9a-f]{40,64}$/.test(headRef.split(/\s+/)[0]) ? headRef.split(/\s+/)[0] : null;
    say(`[ok] Remote ${maskUrl(url)}  Branch: ${branch}  ${remoteTip ? `tip: ${remoteTip.slice(0, 10)}` : '(remote chưa có branch này — sẽ tạo mới)'}`);

    if (!opts.dryRun) {
      const ident = gitOut(['config', 'user.name']);
      const email = gitOut(['config', 'user.email']);
      if (!ident || !email) {
        say('LỖI: git chưa có user.name/user.email để ký commit. Đặt một lần:');
        say('  git config user.name "<tên của bạn>"\n  git config user.email "<email>"');
        return 2;
      }
    }

    const base = remoteTip; // null = branch chưa có trên remote
    const baseTree = base || EMPTY_TREE;
    if (base) mustGit(['fetch', '--no-tags', remote, `+refs/heads/${branch}:refs/remotes/${remote}/${branch}`], 'git fetch');
    const mergeBase = (base && gitOut(['rev-parse', '--verify', '-q', 'HEAD']))
      ? gitOut(['merge-base', 'HEAD', base]) : null;
    const baseMap = treeMap(base);
    const mbMap = treeMap(mergeBase);

    // 4) ID bị loại trừ: khai tay + tự suy (local custom-*.json có, remote chưa có = nhân vật/liên minh mới).
    const localOps = readLocalJson('data/custom-operators.json');
    const localBonds = readLocalJson('data/custom-bonds.json');
    const localI18n = readLocalJson('data/custom-i18n.json');
    const remoteIds = idSetOf(
      readBaseJson(base, 'data/custom-operators.json'),
      readBaseJson(base, 'data/custom-bonds.json'),
      readBaseJson(base, 'data/custom-i18n.json'),
    );
    const autoNewIds = [...idSetOf(localOps, localBonds, localI18n)].filter((id) => !remoteIds.has(id));
    const excludedIds = new Set([
      ...autoNewIds, ...CONFIG.excludeIds, ...opts.excludeIds,
    ]);
    const excludePatterns = [...CONFIG.excludePaths, ...CONFIG.excludePatterns, ...opts.exclude];
    const preservePatterns = [...CONFIG.preserveTheirsPaths, ...opts.preserve];
    // Địa chỉ API/host của dự án cần che trong bản đẩy: khai trong CONFIG + --api-host/cờ
    // môi trường + suy từ SP_REGIONS/SP_REGION_SOCKETS của môi trường chạy script (chỉ nằm
    // ở máy này, không bao giờ in ra). placeholder tự nó không bao giờ lọt danh sách này.
    const apiHosts = new Set([
      ...CONFIG.apiHosts, ...opts.apiHosts,
      ...(process.env.PUSH_GITHUB_API_HOSTS || '').split(','),
      ...hostsFromRegionEnv(process.env),
    ].map(normalizeApiHost).filter((h) => h && h !== CONFIG.apiPlaceholder.toLowerCase()));
    const apiRedactEnabled = CONFIG.apiRedact !== false && !opts.noApiRedact;

    // 5) File ngôn ngữ của cộng tác viên: bản local khác bản remote thì luôn giữ bản remote.
    // (Điều kiện này không dựa vào ancestor nên kết quả giống hệt ở mọi lần chạy lại.)
    const localDiffersFromBase = (rel) => {
      const abs = join(ROOT, rel);
      if (!existsSync(abs)) return baseMap.has(rel);
      const hashed = gitOut(['hash-object', '--path', rel, '--', rel]);
      return hashed === null || hashed !== baseMap.get(rel);
    };
    const preserved = [];
    for (const rel of baseMap.keys()) {
      if (!matchAny(rel, preservePatterns)) continue;
      if (localDiffersFromBase(rel)) preserved.push(rel);
    }

    // 6) Dựng index tạm trên cây remote rồi overlay file thuộc diện (trừ loại trừ + giữ-bản-remote).
    const gitDirRaw = gitOut(['rev-parse', '--git-dir']) || join(ROOT, '.git');
    const tmpIndex = resolve(ROOT, gitDirRaw.startsWith('.') ? join(ROOT, gitDirRaw) : gitDirRaw, `push-github-index-${process.pid}`);
    tempIndexes.push(tmpIndex);
    if (base) mustGit(['read-tree', base], 'git read-tree', { index: tmpIndex });
    else mustGit(['read-tree', '--empty'], 'git read-tree --empty', { index: tmpIndex });

    const existsOrInBase = (p) => existsSync(join(ROOT, p)) || baseMap.has(p);
    const includeSpecs = CONFIG.includePaths.filter(existsOrInBase);
    const excludeSpecs = [
      ...excludePatterns.filter(existsOrInBase),
      ...preserved.map((p) => p),
    ];
    mustGit(
      ['add', '-A', '--', ...includeSpecs, ...excludeSpecs.map((p) => `:(exclude)${p}`)],
      'git add (index tạm)', { index: tmpIndex });

    // Danh sách file đã loại trừ nhưng thực sự có thay đổi (để báo cáo rõ ràng).
    const excludedChanged = [];
    {
      const idx2 = `${tmpIndex}-excl`;
      tempIndexes.push(idx2);
      if (base) mustGit(['read-tree', base], 'git read-tree (loại trừ)', { index: idx2 });
      else mustGit(['read-tree', '--empty'], 'git read-tree --empty (loại trừ)', { index: idx2 });
      const pats = excludePatterns.filter(existsOrInBase);
      if (pats.length) {
        mustGit(['add', '-A', '--', ...pats], 'git add (loại trừ)', { index: idx2 });
        const diff = mustGit(['diff', '--cached', '--name-only', '-z', baseTree], 'git diff (loại trừ)', { index: idx2 });
        excludedChanged.push(...diff.split('\0').filter(Boolean));
      }
    }

    // 7) Scrub ID mới khỏi JSON hỗn hợp PHONG BÌ đã stage (bản đĩa giữ nguyên).
    const nameStatus = (index) => {
      const out = mustGit(['diff', '--cached', '--name-status', '--no-renames', '-z', baseTree], 'git diff', { index });
      const tokens = out.split('\0').filter((t) => t !== '');
      const rows = [];
      for (let i = 0; i + 1 < tokens.length; i += 2) rows.push({ status: tokens[i], path: tokens[i + 1] });
      return rows;
    };
    const revertStaged = (rel) => {
      if (baseMap.has(rel)) {
        const r = git(['restore', `--source=${base}`, '--staged', '--', rel], { index: tmpIndex });
        if (!r.ok) git(['update-index', '--force-remove', '--', rel], { index: tmpIndex });
      } else {
        git(['rm', '--cached', '--ignore-unmatch', '-f', '--', rel], { index: tmpIndex });
      }
    };
    const scrubbed = [];
    const skippedUnsafe = [];
    if (excludedIds.size) {
      for (const { status, path: rel } of nameStatus(tmpIndex)) {
        if (status === 'D' || !rel.endsWith('.json') || !matchAny(rel, CONFIG.scrubPaths)) continue;
        const abs = join(ROOT, rel);
        if (!existsSync(abs)) continue;
        let parsed;
        try { parsed = JSON.parse(readFileSync(abs, 'utf8')); }
        catch { say(`[bỏ qua] ${rel}: JSON không đọc được, không đẩy file này lần này.`); revertStaged(rel); skippedUnsafe.push(rel); continue; }
        const counter = { n: 0 };
        const cleaned = scrubValue(parsed, excludedIds, counter);
        if (!counter.n) continue;
        const text = serializeLike(readFileSync(abs, 'utf8'), cleaned);
        const leaked = [...excludedIds].filter((id) => text.includes(id));
        if (leaked.length) {
          say(`[bỏ qua] ${rel}: vẫn chứa ID đã loại trừ (${leaked.slice(0, 5).join(', ')}${leaked.length > 5 ? ', …' : ''}) sau khi scrub — loại khỏi lần đẩy này để không rò dữ liệu mới.`);
          revertStaged(rel); skippedUnsafe.push(rel); continue;
        }
        const blob = gitOut(['hash-object', '-w', '--stdin'], { input: text });
        const mode = (gitOut(['ls-files', '-s', '--', rel], { index: tmpIndex }) || '100644').split(/\s+/)[0];
        if (!blob) { revertStaged(rel); skippedUnsafe.push(rel); continue; }
        mustGit(['update-index', '--cacheinfo', `${mode},${blob},${rel}`], 'git update-index (scrub)', { index: tmpIndex });
        scrubbed.push(`${rel} (bỏ ${counter.n} mục của nhân vật/liên minh mới)`);
      }
    }

    // 7b) Che mờ địa chỉ API/host của dự án trong mọi blob đã staged (bản đĩa giữ nguyên).
    // Đọc nội dung từ index tạm (đã gồm cả phần scrub ID ở trên) nên không bao giờ sót
    // những gì phần trước vừa chạm vào; che không sạch thì loại file khỏi đợt đẩy.
    const apiRedacted = [];
    const apiSkippedUnsafe = [];
    if (apiRedactEnabled) {
      const redactOpts = { hosts: [...apiHosts], envVars: CONFIG.apiHostEnvVars, placeholder: CONFIG.apiPlaceholder };
      for (const { status, path: rel } of nameStatus(tmpIndex)) {
        if (status === 'D' || isBinaryPath(rel)) continue;
        const ls = gitOut(['ls-files', '-s', '--', rel], { index: tmpIndex });
        const m = ls && ls.match(/^(\d+) ([0-9a-f]+)\s/); // ls-files -s: "<mode> <sha> <stage>\t<path>"
        if (!m) continue;
        const cat = git(['cat-file', 'blob', m[2]]);
        if (!cat.ok || cat.out.includes('\0')) continue; // submodule / nhị phân: bỏ qua
        const res = redactApiHosts(cat.out, redactOpts);
        if (!res.counts.total) continue;
        const verify = redactApiHosts(res.text, redactOpts);
        if (verify.counts.total) {
          say(`[bỏ qua] ${rel}: vẫn còn địa chỉ API/host của dự án sau khi che mờ — loại khỏi lần đẩy này để không rò địa chỉ.`);
          revertStaged(rel); apiSkippedUnsafe.push(rel); continue;
        }
        const blob = gitOut(['hash-object', '-w', '--stdin'], { input: res.text });
        if (!blob) { revertStaged(rel); apiSkippedUnsafe.push(rel); continue; }
        mustGit(['update-index', '--cacheinfo', `${m[1]},${blob},${rel}`], 'git update-index (che mờ API)', { index: tmpIndex });
        apiRedacted.push(`${rel} (che mờ ${res.counts.total} địa chỉ API/host của dự án)`);
      }
    }

    // 8) Kế hoạch + báo cáo.
    const staged = nameStatus(tmpIndex);
    const overwriteWarn = staged
      .map((r) => r.path)
      .filter((p) => baseMap.has(p) && (!mergeBase || mbMap.get(p) !== baseMap.get(p)));
    say('');
    say(`--- Kế hoạch${opts.dryRun ? ' (DRY-RUN, không đẩy)' : ''} ---`);
    say(`Remote: ${maskUrl(url)} (${remote})   Branch: ${branch}   Base: ${base ? base.slice(0, 10) : '(chưa có)'}`);
    if (excludedIds.size) say(`ID nhân vật/liên minh mới bị loại khỏi data/*.json (${excludedIds.size}): ${[...excludedIds].slice(0, 30).join(', ')}${excludedIds.size > 30 ? ', …' : ''}`);
    const printList = (title, items) => {
      say(`${title} (${items.length}):`);
      for (const it of items.slice(0, 100)) say(`  ${it}`);
      if (items.length > 100) say(`  … và ${items.length - 100} file nữa (xem log).`);
    };
    if (staged.length) printList('Sẽ đẩy', staged.map((r) => `${r.status === 'A' ? '+' : r.status === 'D' ? '−' : '~'} ${r.path}`));
    if (excludedChanged.length) printList('Đã loại trừ hoàn toàn — KHÔNG đẩy (dữ liệu nhân vật/liên minh mới)', excludedChanged);
    if (preserved.length) printList('Giữ bản của cộng tác viên trên remote — thay đổi local của các file này không được đẩy lần này', preserved);
    if (scrubbed.length) printList('Đã bóc ID mới khỏi file hỗn hợp trong bản đẩy (file trên đĩa không đổi)', scrubbed);
    if (skippedUnsafe.length) printList('Bỏ qua vì không scrub sạch/không đọc được', skippedUnsafe);
    if (!apiRedactEnabled) say('⚠ BẢO MẬT: lớp che mờ địa chỉ API/host của dự án đang TẮT (--no-api-redact) — địa chỉ có thể lọt lên remote.');
    if (apiRedacted.length) printList('Đã che mờ địa chỉ API/host của dự án trong bản sẽ đẩy (file trên đĩa không đổi)', apiRedacted);
    if (apiSkippedUnsafe.length) printList('Bỏ qua vì che mờ địa chỉ API/host không sạch', apiSkippedUnsafe);
    if (overwriteWarn.length) {
      printList('⚠ Ghi đè bằng bản của bạn (ours): remote cũng đã đổi các file này từ ancestor chung', overwriteWarn);
    }
    if (!staged.length) {
      say('[ok] Không có thay đổi thuộc diện đẩy nào so với remote — không cần push. Chạy lại sau khi sửa tiếp là được.');
      return 0;
    }
    if (opts.dryRun) {
      say('[dry-run] Xong phần lập kế hoạch. Bỏ --dry-run để commit + push thật (force-with-lease).');
      return 0;
    }
    if (!opts.yes && process.env.PUSH_GITHUB_YES !== '1'
      && !await confirm(`Đẩy ${staged.length} file lên ${branch} (ghi đè kiểu ours, bảo vệ bằng force-with-lease)? [Enter = đồng ý, n = hủy] `)) {
      say('Đã hủy theo yêu cầu — remote không thay đổi gì.');
      return 0;
    }

    // 9) Commit bằng plumbing trên tip remote rồi push có neo lease.
    const tree = mustGit(['write-tree'], 'git write-tree', { index: tmpIndex }).trim();
    let message = opts.message || process.env.PUSH_GITHUB_MESSAGE || CONFIG.defaultMessage;
    if (apiRedactEnabled) {
      const r = redactApiHosts(message, { hosts: [...apiHosts], envVars: CONFIG.apiHostEnvVars, placeholder: CONFIG.apiPlaceholder });
      if (r.counts.total) {
        say(`[lọc API] Nội dung commit chứa ${r.counts.total} địa chỉ API/host của dự án — đã che mờ trước khi commit.`);
        message = r.text;
      }
    }
    const commitArgs = ['commit-tree', tree, ...(base ? ['-p', base] : []), '-m', message];
    const commit = mustGit(commitArgs, 'git commit-tree').trim();
    const pushArgs = base
      ? ['push', `--force-with-lease=refs/heads/${branch}:${base}`, remote, `${commit}:refs/heads/${branch}`]
      : ['push', remote, `${commit}:refs/heads/${branch}`];
    const push = git(pushArgs, { timeout: 300000 });
    if (!push.ok) {
      const out = redact(`${push.out}\n${push.err}`);
      say(`LỖI: push thất bại:\n${out.trim()}`);
      if (/stale info|force-with-lease|rejected/i.test(out)) {
        say('Remote đã thay đổi sau lúc script fetch — không ghi đè. Chạy lại script để lấy tip mới nhất rồi đẩy tiếp.');
      } else if (/auth|403|401|permission|credential/i.test(out)) {
        say('Lỗi xác thực HTTPS: đăng nhập lại bằng Git Credential Manager / `gh auth login` rồi chạy lại. Script không giữ token.');
      }
      return 1;
    }
    if (localBranch === branch) {
      const upd = git(['update-ref', `refs/heads/${branch}`, commit]);
      if (upd.ok) say(`[ok] Đã cập nhật ref local ${branch} -> ${commit.slice(0, 10)} (index/worktree thật không bị đụng tới).`);
    }
    say(`[ok] Đã đẩy ${staged.length} file lên ${maskUrl(url)} branch ${branch}, commit ${commit.slice(0, 10)}.`);
    try {
      const u = new URL(url);
      if (u.hostname === 'github.com') say(`Xem tại: https://github.com${u.pathname.replace(/\.git$/, '')}/tree/${branch}`);
    } catch { /* bỏ qua */ }
    return 0;
  } catch (e) {
    say(`LỖI: ${redact(e?.message || e)}`);
    return 1;
  } finally {
    cleanup();
    flushLog();
  }
}

export { redactApiHosts, normalizeApiHost, hostsFromRegionEnv, CONFIG as PUSH_GITHUB_CONFIG };

const invoked = (() => { try { return pathToFileURL(realpathSync(process.argv[1] || '')).href; } catch { return null; } })();
if (invoked === import.meta.url) {
  process.exitCode = await main().catch((e) => {
    process.stdout.write(`LỖI: ${redact(e?.message || e)}\n`);
    return 1;
  });
}
