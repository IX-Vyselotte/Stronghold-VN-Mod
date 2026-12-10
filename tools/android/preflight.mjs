#!/usr/bin/env node
// Preflight for the offline APK build: fails fast with the exact missing path and the fix,
// instead of dying halfway through tools/android/build-android.mjs.
//
//   node tools/android/preflight.mjs                      export-only checks
//   node tools/android/preflight.mjs --install --serial <adb-id>
//   node tools/android/preflight.mjs --create-keystore    create .cache/android/debug.keystore if missing
//   node tools/android/preflight.mjs --rebuild-base       a missing native base is only a warning:
//                                                         build-android.mjs recreates it before packing
//   node tools/android/preflight.mjs --json
//
// Environment overrides mirror build-android.mjs / paths.cjs: SP_APK_ROOT, SP_APK_BASE,
// SP_APK_KEYSTORE, SP_APK_BOOT_JS, SP_ANDROID_SDK / ANDROID_HOME / ANDROID_SDK_ROOT,
// SP_ANDROID_BUILD_TOOLS, SP_ZIPALIGN, SP_APKSIGNER_JAR, SP_ADB, SP_ADB_SERIAL.
// This script only reads (and, with --create-keystore, writes the one keystore file).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const WIN = process.platform === 'win32';
const EXE = (name) => (WIN && !name.endsWith('.exe') ? `${name}.exe` : name);

const USAGE = `Usage: node tools/android/preflight.mjs [--install --serial <adb-id>] [--create-keystore] [--rebuild-base] [--json]
  --install          also require adb and validate the target device serial
  --serial <adb-id>  device serial for --install (or set SP_ADB_SERIAL)
  --create-keystore  create the default debug keystore when it is missing (never overwrites)
  --rebuild-base     missing native base/boot.js only warns: the build recreates the base first
  --json             machine-readable result on stdout`;

function firstExisting(...candidates) {
  for (const c of candidates) if (c && fs.existsSync(c)) return c;
  return null;
}

// Same JDK resolution as rebuild-base.mjs javaHome(): JAVA_HOME wins, then the porting host path.
function resolveJavaHome() {
  if (process.env.JAVA_HOME && fs.existsSync(path.join(process.env.JAVA_HOME, 'bin', EXE('javac')))) {
    return process.env.JAVA_HOME;
  }
  const local = 'D:\\Java\\jdk-17.0.21.1+2';
  if (fs.existsSync(path.join(local, 'bin', EXE('javac')))) return local;
  return null;
}

function toolVersion(cmd, args = ['-version']) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true });
  if (r.error || r.status !== 0) return '';
  return `${r.stdout || ''}${r.stderr || ''}`.trim().split(/\r?\n/)[0] || '';
}

function createKeystore(keystore, keytool) {
  fs.mkdirSync(path.dirname(keystore), { recursive: true });
  const r = spawnSync(keytool, [
    '-genkeypair', '-v',
    '-keystore', keystore,
    '-alias', process.env.SP_APK_KEY_ALIAS || 'androiddebugkey',
    '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000',
    '-storepass', process.env.SP_APK_KEY_PASS || 'android',
    '-keypass', process.env.SP_APK_KEY_PASS || 'android',
    '-dname', 'CN=Android Debug,O=Android,C=US',
  ], { encoding: 'utf8', windowsHide: true });
  if (r.error || r.status !== 0) {
    return { ok: false, detail: `${r.error?.message || r.stderr || 'keytool failed'}`.trim() };
  }
  return { ok: true, detail: `created ${keystore}` };
}

export function runPreflight(opts = {}) {
  const root = path.resolve(opts.root || process.env.SP_APK_ROOT || path.resolve(HERE, '..', '..'));
  const cache = path.join(root, '.cache', 'android');
  const base = path.resolve(process.env.SP_APK_BASE || path.join(cache, 'apk-base-v13'));
  const boot = path.resolve(process.env.SP_APK_BOOT_JS || path.join(base, 'assets', 'local', 'boot.js'));
  const keystore = path.resolve(process.env.SP_APK_KEYSTORE || path.join(cache, 'debug.keystore'));

  const sdk = firstExisting(
    process.env.SP_ANDROID_SDK, process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT,
    WIN ? 'C:\\Android\\Sdk' : null,
  );
  const buildTools = process.env.SP_ANDROID_BUILD_TOOLS || (sdk ? path.join(sdk, 'build-tools', '35.0.0') : null);
  const zipalign = process.env.SP_ZIPALIGN || (buildTools ? path.join(buildTools, EXE('zipalign')) : null);
  const apksignerJar = process.env.SP_APKSIGNER_JAR || (buildTools ? path.join(buildTools, 'lib', 'apksigner.jar') : null);
  const adb = process.env.SP_ADB || (sdk ? path.join(sdk, 'platform-tools', EXE('adb')) : null);
  const javaHome = resolveJavaHome();
  const javac = javaHome ? path.join(javaHome, 'bin', EXE('javac')) : EXE('javac');
  const keytool = javaHome ? path.join(javaHome, 'bin', EXE('keytool')) : EXE('keytool');

  const checks = [];
  const add = (label, status, detail) => checks.push({ label, status, detail });

  const nodeMajor = Number((process.versions.node || '0').split('.')[0]);
  add('Node.js >= 22', nodeMajor >= 22 ? 'pass' : 'fail',
    `node ${process.versions.node}${nodeMajor >= 22 ? '' : ' — install Node 22 or newer'}`);

  const javacOk = javaHome ? fs.existsSync(javac) : toolVersion(javac) !== '';
  add('JDK javac', javacOk ? 'pass' : 'fail',
    javacOk ? `${javac}${javaHome ? '' : ` (${toolVersion(javac)})`}` : 'no javac found; set JAVA_HOME to a JDK (17+)');

  add('Android SDK', sdk ? 'pass' : 'fail',
    sdk || 'not found; set SP_ANDROID_SDK, ANDROID_HOME or ANDROID_SDK_ROOT');

  add('zipalign (build-tools 35.0.0)', zipalign && fs.existsSync(zipalign) ? 'pass' : 'fail',
    zipalign && fs.existsSync(zipalign) ? zipalign : `${zipalign || '(unset)'} missing; install build-tools 35.0.0 or set SP_ZIPALIGN`);
  add('apksigner.jar (build-tools 35.0.0)', apksignerJar && fs.existsSync(apksignerJar) ? 'pass' : 'fail',
    apksignerJar && fs.existsSync(apksignerJar) ? apksignerJar : `${apksignerJar || '(unset)'} missing; install build-tools 35.0.0 or set SP_APKSIGNER_JAR`);
  const aapt2 = buildTools ? path.join(buildTools, EXE('aapt2')) : null;
  const d8Jar = buildTools ? path.join(buildTools, 'lib', 'd8.jar') : null;
  const platformJar = sdk ? path.join(sdk, 'platforms', 'android-35', 'android.jar') : null;
  add('aapt2 (native base rebuild)', aapt2 && fs.existsSync(aapt2) ? 'pass' : 'fail',
    aapt2 && fs.existsSync(aapt2) ? aapt2 : `${aapt2 || '(unset)'} missing; install build-tools 35.0.0 (needed by rebuild-base.mjs)`);
  add('d8.jar (native base rebuild)', d8Jar && fs.existsSync(d8Jar) ? 'pass' : 'fail',
    d8Jar && fs.existsSync(d8Jar) ? d8Jar : `${d8Jar || '(unset)'} missing; install build-tools 35.0.0 (needed by rebuild-base.mjs)`);
  add('android.jar (platform 35)', platformJar && fs.existsSync(platformJar) ? 'pass' : 'fail',
    platformJar && fs.existsSync(platformJar) ? platformJar : `${platformJar || '(unset)'} missing; install Android SDK platform 35 (needed by rebuild-base.mjs)`);

  if (opts.install) {
    const serial = opts.serial || process.env.SP_ADB_SERIAL || '';
    if (!adb || !fs.existsSync(adb)) {
      add('adb', 'fail', `${adb || '(unset)'} missing; set SP_ADB or install platform-tools`);
    } else if (!serial) {
      add('adb device', 'fail', 'pass --serial <adb-id> (list with: adb devices -l)');
    } else {
      try {
        const { listDevices } = require('./adb-devices.cjs');
        const found = listDevices({ adb }).devices.find((d) => d.serial === serial && d.state === 'device');
        add('adb device', found ? 'pass' : 'fail',
          found ? `${serial} connected` : `${serial} is not connected/authorized; check: adb devices -l`);
      } catch (err) {
        add('adb device', 'fail', String(err?.message || err));
      }
    }
  } else {
    add('adb', adb && fs.existsSync(adb) ? 'pass' : 'warn',
      adb && fs.existsSync(adb) ? `${adb} (not required for export-only)` : `${adb || '(unset)'} not needed unless --install is used`);
  }

  if (!fs.existsSync(keystore) && opts.createKeystore) {
    const made = createKeystore(keystore, keytool);
    add('debug keystore', made.ok ? 'pass' : 'fail',
      made.ok ? made.detail : `could not create: ${made.detail}`);
  } else {
    add('debug keystore', fs.existsSync(keystore) ? 'pass' : 'fail',
      fs.existsSync(keystore)
        ? keystore
        : `${keystore} missing; restore the keystore matching the installed app, set SP_APK_KEYSTORE, `
          + 'or run with --create-keystore (a NEW key cannot adb install -r over an app signed with a different one)');
  }

  // With --rebuild-base the build recreates a missing base (build-android.mjs
  // ensure-base step) before packing, so absence is a warning, not a failure;
  // the aapt2/d8/android.jar checks above still gate whether that can succeed.
  const willRebuild = !!opts.rebuildBase;
  add('APK native base (SP_APK_BASE)', fs.existsSync(base) ? 'pass' : willRebuild ? 'warn' : 'fail',
    fs.existsSync(base)
      ? base
      : willRebuild
        ? `${base} missing; will be recreated from base-template before building (--rebuild-base)`
        : `${base} missing; run node tools/android/rebuild-base.mjs to recreate it, or set SP_APK_BASE to an extracted original APK directory (its assets/ is replaced by the build; never commit it)`);
  add('in-page server boot (assets/local/boot.js)', fs.existsSync(boot) ? 'pass' : willRebuild ? 'warn' : 'fail',
    fs.existsSync(boot) ? boot : willRebuild
      ? `${boot} missing; will be recreated inside the rebuilt native base (--rebuild-base)`
      : `${boot} missing inside the native base; set SP_APK_BOOT_JS only if the file lives elsewhere`);

  for (const rel of ['public', 'data', 'shared', path.join('server', 'sim')]) {
    const p = path.join(root, rel);
    add(`repo input ${rel}/`, fs.existsSync(p) ? 'pass' : 'fail', fs.existsSync(p) ? p : `${p} missing`);
  }
  const assetsDir = path.join(root, 'public', 'assets');
  const assetFiles = fs.existsSync(assetsDir)
    ? fs.readdirSync(assetsDir, { withFileTypes: true }).length
    : 0;
  add('public/assets (game art)', fs.existsSync(assetsDir) && assetFiles > 0 ? 'pass' : 'fail',
    fs.existsSync(assetsDir) && assetFiles > 0
      ? assetsDir
      : `${assetsDir} missing/empty; fetch assets first (npm run assets) — an APK built without art is unusable`);

  return {
    root, base, boot, keystore, sdk, zipalign, apksignerJar, adb, javac,
    checks,
    ok: checks.every((c) => c.status !== 'fail'),
  };
}

async function main() {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        install: { type: 'boolean' },
        serial: { type: 'string' },
        'create-keystore': { type: 'boolean' },
        'rebuild-base': { type: 'boolean' },
        json: { type: 'boolean' },
        root: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
      },
    }));
  } catch (err) {
    console.error(`[preflight] ${err.message}\n${USAGE}`);
    process.exit(1);
  }
  if (values.help) {
    console.log(USAGE);
    return;
  }
  const result = runPreflight({
    install: !!values.install,
    serial: values.serial || '',
    createKeystore: !!values['create-keystore'],
    rebuildBase: !!values['rebuild-base'],
    root: values.root || '',
  });
  if (values.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    for (const c of result.checks) {
      const tag = c.status === 'pass' ? 'PASS' : c.status === 'warn' ? 'WARN' : 'FAIL';
      console.log(`[preflight] ${tag} ${c.label} — ${c.detail}`);
    }
    const failed = result.checks.filter((c) => c.status === 'fail').length;
    console.log(failed
      ? `[preflight] ${failed} check(s) failed; fix the FAIL items above, then build. Nothing was built.`
      : '[preflight] all checks passed');
  }
  if (!result.ok) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
