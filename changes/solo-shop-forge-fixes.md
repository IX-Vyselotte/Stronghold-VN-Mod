## 2026-11-25

### Solo infinite funds: shop actions are affordable again

- With 无限资金 on, buying, refreshing and upgrading the shop are no longer greyed out when the purse is below the price.
- The leftover-funds confirmation no longer appears in that mode: the purse is kept at the end of prep.
- Before: the server accepted the action, but the client's shop mirror compared the price with the (possibly 0) purse and blocked the card and hotkey.
- Normal and co-op matches keep the official affordability checks and the confirmation.

### Forge-added operators now have working voice lines

- The optional wiki.gg voice pass reported 12 retrieved Ogg files for Iana but wrote no references into
  `data/assets.json`: the manifest merge received the resolved wrapper instead of its `audio` node and silently
  dropped the patch. That is why the operator was silent both in Operator Loadout and in battle. The caller now passes
  the audio node and the merge helper accepts either shape.
- English-only wiki pages (Iana, Ash) use suffixless file names and say so on the page; those rows now fill the EN tree
  instead of being mistaken for Japanese. The client also lists, previews, picks and preloads an operator that has only
  one dub and no Chinese tree.
- Verified on the real repro: a fresh apply put 12 EN slots on `char_4124_iana` and raised `voiceEnChars` from 222 to
  223; the normal forge delete then removed the record, its references and its files, returning the manifest to 222.
  The temporary Iana record is no longer in the data.

### Forge-added operators now have shipped-tier shop and ban parity

- The shop path is explicit now: a forge record is a visible PRESET chess with a real integer tier, so it enters
  `GameData.visibleChess`, receives the tier's `poolCopies` (the co-op and large-room multipliers as well), and is
  weighted by its remaining copies on every `_rollChessSlot()` at or above its tier. There is no `custom` / rarity
  filter and no reserved slot: a normal three-card roll can still miss it, and an old tab can keep pre-apply data,
  but the odds are the same as an un-overridden shipped chess of that tier.
- The pre-match ban path had a real gap. A forge operator with no ban-capable bond (an empty list, or only a weight-0
  active bond such as 协防干员 / `emptyShip`) could never satisfy the official "all bonds disabled" subset rule, so it
  was permanently unbannable while shipped same-tier operators were not. `drawDisabledBonds()` now gives such a
  record the shipped same-tier roster's observed ban share under that match's disabled set. Operators with a
  ban-capable bond keep the official rule unchanged, and a derived RNG keeps the match's setup stream untouched.
- Regression tests compare forge and shipped caps/weights at every shop level, assert the measured roll frequency
  matches the copy share, and check the proxy ban rate against shipped tier peers across 600 seeds without moving
  the setup RNG. The temporary live repro was removed through the normal forge delete path after verification.

### A forge write now reaches the shop of the next match

- §37.115 made a forge chess pool-eligible, but the check still missed the production hand-off: `createSessionStack()`
  closed over the boot data value. The forge reload replaced the server's `data` object, so `/healthz`, `/meta` and the
  reloaded browser Loadout showed the new operator while `Lobby.dataFor()` — and therefore the next match's
  `GameData` / `SharedPool` — stayed on the pre-write roster. That is why the operator was in Operators Loadout but
  never appeared when the shop was refreshed.
- The session stack now receives a live `getData()` getter from `startServer()`, the same snapshot the forge reload
  replaces. A match started after Apply builds its shop from the new roster; a match already running still keeps its
  own snapshot and must be finished before starting a new one.
- `test/operator-forge-shop.test.js` writes a tier-1 chess into a temporary data dir, calls the exact reload used by
  the forge API, starts a real solo match and checks that its `GameData` and pool contain the added chess.

### Forge options now follow the interface language

- Settings opens the tool with `?lang=<current language>`, and the tool redraws its bond / garrison option chips when
  the language pack or a game-text overlay settles. Previously the chips were rendered once, from the raw Chinese
  `/meta` strings, before the overlays had downloaded.
- The label fallback now reaches `t()` for forge-only strings (`data.localeName()` returns the source string on a miss,
  so `?? t()` was dead code), and garrison labels use the localized `desc` from `data/garrisons.json`. A Chinese player
  no longer receives the English preview dictionary by accident.

### Applying or deleting an operator refreshes open game pages

- Every successful write bumps a data generation, reloads both frozen server data snapshots and sends one
  `sys.data.changed` frame to connected pages. `/healthz.dataGeneration` and `/api/operator-forge/meta.dataGeneration`
  carry the same stamp for a page that was offline during the write.
- The page reloads immediately outside a match and waits for the match (settlement included) to end otherwise, using
  the same connection banner as a build change. A running match still has its boot-time data: start a new match after
  the reload. The forge's own preview tokens are cleared on every write so a stale preview cannot be committed.
- The delete path now hashes the same manifest body as apply (`version` / `generator` / `stats` excluded, then stats
  recomputed), so the stored `hash` describes the file again.

Kind: player

Server cost:

| Measure | Typical | Worst case |
|---|---|---|
| Bandwidth out / in, per player | +0.000001 / 0 MB/s (+0.00001 / 0 GB/day) [unverified] | +0.00001 / 0 MB/s (+0.0001 / 0 GB/day) [unverified] |
| Bandwidth out / in, per room (a solo room seats one human) | +0.000001 / 0 MB/s [unverified] | +0.00001 / 0 MB/s [unverified] |
| Bandwidth out / in, 300 players | +0.0003 / 0 MB/s (+0.003 / 0 GB/day) [unverified] | +0.003 / 0 MB/s (+0.03 / 0 GB/day) [unverified] |
| Server CPU | 0 % of one core [unverified] | <0.1 % of one core [unverified] |
| Memory | <0.1 MB [unverified] | 0.5 MB [unverified] |
| Disk | 0 MB/day [src: server/match/player/views.js:89 sends a field, stores nothing] | 0 MB/day |
| Bot budget | 0 ms/round [src: no bot code changed] | 0 ms/round |

- Cap: one optional boolean in `m.private`, sent with the existing private view only in solos with the option on; no new periodic send [src: server/match/player/views.js:130-133].
- Estimated from the added field size; the dev traffic meter was not run in this branch.
- The voice/manifest repair adds no WebSocket field and no periodic traffic. Retrieved Ogg files are served only when a client plays a line of an opt-in voiced forge operator; the same bounds as `changes/operator-forge-voice.md` apply, and an unused option costs nothing.
- The shop parity is implemented by the existing shared-pool path; its new tests run only in CI. The ban proxy adds
  one bounded scan of `visibleChess` and one derived RNG draw **only** while an unbannable forge record exists:
  <0.1 ms per match setup [unverified], 0 bytes on the wire, 0 MB memory and 0 MB/day disk. No new timer, no bot work.
- The data generation adds one ~60-byte WebSocket frame (`sys.data.changed`) per connected session **only** when an
  operator is applied or deleted, plus the same small integer in two existing HTTP responses [unverified]. No periodic
  send, no new timer and no per-round work: 300 connected players at one forge write receive ~18 KB total, once. A page
  reload costs one ordinary page load, already counted in normal traffic. The live `getData()` getter only redirects an
  existing call to the replacement object; it copies no data and adds no traffic, CPU, memory or disk cost.
- The language fix adds two small client file reads (`bonds` / `garrisons`) on the standalone forge page only; the data
  files are the same ones the game already downloads. No server copy or per-room state.

### Complete language packs

- The five shipped packs were missing 24 UI msgids (matchmaking / solo matching and the wiki-import tool). They now
  carry translations for all of them, so `check --all --strict` is clean and the generated pack template has exactly
  the same keys as the complete English pack. No runtime path changed.

News:

- highlight: Operator Forge now follows the game's language and refreshes open pages after an apply or delete
  zh: 干员工坊现在跟随游戏语言，添加或删除干员后会刷新已打开的页面
  ja: オペレーターフォージがゲームの言語に従い、追加・削除後に開いているページを更新します
  ko: 오퍼레이터 포지가 게임 언어를 따르며, 추가·삭제 후 열려 있는 페이지를 새로고침합니다
  zh-TW: 干員工坊現在跟隨遊戲語言，新增或刪除幹員後會重新整理已開啟的頁面
- point: Forge-added operators have the same shop odds and pre-match ban chance as shipped operators of their tier
  zh: 新增干员按同阶已有干员的概率进入商店，赛前禁用概率也相同
  ja: 追加されたオペレーターは同ティアの既存オペレーターと同じ確率でショップに並び、対戦前の禁止確率も同じです
  ko: 추가된 오퍼레이터는 같은 단계의 기존 오퍼레이터와 같은 확률로 상점에 등장하며, 대국 전 밴 확률도 같습니다
  zh-TW: 新增幹員依同階既有幹員的機率進入商店，賽前禁用機率也相同
- point: Operators added by the Forge now appear in the shop of a newly started match
  zh: 工坊新增的干员现在会出现在新开始对局的商店中
  ja: フォージで追加したオペレーターが、新しく始めた対戦のショップに並ぶようになりました
  ko: 포지로 추가한 오퍼레이터가 새로 시작한 대국의 상점에 등장합니다
  zh-TW: 工坊新增的幹員現在會出現在新開始對局的商店中
