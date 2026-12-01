## 2026-11-24

### Wiki data import tool for custom operators

- A link in Settings opens a browser tool that reads an operator page from arknights.wiki.gg and drafts a custom
  card: identity, stats, ranges, talents, skills and modules, each value marked with its source.
- Hosts fill what the wiki cannot tell us — bond, garrison, tier, mode stats, skill bb/trigger, asset ids and a
  dated source note — validate the draft and download JSON for the build script. Nothing writes `data/*.json`.
- The page reads through one narrow same-origin GET route fixed to the wiki's public API (12 requests/minute/IP).

Kind: internal

Server cost:

| Measure | Typical | Worst case |
|---|---|---|
| Bandwidth out / in, per player (one tool user, one extraction) | 0.06 / 0.001 MB per extraction; ~0.0001 / 0.000002 MB/s (0.009 / 0.0002 GB/day) [unverified] | 0.012 / 0.0002 MB/s at the rate cap [unverified] |
| Bandwidth out / in, per room (4 players) | 0.0004 / 0.000008 MB/s (the tool is used outside a match) [unverified] | 0.048 / 0.0008 MB/s if all four extract at the cap [unverified] |
| Bandwidth out / in, 300 players | 0.03 / 0.0006 MB/s (2.6 / 0.05 GB/day) [unverified] | 3.6 / 0.06 MB/s (311 / 5 GB/day) [unverified] |
| Server CPU | 0.5 % of one core for a short JSON parse [unverified] | 2 % for two 2 MB bodies at once [unverified] |
| Memory | 1 MB per in-flight extraction [unverified] | 4 MB (two capped bodies) [unverified] |
| Disk | 0 MB/day [src: server/http/wikiProxy.js writes nothing] | 0 MB/day |
| Bot budget | 0 ms/round [src: no bot code changed] | 0 ms/round |

- Cap: 12 requests per IP per minute, two fixed GET URLs, 2 MB body cap and a 15 s timeout per fetch [src: server/http/wikiProxy.js].
- Estimated, not measured with `tools/traffic-report.mjs`: this route is never used during a match, so the dev match meter does not see it.
