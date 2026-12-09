#!/usr/bin/env node
// Offline Android APK pipeline: ensure native base -> stage assets -> pack -> align -> sign -> verify -> optional install.
// Replaces the old build-apk.mjs. Differences: the native base is recreated in-process when missing
// or stale (--rebuild-base forces it), the FULL variant is the default so no voice tree (EN/KR/native
// topolect, EN-only wiki lines) is ever dropped by default — lite (JP + CN) is opt-in via --lite —
// and no timestamped/latest copies are duplicated under exports/ — the single signed artifact
// lives in .cache/android/out/ and is overwritten there on every rebuild. Tool paths resolve from the
// repo or SP_* env vars; unchanged inputs reuse the last signed APK via fingerprint (see fingerprint()).
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { runRebuildBase, resolveToolchain, javaHome, DEFAULT_PACKAGE, expectedBaseStamp, readBaseStamp, baseStampPathFor } from './rebuild-base.mjs';

const require = createRequire(import.meta.url);
const { resolvePaths } = require('./paths.cjs');
const { listDevices } = require('./adb-devices.cjs');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const WIN = process.platform === 'win32';
const ARGS = process.argv.slice(2);
const INSTALL = ARGS.includes('--install');
let LITE = ARGS.includes('--lite');
// Interactive terminal runs without an explicit variant must ask first; the bat
// launcher always passes --full/--lite and the Forge spawns without a TTY, so
// neither is ever prompted (or blocked).
if (!LITE && !ARGS.includes('--full') && process.stdin.isTTY && process.stdout.isTTY) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const ask = (q) => new Promise((resolve) => rl.question(q, resolve));
  for (;;) {
    const a = (await ask('[apk] Build FULL (co trang phuc, day du voice) [F] hay LITE (khong trang phuc, JP+CN voice) [L]? Nhan Enter = FULL: ')).trim().toLowerCase();
    if (a === '' || a === 'f' || a === 'full' || a === '1') { LITE = false; break; }
    if (a === 'l' || a === 'lite' || a === '2') { LITE = true; break; }
    console.log('[apk] Chon F hoac L.');
  }
  rl.close();
}
const RESTAGE = ARGS.includes('--restage');
const REBUILD_BASE = ARGS.includes('--rebuild-base');
const serialArg = ARGS.includes('--serial') ? ARGS[ARGS.indexOf('--serial') + 1] : '';

// paths.cjs resolvePaths() throws when the base is missing, so resolve the base/boot
// locations first (same math as paths.cjs) and recreate the base before calling it.
const PRE_ROOT = path.resolve(process.env.SP_APK_ROOT || path.resolve(HERE, '..', '..'));
const PRE_CACHE = path.join(PRE_ROOT, '.cache', 'android');
const PRE_BASE = path.resolve(process.env.SP_APK_BASE || path.join(PRE_CACHE, 'apk-base-v13'));
const PRE_BOOT = path.resolve(process.env.SP_APK_BOOT_JS || path.join(PRE_BASE, 'assets', 'local', 'boot.js'));
const stampApplies = !process.env.SP_APK_BASE || fs.existsSync(baseStampPathFor(PRE_BASE));
const expectedStamp = expectedBaseStamp({ packageName: process.env.SP_APK_APPLICATION_ID || DEFAULT_PACKAGE });
const currentStamp = readBaseStamp(PRE_BASE);
const baseStale = stampApplies && (!currentStamp || currentStamp.hash !== expectedStamp.hash
  || currentStamp.packageName !== expectedStamp.packageName || currentStamp.versionCode !== expectedStamp.versionCode);
if (REBUILD_BASE || baseStale || !fs.existsSync(PRE_BASE) || !fs.existsSync(PRE_BOOT)) {
  console.log(`[apk] ensure native base v13 — ${REBUILD_BASE ? 'forced rebuild' : baseStale ? 'template changed' : `${PRE_BASE} missing`}`);
  const at = Date.now();
  try {
    runRebuildBase({ force: fs.existsSync(PRE_BASE) || fs.existsSync(PRE_BOOT) });
    globalThis.__spBaseMs = Date.now() - at;
  } catch (e) {
    console.error(`[apk] ${e.message}`); process.exit(1);
  }
}
if (!fs.existsSync(PRE_BOOT)) {
  console.error(`[apk] in-page server boot still missing at ${PRE_BOOT}; set SP_APK_BOOT_JS or rerun with --rebuild-base`);
  process.exit(1);
}

const { root, cache, out: stage, base, boot } = resolvePaths();
const classes = path.join(cache, 'classes');
const outDir = path.join(cache, 'out');
const suffix = LITE ? '-lite' : '';
const unsigned = path.join(outDir, `stronghold-offline${suffix}-unsigned.apk`);
const aligned = path.join(outDir, `stronghold-offline${suffix}-aligned.apk`);
const finalApk = path.join(outDir, `stronghold-offline${suffix}-final.apk`);
const resultPath = path.join(cache, LITE ? 'last-build-lite.json' : 'last-build.json');
const timingsPath = path.join(cache, 'build-timings.json');
const startedAt = Date.now();
const PHASES = ['base', 'stage', 'pack', 'compile', 'align', 'verify', 'sign', 'verify-sign', 'verify-align', 'install'];

const tc = resolveToolchain(35);
const sdk = tc.sdk;
const buildTools = tc.buildTools;
const aapt2 = tc.aapt2 ? path.join(buildTools, WIN ? 'aapt2.exe' : 'aapt2') : null;
const zipalign = process.env.SP_ZIPALIGN || (buildTools ? path.join(buildTools, WIN ? 'zipalign.exe' : 'zipalign') : null);
const apksignerJar = process.env.SP_APKSIGNER_JAR || (buildTools ? path.join(buildTools, 'lib', 'apksigner.jar') : null);
const adb = process.env.SP_ADB || (sdk ? path.join(sdk, 'platform-tools', WIN ? 'adb.exe' : 'adb') : null);
const home = javaHome();
const java = home ? path.join(home, 'bin', WIN ? 'java.exe' : 'java') : (WIN ? 'java.exe' : 'java');
const javac = home ? path.join(home, 'bin', WIN ? 'javac.exe' : 'javac') : (WIN ? 'javac.exe' : 'javac');
const keystore = process.env.SP_APK_KEYSTORE || path.join(cache, 'debug.keystore');
const keyAlias = process.env.SP_APK_KEY_ALIAS || 'androiddebugkey';
const keyPass = process.env.SP_APK_KEY_PASS || 'android';
const serial = process.env.SP_ADB_SERIAL || serialArg || '';
const expectedPackage = process.env.SP_APK_APPLICATION_ID || DEFAULT_PACKAGE;

const childEnv = {
  ...process.env,
  ...(home ? { JAVA_HOME: home } : {}),
  SP_APK_ROOT: root,
  SP_APK_STAGE: stage,
  SP_APK_LITE: LITE ? '1' : '0',
  SP_APK_BASE: base,
  SP_APK_BOOT_JS: boot,
  SP_APK_STAMP: '1980-01-01T00:00:00.000Z',
  SOURCE_DATE_EPOCH: '315532800',
};

function readJson(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; }
}

const timings = readJson(timingsPath, {})?.timings || {};
if (globalThis.__spBaseMs != null) { phase('base', 'ensure native base v13'); phaseDone('base', globalThis.__spBaseMs); }
function saveTimings() {
  fs.mkdirSync(cache, { recursive: true });
  fs.writeFileSync(timingsPath, JSON.stringify({ timings }, null, 2) + '\n');
}

function emit(type, data = {}) {
  console.log(`[apk] event ${JSON.stringify({ type, elapsedMs: Date.now() - startedAt, ...data })}`);
}

function estimate(id, fraction = 0) {
  if (!Number.isFinite(timings[id])) return { percent: null, etaMs: null };
  const known = PHASES.map((p) => Number.isFinite(timings[p]) ? timings[p] : 0);
  const total = known.reduce((a, b) => a + b, 0);
  if (!total) return { percent: null, etaMs: null };
  const idx = Math.max(0, PHASES.indexOf(id));
  const before = known.slice(0, idx).reduce((a, b) => a + b, 0);
  const after = known.slice(idx + 1).reduce((a, b) => a + b, 0);
  const percent = Math.min(100, Math.max(0, Math.round((before + fraction * (known[idx] || 0)) / total * 100)));
  return { percent, etaMs: Math.round(after) };
}

function phase(id, label, detail = '') {
  const { percent, etaMs } = estimate(id);
  emit('phase', { id, label, percent, etaMs, detail });
  console.log(`[apk] ${label}${detail ? ` — ${detail}` : ''}`);
}

function progress(id, done, total, detail = '') {
  const fraction = total > 0 ? Math.min(1, done / total) : 0;
  const { percent, etaMs } = estimate(id, fraction);
  emit('progress', { id, percent, etaMs, detail: detail || `${done}/${total}` });
}

function phaseDone(id, durationMs) {
  timings[id] = durationMs;
  saveTimings();
  emit('phase-done', { id, durationMs });
}

function need(label, p) {
  if (!p || !fs.existsSync(p)) throw new Error(`APK export: ${label} not found at ${p || '(unset)'}; set the matching SP_* environment variable`);
}

function run(label, cmd, args, id, opts = {}) {
  phase(id, label);
  const at = Date.now();
  const r = spawnSync(cmd, args, { cwd: root, env: childEnv, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true, ...opts });
  const output = `${r.stdout || ''}${r.stderr || ''}`;
  for (const line of output.split(/\r?\n/)) {
    if (!line) continue;
    const m = /^PACK_PROGRESS\s+(\d+)\s+(\d+)\s+(\d+)/.exec(line);
    if (m) progress('pack', Number(m[1]), Number(m[2]), `${m[3]}% of files packed`);
    else console.log(line);
  }
  if (r.error || r.status !== 0) throw new Error(`${label} failed: ${r.error?.message || `exit ${r.status}`}`);
  phaseDone(id, Date.now() - at);
  return r;
}

function walk(dir, skip) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  const visit = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (!skip || !skip(p)) visit(p); }
      else if (e.isFile() && (!skip || !skip(p))) out.push(p);
    }
  };
  visit(dir);
  return out.sort();
}

async function fingerprint() {
  const hash = createHash('sha256');
  const addStat = (p) => { const st = fs.statSync(p); hash.update(`${path.relative(root, p).replace(/\\/g, '/')}\0${st.size}\0${Math.round(st.mtimeMs)}\n`); };
  const addTree = (dir, skip) => { for (const p of walk(dir, skip)) addStat(p); };
  const notTools = (p) => path.basename(p) === 'tools' && path.dirname(p) === path.join(root, 'public');
  addTree(path.join(root, 'public'), notTools);
  addTree(path.join(root, 'data'));
  addTree(path.join(root, 'shared'));
  // Whole server/ tree: staging copies net.js/lobby.js plus their transitive closure
  // (stateTransport, match, plugins…), so any operational change there must invalidate.
  addTree(path.join(root, 'server'));
  addTree(base, (p) => { const top = path.relative(base, p).split(path.sep)[0]; return top === 'assets' || top === 'META-INF'; });
  addTree(path.join(HERE, 'base-template'));
  for (const p of [path.join(HERE, 'build-android.mjs'), path.join(HERE, 'rebuild-base.mjs'), path.join(HERE, 'build-android-local.cjs'), path.join(HERE, 'ApkPacker.java'), path.join(HERE, 'paths.cjs'), path.join(HERE, 'adb-devices.cjs'), path.join(root, 'tools', 'packs.mjs'), boot, baseStampPathFor(base), keystore, zipalign, apksignerJar, javac]) {
    if (p && fs.existsSync(p)) addStat(p);
  }
  hash.update(`${LITE ? 'lite' : 'full'}\0${childEnv.SP_APK_STAMP}\0${childEnv.SOURCE_DATE_EPOCH}\0${keyAlias}\n`);
  return hash.digest('hex');
}

async function sha256File(p) {
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(p)) hash.update(chunk);
  return hash.digest('hex');
}

function validateDevice() {
  if (!INSTALL) return null;
  need('adb', adb);
  const found = listDevices({ adb }).devices.find((d) => d.serial === serial && d.state === 'device');
  if (!serial) throw new Error('APK install needs a target device: pass --serial <adb-id> or set SP_ADB_SERIAL');
  if (!found) throw new Error(`ADB device ${serial} is not connected/authorized; check: adb devices -l`);
  return found;
}

function verifyBadging(apk) {
  need('aapt2', aapt2);
  const r = spawnSync(aapt2, ['dump', 'badging', apk], { encoding: 'utf8', windowsHide: true, env: childEnv });
  const out = `${r.stdout || ''}${r.stderr || ''}`;
  if (r.status !== 0) throw new Error(`badging check failed for ${apk}: ${out.trim().split(/\r?\n/).slice(-3).join(' ')}`);
  const checks = [
    [`package '${expectedPackage}'`, out.includes(`package: name='${expectedPackage}'`)],
    [`versionCode '13'`, out.includes(`versionCode='13'`)],
    [`versionName '0.1.3-local'`, out.includes(`versionName='0.1.3-local'`)],
  ];
  const bad = checks.filter(([, ok]) => !ok).map(([label]) => label);
  if (bad.length) throw new Error(`final APK badging mismatch (${bad.join(', ')}); first line: ${out.split(/\r?\n/)[0]}`);
}

async function main() {
  for (const [label, p] of [['Android SDK', sdk], ['build-tools', buildTools], ['aapt2', aapt2], ['zipalign', zipalign], ['apksigner.jar', apksignerJar], ['adb', INSTALL ? adb : null], ['debug keystore', keystore], ['JDK', home ? javac : null]]) {
    if (INSTALL || label !== 'adb') need(label, p);
  }
  const targetDevice = validateDevice();
  fs.mkdirSync(outDir, { recursive: true });
  if (RESTAGE) fs.rmSync(path.join(cache, 'stage-manifest.json'), { force: true });
  const fp = await fingerprint();
  const previous = readJson(resultPath, null);
  const reuseStat = fs.existsSync(finalApk) ? fs.statSync(finalApk) : null;
  const reusable = previous?.ok && previous.fingerprint === fp && !!reuseStat && reuseStat.size === previous.apkBytes && reuseStat.mtimeMs === previous.apkMtimeMs;
  let cachedSha = '';
  if (reusable) {
    phase('cache', 'Reusing unchanged signed APK', `${(previous.apkBytes / 1024 / 1024).toFixed(1)} MB`);
    emit('phase-done', { id: 'cache', durationMs: 0 });
    cachedSha = previous.sha256;
  } else {
    run(LITE ? 'stage web assets (lite: JP + CN voice)' : 'stage web assets', process.execPath, [path.join(HERE, 'build-android-local.cjs')], 'stage');
    fs.mkdirSync(classes, { recursive: true });
    const source = path.join(HERE, 'ApkPacker.java');
    const classFile = path.join(classes, 'ApkPacker.class');
    if (!fs.existsSync(classFile) || fs.statSync(source).mtimeMs > fs.statSync(classFile).mtimeMs) {
      run('compile ApkPacker.java', javac, ['-d', classes, source], 'compile');
    }
    for (const p of [unsigned, aligned, finalApk, `${aligned}.idsig`, `${finalApk}.idsig`]) fs.rmSync(p, { force: true });
    run('pack unsigned APK', java, ['-cp', classes, 'ApkPacker', '--base', base, '--assets', stage, '--crc', path.join(cache, 'stage-crc.tsv'), '--out', unsigned], 'pack');
    run('zipalign', zipalign, ['-f', '4', unsigned, aligned], 'align');
    run('verify alignment', zipalign, ['-c', '4', aligned], 'verify');
    run('sign with the installed debug key', java, ['-jar', apksignerJar, 'sign', '--ks', keystore, '--ks-key-alias', keyAlias, '--ks-pass', `pass:${keyPass}`, '--key-pass', `pass:${keyPass}`, '--out', finalApk, aligned], 'sign');
    run('verify signature', java, ['-jar', apksignerJar, 'verify', '--print-certs', finalApk], 'verify-sign');
    run('verify final alignment', zipalign, ['-c', '4', finalApk], 'verify-align');
    for (const p of [unsigned, aligned, `${aligned}.idsig`, `${finalApk}.idsig`]) fs.rmSync(p, { force: true });
  }
  verifyBadging(finalApk);

  if (INSTALL) {
    phase('install', 'adb install -r', targetDevice.label || targetDevice.serial);
    const at = Date.now();
    const r = spawnSync(adb, ['-s', targetDevice.serial, 'install', '-r', finalApk], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true });
    if (r.stdout) process.stdout.write(r.stdout);
    if (r.stderr) process.stderr.write(r.stderr);
    if (r.error || r.status !== 0 || !/Success/.test(r.stdout || '')) throw new Error(`install failed: ${r.error?.message || `exit ${r.status}`}`);
    phaseDone('install', Date.now() - at);
  }

  const result = {
    ok: true,
    apkPath: finalApk,
    apkBytes: fs.statSync(finalApk).size,
    apkMtimeMs: fs.statSync(finalApk).mtimeMs,
    sha256: cachedSha || await sha256File(finalApk),
    installed: !!INSTALL,
    targetDevice,
    installedTo: INSTALL ? targetDevice.serial : null,
    lite: LITE,
    reused: !!reusable,
    fingerprint: fp,
    timings: { ...timings },
    signedBy: keyAlias,
    packageName: expectedPackage,
    versionCode: 13,
    versionName: '0.1.3-local',
    finishedAt: new Date().toISOString(),
  };
  fs.writeFileSync(resultPath, JSON.stringify(result, null, 2) + '\n');
  emit('done', { percent: 100, etaMs: 0 });
  console.log(`[apk] exported ${result.apkPath} (${result.apkBytes} bytes, sha256 ${result.sha256})`);
}

try {
  await main();
} catch (error) {
  const result = { ok: false, error: error.message || String(error), finishedAt: new Date().toISOString() };
  fs.mkdirSync(cache, { recursive: true });
  fs.writeFileSync(resultPath, JSON.stringify(result, null, 2) + '\n');
  emit('failed', { error: result.error });
  console.error(`[apk] ${result.error}`);
  process.exitCode = 1;
}
