## 2026-12-09

### Deleting a Forge copy no longer deletes the shipped operator's art

- Mizuki's Forge copy shared its charId with the shipped operator, so deleting the copy also removed the shipped manifest entry, its art files and its research record; the entry, files and research record have been restored through the standard asset flow [src: `.cache/operator-forge/backups/2026-12-09T17-32-29-725Z`, `tools/fetch-assets.mjs --add-only`]. Apply now snapshots the pre-existing manifest/research entry on the custom entry, and delete/edit restore only the fields the Forge patch touched — fields a later asset rebuild added survive, files the shipped entry references are never removed, and legacy shared entries without a snapshot are kept instead of dropped [src: `tools/operator-forge.mjs` assetBase/assetPatch, removeOperatorFootprint, forgeOnlyAssetRefs].
- Before: deleting a same-charId Forge operator could strip the shipped operator's avatar, portraits and Spine models from the game. Now: the shipped art stays, only files the Forge copy alone referenced are removed, and preview/install reuses a complete existing manifest entry instead of re-processing its art [src: `tools/operator-forge.mjs` installOperatorAssets reusable entry].

Kind: player

Server cost: none (local Forge write-time bookkeeping only; snapshots ride inside custom-operators entries already written on apply/edit)
