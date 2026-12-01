/* Overlay the staged web assets on the extracted native v13 APK tree. */
const fs = require('fs');
const path = require('path');
const { resolvePaths } = require('./paths.cjs');

const { base: BASE, assets: STAGED, packageDir: OUT } = resolvePaths();

const rmrf = (p) => fs.rmSync(p, { recursive: true, force: true });
const copyDir = (src, dest, skipTop = new Set()) => {
  fs.mkdirSync(dest, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (skipTop.has(e.name)) continue;
    const s = path.join(src, e.name);
    const d = path.join(dest, e.name);
    if (e.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
};

rmrf(OUT);
copyDir(BASE, OUT, new Set(['assets', 'META-INF']));
copyDir(STAGED, path.join(OUT, 'assets'));
let files = 0; let bytes = 0;
const walk = (d) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else { files++; bytes += fs.statSync(p).size; }
  }
};
walk(OUT);
console.log('apk package', files, 'files', (bytes / 1024 / 1024).toFixed(1), 'MB');
