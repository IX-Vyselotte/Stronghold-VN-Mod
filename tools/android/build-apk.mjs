#!/usr/bin/env node
// Reusable offline-APK export pipeline: stage assets -> pack (native base + staged web assets) -> align -> sign ->
// verify -> optionally `adb install -r`. All tool paths resolve from the repo or from environment variables; no
// one-off temp paths are stored in the repository. Game art and APK outputs stay in the ignored .cache/android dir.
// `--lite` leaves out the EN / KR / native voice trees from the staged tree; the APK already forces JP, and a missing
// line falls back to CN [src: tools/package.mjs:163-173; public/js/audio.js:412-439].
//
// Progress is emitted as one `[apk] event {json}` line per phase so the Operator Forge can show the current stage,
// elapsed time and a measurement-based ETA. An unchanged input fingerprint reuses the last signed APK instead of
// repacking ~1.4 GB of art; the first run after data/art changes measures every phase into build-timings.json.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { resolvePaths } = require('./paths.cjs');
const { listDevices } = require('./adb-devices.cjs');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const WIN = process.platform === 'win32';
const ARGS = process.argv.slice(2);
const INSTALL = ARGS.includes('--install');
const LITE = ARGS.includes('--lite');
const RESTAGE = ARGS.includes('--restage');
const serialArg = ARGS.includes('--serial') ? ARGS[ARGS.indexOf('--serial') + 1] : '';

const { root, cache, out: stage, base, boot } = resolvePaths();
const classes = path.join(cache, 'classes');
const outDir = path.join(cache, 'out');
const exportDir = path.join(root, 'exports', 'operator-forge-apk');
// The lite build has its own intermediates and result so it can never reuse (or overwrite) a full signed APK.
const suffix = LITE ? '-lite' : '';
const unsigned = path.join(outDir, `stronghold-offline${suffix}-unsigned.apk`);
const aligned = path.join(outDir, `stronghold-offline${suffix}-aligned.apk`);
const finalApk = path.join(outDir, `stronghold-offline${suffix}-final.apk`);
const resultPath = path.join(cache, LITE ? 'last-build-lite.json' : 'last-build.json');
const timingsPath = path.join(cache, 'build-timings.json');
const startedAt = Date.now();
const PHASES = ['stage', 'pack', 'compile', 'align', 'verify', 'sign', 'verify-sign', 'verify-align', 'install'];

function firstExisting(...candidates) {
  for (const c of candidates) if (c && fs.existsSync(c)) return c;
  return null;
}

function javaHome() {
  const exe = WIN ? 'javac.exe' : 'javac';
  if (process.env.JAVA_HOME && fs.existsSync(path.join(process.env.JAVA_HOME, 'bin', exe))) return process.env.JAVA_HOME;
  // The porting host has JDK 17 here; JAVA_HOME wins anywhere else.
  const local = 'D:\\Java\\jdk-17.0.21.1+2';
  if (fs.existsSync(path.join(local, 'bin', exe))) return local;
  return null;
}

const sdk = firstExisting(process.env.SP_ANDROID_SDK, process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, WIN ? 'C:\\Android\\Sdk' : null);
const buildTools = process.env.SP_ANDROID_BUILD_TOOLS || (sdk ? path.join(sdk, 'build-tools', '35.0.0') : null);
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

const childEnv = {
  ...process.env,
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
function saveTimings() {
  fs.mkdirSync(cache, { recursive: true });
  fs.writeFileSync(timingsPath, JSON.stringify({ timings }, null, 2) + '\n');
}

function emit(type, data = {}) {
  console.log(`[apk] event ${JSON.stringify({ type, elapsedMs: Date.now() - startedAt, ...data })}`);
}

function estimate(id, fraction = 0) {
  // An unmeasured phase must show "calculating", not a misleading 100 % from the phases measured so far.
  if (!Number.isFinite(timings[id])) return { percent: null, etaMs: null };
  const known = PHASES.map((p) => Number.isFinite(timings[p]) ? timings[p] : 0);
  const total = known.reduce((a, b) => a + b, 0);
  if (!total) return { percent: null, etaMs: null };
  const index = Math.max(0, PHASES.indexOf(id));
  const before = known.slice(0, index).reduce((a, b) => a + b, 0);
  const current = known[index] || 0;
  const after = known.slice(index + 1).reduce((a, b) => a + b, 0);
  const percent = Math.min(100, Math.max(0, Math.round((before + current * fraction) * 100 / total)));
  const etaMs = Math.round(current * (1 - fraction) + after);
  return { percent, etaMs };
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
  const r = spawnSync(cmd, args, {
    cwd: root,
    env: childEnv,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    windowsHide: true,
    ...opts,
  });
  const output = `${r.stdout || ''}${r.stderr || ''}`;
  for (const line of output.split(/\r?\n/)) {
    if (!line) continue;
    const m = /^PACK_PROGRESS\s+(\d+)\s+(\d+)\s+(\d+)/.exec(line);
    if (m) progress('pack', Number(m[1]), Number(m[2]), `${m[3]}% of files packed`);
    else console.log(line);
  }
  if (r.error || r.status !== 0) {
    throw new Error(`${label} failed: ${r.error?.message || `exit ${r.status}`}`);
  }
  phaseDone(id, Date.now() - at);
  return r;
}

function walk(dir, skip) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  const visit = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) {
        if (!skip || !skip(p)) visit(p);
      } else if (e.isFile() && (!skip || !skip(p))) out.push(p);
    }
  };
  visit(dir);
  return out.sort();
}

/** Metadata fingerprint: no build output is trusted unless every source that can change it is unchanged. */
async function fingerprint() {
  const hash = createHash('sha256');
  const addStat = (p) => {
    const st = fs.statSync(p);
    hash.update(`${path.relative(root, p).replace(/\\/g, '/')}\0${st.size}\0${Math.round(st.mtimeMs)}\n`);
  };
  const addTree = (dir, skip) => { for (const p of walk(dir, skip)) addStat(p); };
  const notTools = (p) => path.basename(p) === 'tools' && path.dirname(p) === path.join(root, 'public');
  addTree(path.join(root, 'public'), notTools);
  addTree(path.join(root, 'data'));
  addTree(path.join(root, 'shared'));
  addTree(path.join(root, 'server', 'sim'));
  // The staged tree is derived from these sources plus the scripts below, so it is not hashed directly; a hand-edit
  // to a generated copy cannot make an otherwise unchanged export look new.
  addTree(base, (p) => {
    const top = path.relative(base, p).split(path.sep)[0];
    return top === 'assets' || top === 'META-INF';
  });
  for (const p of [
    path.join(HERE, 'build-apk.mjs'), path.join(HERE, 'ApkPacker.java'), path.join(HERE, 'paths.cjs'),
    path.join(HERE, 'adb-devices.cjs'), path.join(root, 'tools', 'packs.mjs'), boot, keystore,
    zipalign, apksignerJar, javac,
  ]) if (p && fs.existsSync(p)) addStat(p);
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

async function main() {
  for (const [label, p] of [
    ['Android SDK', sdk], ['build-tools', buildTools], ['zipalign', zipalign],
    ['apksigner.jar', apksignerJar], ['adb', INSTALL ? adb : null], ['debug keystore', keystore],
    ['JDK', javac],
  ]) {
    if (INSTALL || label !== 'adb') need(label, p);
  }
  const targetDevice = validateDevice();

  fs.mkdirSync(outDir, { recursive: true });
  if (RESTAGE) fs.rmSync(path.join(cache, 'stage-manifest.json'), { force: true });
  const fp = await fingerprint();
  const previous = readJson(resultPath, null);
  let cachedSha = '';
  const reuseStat = fs.existsSync(finalApk) ? fs.statSync(finalApk) : null;
  const reusable = previous?.ok && previous.fingerprint === fp && !!reuseStat
    && reuseStat.size === previous.apkBytes && reuseStat.mtimeMs === previous.apkMtimeMs;
  if (reusable && previous.sha256) cachedSha = previous.sha256;

  if (reusable) {
    phase('cache', 'Reusing unchanged signed APK', `${(previous.apkBytes / 1024 / 1024).toFixed(1)} MB`);
    emit('phase-done', { id: 'cache', durationMs: 0 });
  } else {
    // Staging is also incremental: build-android-local.cjs keeps its own source manifest and re-stages only on change.
    run(LITE ? 'stage web assets (lite: JP + CN voice)' : 'stage web assets',
      process.execPath, [path.join(HERE, 'build-android-local.cjs')], 'stage');
    // Pack straight from the native base and staged assets; no 1.4 GB apk-package/ copy any more.
    fs.mkdirSync(classes, { recursive: true });
    const source = path.join(HERE, 'ApkPacker.java');
    const classFile = path.join(classes, 'ApkPacker.class');
    if (!fs.existsSync(classFile) || fs.statSync(source).mtimeMs > fs.statSync(classFile).mtimeMs) {
      run('compile ApkPacker.java', javac, ['-d', classes, source], 'compile');
    }
    for (const p of [unsigned, aligned, finalApk]) fs.rmSync(p, { force: true });
    run('pack unsigned APK', java, [
      '-cp', classes, 'ApkPacker', '--base', base, '--assets', stage,
      '--crc', path.join(cache, 'stage-crc.tsv'), '--out', unsigned,
    ], 'pack');
    run('zipalign', zipalign, ['-f', '4', unsigned, aligned], 'align');
    run('verify alignment', zipalign, ['-c', '4', aligned], 'verify');
    run('sign with the installed debug key', java, [
      '-jar', apksignerJar, 'sign', '--ks', keystore, '--ks-key-alias', keyAlias,
      '--ks-pass', `pass:${keyPass}`, '--key-pass', `pass:${keyPass}`, '--out', finalApk, aligned,
    ], 'sign');
    run('verify signature', java, ['-jar', apksignerJar, 'verify', '--print-certs', finalApk], 'verify-sign');
    run('verify final alignment', zipalign, ['-c', '4', finalApk], 'verify-align');
    // The signed APK is self-contained; keeping the unsigned/aligned copies would double the cache size.
    for (const p of [unsigned, aligned]) fs.rmSync(p, { force: true });
  }

  if (INSTALL) {
    phase('install', 'adb install -r', targetDevice.label || targetDevice.serial);
    const at = Date.now();
    const r = spawnSync(adb, ['-s', targetDevice.serial, 'install', '-r', finalApk], {
      cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true,
    });
    if (r.stdout) process.stdout.write(r.stdout);
    if (r.stderr) process.stderr.write(r.stderr);
    if (r.error || r.status !== 0) throw new Error(`adb install -r failed: ${r.error?.message || `exit ${r.status}`}`);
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
    versionCode: 13,
    versionName: '0.1.3-local',
    finishedAt: new Date().toISOString(),
  };
  // Keep a downloadable copy in a stable folder for Operator Forge.
  fs.mkdirSync(exportDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const exportName = `stronghold-offline-${LITE ? 'lite-' : ''}${stamp}.apk`;
  const exportPath = path.join(exportDir, exportName);
  const latestPath = path.join(exportDir, LITE ? 'latest-lite.apk' : 'latest.apk');
  fs.copyFileSync(result.apkPath, exportPath);
  fs.copyFileSync(result.apkPath, latestPath);
  result.exportPath = exportPath;
  result.exportLatestPath = latestPath;
  result.exportDir = exportDir;
  fs.writeFileSync(resultPath, JSON.stringify(result, null, 2) + '\n');
  emit('done', { percent: 100, etaMs: 0 });
  console.log(`[apk] exported ${result.apkPath} (${result.apkBytes} bytes, sha256 ${result.sha256})`);
  console.log(`[apk] saved downloadable copy: ${exportPath}`);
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
