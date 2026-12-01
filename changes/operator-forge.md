## 2026-11-24

### Operator Forge: add playable operators from the wiki

- Settings gains an *Add Operator* link that opens `/tools/add-operator.html`. It resolves an arknights.wiki.gg page
  to an official character, builds a normal + elite chess pair with the same helpers as `build-data.mjs`, downloads
  that operator's Spine/art and writes the data into the running server.
- The added operator becomes selectable in the shop of its tier after a page refresh and a new match; `/delete`
  removes one again. Everything is persisted in `data/custom-operators.json` and survives a `build-data` rebuild.
- Display names/descriptions are translated into the English and Vietnamese UI dictionaries and persisted in
  `data/custom-i18n.json`. They also get path-keyed game-text overlays (`data/i18n/forge.en.json`,
  `data/i18n/forge.vi.json`), so names, traits, skills, talents and modules appear translated like shipped operators.
  Android/APK packaging is not part of this fork.

Kind: internal

Server cost:

| Measure | Typical | Worst case |
|---|---|---|
| Bandwidth out / in, per player | 0 / 0 MB/s (0 / 0 GB/day) [src: the tool is used by the host, not by match clients] | 0 / 0 MB/s (0 / 0 GB/day) [src: same] |
| Bandwidth out / in, per room (4 players) | 0 / 0 MB/s (0 / 0 GB/day) [src: no WebSocket sends added] | 0 / 0 MB/s (0 / 0 GB/day) [src: same] |
| Bandwidth out / in, 300 players | 0 / 0 MB/s (0 / 0 GB/day) [src: per player × 300] | 0 / 0 MB/s (0 / 0 GB/day) [src: same] |
| Server CPU | 0.1 % of one core, only during a host preview/apply [unverified] | 1 % during an asset download and JSON merge [unverified] |
| Memory | 1 MB for the preview cache and route handler [unverified] | 8 MB for one built operator pair [unverified] |
| Disk | 0 MB/day when the tool is unused [src: server/operator-forge.js writes only on apply/delete] | ~10 MB per applied operator (art + JSON backups) [unverified] |
| Bot budget | 0 ms/round [src: no bot code changed] | 0 ms/round [src: same] |

- Cap: one operator per preview token, 15-minute preview TTL, a 64 KB request body and loopback/private (honouring
  `TRUST_PROXY`) or `OPERATOR_FORGE_TOKEN` write access [src: server/operator-forge.js].
- Switching to English or Vietnamese fetches one extra static overlay file per language (~1–20 KB for the operators
  added so far) [unverified]; matches send no extra WebSocket traffic [src: no protocol code changed].
- Estimated (not measured with the dev traffic meter): the endpoints are host-only and idle during matches.

Operator notes:

- Set `OPERATOR_FORGE_TOKEN` before exposing the server to the internet; writes are otherwise limited to
  loopback/private clients.
- Newly added operators need a game-page refresh and a new match to appear in the shop.
