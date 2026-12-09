## 2026-12-09

### Authored Attribute lines show Vietnamese alliance names

- Attribute (Thuộc tính) lines written in the Operator Forge embedded the Chinese alliance name in brackets — `[不屈]`, `[迅捷]`, `[灵巧]` — because the block compiler took the name from the Chinese `/meta` list and the Vietnamese overlay shows the authored line verbatim [src: `shared/attribute-blocks.js` compileGarrisonBlocks namesVi, `tools/operator-forge.mjs` buildAuthoredTranslations]. Blocks now compile with the bond's Vietnamese name (`nameVi` from the shipped vi data, also exposed by `/meta`), and older lines have their bracketed Chinese bond names swapped for the Vietnamese ones when translations are built or regenerated; the Chinese canonical text the simulation reads is unchanged [src: `tools/operator-forge.mjs` localizeAuthoredBondNames/loadZhToViBondNames].
- Before: a Vietnamese Attribute sentence could show Chinese characters around the alliance name in every reload. Now: the same sentence shows `[Bất Khuất]`, `[Thần Tốc]`, `[Linh Hoạt]` and their peers, and a scan test over the en/vi/ko packs fails if Han characters leak into any value again [src: `test/operator-forge-i18n.test.js`].
- The shipped Vietnamese game texts had the same class of leak in a few term names inside rich text (`<$ba.stun>晕眩</>` and kin); the dictionary build now swaps those contents for this run's own term translations and reports any residue [src: `tools/build-i18n.mjs` sanitizeViText].

Kind: player

Server cost: none (authoring/build-time text handling only; no runtime or per-match work)
