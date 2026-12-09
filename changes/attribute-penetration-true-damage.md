## 2026-12-09

### Attribute blocks can add penetration and true damage

- The Attribute (stats) effect in the Add Operator tool gains three stats: true damage, DEF penetration and RES penetration, all entered as percentages. Penetration ignores that percent of the target's DEF/RES (capped at 100% in battle), and true damage adds extra true damage equal to that percent of the damage resolved, like the Ave Mujica rider; it applies to the holder's normal and skill damage, never to HP loss or elemental damage [src: `shared/attribute-blocks.js` ATTRIBUTE_STATS, `server/sim/content/garrisons/battle.js` installTrueDamageRider, `server/sim/attack/calculation.js` mitigate].
- All existing stats, the free choice of effect types, and saved-block round-trips are unchanged; blocks saved earlier keep compiling, and the new stats migrate back when an entry is re-edited [src: `shared/attribute-blocks.js` statsFromBb/blocksFromEffects].

Kind: player

Server cost:

| Measure | Typical | Worst case |
|---|---|---|
| Bandwidth out / in, per player | 0 / 0 MB/s (0 / 0 GB/day) during play [src: no per-match traffic added] | 0 / 0 MB/s (0 / 0 GB/day) [src: tooling only, no new client traffic] |
| Bandwidth out / in, per room (4 players) | 0 / 0 MB/s (0 / 0 GB/day) during play [src: no per-match traffic added] | 0 / 0 MB/s (0 / 0 GB/day) [src: tooling only] |
| Bandwidth out / in, 300 players | 0 / 0 MB/s (0 / 0 GB/day) [src: no per-match traffic added] | 0 / 0 MB/s (0 / 0 GB/day) [src: tooling only] |
| Server CPU | 0 % of one core [src: rider guard is a single mod check per damage output, no-op at 0] | < 1 % of one core with an authored true-damage operator hitting every attack [estimated: one extra resolved damage instance per hit] |
| Memory | 0 MB [src: no new per-battle state] | ~0.01 MB per authored record [estimated] |
| Disk | 0 MB/day [src: values persist inside the existing custom-operators entries] | 0 MB/day [src: same entries] |
| Bot budget | 0 ms/round [src: no bot code changed] | < 1 ms/round only if a bot-side authored operator carries the stat [estimated] |

- Cap: penetration clamps to 100% in the stat snapshot; the true-damage ratio is uncapped but bounded by the existing percent validation (<= 1000) [src: `server/sim/units.js` defIgnorePct/resIgnorePct clamp, `shared/attribute-blocks.js` ATTRIBUTE_LIMITS].
