#!/usr/bin/env node
// Recreate the extracted native v13 base (.cache/android/apk-base-v13/) from the
// checked-in template in ./base-template/, using Android SDK build-tools 35.0.0
// (aapt2 + d8) and the JDK resolved from JAVA_HOME (JDK 17) first — never the bare
// `java` on PATH. The result is an extracted-APK-shaped tree (AndroidManifest.xml,
// classes.dex, resources.arsc, assets/local/boot.js); signing stays with
// build-android.mjs, and ApkPacker replaces assets/ while packing.
//
//   node tools/android/rebuild-base.mjs [--package <applicationId>] [--force]
//
// Defaults: package vn.stronghold.protocol.offline, versionCode 13,
// versionName 0.1.3-local, minSdk 24, targetSdk 35 (override with flags/env
// SP_APK_APPLICATION_ID, SP_APK_VERSION_CODE, SP_APK_MIN_SDK, SP_APK_TARGET_SDK).
// SP_APK_PACKAGE is NOT used here: paths.cjs already owns it for a legacy dir.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WIN = process.platform === 'win32';
const EXE = (name) => (WIN && !name.endsWith('.exe') ? `${name}.exe` : name);
const TEMPLATE = path.join(HERE, 'base-template');
export const DEFAULT_PACKAGE = 'vn.stronghold.protocol.offline';

const USAGE = `Usage: node tools/android/rebuild-base.mjs [--package <applicationId>] [--version-code N]
  [--version-name V] [--min-sdk N] [--target-sdk N] [--out <dir>] [--force] [--keep-work]
  Defaults: package ${DEFAULT_PACKAGE}, versionCode 13, versionName 0.1.3-local,
  minSdk 24, targetSdk 35, out .cache/android/apk-base-v13`;

function firstExisting(...candidates) {
  for (const c of candidates) if (c && fs.existsSync(c)) return c;
  return null;
}

export function javaHome() {
  const javac = EXE('javac');
  if (process.env.JAVA_HOME && fs.existsSync(path.join(process.env.JAVA_HOME, 'bin', javac))) return process.env.JAVA_HOME;
  const local = 'D:\\Java\\jdk-17.0.21.1+2';
  if (fs.existsSync(path.join(local, 'bin', javac))) return local;
  return null;
}

/** Same resolution as preflight.mjs/build-android.mjs, plus aapt2/d8/android.jar for this script. */
export function resolveToolchain(targetSdk = 35) {
  const sdk = firstExisting(process.env.SP_ANDROID_SDK, process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, WIN ? 'C:\\Android\\Sdk' : null);
  const buildTools = process.env.SP_ANDROID_BUILD_TOOLS || (sdk ? path.join(sdk, 'build-tools', '35.0.0') : null);
  const home = javaHome();
  const bin = (n) => (home ? path.join(home, 'bin', EXE(n)) : EXE(n));
  return {
    sdk,
    buildTools: buildTools || null,
    aapt2: buildTools ? path.join(buildTools, EXE('aapt2')) : null,
    d8Jar: buildTools ? path.join(buildTools, 'lib', 'd8.jar') : null,
    androidJar: process.env.SP_ANDROID_PLATFORM_JAR || (sdk ? path.join(sdk, 'platforms', `android-${targetSdk}`, 'android.jar') : null),
    javaHome: home,
    java: bin('java'),
    javac: bin('javac'),
    jar: bin('jar'),
  };
}

function run(label, cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, ...opts });
  if (r.error || r.status !== 0) {
    const tail = `${r.stdout || ''}${r.stderr || ''}`.trim().split(/\r?\n/).slice(-15).join('\n');
    throw new Error(`rebuild-base: ${label} failed (${r.error?.message || `exit ${r.status}`})${tail ? `\n${tail}` : ''}`);
  }
  return r;
}

/** Sibling stamp file recording which template+params produced a base on disk. */
export function baseStampPathFor(out) {
  return `${out}.stamp.json`;
}

export function expectedBaseStamp(opts = {}) {
  const hash = createHash('sha256');
  const addFile = (p, label) => { hash.update(label + '\0'); hash.update(fs.readFileSync(p)); hash.update('\0'); };
  addFile(fileURLToPath(import.meta.url), 'rebuild-base.mjs');
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) addFile(p, path.relative(TEMPLATE, p).replace(/\\/g, '/'));
    }
  };
  walk(TEMPLATE);
  return {
    hash: hash.digest('hex'),
    packageName: opts.packageName || process.env.SP_APK_APPLICATION_ID || DEFAULT_PACKAGE,
    versionCode: Number(opts.versionCode || process.env.SP_APK_VERSION_CODE || 13),
    versionName: opts.versionName || process.env.SP_APK_VERSION_NAME || '0.1.3-local',
    minSdk: Number(opts.minSdk || process.env.SP_APK_MIN_SDK || 24),
    targetSdk: Number(opts.targetSdk || process.env.SP_APK_TARGET_SDK || 35),
  };
}

export function readBaseStamp(out) {
  try { return JSON.parse(fs.readFileSync(baseStampPathFor(out), 'utf8')); } catch { return null; }
}

export function repoRoot() {
  return path.resolve(process.env.SP_APK_ROOT || path.resolve(HERE, '..', '..'));
}

export function runRebuildBase(opts = {}) {
  const root = path.resolve(opts.root || repoRoot());
  const cache = path.join(root, '.cache', 'android');
  const pkg = opts.packageName || process.env.SP_APK_APPLICATION_ID || DEFAULT_PACKAGE;
  if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/i.test(pkg)) {
    throw new Error(`rebuild-base: invalid package name "${pkg}" (expected dot-separated identifiers)`);
  }
  const pick = (v, env, def) => (v === undefined || v === null || v === '' ? (env ?? def) : v);
  const versionCode = String(pick(opts.versionCode, process.env.SP_APK_VERSION_CODE, 13));
  const versionName = pick(opts.versionName, process.env.SP_APK_VERSION_NAME, '0.1.3-local');
  const minSdk = String(pick(opts.minSdk, process.env.SP_APK_MIN_SDK, 24));
  const targetSdk = String(pick(opts.targetSdk, process.env.SP_APK_TARGET_SDK, 35));
  const out = path.resolve(opts.out || process.env.SP_APK_BASE || path.join(cache, 'apk-base-v13'));
  const tc = resolveToolchain(Number(targetSdk));
  for (const [label, p] of [['Android SDK', tc.sdk], ['aapt2', tc.aapt2], ['d8.jar', tc.d8Jar], ['android.jar', tc.androidJar], ['javac', tc.javaHome ? tc.javac : null]]) {
    if (!p || !fs.existsSync(p)) throw new Error(`rebuild-base: ${label} not found at ${p || '(unset)'}; set JAVA_HOME/SP_ANDROID_SDK or install build-tools 35.0.0`);
  }
  const childEnv = tc.javaHome ? { ...process.env, JAVA_HOME: tc.javaHome } : process.env;

  const work = path.join(cache, 'rebuild-base');
  fs.rmSync(work, { recursive: true, force: true });
  const srcDir = path.join(work, 'src', ...pkg.split('.'));
  const classesDir = path.join(work, 'classes');
  const dexDir = path.join(work, 'dex');
  const stageDir = path.join(work, 'stage');
  fs.mkdirSync(srcDir, { recursive: true });
  fs.mkdirSync(classesDir, { recursive: true });
  fs.mkdirSync(dexDir, { recursive: true });
  fs.mkdirSync(stageDir, { recursive: true });

  const substitute = (text, file) => {
    const done = text.replaceAll('{{PACKAGE_NAME}}', pkg);
    if (done.includes('{{')) throw new Error(`rebuild-base: unsubstituted token left in ${file}`);
    return done;
  };

  // Boot source: must satisfy the two staging transforms or build-android-local.cjs
  // would silently keep a stale data list / drop the globals shim ordering.
  const bootText = fs.readFileSync(path.join(TEMPLATE, 'local-boot.js'), 'utf8');
  if (!bootText.includes("import { setSimData } from './sim/simdata.js';")) {
    throw new Error("rebuild-base: local-boot.js lost the exact setSimData import line build-android-local.cjs rewrites");
  }
  if (!/const FALLBACK_DATA_FILES = Object\.freeze\(\[[\s\S]*?\]\);/.test(bootText)) {
    throw new Error('rebuild-base: local-boot.js lost the FALLBACK_DATA_FILES declaration build-android-local.cjs rewrites');
  }

  const manifestPath = path.join(work, 'AndroidManifest.xml');
  fs.writeFileSync(manifestPath, substitute(fs.readFileSync(path.join(TEMPLATE, 'AndroidManifest.template.xml'), 'utf8'), 'manifest'));
  const mainJava = path.join(srcDir, 'MainActivity.java');
  fs.writeFileSync(mainJava, substitute(fs.readFileSync(path.join(TEMPLATE, 'MainActivity.java.tmpl'), 'utf8'), 'MainActivity.java'));

  run('aapt2 compile', tc.aapt2, ['compile', '--dir', path.join(TEMPLATE, 'res'), '-o', path.join(work, 'compiled.zip')], { env: childEnv });
  const linked = path.join(work, 'linked.apk');
  run('aapt2 link', tc.aapt2, ['link', '-o', linked, '-I', tc.androidJar, '--manifest', manifestPath,
    '--min-sdk-version', minSdk, '--target-sdk-version', targetSdk,
    '--version-code', versionCode, '--version-name', versionName, path.join(work, 'compiled.zip')], { env: childEnv });

  const badging = run('aapt2 dump badging', tc.aapt2, ['dump', 'badging', linked], { env: childEnv }).stdout;
  const expect = [
    [`package: name='${pkg}'`, badging.includes(`package: name='${pkg}'`)],
    [`versionCode='${versionCode}'`, badging.includes(`versionCode='${versionCode}'`)],
    [`versionName='${versionName}'`, badging.includes(`versionName='${versionName}'`)],
    [`minSdkVersion:'${minSdk}'`, new RegExp(`(?:sdkVersion|minSdkVersion):'${minSdk}'`).test(badging)],
    [`targetSdkVersion:'${targetSdk}'`, new RegExp(`targetSdkVersion:'${targetSdk}'`).test(badging)],
    ['launcher icon', /(?:^|\n)application: label='[^']*' icon='[^']+'/.test(badging)],
  ];
  const bad = expect.filter(([, ok]) => !ok).map(([label]) => label);
  if (bad.length) throw new Error(`rebuild-base: badging mismatch (${bad.join(', ')})\n${badging.split(/\r?\n/)[0]}`);

  run('javac', tc.javac, ['--release', '8', '-encoding', 'UTF-8', '-classpath', tc.androidJar, '-d', classesDir, mainJava], { env: childEnv });
  const classFiles = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith('.class')) classFiles.push(p); } };
  walk(classesDir);
  if (!classFiles.length) throw new Error('rebuild-base: javac produced no classes');
  run('d8', tc.java, ['-cp', tc.d8Jar, 'com.android.tools.r8.D8', '--release', '--classpath', tc.androidJar, '--min-api', minSdk, '--output', dexDir, ...classFiles], { env: childEnv });
  const dexes = fs.readdirSync(dexDir).filter((f) => /^classes\d*\.dex$/.test(f));
  if (!dexes.length) throw new Error('rebuild-base: d8 produced no dex');

  run('jar xf linked.apk', tc.jar, ['xf', linked], { cwd: stageDir, env: childEnv });
  for (const dex of dexes) fs.copyFileSync(path.join(dexDir, dex), path.join(stageDir, dex));
  const bootDest = path.join(stageDir, 'assets', 'local', 'boot.js');
  fs.mkdirSync(path.dirname(bootDest), { recursive: true });
  fs.writeFileSync(bootDest, bootText);
  for (const required of ['AndroidManifest.xml', 'resources.arsc', 'assets/local/boot.js']) {
    if (!fs.existsSync(path.join(stageDir, required))) throw new Error(`rebuild-base: staged base is missing ${required}`);
  }

  if (fs.existsSync(out)) {
    if (!opts.force) throw new Error(`rebuild-base: ${out} already exists; pass --force to rebuild it (the old tree is kept as a timestamped backup)`);
    const backup = `${out}.bak-${new Date().toISOString().replace(/[:.]/g, '-')}`;
    fs.renameSync(out, backup);
    console.log(`[rebuild-base] previous base kept at ${backup}`);
  }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  try {
    fs.renameSync(stageDir, out);
  } catch (e) {
    // SP_APK_BASE can live on another drive than the .cache work dir (e.g. D: vs the repo on F:),
    // where renameSync fails with EXDEV; fall back to a copy so the pointed-to base can be recreated.
    if (e?.code !== 'EXDEV') throw e;
    fs.cpSync(stageDir, out, { recursive: true });
    fs.rmSync(stageDir, { recursive: true, force: true });
  }
  fs.writeFileSync(baseStampPathFor(out), JSON.stringify(expectedBaseStamp({
    packageName: pkg, versionCode, versionName, minSdk, targetSdk,
  }), null, 2) + '\n');
  if (!opts.keepWork) fs.rmSync(work, { recursive: true, force: true });
  if (pkg === DEFAULT_PACKAGE) {
    console.log('[rebuild-base] WARNING: using the placeholder package', pkg, '— pass --package/SP_APK_APPLICATION_ID with the original applicationId if one exists.');
  }
  console.log(`[rebuild-base] base ready: ${out} (package ${pkg}, versionCode ${versionCode}, versionName ${versionName}, dex ${dexes.join(', ')})`);
  return { root, cache, out, boot: bootDest.replace(stageDir, out), packageName: pkg, versionCode: Number(versionCode), versionName, minSdk: Number(minSdk), targetSdk: Number(targetSdk) };
}

async function main() {
  const { values } = parseArgs({
    options: {
      package: { type: 'string' },
      'version-code': { type: 'string' },
      'version-name': { type: 'string' },
      'min-sdk': { type: 'string' },
      'target-sdk': { type: 'string' },
      out: { type: 'string' },
      force: { type: 'boolean' },
      'keep-work': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) { console.log(USAGE); return; }
  runRebuildBase({
    packageName: values.package || '',
    versionCode: values['version-code'] || '',
    versionName: values['version-name'] || '',
    minSdk: values['min-sdk'] || '',
    targetSdk: values['target-sdk'] || '',
    out: values.out || '',
    force: !!values.force,
    keepWork: !!values['keep-work'],
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { await main(); } catch (e) { console.error(`[rebuild-base] ${e.message}`); process.exitCode = 1; }
}
