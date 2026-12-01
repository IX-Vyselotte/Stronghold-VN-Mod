## 2026-11-26

### Remove solo bond customization

- Removed the solo-only bond on/off toggle and bond customization data, including custom layer maps and live bond overrides, from settings, room/create protocol, match handling, UI, tests, and docs.

Kind: internal

Server cost:

| Measure | Typical | Worst case |
|---|---:|---:|
| Bandwidth out / in, per player | 0 / 0 MB/s (0 / 0 GB/day) [src: removed feature paths only] | 0 / 0 MB/s (0 / 0 GB/day) [src: removed feature paths only] |
| Bandwidth out / in, per room | 0 / 0 MB/s [src: removed fields and handlers] | 0 / 0 MB/s [src: removed fields and handlers] |
| Bandwidth out / in, 300 players | 0 / 0 MB/s (0 / 0 GB/day) [src: removed fields and handlers] | 0 / 0 MB/s (0 / 0 GB/day) [src: removed fields and handlers] |
| Server CPU | 0 % of one core [unverified] | 0 % of one core [unverified] |
| Memory | 0 MB [unverified] | 0 MB [unverified] |
| Disk | 0 MB/day [src: no disk writes added or removed persistence] | 0 MB/day [src: no disk writes added or removed persistence] |
| Bot budget | 0 ms/round [src: no bot logic changed] | 0 ms/round [src: no bot logic changed] |

- Cap: no new runtime cap; removed bond customization payloads/handlers.
- Estimated from code removal; no dev traffic meter run.
