## 2026-12-10

### Black Market add-on Alliance

- A new add-on Alliance, {name:blackMarketShip}, activates at 2 and 4 distinct operators across the field and bench [src: `tools/build-data.mjs blackMarketBond`, `server/sim/content/bonds/blackMarket.js`]. No operator carries it yet: the roster is assigned separately, so existing lineups and battles are unchanged.
- Its operators on the field gain stacks per match (up to 120): +3 per skill cast, +2 per 3 kills by them, +2 per 1200 damage they take. Every 10 stacks grants ATK, DEF and attack speed; at 40 and 80 stacks they take 10% less physical and arts damage, and at 80 stacks the first drop below half HP heals them once per battle [ASSUMED] user OK 2026-12-10.
- Selling one of its operators while it is active rolls the black market: funds (and sometimes an item) on a win, funds-then-LP on a failure, and once per match a shared jackpot or wipe — the [4] jackpot opens the whole item pool or the leading Alliance's operators, the [4] wipe takes everything you own but your funds and stacks.

Kind: player

Server cost:

| Measure | Typical | Worst case |
|---|---|---|
| Bandwidth out / in, per player | 0 / 0 MB/s (0 / 0 GB/day) [unverified] (no new messages; sale toasts reuse m.toast) | 0 / 0 MB/s (0 / 0 GB/day) [unverified] |
| Bandwidth out / in, per room (4 players) | 0 / 0 MB/s (0 / 0 GB/day) [unverified] | 0 / 0 MB/s (0 / 0 GB/day) [unverified] |
| Bandwidth out / in, 300 players | 0 / 0 MB/s (0 / 0 GB/day) [unverified] | 0 / 0 MB/s (0 / 0 GB/day) [unverified] |
| Server CPU | 0 % of one core [unverified] (no Black Market member fielded) | < 1 % of one core [estimated: a few hook checks per skill cast/kill/hit and one prep handler per sale] |
| Memory | 0 MB [unverified] (per-battle state only created for an active member) | ~0.01 MB per active player [estimated] |
| Disk | 0 MB/day [unverified] (no writes during play) | 0 MB/day [unverified] |
| Bot budget | 0 ms/round [unverified] (install returns early without an active member) | < 1 ms/round [estimated: bot sales resolve through the same sale dispatch] |

- Cap: stacks stop at 120 per match and the extreme sale outcomes fire at most once per match [src: `shared/blackMarket.js`, `server/sim/content/bonds/blackMarket.js`]; the build-data size guard moved from 6 MB to 7 MB because the fork's default data (custom operators plus this record) already exceeded it.
- No traffic measurement was run; CPU, memory and bot time are estimated [unverified].

News:

- point: {term:盟约} {name:blackMarketShip} joins as an add-on Alliance at [2] and [4], stacking power for its operators on the field
  zh: {term:盟约} {name:blackMarketShip}作为附属盟约加入，[2]/[4]激活，在场干员可叠层强化
  ja: {term:盟约} {name:blackMarketShip}が追加盟約として[2]/[4]で発動し、戦場のオペレーターが層を積んで強化される
  ko: {term:盟约} {name:blackMarketShip}이(가) 추가 맹약으로 [2]/[4]에 활성화되어 전장 오퍼레이터가 층을 쌓아 강화됨
  zh-TW: {term:盟约} {name:blackMarketShip}作為附屬盟約加入，[2]/[4]啟動，在場幹員可疊層強化
- point: Selling a {name:blackMarketShip} operator can pay out funds and items — or trigger a jackpot or a wipe that takes everything
  zh: 出售{name:blackMarketShip}幹員可能獲得資金與裝備，也可能觸發爆獎或清空一切
  ja: {name:blackMarketShip}オペレーターの売却で資金や装備が得られる一方、大当たりや全消去が発生することもある
  ko: {name:blackMarketShip} 오퍼레이터 판매 시 자금과 장비를 얻을 수도 있고, 잭팟이나 전부 소멸이 발생할 수도 있음
  zh-TW: 出售{name:blackMarketShip}幹員可能獲得資金與裝備，也可能觸發爆獎或清空一切
