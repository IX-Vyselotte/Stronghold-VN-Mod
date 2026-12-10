## 2026-12-10

### Load optional Forge APIs on demand

- Initialize each Forge API only when its own route is requested, sharing the pending import across concurrent requests.
- Return a diagnostic service-unavailable response when a Forge source dependency is missing, while allowing the game server to start. Other import errors follow the existing error handler.

Kind: internal

Server cost:

These are incremental costs of the route wrappers, excluding the existing Forge tools and ordinary HTTP processing. The typical workload below is one ordinary HTTP request per player per second; the worst sampled workload estimate uses ten. These are accounting scenarios, not new gameplay rates or a throughput guarantee. [src: server/http/lazyTools.js:8-31; local synthetic Node v24.21.0 benchmark, 2026-12-10]

| Measure | Typical | Worst sampled workload estimate |
|---|---|---|
| Bandwidth out / in, per player, per room and 300 players | 0 / 0 MB/s added, 0 / 0 GB/day added | 0 / 0 MB/s added, 0 / 0 GB/day added for ordinary game requests [src: server/http/lazyTools.js:28-30; no payload changes outside the Forge prefix] |
| Server CPU, per player | 0.000063% of one core | 0.00079% of one core [src: local benchmark 2026-12-10: median 0.63 microseconds/request, largest sample 0.79 microseconds/request; estimated at the stated workloads] |
| Server CPU, per room with four players | 0.000252% of one core | 0.00316% of one core [src: per-player estimate multiplied by four] |
| Server CPU, 300 players | 0.0189% of one core | 0.237% of one core [src: per-player estimate multiplied by 300] |
| Memory, per player / per room | 0 / 0 MB of per-player or per-room state | 0 / 0 MB of per-player or per-room state [src: server/http/lazyTools.js:8-31; wrappers retain no player or room data] |
| Memory, shared by 300 players in one server | 0.000616 MB retained for the two wrappers | 0.001 MB rounded estimate for the two wrappers, excluding already-existing Forge modules [src: local benchmark 2026-12-10: 615.86576 bytes/pair, retained heap averaged over 50000 pairs] |
| Disk, per player, per room and 300 players | 0 MB/day added | 0 MB/day added [src: server/http/lazyTools.js:1-32; no file writes] |
| Bot budget, per player, per room and 300 players | 0 ms/round added | 0 ms/round added [src: server/index.js:261-278; HTTP routing only, no bot or simulation changes] |

- Cap: two wrappers per server and one cached import attempt per Forge; fixed prefix checks per HTTP request, no added timers, retry queue, player state or room state. The observed CPU samples are not a hard wall-clock bound. [src: server/index.js:261-278; server/http/lazyTools.js:8-31]
- Measured locally with nine samples of 100000 ordinary-route calls after warm-up. Aggregate CPU is estimated from those measurements; normal game WebSocket payloads are unchanged. [src: local synthetic benchmark, 2026-12-10; server/http/lazyTools.js:28-30]
