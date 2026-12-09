## 2026-12-08

### Operator Forge attributes are built from blocks, not typed sentences

- The Attribute field in the Add Operator tool no longer takes a Vietnamese sentence per effect: each attribute is composed from a trigger dropdown, a multi-select of target alliances (the same authoritative list as everywhere else, Bond Forge alliances included), and either one numeric field per chosen combat stat (percent, flat, or per-second values, decimals accepted) or a non-stat action such as granting alliance stacks [src: `shared/attribute-blocks.js` ATTRIBUTE_TRIGGERS/ATTRIBUTE_STATS/compileGarrisonBlocks, `public/tools/add-operator.html` attr-blocks]. The old syntax guide, sentence box and sub-layer sentence inserter are gone; a new alliance created in the Bond Forge appears in the block alliance list on the next page load with no code change [src: `server/operator-forge.js` meta bondList].
- Flat RES and HP/SP regeneration per second can now be authored in every stat block and actually apply in battle (they were previously ignored by the readers) [src: `server/sim/content/garrisons/battle.js` attrMods/counter modsOf/attr_common_global_buff].
- Each block is laid out as a condition box over an effect box, the alliance picker collapsed into an expandable chip list, and blocks can now grant funds immediately or at the next Rest Phase [src: `public/tools/add-operator.js` attributeBlockElement, `server/sim/content/garrisons/meta.js` forge_gar_event_gold_once]. The two-copies-to-Elite merge rule stays a chess property (`upgradeNum`), not an attribute-block effect [src: `data/garrisons.json` garrison_93_a].
- Selling is now a condition of its own ("Khi bán") that combines with any supported effect — alliance stacks, bonus funds (immediate or next Rest Phase; the bonus, not the sale price), or a free refresh — instead of being tied to a single reward effect; stat boosts on sell are rejected because no sold handler grants battle stats [src: `shared/attribute-blocks.js` ATTRIBUTE_TRIGGERS onSell, `server/sim/content/garrisons/meta.js` SERVER_ADD_BOND].
- Before: an effect had to be written as a correctly punctuated Vietnamese sentence and a mis-typed alliance name was rejected. Now: picking alliances by id removes the ambiguous-name step entirely, blocks are capped at eight per attribute with percent/flat bounds checked on the server, and operators saved with the old sentence input open in the editor as equivalent blocks (the legacy compiler remains server-side only for that migration) [src: `tools/operator-forge.mjs` prepareAuthoredGarrisons, `shared/attribute-blocks.js` blocksFromEffects].

Kind: player

Server cost:

| Measure | Typical | Worst case |
|---|---|---|
| Bandwidth out / in, per player | 0 / 0 MB/s (0 / 0 GB/day) during play [src: no per-match traffic added] | 0 / 0 MB/s (0 / 0 GB/day) [src: tooling only, no new client traffic] |
| Bandwidth out / in, per room (4 players) | 0 / 0 MB/s (0 / 0 GB/day) [src: no per-match traffic added] | 0 / 0 MB/s (0 / 0 GB/day) [src: tooling only] |
| Bandwidth out / in, 300 players | 0 / 0 MB/s (0 / 0 GB/day) [src: no per-match traffic added] | 0 / 0 MB/s (0 / 0 GB/day) [src: tooling only] |
| Server CPU | 0 % of one core [src: server/sim/content/garrisons/battle.js readers skip records without the new bb keys] | < 1 % of one core with one active block-authored attribute [estimated: existing readers, one extra mod key read per stack] |
| Memory | 0 MB [src: no new per-battle state] | ~0.01 MB per active custom attribute record [estimated] |
| Disk | 0 MB/day [src: no writes during play] | 0 MB/day [src: blocks persist inside the existing custom-operators entries] |
| Bot budget | 0 ms/round [src: no bot code changed] | < 1 ms/round with one active block-authored attribute [estimated: existing layer/counter readers] |

- Cap: at most 8 attribute blocks per operator, percent values <= 1000 and flat/per-second values <= 10000, all validated server-side before any record is written [src: `shared/attribute-blocks.js` ATTRIBUTE_LIMITS/compileGarrisonBlocks].
- Measured traffic is not available for a tool request; the numbers above are estimated or unverified as marked.
