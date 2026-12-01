## 2026-11-24

### Solo mode options in Settings

- Settings has a new 「单人模式选项」 section with 无限资金, 无限部署, 启用盟约 and 盟约层数.
- Infinite funds: buying, refreshing and upgrading cost nothing and the purse is not cleared at the end of prep.
- Unlimited deployment: no cap and no tile-class restriction; operators and summons can be placed anywhere on the board, while a summon's own range rule still applies.
- Covenant options: switch every covenant off, or set a stack count above 0 to have every covenant active at that many stacks. 0 keeps the normal rules.
- Before: none of these existed; every match followed the official economy, deployment and covenant rules.
- The options are saved in this browser and affect only solo simulations created after they are changed. Alliance simulations and matches already running are never touched.

Kind: player

Server cost:

| Measure | Typical | Worst case |
|---|---|---|
| Bandwidth out / in, per player | +0.000001 / 0 MB/s (+0.00001 / 0 GB/day) [unverified] | +0.00001 / 0 MB/s (+0.0001 / 0 GB/day) [unverified] |
| Bandwidth out / in, per room (a solo room seats one human) | +0.000001 / 0 MB/s [unverified] | +0.00001 / 0 MB/s [unverified] |
| Bandwidth out / in, 300 players | +0.0003 / 0 MB/s (+0.003 / 0 GB/day) [unverified] | +0.003 / 0 MB/s (+0.03 / 0 GB/day) [unverified] |
| Server CPU | 0 % of one core [unverified] | <0.1 % of one core [unverified] |
| Memory | <0.1 MB [unverified] | 0.5 MB [unverified] |
| Disk | 0 MB/day [src: server/lobby.js:1220 stores fields in memory only] | 0 MB/day |
| Bot budget | 0 ms/round [src: no bot code changed] | 0 ms/round |

- Cap: at most four small optional fields on a solo room's state and match opts, sent once at create / match start, with no new periodic send [src: server/lobby.js:611, server/lobby.js:2621].
- Estimated from the added field sizes; the dev traffic meter was not run in this branch.

News:

- point: {term:单人模式选项} are now in Settings: {term:无限资金}, {term:无限部署}, {term:启用盟约} and {term:盟约层数}, for newly created solo simulations only
  zh: 设置新增{term:单人模式选项}：{term:无限资金}、{term:无限部署}、{term:启用盟约}与{term:盟约层数}，仅对新建的独立模拟生效
  ja: 設定に{term:单人模式选项}を追加：{term:无限资金}、{term:无限部署}、{term:启用盟约}、{term:盟约层数}。新しく作成するソロシミュレーションのみに適用されます
  ko: 설정에 {term:单人模式选项}를 추가했습니다: {term:无限资金}, {term:无限部署}, {term:启用盟约}, {term:盟约层数}. 새로 만든 솔로 시뮬레이션에만 적용됩니다
  zh-TW: 設定新增{term:单人模式选项}：{term:无限资金}、{term:无限部署}、{term:启用盟约}與{term:盟约层数}，僅對新建的獨立模擬生效
