## 2026-12-08

### Forge-made alliances now show their live numbers inside the effect sentence

- The Higashi alliance popup now interpolates its current values inline, like the shipped alliances: ASPD, damage dealt and DEF/RES ignore follow the current layer count, and tier 2 ASPD now stops at its written +150 cap instead of growing past it. Before, Higashi showed its base numbers in the sentence plus a separate "Current values" line whose damage read 0% and whose ASPD duplicated.
- The Bond Forge compiler now writes the display numbers behind damage-dealt, damage-taken and SP-cost placeholders, reads a written ASPD cap as a cap, and warns when a level's display sentence has no placeholder. New forge alliances therefore inline their numbers the same way; alliances not yet re-applied keep the separate summary line.
- Ave Mujica's tier 1 text no longer shows a literal `{10%}`: it now resolves its ATK bonus at the current layer count.
- Forge alliances' per-tier sentences now follow the interface language setting in every session: Vietnamese sessions no longer show the English tier text that leaked in through the fallback chain.

Kind: player

Server cost: none
