## 2026-12-09

### More Attribute-block combinations now save and apply

- In the Add Operator tool, three more combinations can now be saved for real instead of only previewed with a warning: stats tenacity on kills (authored as the kill counter), stats granted when a skill activates (and only on the first activation if so chosen), and bonus funds granted at the end of the Rest Phase into the next Rest Phase. Immediate funds at Rest Phase end stay refused, because they would be wiped as the prep ends [src: `shared/attribute-blocks.js` ATTRIBUTE_TRIGGERS/compileGarrisonBlocks, `server/sim/content/garrisons/battle.js` act1autochess_gar_event_useskill].
- Saved entries using these combinations re-open in the editor as equivalent blocks; all other combinations keep their previous behavior and validation [src: `shared/attribute-blocks.js` blocksFromEffects].

Kind: player

Server cost:

| Measure | Typical | Worst case |
|---|---|---|
| Bandwidth out / in, per player | 0 / 0 MB/s (0 / 0 GB/day) during play [src: no per-match traffic added] | 0 / 0 MB/s (0 / 0 GB/day) [src: tooling only, no new client traffic] |
| Bandwidth out / in, per room (4 players) | 0 / 0 MB/s (0 / 0 GB/day) during play [src: no per-match traffic added] | 0 / 0 MB/s (0 / 0 GB/day) [src: tooling only] |
| Bandwidth out / in, 300 players | 0 / 0 MB/s (0 / 0 GB/day) [src: no per-match traffic added] | 0 / 0 MB/s (0 / 0 GB/day) [src: tooling only] |
| Server CPU | 0 % of one core [src: prepEnd funds reuse the shipped SERVER_ONCE_GOLD handler; skill-stat branch only runs for authored records] | < 1 % of one core with an authored skill-stat operator [estimated: one passive buff recompute per skill activation] |
| Memory | 0 MB [src: no new per-battle state beyond two flags on the record] | ~0.01 MB per authored record [estimated] |
| Disk | 0 MB/day [src: blocks persist inside the existing custom-operators entries] | 0 MB/day [src: same entries] |
| Bot budget | 0 ms/round [src: no bot code changed] | < 1 ms/round only if a bot-side authored operator uses the new combinations [estimated] |

- Cap: at most 8 attribute blocks per operator, as before [src: `shared/attribute-blocks.js` ATTRIBUTE_LIMITS].
