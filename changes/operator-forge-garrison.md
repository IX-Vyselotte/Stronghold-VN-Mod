## 2026-11-28

### Operator Forge: write your own Garrison / Attribute effects

- The Add Operator form now accepts an authored Vietnamese Garrison / Attribute effect. Each written rule is compiled into a real garrison effect with the author's own numbers and percentages; a blank box adds no effect.
- The alliance link is chosen from the Add Operator tool's authoritative alliance list. A hand-written alliance or bond id is rejected rather than guessed. Unknown sentences are listed in the preview and never silently turned into a gameplay effect.
- Authored rules can add an alliance's activation layer without requiring activation, raise ATK/HP/DEF in battle, or scale ATK/HP/DEF by an authored number of alliance layers. The tool shows the compiled rule text before applying it.
- The Vietnamese sentence is kept as the visible garrison text in the Vietnamese data overlay; the canonical Chinese description drives the battle simulator and the other four language overlays follow the normal translation path keyed by that canonical label. Authored effects survive `build-data` and are removed with the operator.
- The ticked shipped garrisons and the authored sentences are now one `Thuộc tính` field / one `garrisonSpec: { picked, text, alliances, allianceLines, alliance, label }` in the UI, preview, persistence and API. `allianceLines` keeps one id set per written line, so a paste for several alliances is not flattened into one guess. Old flat `garrisons` / `garrisonText` / `garrisonAlliance` / `garrisonLabel` callers are normalised into it, so old tokens and CLI flags keep working.
- Added a practical guide with worked examples from shipped records, the field mapping (`desc`/`descRaw`, `eventType`, `effectType`, `bb`/`bbStr`, `owners`, `forgeText`) and the exact validation rules: docs/FORGE_THUOC_TINH.md. It lists the shipped-style patterns plus the older Forge grammar still readable for saved operators, and marks every other case as "tick a shipped record".
- A Vietnamese-only **Attribute translation** panel is now the only authored-Attribute input. It sits before the self-selected shipped records; the old free-text and typed-label boxes were removed. It resolves alliance names from the already-loaded authoritative list, reports ambiguous names instead of guessing, shows the exact record each line produces, and lets the alliance dropdown disambiguate a duplicate name. Its labels and status lines follow the selected interface language.
- The translator now accepts sentences written like the shipped Attribute translations, not only the old Forge grammar: `<When obtained> +N Tầng cho Liên minh [X] …`, `+N% ATK và HP`, `Cứ mỗi M Tầng … Đặc vụ này nhận +N% ATK` and `+N ASPD`. Every number still comes from the sentence; the alliance ids come only from `/meta`. Each line keeps its own resolved ids, so a paste spanning several alliances is not flattened into one guessed set. Unsupported lines (for example a shipped `conditionkey` trigger or a multi-clause line) still ask the author to tick a shipped record instead of inventing a handler.
- Fixed authored garrison ids so three written rules produce `_01`, `_02`, `_03` instead of `_01`, `_11`, `_21` (array indices were concatenated as strings). Shipped normal/elite garrison variants (`_a` / `_b`) are kept in sync on an edit.
- Authored Attributes now follow the selected interface language in all five packs (`en`, `vi`, `ja`, `ko`, `zh-TW`): adding, editing, previewing, switching language and reopening the detail panel all use the same dictionary. Vietnamese keeps the player's exact sentence; the canonical Chinese label is only the key used to find the other translations. Shipped-operator previews request only those authored labels, so an edit never copies unrelated interface strings into the operator overlay.
- Added consumed-metric translator variables for funds spent this round, refreshes this round, defeated enemies adding Alliance layers, and accumulated Alliance layers adding HP/SP recovery per second. Their handlers and fields come from shipped garrison records (`garrison_121_a`, `garrison_122_a`, `garrison_38_a`, `garrison_84_a`); every number still comes from the authored sentence. The kill-to-layer variable accepts the shipped `bị đánh bại` / `bị tiêu diệt` wording and the author's `đã tiêu diệt`, with or without the `Khi vào trận` prefix, but still maps only to the shipped handler.
- Added Forge-only counter effects: actual HP lost or defeated enemies can add an authored ATK/HP/DEF % or ASPD increase, or HP lost can add Alliance layers. A stat increase may be temporary; dealing or taking damage refreshes it, and it is removed after the authored number of seconds without either. [ASSUMED] user OK 2026-11-28: no official Forge garrison record covers these combinations; every number still comes from the authored sentence, and malformed lines are rejected with a specific reason.
- The five-language data overlays and interface entries now have a reproducible regeneration command (`npm run forge:i18n`) instead of only being written during a live apply. A re-run keeps existing translations and replaces stale garrison leaves, including those from shipped-operator edits.
- Both Forge pages now show a localized writing guide for the new counter Attribute syntax. The two pages share the same examples and carry the selected language through their cross-links, so the explanation always follows the interface language while the authored examples stay Vietnamese.
- The HP-lost / kill counter sentences are now native Bond Forge fields, not a link-only Operator Forge trick. The combat field compiles them with the same shared grammar; counter-to-layer names resolve only through `/api/bond-forge/meta` (or the bond currently being authored), and a duplicate name is settled by the new alliance dropdown. The writer rejects hand-typed ids, invented numbers and malformed lines; one sentence still produces exactly one authored effect. [ASSUMED] user OK 2026-11-28: the Forge-only runtime stacks ATK/HP/DEF % or ASPD per member or adds Alliance layers through the shipped layer-gain path, with temporary gains refreshed by dealing/taking damage and removed after the authored idle seconds.
- Both Forges can now scale an authored ATK/HP/DEF % or flat ASPD bonus by Alliance layers. `Cứ mỗi N tầng Liên minh [Tên] …` keeps the shipped live-layer reader; `Sau mỗi vòng … được cộng thêm trong vòng này / vĩnh viễn` and `Khi vào trận … được cộng thêm trong trận` add Forge-only round, permanent and in-battle variables. The guide and five UI packs explain all four meanings, a round-gain sentence without a duration is rejected, and one sentence still produces one effect / record. [ASSUMED] user OK 2026-11-28: no shipped record covers stat scaling by layers gained after a round or battle; every step, value and Alliance id comes from the authored sentence and authoritative data.
- The Attribute translator now also accepts the sourced rest-phase active-layer grant, skill-start and first-activation layer grants, flat natural SP recovery, and the two sold-record grants. Their record shapes and metadata come from `garrison_69_a`, `garrison_43_a` / `garrison_42_a`, `garrison_08_a` and `garrison_120_a` / `garrison_21_a`; every number still comes from the authored sentence. The five-language guide now separates these sourced forms from Forge-only counters and from triggers that must still use a ticked record.
- Bond Forge now lets the author choose whether tiered effects accumulate across every reached Alliance tier or use only the highest reached tier. The choice is stored with the bond, stays selected when editing, and is applied by both the battle installer and the card text; old bonds without the field remain cumulative.
- Editing a shipped operator now restores its authored Vietnamese Attribute from the saved Forge garrison records and leaves the generated ids unticked, so clearing the textarea really removes those effects instead of keeping stale ticks. The status line now says tier, alliances and Attribute can change; the ids, art, skill and voices stay untouched.
- Updating a shipped operator now saves a full replacement record instead of patching only a few fields. Its first pre-edit state is kept separately under `custom.shippedOriginals`, and the shipped row shows a localized **撤销更新** action that restores that original and deletes the replacement. Rebuilding game data re-applies saved replacements, so a rebuild cannot silently restore the shipped tier, alliances or Attribute; Forge-added operators keep their own add/edit/delete flow.
- The added-operator, shipped-operator and added-alliance lists now have localized collapse buttons. The state is UI-only and survives filtering and language redraws.
- Editing a {term:盟约工坊} alliance no longer removes operators that {term:添加干员} added to it. The authored catalogue keeps only the author's own members; the live alliance keeps the Operator Forge memberships too, so a later operator deletion can still clean them up.

Kind: player

Server cost:

| Measure | Typical | Worst case |
|---|---|---|
| Bandwidth out / in, per player | 0 / 0 MB/s (0 / 0 GB/day) during matches [src: no protocol code changed] | 0 / 0 MB/s (0 / 0 GB/day) [src: same] |
| Bandwidth out / in, per room (4 players) | 0 / 0 MB/s (0 / 0 GB/day) [src: no WebSocket sends added] | 0 / 0 MB/s (0 / 0 GB/day) [src: same] |
| Bandwidth out / in, 300 players | 0 / 0 MB/s (0 / 0 GB/day) [src: per player × 300] | 0 / 0 MB/s (0 / 0 GB/day) [src: same] |
| Server CPU | 0.1 % of one core, only on a host apply/edit/delete [unverified] [estimated: one JSON file rewrite per apply] | 1 % while a pack scan rereads the language files [unverified] [estimated] |
| Memory | 1 MB for the extra overlay entries [unverified] [estimated] | 4 MB for one operator's authored effects [unverified] [estimated] |
| Disk | 0 MB/day [unverified] [estimated: no logs added] | 0.02 MB per authored operator effect plus one full pair snapshot per updated shipped operator [unverified] [estimated] |
| Bot | 0 ms/round [unverified] [estimated: no authored counter or layer-stat record in most rooms] | <0.1 ms/round per authored counter or layer-stat record [unverified] [estimated: a few counter / tick / layerGain callbacks and one buff refresh in either Forge] |

Cap: one authored garrison record or Bond Forge effect per authored sentence; no extra network traffic.

News:

- highlight: {term:盟约工坊} and the Operator Forge now share one Vietnamese {term:驻守} counter grammar
  zh: {term:盟约工坊}和干员工坊现在共用同一套越南语{term:驻守}计数写法
  ja: {term:盟约工坊}とオペレーターワークショップは同じベトナム語{term:驻守}カウンター文法を共有します
  ko: {term:盟约工坊}와 오퍼레이터 공방이 같은 베트남어 {term:驻守} 카운터 문법을 공유합니다
  zh-TW: {term:盟约工坊}與幹員工坊現在共用同一套越南語{term:驻守}計數寫法
- point: HP-loss / defeat counters can add authored {term:属性} or {term:盟约} layers in either Forge
  zh: HP 损失／击倒计数现在可在两个工坊中按作者填写的数值增加{term:属性}或{term:盟约}层数
  ja: HP 減少／撃破カウンターで、どちらの工坊でも作者が書いた値で{term:属性}または{term:盟约}層数を増やせます
  ko: HP 감소／처치 카운터로 두 공방에서 작성한 값만큼 {term:属性} 또는 {term:盟约} 레이어를 늘릴 수 있습니다
  zh-TW: HP 損失／擊倒計數現在可在兩個工坊中按作者填寫的數值增加{term:属性}或{term:盟约}層數
- point: Authored {term:属性} can now scale with current, per-round, permanent or in-battle {term:盟约} layers in either Forge
  zh: 两个工坊现在都可按当前、本回合、永久或战斗内新增的{term:盟约}层数放大作者填写的{term:属性}
  ja: どちらの工坊でも、現在・今ラウンド・永続・戦闘中に増えた{term:盟约}層数に応じて作者が書いた{term:属性}を拡大できます
  ko: 두 공방에서 현재·이번 라운드·영구·전투 중 증가한 {term:盟约} 레이어에 따라 작성한 {term:属性}를 키울 수 있습니다
  zh-TW: 兩個工坊現在都可按目前、本回合、永久或戰鬥中新增的{term:盟约}層數放大作者填寫的{term:属性}
- point: More shipped {term:驻守} forms can now be written directly in the Operator Forge, with the guide marking the remaining triggers that still need a ticked record
  zh: 干员工坊现在可直接写出更多原版{term:驻守}写法，指南同时标明哪些触发仍需勾选已有记录
  ja: オペレーターワークショップで原典の{term:驻守}書き方をさらに直接書けるようになり、ガイドには既存レコードを選ぶ必要のあるトリガーも明記されます
  ko: 오퍼레이터 공방에서 원본 {term:驻守} 작성법을 더 많이 직접 쓸 수 있으며, 안내에는 기존 기록을 선택해야 하는 트리거도 표시됩니다
  zh-TW: 幹員工坊現在可直接寫出更多原版{term:驻守}寫法，指南也會標明哪些觸發仍需勾選既有記錄
- point: Bond Forge can now use only the highest reached {term:盟约} tier’s effects or keep accumulating every reached tier
  zh: 盟约工坊现在可只采用最高已达的{term:盟约}等级效果，也可继续累积所有已达等级
  ja: 盟約工坊では、到達済みの最高{term:盟约}段階の効果だけを使うか、全段階を累積するかを選べます
  ko: 맹약 공방에서 도달한 최고 {term:盟约} 단계의 효과만 사용하거나 모든 도달 단계를 누적할 수 있습니다
  zh-TW: 盟約工坊現在可只採用最高已達的{term:盟约}等級效果，也可繼續累積所有已達等級
- point: {term:添加干员} now restores authored {term:属性} when editing shipped operators, and long Forge lists can be collapsed
  zh: {term:添加干员}编辑官方干员时现在会恢复已写的{term:属性}，较长的列表也可以收起
  ja: {term:添加干员}で公式オペレーターを編集するとき、書いた{term:属性}を復元し、長いリストを閉じられます
  ko: {term:添加干员}에서 공식 오퍼레이터를 편집할 때 작성한 {term:属性}를 복원하며, 긴 목록은 접을 수 있습니다
  zh-TW: {term:添加干员}編輯官方幹員時現在會還原已寫的{term:属性}，較長的列表也可以收起
- point: {term:添加干员} now saves shipped updates as restorable replacement records
  zh: {term:添加干员}現在會把官方幹員更新保存為可還原的替換記錄
  ja: {term:添加干员}は公式オペレーターの更新を復元可能な交換レコードとして保存します
  ko: {term:添加干员}은 이제 공식 오퍼레이터 업데이트를 복원 가능한 교체 기록으로 저장합니다
  zh-TW: {term:添加干员}現在會將官方幹員更新儲存為可還原的替換記錄
- point: Editing a {term:盟约工坊} alliance no longer removes operators added by {term:添加干员}
  zh: 编辑{term:盟约工坊}盟约时不再移除由{term:添加干员}加入的干员
  ja: {term:盟约工坊}の盟約を編集しても、{term:添加干员}で追加したオペレーターが消えなくなりました
  ko: {term:盟约工坊}盟約을 편집해도 {term:添加干员}로 추가한 오퍼레이터가 사라지지 않습니다
  zh-TW: 編輯{term:盟约工坊}盟約時不再移除由{term:添加干员}加入的幹員
