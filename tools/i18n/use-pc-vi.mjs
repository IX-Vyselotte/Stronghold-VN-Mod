// Apply the installed PC build's Vietnamese dictionary to this fork (branch tool).
// The PC pack is a flat { Chinese: Vietnamese } dictionary for both UI msgids and game data. Wherever it defines a
// string, its value wins over the machine-translated pack; strings added after that build keep their existing value.
// The game-data overlay is regenerated from the same dictionary with tools/build-i18n.mjs --dict (never hand-edited).
import { spawnSync } from 'node:child_process';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PC = path.join(ROOT, 'tools', 'i18n', 'vi-pc.json');
const UI = path.join(ROOT, 'public', 'i18n', 'vi.json');

const pc = JSON.parse(await readFile(PC, 'utf8'));
const ui = JSON.parse(await readFile(UI, 'utf8'));
let replaced = 0;
for (const [key, value] of Object.entries(pc)) {
  if (key.startsWith('_')) continue;
  if (Object.hasOwn(ui, key) && ui[key] !== value) { ui[key] = value; replaced++; }
}
ui._meta.credits = 'Vietnamese strings from the installed PC build dictionary (tools/i18n/vi-pc.json); strings added after that build keep their existing translations.';
await writeFile(UI, JSON.stringify(ui, null, 2) + '\n');
console.log(`vi UI: ${replaced} translations replaced with the PC dictionary`);

// Versioned rooms never apply the default pack, even when their Chinese text is identical.
const versions = await readdir(path.join(ROOT, 'data', 'versions'), { withFileTypes: true });
for (const dir of ['data', ...versions.filter((d) => d.isDirectory()).map((d) => `data/versions/${d.name}`)]) {
  const build = spawnSync(process.execPath, [
    path.join(ROOT, 'tools', 'build-i18n.mjs'), '--lang', 'vi', '--dict', PC, '--offline', '--quiet',
    '--data', dir, '--out', `${dir}/i18n/vi.json`, '--report', `.cache/build-i18n-report.${path.basename(dir)}.vi.json`,
  ], { cwd: ROOT, stdio: 'inherit' });
  if (build.error) throw build.error;
  if (build.status !== 0) process.exit(build.status || 1);
}
console.log('vi game-data overlay regenerated from the PC dictionary');
