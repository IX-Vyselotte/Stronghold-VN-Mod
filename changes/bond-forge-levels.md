## 2026-11-27

### Bond Forge: write one effect per level

- Bond Forge effects can now be written per level. Three authored thresholds create exactly three level/effect pairs instead of one description; each level can describe its own effect in Vietnamese, and a blank level adds no effect.
- Reached levels are cumulative: a stronger effect includes the effects of the levels below it. Old single-description bond records remain readable.

Kind: player

Server cost:

| Measure | Typical | Worst case |
|---|---|---|
| Bandwidth out / in, per player | 0 / 0 MB/s (0 / 0 GB/day) during matches [src: no protocol code changed] | 0 / 0 MB/s (0 / 0 GB/day) [src: same] |
| Bandwidth out / in, per room (4 players) | 0 / 0 MB/s (0 / 0 GB/day) [src: no WebSocket sends added] | 0 / 0 MB/s (0 / 0 GB/day) [src: same] |
| Bandwidth out / in, 300 players | 0 / 0 MB/s (0 / 0 GB/day) [src: per player × 300] | 0 / 0 MB/s (0 / 0 GB/day) [src: same] |
| Server CPU | 0.1 % of one core, only on a host apply/delete [unverified] [estimated: one JSON file rewrite per apply] | 1 % while a pack scan rereads the language files [unverified] [estimated] |
| Memory | 1 MB for the extra tier payloads [unverified] [estimated] | 4 MB for one bond with three authored levels [unverified] [estimated] |
| Disk | 0 MB/day [unverified] [estimated: no logs added] | 0.02 MB per authored bond [unverified] [estimated] |
| Bot | 0 ms/round [unverified] [estimated: tier effects use the existing custom-bond handler] | 0 ms/round [unverified] [estimated: same] |

Cap: three authored level records per bond; no extra network traffic.
