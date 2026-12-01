## 2026-11-25

### Operator Forge can add battle voices from arknights.wiki.gg

- Hosts can now tick an optional box when adding an operator: the forge reads the operator's rendered
  `<Operator>/Dialogue` page on arknights.wiki.gg and downloads the real Ogg files behind its JP / CN / EN / KR
  voice buttons (and an extra native button when the page has one). The files are placed in the existing voice trees,
  so the game's current language selector and per-line Chinese fallback work for operators with a Chinese tree;
  English-only pages (Iana, Ash) fill only the EN tree and are listed/previewed/preloaded from that tree.
- Before: the forge downloaded art and game data only. A newly added operator with no shipped voice files had no battle
  lines.
- Retrieval is off by default; a missing dialogue page, network error or missing dub is a soft miss shown in the preview
  instead of failing the add. Deleting the operator removes only its retrieved `wiki-<digits>.ogg` lines and files;
  shipped voice lines stay.

Kind: internal

Server cost:

| Measure | Typical | Worst case |
|---|---|---|
| Bandwidth out / in, per player | 0 / 0 MB/s (0 / 0 GB/day) for rooms without a forge-added voiced operator [src: no voice file is referenced by the shipped manifests] | ~0.05 / 0 MB/s while a client first fetches one retrieved Ogg (~0.1 MB), then 0 after cache [unverified] |
| Bandwidth out / in, per room (4 players) | 0 / 0 MB/s (0 / 0 GB/day) [src: no WebSocket messages added] | ~0.2 / 0 MB/s if four players first fetch different lines at once [unverified] |
| Bandwidth out / in, 300 players | 0 / 0 MB/s (0 / 0 GB/day) [src: per player × 300] | ~15 / 0 MB/s if every player first fetches one retrieved line at once [unverified] |
| Server CPU | 0.1 % of one core during an opt-in host preview [unverified] | 1 % while parsing the dialogue HTML and merging the manifest [unverified] |
| Memory | 1 MB for the voice report and preview token [unverified] | 8 MB for the largest retrieved voice set [unverified] |
| Disk | 0 MB/day when the option is unused [src: tools/operator-forge.mjs only downloads on opt-in] | ~20 MB per added operator's retrieved voices, under ignored `public/assets/` [unverified] |
| Bot budget | 0 ms/round [src: no bot or simulation code changed] | 0 ms/round [src: same] |

- Cap: one dialogue-page fetch per opt-in preview, one local Ogg per dialogue row per dub, a 64 KB request body and a
  15-minute preview TTL; write endpoints stay loopback/private or `OPERATOR_FORGE_TOKEN`-gated
  [src: server/operator-forge.js, tools/operator-forge-voice.mjs].
- Estimated, not measured with the dev traffic meter: the retrieval itself is host-initiated during preview/apply;
  matches send no extra WebSocket traffic [src: no protocol code changed].
