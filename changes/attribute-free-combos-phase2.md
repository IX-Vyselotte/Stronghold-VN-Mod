## 2026-12-09

### Attribute blocks gain three more saveable combinations

- In the Add Operator tool, stats can now also be authored on the “when obtained” and “rest phase ends” triggers, and alliance layers can be authored on the fixed battle-start trigger: the layer grant applies once when the operator first deploys in a battle. Rest-phase-end stats apply fixed from the next battle; obtained stats grow with the listed alliances' accumulated layer gains [src: `shared/attribute-blocks.js` ATTRIBUTE_TRIGGERS/compileGarrisonBlocks, `server/sim/content/garrisons/battle.js` forge_gar_event_deploy_layers].
- Battle-start funds stay unimplemented (no battle-side funds path exists), and the previously refused combinations (sold rewards off the sell trigger, stats on sell, layers granted by layer counts) stay refused [src: `shared/attribute-blocks.js` effectSupportedByTrigger].
- Entries using the new combinations re-open as equivalent blocks, as before [src: `shared/attribute-blocks.js` blocksFromEffects].

Kind: player

Server cost:

| Measure | Typical | Worst case |
|---|---|---|
| Bandwidth out / in, per player | 0 / 0 MB/s (0 / 0 GB/day) during play [src: no per-match traffic added] | 0 / 0 MB/s (0 / 0 GB/day) [src: tooling only, no new client traffic] |
| Bandwidth out / in, per room (4 players) | 0 / 0 MB/s (0 / 0 GB/day) during play [src: no per-match traffic added] | 0 / 0 MB/s (0 / 0 GB/day) [src: tooling only] |
| Bandwidth out / in, 300 players | 0 / 0 MB/s (0 / 0 GB/day) [src: no per-match traffic added] | 0 / 0 MB/s (0 / 0 GB/day) [src: tooling only] |
| Server CPU | 0 % of one core [src: only a once-per-battle deploy hook for authored records; other two combos reuse existing readers] | < 1 % of one core with an authored deploy-layers operator [estimated: one layer grant per battle] |
| Memory | 0 MB [src: no new per-battle state beyond one flag on the record] | ~0.01 MB per authored record [estimated] |
| Disk | 0 MB/day [src: blocks persist inside the existing custom-operators entries] | 0 MB/day [src: same entries] |
| Bot budget | 0 ms/round [src: no bot code changed] | < 1 ms/round only if a bot-side authored operator uses the new combinations [estimated] |

- Cap: at most 8 attribute blocks per operator, as before [src: `shared/attribute-blocks.js` ATTRIBUTE_LIMITS].
