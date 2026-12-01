## 2026-11-26

### Bond Forge: make your own alliance

- A new tool in Settings compiles a Vietnamese effect description into a structured alliance effect, saves the name, thresholds and icon, and adds the result to the Add Operator tool as a selectable alliance.
- Before: only the 23 shipped alliances could be selected. Now: locally authored alliances survive `build-data` and appear in the operator tool's options.
- Vietnamese and English are required; Japanese, Korean and Traditional Chinese can be filled in too. Icons can be uploaded or fetched from the wiki.
- The closed grammar now also covers RES, DEF/RES ignore, damage taken/dealt, SP gain on skill end or deployment, SP cost and summons. A summon must name a token already in `data/tokens.json` (chosen in the form); a written `+` / `-` (or *Giảm*) is kept as authored, unrecognised sentences are listed, never guessed, and a stated trigger/duration is preview text only — the executable code applies the numbers as persistent per-layer stats.
- Forge bonds now declare SEASON (*Liên minh cốt lõi / Core Alliance*) or REGULAR (*Liên minh phụ thêm / Add-on Alliance*). The Operator Forge's old Origin / Effect / Garrison group names are relabelled in Vietnamese (Core / Add-on Alliance, Attribute) without changing their behaviour, and the APK save-to-folder label now reads *Lưu APK vào thư mục* [src: `public/tools/add-operator.html`, language packs].
- Activation is no longer limited to two tiers: upward mode accepts any 2–16 authored counts, and exact mode takes one authored count N with the Solo-shaped ceiling (`count_threshold_downward` + `maxCount: N`) so it turns off above N [src: `data/bonds.json` soloShip, `server/match/bondsMeta.js:169-177`].
- The effect form has separate *Hiệu ứng chiến đấu* and *Hiệu ứng không chiến đấu* fields. Non-combat text compiles authored `Mỗi N lớp nhận … tiền / vật phẩm cùng cấp cửa hàng / nhân vật cùng cấp cửa hàng` milestones; they pay from persistent layers with no operator on the field, once per milestone [FORGE; sourced analogue `bond_layer_gain_coin`: `server/sim/content/bonds/addon/meta.js:45-67`]. Same-tier rewards use the current shop level [src: `server/match/effectsMeta.js:545,648-656`]. Two more sentences are now compiled and documented in the in-page syntax index, with every number taken from the author's text: *Bán nhân vật có X% xác suất nhận thêm N tiền. Mỗi lớp +Y% xác suất* rolls a layer-scaled chance on each sale (capped at 100 %, paid next round after prep ends), and *Hút máu X% theo sát thương gây ra. Mỗi lớp +Y%* heals the damage dealer for that share of the damage it actually deals. The forge uses its own effect keys, not the equipment/operator-Kit numbers [src: `server/sim/content/kits/ops/chess_char_5_06-etlchi.js:114`, `server/sim/professions.js:147-153`]. Both bind an auto-filled `{i:0%}` description index, so the card shows the layer-scaled value without a hand-entered number [FORGE].
- The closed grammar now also covers three probability forms, every number still taken from the author's text: *Bán nhân vật có X% xác suất nhận thêm N vật phẩm cùng cấp cửa hàng. Mỗi lớp +Y% xác suất* rolls on each sale and grants a random item of the current shop tier; *Mỗi lớp có X% xác suất tăng N% ATK* rolls once per layer (ATK / DEF / HP / ASPD / RES / DEF or RES ignore) and keeps the hits, never re-rolling a layer already decided when the buff refreshes; *Có X% xác suất ra đòn tất sát, gây N lần sát thương* (or ×N) multiplies attack damage on the `hit` hook [FORGE; sourced hooks: `server/sim/content/kits/ops/chess_char_4_06-kroos2.js:32-45`, `server/sim/content/bonds/addon/meta.js:142-144`]. Both sale forms, the stat chance and crit now bind auto-filled `{i:0%}` description indices like lifesteal [src: `docs/DATA.md` §3].
- New forge bonds keep `weight: 10` and enter the same core / add-on buckets as shipped bonds, so their pre-match ban chance is unchanged [src: `tools/bond-forge.mjs` buildRecord, `server/match/pool.js:41-50`].

Kind: player

Server cost:

| Measure | Typical | Worst case |
|---|---|---|
| Bandwidth out / in, per player | 0 / 0 MB/s (0 / 0 GB/day) during play [src: server/bond-forge.js API is tooling only] | 0.0001 / 0.00006 MB/s (0.009 / 0.005 GB/day) with one 4 MiB icon uploaded per day [estimated] |
| Bandwidth out / in, per room (4 players) | 0 / 0 MB/s (0 / 0 GB/day) [src: no per-match traffic] | 0.0004 / 0.00024 MB/s (0.035 / 0.021 GB/day) [estimated: four uploads] |
| Bandwidth out / in, 300 players | 0 / 0 MB/s (0 / 0 GB/day) [src: no per-match traffic] | 0.03 / 0.018 MB/s (2.6 / 1.6 GB/day) [estimated: one icon each] |
| Server CPU | 0 % of one core [src: server/sim/content/bonds/custom.js returns before `battleStore` when no Bond Forge record is active] | < 1 % of one core while writing a bond, with one active custom bond, or with one authored non-combat milestone [estimated: one extra hook pair, a `damageApplied` / `hit` / `onSold` callback per authored lifesteal / crit / sale effect, one roll per held layer at battle setup plus one per live layer gain for a stat chance, passive buff refresh per layer change, and a counter check on the shipped catch-up hooks] |
| Memory | 0 MB [src: no per-battle state without a custom bond] | ~8 MB for a request body, ~0.01 MB for one active custom bond's union record [estimated] |
| Disk | 0 MB/day [src: no writes during play] | 4 MB/day per created bond icon [src: tools/bond-forge.mjs 4 MiB icon cap] |
| Bot budget | 0 ms/round [src: custom.js early return when no Bond Forge record is active] | < 1 ms/round with one active custom bond [estimated: one hook callback per skill end / deploy / damage dealt / attack / sale, one stat-chance roll per held layer at setup and per newly gained layer, plus one counter check per authored non-combat milestone] |

- Cap: wiki icon proxy allows 12 requests/min per client, icons are at most 4 MiB, and writes are limited to private clients or a token [src: server/bond-forge.js rate limit and allowlist]; a summon's token must exist in `data/tokens.json` and its count is 1..16, a non-combat layer is 1..999 and each reward count is capped by `PLUGIN_GAIN_COUNT_MAX` [src: tools/bond-forge.mjs validateSpec, shared/plugins/limits.js]. Authored chances stay within 0..1 and a crit multiplier / stat-chance amount must be greater than 0 [src: tools/bond-forge.mjs validateSpec].
- Measured traffic is not available for a tool request; the numbers above are estimated or unverified as marked.

News:

- highlight: New {term:设置} tool: Bond Forge makes your own {term:盟约} (stats, SP, RES, summons) and adds it to {term:添加干员}
  zh: 新增{term:设置}工具：盟约工坊可制作自己的{term:盟约}（属性、SP、抗性、召唤），并加入{term:添加干员}
  ja: 新しい{term:设置}ツール：盟約工坊で独自の{term:盟约}（ステータス・SP・抵抗・召喚）を作り、{term:添加干员}に追加できます
  ko: 새로운 {term:设置} 도구:盟約工坊에서 나만의 {term:盟约}(능력치, SP, 저항, 소환)를 만들고 {term:添加干员}에 추가할 수 있습니다
  zh-TW: 新增{term:设置}工具：盟約工坊可製作自己的{term:盟约}（屬性、SP、抗性、召喚），並加入{term:添加干员}
- point: Bond Forge now labels Core / Add-on Alliances, supports exact operator counts and non-combat layer rewards
  zh: 盟约工坊现可标注核心/附加盟约，支持精确人数激活和非战斗层数奖励
  ja: 盟約工坊がコア/追加アライアンスを表示し、正確な人数での活性化と非戦闘の層数報酬に対応しました
  ko: 盟約工坊이 코어/추가 동맹을 표시하고 정확한 인원 활성화와 비전투 층수 보상을 지원합니다
  zh-TW: 盟約工坊現在可標示核心/附加聯盟，並支援精確人數激活與非戰鬥層數獎勵
- point: {term:盟约工坊} now compiles sell-chance and lifesteal sentences; the card fills the layer-scaled number for you
  zh: {term:盟约工坊}现可编译出售获奖概率与吸血效果，卡片自动填入随层数变化的数值
  ja: {term:盟约工坊}が出售時の確率報酬と吸血文をコンパイルし、層数に応じた数値を自動で表示します
  ko: {term:盟约工坊}에서 판매 확률 보상과 흡혈 문장을 컴파일하고 층수에 따른 수치를 자동으로 표시합니다
  zh-TW: {term:盟约工坊}現在可編譯出售獲獎機率與吸血效果，卡片自動填入隨層數變化的數值
- point: {term:盟约工坊} now compiles item sale chances, per-layer stat chances and crit multipliers
  zh: {term:盟约工坊}现可编译出售获得物品的机率、每层提升属性的机率与暴击倍率
  ja: {term:盟约工坊}がアイテム出售確率、層ごとの能力値上昇確率、クリティカル倍率をコンパイルできます
  ko: {term:盟约工坊}에서 아이템 판매 확률, 층별 능력치 상승 확률, 치명타 배율을 컴파일할 수 있습니다
  zh-TW: {term:盟约工坊}現在可編譯出售物品機率、每層提升屬性機率與暴擊倍率
