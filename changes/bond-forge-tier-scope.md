## 2026-12-01

### Bond Forge scopes each alliance tier

- Authors can set each tier to affect alliance members or every deployed Operator. A separate live description can use the values calculated for that tier and the current layer count.
- Before: every tier targeted alliance members and the current effect panel reused the compiler sentence as its description.
- Operator Forge and Bond Forge also fix labels skipped by dynamic translation lookup and fill missing official-operator list translations in all five language packs.

Kind: player

Server cost:

| Measure | Typical | Worst case |
|---|---|---|
| Bandwidth out / in, per player | 0 / 0 MB/s (0 / 0 GB/day) [src: docs/design/network.md §14; no protocol fields added] | 0 / 0 MB/s (0 / 0 GB/day) [src: same] |
| Bandwidth out / in, per room (4 players) | 0 / 0 MB/s (0 / 0 GB/day) [src: same] | 0 / 0 MB/s (0 / 0 GB/day) [src: same] |
| Bandwidth out / in, 300 players | 0 / 0 MB/s (0 / 0 GB/day) [src: same] | 0 / 0 MB/s (0 / 0 GB/day) [src: same] |
| Server CPU, per player | 0 % of one core with no active Bond Forge effect [unverified] | <1 % of one core per active custom alliance during a battle [unverified] |
| Server CPU, per room (4 players) | 0 % of one core [unverified] | <4 % of one core for one active custom alliance per player [unverified] |
| Server CPU, 300 players | 0 % of one core [unverified] | <300 % of one core for one active custom alliance per player [unverified] |
| Memory, per player | 0 MB with no active Bond Forge effect [unverified] | <0.1 MB per active custom alliance battle state [unverified] |
| Memory, per room (4 players) | 0 MB [unverified] | <0.4 MB for one active custom alliance per player [unverified] |
| Memory, 300 players | 0 MB [unverified] | <30 MB for one active custom alliance per player [unverified] |
| Disk, per player | 0 MB/day [src: server/sim/content/bonds/custom.js writes no files] | 0 MB/day [src: same] |
| Disk, per room (4 players) | 0 MB/day [src: same] | 0 MB/day [src: same] |
| Disk, 300 players | 0 MB/day [src: same] | 0 MB/day [src: same] |
| Bot budget, per player | 0 ms/round with no active custom effect [unverified] | <1 ms/round per server-simulated field with an active custom effect [unverified] |
| Bot budget, per room (4 players) | 0 ms/round [unverified] | <4 ms/round for one active custom alliance per field [unverified] |
| Bot budget, 300 players | 0 ms/round [unverified] | <300 ms/round for one active custom alliance per field [unverified] |

- Cap: per alliance, at most 16 validated tiers [src: tools/bond-forge.mjs validateSpec]; each refresh walks the current battle operator list [src: server/sim/content/support/index.js `playerOps`].
- Estimated, not measured with the dev traffic meter. CPU, memory and bot time are unverified estimates; the protocol and disk paths are unchanged.

News:

- point: {term:盟约工坊} can now set the effect scope and live description separately for every alliance tier
  zh: {term:盟约工坊}现在可以为每级盟约分别设置效果范围和实时效果说明
  ja: {term:盟约工坊}で盟約の各段階に効果範囲とリアルタイムの効果説明を個別に設定できるようになりました
  ko: {term:盟约工坊}에서 동맹 단계별 효과 범위와 실시간 효과 설명을 따로 설정할 수 있습니다
  zh-TW: {term:盟约工坊}現在可以為每級盟約分別設定效果範圍與即時效果說明
