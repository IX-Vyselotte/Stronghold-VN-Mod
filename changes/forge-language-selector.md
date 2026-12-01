## 2026-11-27

### Forge tools: honour the selected interface language

- The Bond Forge language dropdown now loads and remembers the chosen pack through `switchLang` instead of only flipping the in-memory language; `中文` is selectable as well, and the link to the Operator Forge carries the same choice.
- The Operator Forge gained the same dropdown. Switching language redraws the tier, skill and module options, the authoritative alliance selector, the preview dictionary, the compiled preview and the added-operator list, so preview names and labels no longer stay in English. The two tools link to each other with the chosen language.
- Bond summon token names are redrawn from the localized token data, and the dynamic preview labels (tier, level, index, prefab, active state, filename, IDs, assets) go through the five language packs.

Kind: internal

Server cost:

| Measure | Typical | Worst case |
|---|---|---|
| Bandwidth out / in, per player | 0 / 0 MB/s (0 / 0 GB/day) [unverified] [estimated: one existing static language-pack fetch on switch] | 0 / 0 MB/s (0 / 0 GB/day) [unverified] [estimated: same] |
| Bandwidth out / in, per room (4 players) | 0 / 0 MB/s (0 / 0 GB/day) [unverified] [estimated: no match traffic changed] | 0 / 0 MB/s (0 / 0 GB/day) [unverified] [estimated: same] |
| Bandwidth out / in, 300 players | 0 / 0 MB/s (0 / 0 GB/day) [unverified] [estimated: no new per-player traffic] | 0 / 0 MB/s (0 / 0 GB/day) [unverified] [estimated: same] |
| Server CPU | 0 % of one core [unverified] [estimated: no server code changed] | 0 % of one core [unverified] [estimated: same] |
| Memory | 0 MB [unverified] [estimated: browser-only change] | 0 MB [unverified] [estimated: same] |
| Disk | 0 MB/day [unverified] [estimated: no writes added] | 0 MB/day [unverified] [estimated: same] |
| Bot | 0 ms/round [unverified] [estimated: no simulation code changed] | 0 ms/round [unverified] [estimated: same] |

Cap: one extra language-pack download per tool language switch; no match data, server writes or bot work.
