// Apply exact Chinese-source reviews to authoring dictionaries and valid Forge leaves.
// Never re-hash an outdated overlay: a changed/deleted source needs a separate review.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getPath, textHash2, walkOverlay } from '../../shared/i18nData.js';
import { stripRich } from '../build-i18n.mjs';

export function reviewedViDictionary(corrections) {
  const dict = {};
  for (const [zh, vi] of Object.entries(corrections)) {
    if (zh.startsWith('_') || typeof vi !== 'string') continue;
    for (const [key, value] of [[zh, vi], [stripRich(zh), stripRich(vi)]]) {
      if (dict[key] && dict[key] !== value) throw new Error(`Conflicting vi correction: ${key}`);
      dict[key] = value;
      if (key.includes('\n')) dict[key.replaceAll('\n', '\\n')] = value.replaceAll('\n', '\\n');
    }
  }
  return dict;
}

export function correctViOverlay(overlay, data, dict) {
  let changed = 0;
  for (const [file, records] of Object.entries(overlay.files || {})) {
    for (const [id, record] of Object.entries(records)) {
      let index = 0;
      walkOverlay(record, (keys, text) => {
        const zh = getPath(data[file]?.[id], keys);
        const hash = record._h?.slice(index * 2, ++index * 2);
        if (typeof zh !== 'string' || hash !== textHash2(zh) || !dict[zh] || text === dict[zh]) return;
        let parent = record;
        for (const k of keys.slice(0, -1)) parent = parent[k];
        parent[keys[keys.length - 1]] = dict[zh];
        changed++;
      });
    }
  }
  return changed;
}

export function syncViCorrections(root) {
  const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
  const write = (file, value, indent = 2) => {
    const text = JSON.stringify(value, null, indent) + '\n';
    if (fs.readFileSync(path.join(root, file), 'utf8') !== text) fs.writeFileSync(path.join(root, file), text);
  };
  const dict = reviewedViDictionary(read('tools/i18n/corrections-vi.json'));
  for (const file of ['tools/i18n/vi-pc.json', 'tools/i18n/vi-texts.json']) write(file, { ...read(file), ...dict });
  const ui = read('public/i18n/vi.json');
  for (const [zh, vi] of Object.entries(dict)) if (Object.hasOwn(ui, zh)) ui[zh] = vi;
  write('public/i18n/vi.json', ui);
  const data = Object.fromEntries(['chess', 'tokens', 'garrisons'].map((file) => [file, read(`data/${file}.json`)]));
  const custom = read('data/custom-i18n.json');
  for (const [zh, vi] of Object.entries(dict)) if (Object.hasOwn(custom.vi || {}, zh)) custom.vi[zh] = vi;
  let changed = 0;
  for (const languages of Object.values(custom.dataOverlays || {})) {
    if (languages.vi) changed += correctViOverlay(languages.vi, data, dict);
  }
  write('data/custom-i18n.json', custom, 1);
  const forge = read('data/i18n/forge.vi.json');
  changed += correctViOverlay(forge, data, dict);
  write('data/i18n/forge.vi.json', forge);
  console.log(`vi review: ${Object.keys(dict).length} exact source keys synchronized; ${changed} valid Forge leaves corrected`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  syncViCorrections(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'));
}
