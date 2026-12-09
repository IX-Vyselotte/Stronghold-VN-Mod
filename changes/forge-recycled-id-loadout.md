## 2026-12-09

### Forge operators on recycled ids show in the operator roster again

- Saga and Akafyu, added through the Operator Forge, were missing from Operator Loadout even though their records, bonds, garrisons and art were saved correctly: the Forge allocator had handed them chess ids (chess_char_3_23, chess_char_2_21) that a removed preset once held, and the loadout roster hid cards by chess id [src: `public/js/ui/loadoutModel.js` isRemovedLoadoutPreset, `shared/forge-preset-ids.js`]. The roster now hides presets by operator id, the allocator never reuses a retired preset id (a persisted high-water mark in `data/custom-operators.json` keeps deleted ids retired), and no existing record was renumbered [src: `tools/operator-forge.mjs` allocateChessIds/bumpChessIdHighWater].
- Before: a Forge-added operator could vanish from the character list while existing in the shop data, and reloading never brought it back. Now: every operator in the Forge's added list is a loadout slot, and tests scan the whole added list so a future recycled id fails loudly instead [src: `test/ui/loadout.test.js`].
- Saving and rebuilding are stricter in the same pass: an apply/edit that would leave the Forge catalogue and the chess records inconsistent now refuses before writing (with rollback from the pre-write backup), and `npm run build-data` reports overlay damage instead of rebuilding without the added operators [src: `shared/forge-overlay-validate.js`, `tools/build-data.mjs` mergeCustomOperators].

Kind: player

Server cost: none (client roster filter and local Forge/build-time checks only; no per-round or per-connection work)
