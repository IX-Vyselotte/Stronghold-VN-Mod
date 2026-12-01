// public/tools/forge-labels.js — display labels for the Operator Forge's option chips and preview.
// Kept DOM-free so the fallback chain can be unit-tested: a preview dictionary wins, then a game-data name from
// data.localeName(), then a UI pack entry through t(), then the Chinese source string. data.localeName() always returns
// a string (it returns the source on a miss), so `?? t(...)` can never reach the UI pack — the reason forge-only strings
// stayed Chinese when the tool was opened from Settings.

/**
 * @param {unknown} value Chinese source string (or anything the caller wants displayed).
 * @param {{ preview?: Record<string, string>, localeName?: (zh: string) => string,
 *          translate?: (zh: string) => string }} [deps]
 * @returns {string}
 */
export function forgeLabel(value, deps = {}) {
  const zh = String(value ?? '');
  const preview = deps.preview || {};
  if (Object.prototype.hasOwnProperty.call(preview, zh) && preview[zh]) return preview[zh];
  const name = typeof deps.localeName === 'function' ? deps.localeName(zh) : zh;
  if (name && name !== zh) return name;
  const ui = typeof deps.translate === 'function' ? deps.translate(zh) : zh;
  return ui && ui !== zh ? ui : zh;
}

/**
 * A `/meta` option chip label. Bond names live in `data/bonds.json`'s `names` overlay; garrison names are desc lines,
 * whose translations live in `data/i18n/<lang>.json → files.garrisons.<id>.desc`. Read the localized record before
 * falling back to the raw `/meta` string so both kinds follow the player's language.
 * @param {'bonds'|'garrisons'} kind
 * @param {{ id: string, name?: string, desc?: string | null }} item
 * @param {{ label?: Function, lookup?: (kind: string, id: string) => any }} [deps]
 * @returns {{ text: string, title: string }}
 */
export function forgeOption(kind, item, deps = {}) {
  const label = deps.label || forgeLabel;
  const source = String(item.name || item.id);
  const rec = typeof deps.lookup === 'function' ? deps.lookup(kind, item.id) : null;
  const localized = rec && (kind === 'garrisons' ? rec.desc : rec.name || rec.desc);
  const name = localized && localized !== source ? localized : label(source, deps);
  const title = (rec?.desc && rec.desc !== item.desc ? rec.desc : item.desc) || item.id;
  return { text: `${name} · ${item.id}`, title: String(title) };
}
