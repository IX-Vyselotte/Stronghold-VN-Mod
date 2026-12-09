## 2026-12-07

### Higashi sample alliance in the Bond Forge

- A new sample core alliance, Higashi, can be authored in the Bond Forge and selected for operators: it activates at 3 and 6 operators on the board, grants attack speed per alliance stack (the top tier caps the bonus), extra damage dealt and, at 6, DEF/RES ignore per stack [src: `data/custom-bonds.json` bond_x_bf_higashi_one, `server/sim/content/bonds/custom.js` forgeMods]. The sample numbers are placeholders for testing the pipeline [ASSUMED] user OK 2026-12-07, and in this sample the damage bonus applies unconditionally rather than only against low-HP enemies [ASSUMED] user OK 2026-12-07.
- Kazema is the sample Higashi operator: the shipped operator now also counts for Higashi and carries an Attribute that grants attack speed for every 5 Higashi stacks [src: `data/custom-operators.json` shippedReplacements chess_char_2_11_a, `server/sim/content/garrisons/battle.js` attrByBond reader].
- Before: a forge core bond always saved an empty nation list, and rebuilding the shared forge translation overlay from the Operator Forge dropped Bond Forge translations. Now the authored nation list (`powerIdList`) is kept, and the shared overlay deep-merges per record so neither tool loses the other's strings [src: `tools/bond-forge.mjs` validateSpec/buildRecord, `tools/operator-forge-i18n.mjs` mergeForgeDataOverlays].
- Bond Forge sentences can now write flat ASPD points (`ASPD +12`, per-layer decimals included) and decimal per-layer DEF/RES ignore, and a bond payload can cap its ASPD bonus with `aspd_cap` [src: `public/tools/bond-effect-compiler.js` actionOf, `server/sim/content/bonds/custom.js` forgeMods].

Kind: player

Server cost:

| Measure | Typical | Worst case |
|---|---|---|
| Bandwidth out / in, per player | 0 / 0 MB/s (0 / 0 GB/day) during play [src: no per-match traffic added] | 0.0001 / 0.00006 MB/s (0.009 / 0.005 GB/day) with one 4 MiB icon uploaded per day [estimated] |
| Bandwidth out / in, per room (4 players) | 0 / 0 MB/s (0 / 0 GB/day) [src: no per-match traffic added] | 0.0004 / 0.00024 MB/s (0.035 / 0.021 GB/day) [estimated: four uploads] |
| Bandwidth out / in, 300 players | 0 / 0 MB/s (0 / 0 GB/day) [src: no per-match traffic added] | 0.03 / 0.018 MB/s (2.6 / 1.6 GB/day) [estimated: one icon each] |
| Server CPU | 0 % of one core [src: server/sim/content/bonds/custom.js returns before battleStore when no Bond Forge record is active] | < 1 % of one core with one active custom bond [estimated: one passive buff refresh per layer change] |
| Memory | 0 MB [src: no per-battle state without a custom bond] | ~0.01 MB for one active custom bond union record [estimated] |
| Disk | 0 MB/day [src: no writes during play] | 4 MB/day per created bond icon [src: tools/bond-forge.mjs 4 MiB icon cap] |
| Bot budget | 0 ms/round [src: custom.js early return when no Bond Forge record is active] | < 1 ms/round with one active custom bond [estimated: passive refresh per layer change] |

- Cap: icons are at most 4 MiB and writes are limited to private clients or a token [src: server/bond-forge.js rate limit and allowlist]; the ASPD bonus of a capped tier never exceeds its authored `aspd_cap` [src: server/sim/content/bonds/custom.js forgeMods].
- Measured traffic is not available for a tool request; the numbers above are estimated or unverified as marked.
