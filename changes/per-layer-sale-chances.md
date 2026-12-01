## 2026-11-30

### Bond Forge: per-layer bonuses stay on probabilities

- Reunion now shows and applies the 10% / 30% critical-hit chances written on its card. The +0.1%-per-layer bonus raises those chances, not lifesteal.
- Before: a stale generated record showed 25% / 40% crit and put the per-layer step on lifesteal, so the card and the battle did not agree.
- Trader now compiles and settles every written sale chance: 100% coins, 50% a same-tier item, 50% a same-tier operator and 1% a tier-6 operator. One per-layer clause raises each chance; the 100% coin chance stays capped.
- The forge grammar now accepts several comma-separated sale rewards and an operator tier written as `cấp T`. Sentences it cannot read are still listed instead of guessed.

Kind: player

Server cost:

| Measure | Typical | Worst case |
|---|---|---|
| Bandwidth out / in, per player | 0 / 0 MB/s (0 / 0 GB/day) [unverified] (no new messages; the sale hook reads local bond data) | 0 / 0 MB/s (0 / 0 GB/day) [unverified] (all four grants use local ctx helpers) |
| Bandwidth out / in, per room (4 players) | 0 / 0 MB/s (0 / 0 GB/day) [unverified] | 0 / 0 MB/s (0 / 0 GB/day) [unverified] |
| Bandwidth out / in, 300 players | 0 / 0 MB/s (0 / 0 GB/day) [unverified] | 0 / 0 MB/s (0 / 0 GB/day) [unverified] |
| Server CPU | 0 % of one core [unverified] (no Bond Forge record active) | < 1 % of one core [unverified] (four extra roll/grant checks per sale with one active custom bond, estimated) |
| Memory | 0 MB [unverified] (no per-battle state without a custom bond) | ~0.01 MB [unverified] (one custom bond's union record, estimated) |
| Disk | 0 MB/day [unverified] (the settlement path writes no files) | 0 MB/day [unverified] |
| Bot budget | 0 ms/round [unverified] (early return when no Bond Forge record is active) | < 1 ms/round [unverified] (four local grant calls on a winning sale, estimated) |

- Cap: each authored chance stays within 0..1 [src: tools/bond-forge.mjs validateSpec] and one dispatch grants at most `PLUGIN_GAIN_COUNT_MAX` pieces [src: shared/plugins/limits.js].
- No traffic measurement was run; CPU, memory and bot time are estimated [unverified].

News:

- point: {term:盟约工坊} now raises every written sale chance per layer, without scaling lifesteal or plain stats
  zh: {term:盟约工坊}现会按层数提高每条写明的出售概率，不会影响吸血或普通属性
  ja: {term:盟约工坊}が書き込まれたすべての出售確率を層ごとに上げ、吸血や通常ステータスには影響しません
  ko: {term:盟约工坊}이 작성된 모든 판매 확률을 층마다 높이며, 흡혈이나 일반 스탯에는 영향을 주지 않습니다
  zh-TW: {term:盟约工坊}現在會按層數提高每條寫明的出售機率，不影響吸血或一般屬性
- point: {term:盟约工坊} now sells same-tier or fixed-tier operators from written chances, alongside coins and items
  zh: {term:盟约工坊}现可按写明的概率出售获得同等级或指定等级干员，以及资金和物品
  ja: {term:盟约工坊}が明示された確率で同ランク・固定ランクのオペレーター、資金、アイテムを得られます
  ko: {term:盟约工坊}이 명시된 확률로 같은 등급·고정 등급 오퍼레이터와 재화·아이템을 얻습니다
  zh-TW: {term:盟约工坊}現在可依寫明機率獲得同等级或指定等级干員，以及資金與物品
