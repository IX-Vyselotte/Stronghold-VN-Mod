// Shared, shell-free ADB device discovery for the APK exporter and its server endpoint.
const { spawnSync } = require('node:child_process');
const path = require('node:path');

/** Parse `adb devices -l`; serials are allowlisted against this list before any install. */
function parseDevices(text) {
  const devices = [];
  for (const raw of String(text || '').split(/\r?\n/).slice(1)) {
    const line = raw.trim();
    if (!line || /^\* daemon/.test(line)) continue;
    const parts = line.split(/\s+/);
    const serial = parts.shift() || '';
    if (!/^[A-Za-z0-9._:-]+$/.test(serial)) continue;
    const state = parts.shift() || 'unknown';
    const info = {};
    for (const part of parts) {
      const i = part.indexOf(':');
      if (i > 0) info[part.slice(0, i)] = part.slice(i + 1);
    }
    devices.push({
      serial,
      state,
      model: info.model || '',
      product: info.product || '',
      device: info.device || '',
      label: [info.model || info.product || serial, serial].filter(Boolean).join(' · '),
    });
  }
  return devices;
}

function resolveAdb() {
  const win = process.platform === 'win32';
  const sdk = process.env.SP_ANDROID_SDK || process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT
    || (win ? 'C:\\Android\\Sdk' : '');
  return process.env.SP_ADB || (sdk ? path.join(sdk, 'platform-tools', win ? 'adb.exe' : 'adb') : '');
}

function listDevices({ adb = resolveAdb(), timeout = 10000 } = {}) {
  if (!adb) return { ok: false, devices: [], error: 'adb not found; set SP_ADB or ANDROID_HOME' };
  const r = spawnSync(adb, ['devices', '-l'], {
    encoding: 'utf8', timeout, maxBuffer: 1024 * 1024, windowsHide: true,
  });
  if (r.error || r.status !== 0) {
    return { ok: false, devices: [], error: r.error?.message || `adb devices exited with ${r.status}` };
  }
  return { ok: true, devices: parseDevices(`${r.stdout || ''}\n${r.stderr || ''}`), error: '' };
}

module.exports = { parseDevices, resolveAdb, listDevices };
