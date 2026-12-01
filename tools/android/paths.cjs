// Shared path resolution for the offline Android build scripts (kept .cjs: the repo itself is ESM).
const fs = require('node:fs');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

function resolvePaths() {
  const root = path.resolve(process.env.SP_APK_ROOT || REPO_ROOT);
  const cache = path.join(root, '.cache', 'android');
  const out = path.resolve(process.env.SP_APK_STAGE || path.join(cache, 'apk-build'));
  const assets = path.join(out, 'assets');
  const base = path.resolve(process.env.SP_APK_BASE || path.join(cache, 'apk-base-v13'));
  const packageDir = path.resolve(process.env.SP_APK_PACKAGE || path.join(cache, 'apk-package'));
  const boot = path.resolve(process.env.SP_APK_BOOT_JS || path.join(base, 'assets', 'local', 'boot.js'));

  for (const [label, p] of [
    ['repository root', root],
    ['public/', path.join(root, 'public')],
    ['data/', path.join(root, 'data')],
    ['shared/', path.join(root, 'shared')],
    ['server/sim/', path.join(root, 'server', 'sim')],
    ['APK native base', base],
    ['in-page server boot', boot],
  ]) {
    if (!fs.existsSync(p)) throw new Error(`Android build: missing ${label} at ${p}`);
  }
  return { root, cache, out, assets, base, packageDir, boot };
}

module.exports = { resolvePaths, REPO_ROOT };
