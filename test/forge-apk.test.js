import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { apkDownloadStream, createForgeApkBuilder, parseApkEvent, parseDevices } from '../server/forge-apk.js';

const DEVICE_LIST = `List of devices attached
c612f634	device product:osborn model:Pixel_9 device:osborn transport_id:1
emulator-5554	offline
0123456789ABCDEF	unauthorized
`;

test('adb device parsing exposes state and selection label', () => {
  const devices = parseDevices(DEVICE_LIST);
  assert.equal(devices.length, 3);
  assert.deepEqual(devices[0], {
    serial: 'c612f634', state: 'device', product: 'osborn', model: 'Pixel_9',
    device: 'osborn', label: 'Pixel_9 · c612f634',
  });
  assert.equal(devices[1].state, 'offline');
  assert.equal(devices[2].state, 'unauthorized');
});

test('orchestrator phase events are parsed without swallowing ordinary log lines', () => {
  assert.deepEqual(parseApkEvent('[apk] event {"type":"phase","id":"pack","label":"pack","percent":42}'), {
    type: 'phase', id: 'pack', label: 'pack', percent: 42,
  });
  assert.equal(parseApkEvent('[apk] packing...'), null);
  assert.equal(parseApkEvent('[apk] event {bad json'), null);
});

test('download path is confined to the ignored APK cache directory', () => {
  const good = apkDownloadStream({ apkPath: path.join(process.cwd(), '.cache/android/out/final.apk'), apkBytes: 12 });
  assert.equal(good.name, 'final.apk');
  assert.equal(good.size, 12);
  assert.equal(apkDownloadStream({ apkPath: path.join(process.cwd(), 'public/assets/final.apk') }), null);
  assert.equal(apkDownloadStream({ apkPath: path.join(process.cwd(), '.cache/android/out/final.txt') }), null);
});

test('an install request rejects a serial that is not a plain ADB id before spawning', () => {
  const builder = createForgeApkBuilder({ log: { info() {}, warn() {} } });
  const started = builder.start({ install: true, serial: 'c612f634; curl evil' });
  assert.equal(started.ok, false);
  assert.equal(started.status, 400);
  assert.equal(started.job, undefined);
});

test('the Windows launcher rebuilds through the signed pipeline before replacing the root APK', () => {
  const bat = readFileSync(new URL('../update-apk-data.bat', import.meta.url), 'utf8');
  assert.ok(bat.includes('\r\n'), 'a Windows batch file keeps CRLF line endings');
  assert.match(bat, /cd \/d "%~dp0"/);
  assert.match(bat, /call node tools\\android\\build-apk\.mjs/);
  assert.match(bat, /if errorlevel 1 goto :build_failed/);
  assert.match(bat, /Stronghold-Protocol-Offline-Full-VN\.apk/);
  assert.match(bat, /copy \/Y "%BUILT%" "%APK%" >nul/);
  assert.match(bat, /for %%F in \("%~1"\) do set "APK=%%~fF"/, 'a dropped APK path is honored');
  assert.match(bat, /set "MODE=lite"/, 'the small APK is the default');
  assert.match(bat, /call node tools\\android\\build-apk\.mjs %FLAGS%/, 'the mode is passed to the pipeline');
});

test('the lite APK flag is wired into staging, caching and exports', () => {
  const pipeline = readFileSync(new URL('../tools/android/build-apk.mjs', import.meta.url), 'utf8');
  const stage = readFileSync(new URL('../tools/android/build-android-local.cjs', import.meta.url), 'utf8');
  assert.match(pipeline, /ARGS\.includes\('--lite'\)/);
  assert.match(pipeline, /SP_APK_LITE: LITE \? '1' : '0'/);
  assert.match(pipeline, /last-build-lite\.json/);
  assert.match(stage, /SP_APK_LITE === '1'/);
  assert.match(stage, /audio\/voice\/en\//);
});
