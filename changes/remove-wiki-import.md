## 2026-11-24

### Remove the Character Data Import draft tool

- The Settings *Character Data Import* link, `/tools/wiki-import.html`, its browser-side wikitext parser and the
  read-only `/tools/wiki` proxy are gone. The tool only exported draft JSON to the host's computer and never wrote
  `data/*.json`; no generated data remains in this checkout.
- Operator Forge (`/tools/add-operator.html`) stays: it creates playable operators and writes `data/custom-operators.json`
  / `data/custom-i18n.json`.

Kind: internal

Server cost:

| Measure | Typical | Worst case |
|---|---|---|
| Bandwidth out / in, per player | 0 / 0 MB/s (0 / 0 GB/day) [src: the importer's only HTTP route was removed] | 0 / 0 MB/s (0 / 0 GB/day) [src: same] |
| Bandwidth out / in, per room (4 players) | 0 / 0 MB/s (0 / 0 GB/day) [src: no route, no WebSocket sends] | 0 / 0 MB/s (0 / 0 GB/day) [src: same] |
| Bandwidth out / in, 300 players | 0 / 0 MB/s (0 / 0 GB/day) [src: per player × 300] | 0 / 0 MB/s (0 / 0 GB/day) [src: same] |
| Server CPU | 0 % of one core [src: the proxy's JSON parsing and fetch no longer run] | 0 % [src: same] |
| Memory | 0 MB [src: the proxy handler and its per-IP limiter were removed] | 0 MB [src: same] |
| Disk | 0 MB/day [src: the importer never wrote `data/*.json`] | 0 MB/day [src: same] |
| Bot budget | 0 ms/round [src: no bot code changed] | 0 ms/round [src: same] |

- Cap: none — `/tools/wiki`, its two fixed upstream GETs, 2 MB body limit [unverified], 15 s timeout [unverified] and
  12 requests/minute/IP [unverified] limiter were removed with `server/http/wikiProxy.js`.
- Estimated (not measured with the dev traffic meter): the removed route was host-tool traffic, not match traffic.
