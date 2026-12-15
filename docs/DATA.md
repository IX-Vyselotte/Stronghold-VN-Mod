# DATA.md — Dữ liệu trò chơi được tạo tự động (`data/*.json`)

Tất cả các tệp trong `data/` ngoại trừ `data/assets.json` và `data/i18n/` đều được tạo bởi **`node tools/build-data.mjs`** (tác vụ F1) từ
dữ liệu client `zh_CN` chính thức ([Kengxxiao/ArknightsGameData](https://github.com/Kengxxiao/ArknightsGameData)) kết hợp
với `docs/research/*.json`. Không chỉnh sửa thủ công các tệp này — hãy sửa script dựng dữ liệu rồi dựng lại.
`data/i18n/en.json` (văn bản tiếng Anh chính thức của các tệp này theo id bản ghi và trường) được ghi bởi
`node tools/build-i18n.mjs` — chạy lại lệnh này sau mỗi lần dựng làm thay đổi văn bản (docs/I18N.md §2; `test/i18n-data.test.js`
sẽ thất bại khi tệp bị cũ).
`data/assets.json` được ghi bởi `tools/fetch-assets.mjs`, giữ nguyên tệp hiện tại thay vì loại bỏ các mục có
lượt tải thất bại trên máy này trừ khi truyền `--allow-shrink` (hoặc `--prune`) (docs/ASSETS.md, DESIGN §21.25).

```
node tools/build-data.mjs              # dựng dữ liệu (tải các tệp chính thức còn thiếu vào .cache/gamedata@<commit>/, theo mã ghim của hồ sơ)
node tools/build-data.mjs --offline    # không bao giờ tải; báo lỗi nếu thiếu tệp trong cache
node tools/build-data.mjs --refresh    # tải lại toàn bộ tệp chính thức; báo lỗi nếu có bất kỳ lượt tải nào thất bại
node tools/build-data.mjs --no-research --out /tmp/x   # dựng không cần research (dùng mặc định dự phòng), xuất ra thư mục khác
node tools/build-data.mjs --cache <dir> --report <file> # chỉ định thư mục cache / tệp báo cáo khác (test, CI)
node tools/build-data.mjs --force      # vẫn ghi data/ ngay cả khi kiểm tra toàn vẹn thất bại (chỉ dùng để debug)
node tools/build-data.mjs --version act1autochess   # một phiên bản chính thức khác → data/versions/<slug>/ (xem "Các phiên bản chính thức (M0)")
node --test test/data.test.js          # kiểm tra toàn vẹn (+ đối chiếu chéo dữ liệu thô và kiểm tra dựng lại khi các tệp chính thức đã ghim có trong cache)
```
Tùy chọn không xác định hoặc thiếu giá trị tùy chọn là lỗi (mã thoát 2); `--refresh` và `--offline` loại trừ lẫn nhau.

- **Cache.** Các tệp chính thức nằm dưới `.cache/gamedata/<repo path>` (`excel/activity_table.json`,
  `levels/enemydata/enemy_database.json`, `levels/activities/act1autochess/level_*.json`, …) và được tải từ
  `https://raw.githubusercontent.com/Kengxxiao/ArknightsGameData/master/zh_CN/gamedata/<path>` khi bị thiếu.
  Tệp tải về được xác thực (phải phân tích được thành JSON) và ghi nguyên tử. Với `--refresh`, một lượt tải vẫn thất bại
  sau bốn lần thử sẽ hủy bỏ quá trình dựng (mã thoát 1), ngay cả khi đã có tệp cũ trong cache. Các tệp được tạo và
  báo cáo trước đó vẫn giữ nguyên không đổi, kể cả khi có `--force`; các mục cache đã tải thành công sẽ không bị khôi phục
  lại. Chạy lại `--refresh` để hoàn tất việc làm mới; các tệp trong cache không được kiểm tra xem có cùng một bản sửa đổi nguồn hay không.
- **Báo cáo.** Lần chạy đạt tới bước xác thực toàn vẹn sẽ ghi `.cache/build-data-report.json` (số lượng, kích thước byte, cảnh báo (mỗi loại một lần), lỗi, `written`).
  Lỗi toàn vẹn (xem §17) làm mã thoát bằng 1 **và giữ nguyên đầu ra trước đó không thay đổi** (trừ khi có `--force`);
  cảnh báo không bao giờ làm vậy. Mỗi tệp đầu ra đều được ghi nguyên tử (tệp tạm + đổi tên).
- **Tính tất định (Determinism).** Cùng đầu vào ⇒ đầu ra giống hệt từng byte (thứ tự khóa ổn định, không dấu thời gian, không ngẫu nhiên).
- **Kích thước.** ≈5.8 MB cho 15 tệp được dựng (giới hạn 6 MB; `chess.json` ≈1.88 MB kèm lựa chọn trang bị/kỹ năng, `backups.json` ≈2.06 MB), JSON nén gọn (không thụt lề).
- **Tổ hợp plugin (0.3.0).** Các tệp được dựng giữ nguyên bản chính thức không đổi. P1b áp dụng các bản vá và bản ghi rút gọn lên các bản sao bất biến trong bộ nhớ (PLUGINS.md §10); `shared/plugins/validate.js` kiểm tra các tham chiếu của chúng mà không áp đặt các khẳng định số lượng chính thức. Các chế độ mới kế thừa một bản nền chính thức; kinh tế, DP, bộ đếm giờ cấp chế độ và các khóa toàn cục khác sẽ ghi đè các mặc định đó. Bản dịch plugin giữ nguyên định dạng lớp phủ i18n hiện có và nhận mã băm nguồn (`_h`) từ các bản ghi sau khi gộp cuối cùng. `cs` của một lựa chọn nội dung cũng bao gồm sha256 của từng `i18n/<lang>.json` được phục vụ; mã băm P0 bản gốc vẫn loại trừ `data/i18n/`.
- **Đường đi suy xuất.** `stages.json groundPaths*` đến từ `server/sim/groundPaths.js`, sử dụng chính thuật toán tìm đường `server/sim/grid.js` của bộ mô phỏng: thay đổi ở đó
  cần dựng lại dữ liệu (bài kiểm thử dựng lại ngoại tuyến sẽ bắt được `data/` bị cũ).

## 0. Quy ước dùng cho mọi tệp

Chỉ báo thăng cấp đọc `status.phase` và `status.level` của bản ghi đã phân giải (quân cờ hoặc dạng dự phòng), không đọc
`isGolden` hay bậc (tier). `status.phase` là hậu tố số của `status.evolvePhase` chính thức; UI dùng
`assets.ui[elite/elite_<phase>]` tương ứng. Bốn phiên bản được phát hành đều thống nhất: bậc I/II thường E1 Lv.55/60, tinh anh E2 Lv.50/55;
bậc III–VI thường E2 Lv.1, tinh anh E2 Lv.60. Đây là quan sát từ dữ liệu, không phải tra cứu UI thay thế (§35.18).

| Quy ước | Ý nghĩa |
|---|---|
| id | Luôn dùng id chính thức: `chess_char_1_01_a` (thường) / `_b` (Tinh anh / golden), `chess_item_1_01_e_a`, `garrison_16_a`, `bondeffect_yan`, `enemy_1422_lrsldr`, `band_bldsk`, `boss_1`, `act1autochess_03` (mẫu đợt quái = tên tệp màn chơi, viết thường), `act2autochess_m01` (chiến trường / stage). |
| `desc` / `descRaw` | `descRaw` giữ nguyên thẻ định dạng văn bản giàu (rich-text) chính thức (`<@ba.vup>+15%</>`, `<$ba.sluggish>停顿</>`), `desc` là văn bản thuần. Các nhãn kích hoạt nguyên văn như `<获得时>`, `<在场6名不同【炎】干员>` là một phần của văn bản và được giữ trong cả hai. Ký tự thoát `\n` là xuống dòng thật. Các placeholder (`{atk:0%}`, `{-x}`, `{x:0.0}`) đều đã được **phân giải** theo cấp của bản ghi, ngoại trừ `effectDesc` của minh ước (xem mục Minh Ước). |
| `bb` / `bbStr` | Bảng blackboard chính thức đã làm phẳng. `bb[key]` = số; `bbStr[key]` = `valueStr` chính thức khi có mặt. Mục mang giá trị chuỗi (value 0 + valueStr) **chỉ** xuất hiện trong `bbStr`. Khóa trùng nhận hậu tố `_1`, `_2`. Số được làm sạch nhiễu dấu phẩy động (6 chữ số thập phân). |
| `params` | Hiệu ứng/vật phẩm/chiến lược: `{…bb, …bbStr}` của toàn bộ buff gộp lại, lần xuất hiện đầu thắng (dùng cho tiện; hãy dùng `buffs` để có ngữ nghĩa chính xác). |
| vị trí | `[row, col]`, **hàng 0 = dưới cùng**, cột 0 = bên trái, lưới 19 × 21 (DESIGN §3). |
| `rangeGrid` | `[[dRow, dCol], …]` tương đối với đơn vị quay mặt sang **phải** (`[0,0]` = ô của chính nó). Xoay theo hướng của đơn vị (DESIGN §3, `server/sim/dir.js rotateOffset`): RIGHT `(dr,dc)`, UP `(dc,−dr)`, LEFT `(−dr,−dc)`, DOWN `(−dc,dr)`; `rangeExtend` mở rộng +dCol trước khi xoay. (Mọi lưới trong dữ liệu đều đối xứng trên-dưới, nên LEFT tương đương lật gương `dCol`.) |
| map khóa theo vòng | Khóa đối tượng JSON là chuỗi: `rounds["14"]`. |
| `[ASSUMED]` / `assumed: true` | Giá trị là kết quả tái dựng có tài liệu (nghiên cứu), không phải dữ liệu client. Giữ khả năng tinh chỉnh được. |

---

## 1. `config.json` — các chế độ, kinh tế và toàn bộ thông số tinh chỉnh toàn cục

Cấp cao nhất: `{ season, seasonName, modes, economy, lpCapPerRound, bossOvertimeAfter, bossOvertimeDrainPerSec, bossHpScale, hiddenCore, dp, unite, finalAssault, timers, bans, bandDraft, titles, titleRule, tips, broadcasts, trophies, roundScores, rewards, constants }`.

### 1.1 `modes[modeId]` (9 chế độ; `modeId = mode_${single|multi}_${difficulty}` + `mode_training_1`)

| Trường | Ví dụ | Ý nghĩa |
|---|---|---|
| `modeId`, `name`, `code`, `sortId` | `"mode_multi_abyss"`, `"终极模拟"`, `"AC-4"`, `5` | chính thức |
| `type` | `"MULTI"` | `SINGLE` Độc lập / `MULTI` Đồng minh / `LOCAL` huấn luyện |
| `difficulty` | `"ABYSS"` | `FUNNY` `NORMAL` `HARD` `ABYSS` (`TRAINING`) |
| `inScope` | `true` | false cho huấn luyện (ngoài phạm vi v1) |
| `color`, `iconId`, `backgroundId` | `"#ff0024"`, `"mode_abyss_icon"` | UI |
| `desc`, `effectDescList`, `unlockText` | | văn bản chính thức |
| `specialPhaseTime` | `16` | trường thời gian giai đoạn Cơ biến chính thức (đồng minh 16 s mỗi người chọn, độc lập 150) |
| `activeBondIds` / `inactiveBondIds` | FUNNY: 13 / 10 | tính khả dụng tĩnh của minh ước |
| `inactiveEnemyKeys` | 18 khóa (FUNNY/NORMAL) | các địch không bao giờ xuất hiện trong chế độ này |
| `lastRound` | `14` (độc lập FUNNY `9`) | vòng thường cuối cùng (vòng thủ lĩnh) |
| `bossRound` | `14` | vòng Đợt tấn công cuối |
| `hiddenRound` | `15` hoặc `null` | vòng Lõi Bí Ẩn (NORMAL+) |
| `rounds[r]` | xem bên dưới | lịch trình theo từng vòng |
| `spRounds` | `[3,9,11]` | các vòng có Giai đoạn chuẩn bị mở đầu bằng lượt chọn Cơ biến |
| `combatTimeLimit[r]` | `{"1":45,…,"14":null}` | = `rounds[r].combatTimeLimit`: giây **thực** của trận đấu ép tốc độ 2× (DESIGN §4) |
| `enemyScale[r]` | `{"atk":1.1,"hp":1.2,"speed":1,"kAtk":1,"kHp":1}` | hệ số nhân địch không phải thủ lĩnh (research 01 A3): `atk = atkBase·1.1^kAtk`, `hp = hpBase·1.2^kHp·extra`, `speed` 1.15 ở ABYSS từ R3; `supplyHp` (chỉ khi ≠ 1, đồng minh Tối Thượng R5–R15) = phần của `hp` đến từ 补给线 / 补给线II (1.2^(kHp − kAtk) · extra), phần mà 14 khóa đếm số đòn của Tạo vật không nhận (mục `enemy_exclude` của chúng). Áp dụng lên chỉ số cấp 0 sau khi thay thế địch đặc biệt, cũng áp dụng cho địch treo thưởng/đặc biệt và các vật triệu hồi giữa trận của thủ lĩnh. **Bể máu thủ lĩnh không bị nhân theo.** |
| `bossHpScale` | `{"bloodPointKey":"bloodPointAbyss","unaffectedByEnemyScale":true}` | cột `bloodPoint` mà chế độ này đọc; các khóa quy tắc bể máu nằm trong `bossHpScale` toàn cục bên dưới — một khóa đặt ở đây sẽ ghi đè cho chế độ này (`gamedata.js bossPoolShareOf`) |
| `upgradePrices` | `[5,8,11,12,13]` | giá gốc L1→2 … L5→6 (−1 mỗi khi bắt đầu vòng, tối thiểu 0, đặt lại sau khi nâng cấp) |
| `maxShopLevel` | `6` | |
| `shopSlots[level]` | `{"1":{"chess":3,"item":1},…}` | số ô cán viên + vật phẩm mỗi cấp cửa hàng, lấy từ `activity.AUTOCHESS_SEASON[season].shopLevelDataDict[modeId][level].charChessCount` / `itemCount` của bản snapshot được chọn; Giai đoạn 1: trang bị ở cấp 5–6, Giai đoạn 2: 1–6 (chế độ sảnh; §36.1) |
| `levelTagColors[level]` | `"#434343"` | UI |
| `stages` | `["act1autochess_m02",…]` | các chiến trường hoạt động được phép (chọn theo `stages[id].weight`, mỗi cái 50): Tiêu chuẩn FUNNY (và huấn luyện) = chỉ `act1autochess_m01` Chiến trường#01; Hiểm cảnh NORMAL = 8 chiến trường hoạt động; Tuyệt cảnh HARD / Tối thượng ABYSS = 7 (không có Chiến trường#01) — dữ liệu chế độ chính thức |
| `bossWeights` / `hiddenBossWeights` | `{"boss_1":6,…}` / `{"boss_8":50,…}` | trọng số chọn thủ lĩnh |

`rounds[r]`:

| Trường | Ví dụ | Ý nghĩa |
|---|---|---|
| `template` | `"act1autochess_03"` | mẫu đợt quái (`waves.json`) cho vòng không phải thủ lĩnh; `null` cho vòng thủ lĩnh |
| `bossTemplates` | `{"boss_1":"act1autochess_h07_01",…}` | vòng thủ lĩnh: mẫu theo từng bossId (độc lập dùng `_s`) |
| `combatTimeLimit` | `55` | giây **thực** (= `maxPlayTime` của mẫu) của trận đấu ép 2×: giới hạn Battle / Liên phòng tính bằng 2 × giá trị này theo giây trong game (`gamedata.js combatTimeLimit`, `config.combatTimeScale` mặc định 2; docs/BALANCE.md §2.1); `null` cho vòng thủ lĩnh (không dừng cứng) |
| `levelMaxPlayTime` | `120` | `maxPlayTime` thô của mẫu (đầu tiên) tính bằng giây thực; vòng thủ lĩnh: đồng hồ đếm ngược Đợt tấn công cuối / Lõi Bí Ẩn (`m.public.deadline`, `gamedata.js bossLevelTime`) — không phải điểm dừng cứng, trận đấu vẫn tiếp tục |
| `prepTime` | `65` | bộ đếm Giai đoạn chuẩn bị chế độ đồng minh/huấn luyện (giây thực); **`null` cho độc lập** (không tính giờ ở Nửa sau) |
| `prepTimeData` | `300` | `normalPhaseTime` chính thức (tùy chọn "độc lập tính giờ") |
| `isSpPrepare`, `isBoss`, `isHidden` | | Cơ biến trước chuẩn bị / vòng thủ lĩnh / Lõi Bí Ẩn |
| `bossOvertimeAfter` | `150` | vòng thủ lĩnh: LP đội −1 mỗi giây **thực** sau chừng này giây thực (= 300 giây trong game trên đồng hồ chiến trường 2×; `m.public.overtimeAt`) |

### 1.2 `economy`

| Trường | Ví dụ | Ý nghĩa |
|---|---|---|
| `income` | `[0,4,5,6,…,12]` | chỉ số = vòng (chỉ số 0 không dùng): `min(3+r, 12)`; `incomeCap` 12, `incomeCapAlternative` 10, `incomeAssumedAfterRound` 3 |
| `leftoverFundsLost`, `leftoverFundsKeptByBands` | `true`, `["band_cannot"]` | |
| `chessPrice[tier]` / `chessSell[tier]` | `{"normal":2,"golden":2}` / `{"normal":1,"golden":1}` | |
| `chessStatus[tier]` | `{"normal":{"phase":1,"level":55,"skillLevel":4,"equipLevel":0,…},"golden":{…}}` | trạng thái bồi dưỡng theo bậc |
| `refreshPrice` | `1` | |
| `freeze` | `{"scope":"allUnsoldSlots","price":0,"consumedAtRoundStart":true,"refreshWhileFrozenRerollsAll":true,…}` | một công tắc đóng băng toàn bộ các ô chưa bán |
| `shopClearedAtCombatStart` | `"unfrozenSlots"` | |
| `itemSellable`, `itemDestroyRefund` | `false`, `0` | vật phẩm chỉ có thể tiêu hủy |
| `benchSize`, `tempSize`, `deployCap`, `storeCntMax` | `10`, `5`, `8`, `6` | |
| `equipPerChess`, `maxArtsPerRound` | `2`, `2` | |
| `poolCopies[tier]` + `poolCopiesOverrides` | 12/14/18/16/8/5 cộng các ngoại lệ danh tính bậc thấp đã đo đạc (DESIGN §29.8) | số bản sao chơi đơn; `coopPoolMultiplier: 2` nhân đôi trong đồng minh: áp dụng như nhau cho cán viên dùng chung và kho Tự chọn riêng của từng người chơi (quyết định ngày 2026-10-15 của người bảo trì, GitHub #650, DESIGN §32.14.31; trước 0.3.0 kho Tự chọn vẫn là 8 / 5) |
| `itemPoolCopies[tier]` + `itemPoolCopiesOverrides` | 4/6/7/8/7/3 cộng tám ngoại lệ đã đo đạc (DESIGN §29.8) | mức chiếm dụng chung của trang bị cửa hàng: thường 1, nâng cấp 2; trang bị chỉ kích hoạt hiệu ứng không bán ở cửa hàng không giới hạn |
| `goldenCopies`, `mergeCount`, `mergeCountOverrides`, `itemMergeCount` | `3`, `3`, `{"chess_char_2_11_a":2}` (Kazemaru / 风丸), `2` | |
| `rewardOffer` | `{"count":3,"tierOffset":1,"maxTier":6,"price":0,…}` | phần thưởng hợp nhất: 3 quân cờ miễn phí **khác nhau** ở bậc `min(shopLevel+1,6)` (nếu bậc thiếu sẽ bù từ bậc dưới; Tự chọn có trong kho ở bậc đó của người chơi cũng tham gia quay, DESIGN §30.23; `PlayerState.pushRewardOffer`, user playtest #6 mục 19) |
| `handFillOrder` | `"rightToLeft"` | |
| `shopOdds` | `{"model":"copyWeighted",…}` | [ASSUMED] mô hình quay |
| `borrowCount`, `fallbackBondId`, `defaultBandId`, `defaultStartLp` | `20`, `"emptyShip"`, `"band_bldsk"`, `28` | |

### 1.3 Các khóa toàn cục khác

| Khóa | Ví dụ | Ý nghĩa |
|---|---|---|
| `lpCapPerRound` | `10` | LP tối đa mỗi người chơi bị mất trong một vòng thường |
| `bossOvertimeAfter`, `bossOvertimeDrainPerSec` | `150`, `1` | `bossTurnHpReduceTime` chính thức: từ giây **thực** thứ 150 của vòng thủ lĩnh, LP đội gộp mất 1 mỗi giây thực trọn vẹn (`gamedata.js bossOvertimeDue`; điểm đầu tiên ở giây 151) |
| `bossHpScale` | `{"formula":"one pool for every boss field …","perPlayer":true,"coop":1,"solo":1,"aliveFull":4,"aliveScaling":false,"aliveAssumed":true,…}` | bể máu thủ lĩnh (chung một bể cho mọi chiến trường thủ lĩnh) = `bosses[id].bloodPoint[difficulty]` × hệ số chia: `perPlayer` true (quyết định ngày 2026-10-06 của chủ sở hữu, tiếp nhận PR #209 — thay thế bể cố định của 「保持固定血量」) — phần chia đồng minh = `coop` × số người chơi còn sống khi trận bắt đầu (ghế bot và AI ủy thác được tính, ghế bị loại và đã rời không tính; tối đa `aliveFull`), phần chia độc lập = `solo` (1). `perPlayer: false` với `solo: 0.25` khôi phục bể cố định của 0.1.x (đồng minh × `coop` bất kể số lượng; `aliveScaling: true` sẽ nhân thêm alive / `aliveFull`, theo tỷ lệ [ASSUMED, đánh dấu `aliveAssumed`]). `GameData.bossPoolHp(bossId, aliveCount)` / `bossPoolShare` cài đặt quy tắc này (DESIGN §20.10, §25.13.4) |
| `hiddenCore` | `{"single":350,"multi":1200,"minTeamLpExclusive":1,"difficulties":["NORMAL","HARD","ABYSS"],"checkedAfterRound":14}` | tổng Σ số lớp đã kích hoạt phải **>** ngưỡng và LP **>** 1 (PRTS; số đo cộng đồng 路标月报#2, GitHub #645) |
| `dp` | `{"init":10,"perSec":1,"max":99}` | |
| `unite` | `{"maxHelpers":2,"helperOrder":"unitsOnField>activeBond>undownedUnits; pair: unitsOnField>activeBond>activeLayers>undownedUnits, first = right field (PRTS 帮助)","layerGainsEnabled":false,"templates":{"1":"act1autochess_escaped_single","2":"act1autochess_escaped_multi"},…}` | Liên phòng; `helperOrder` ghi lại quy tắc được `server/match/unite.js helperOrder` cài đặt (research 08 §5; bằng nhau → theo số ghế) |
| `finalAssault` | `{"pairing":"seatOrderPairs","oddPlayerAlone":true,"movableBossPerAlivePlayerSide":true,"layerGainsEnabled":false}` | |
| `timers` | `{"infoCheck":45,"infoCheckHint":5,"bandDraft":50,"bandDraftHint":15,"bandTurn":50,"battleCheck":3,"spFirst":30,"spTurn":16,"soloPrepTimeData":300,"soloSpTimeData":150,"chatCd":1,"chatBubble":3,"broadcastDelay":1,"enterSteps":[…]}` | giây |
| `bans[difficulty]` | `{"core":3,"addon":4}` (FUNNY `{0,1}`) + `rule` | bốc thăm cấm minh ước mỗi trận (research 01 A2) |
| `bandDraft` | `{"skipsPerPlayer":1,"order":"random","duplicatesAllowed":true,"timeoutBandId":"band_bldsk"}` | |
| `titles[]` | `{"id":"comment_1","picId":"comment_icon_1","name":"卫戍之星","stat":"bossDamage","rule":"max","onlyOnWin":true,"text":"…"}` | Danh hiệu tổng kết + tiêu chí [ASSUMED]; `titleRule` giải thích cách gán |
| `tips[]` | `{"tip":"只有在联合模拟中才能获得奖杯","weight":50}` | gameTipsList |
| `broadcasts[]` | `{"id":"comment_boss_hit_1","type":"BOSS_HIT","priority":30,"text":"{0}博士对敌方领袖造成的伤害超过20%!","textRaw":"<@ba.vup>{0}博士</>…","params":["0.2"]}` | `{0}` người chơi, `{1}` cán viên/cấp, `{2}` lượng |
| `trophies` | `{"byRoundsPassed":[{"maxRound":4,"FUNNY":0,…},…],"hiddenCore":{…},"multiOnly":true,"medals":[{"count":0,"iconId":"trophy_level1_icon"},…]}` | |
| `roundScores[]` | `{"round":4,"score":50}` | |
| `rewards` | `{"itemId":"act2autochess_token_chess","baseByRoundsPassed":[{"round":1,"count":10,"dailyPoint":10},…],"formula":"…","difficultyFactor":{…},"modeFactor":{…},"milestones":[{"level":1,"tokens":100},…],"daily":{"name":"每日防卫目标","need":200,"bonus":300,"resetHour":4,"rule":"…"}}` | Chứng nhận phòng thủ; `milestones`: 60 cấp của LV tổng kết (milestoneList, token tích lũy; 35 ở phiên bản lúc mới ra mắt, "Các phiên bản chính thức (M0)"); `daily`: Mục tiêu phòng thủ hằng ngày (constData dailyMission*; phần thưởng thêm và giờ reset đọc từ văn bản quy tắc của nó) |
| `constants` | `{"maxLevelCnt":15,"bossTrailerStartRound":3,"singleReconnectTime":86400,…,"pingConds":[…]}` | các hằng số constData chính thức khác; `singleReconnectTime` (s) = thời gian giữ khả năng quay lại cho một trận **độc lập** bị rớt mạng (server/lobby.js; đồng minh giữ cửa sổ 10 phút; `null` ở phiên bản mà constData không có trường này, "Các phiên bản chính thức (M0)") |

---

## 2. `chess.json` — `{ [chessId]: Chess }` (266 = 133 thường + 133 tinh anh)

112 quân cờ thường là `visible` (không ẩn, không DIY): theo từng bậc 16/17/19/22/19/19. 17 quân là `isHidden` (các mục đã nghỉ từ
Nửa đầu hoặc chỉ dùng cho hiệu ứng như `chess_char_1_15_a` 盟约·辅助干员 từ chiến lược Pith); 4 quân là ô DIY (Tuyển chọn).

| Trường | Ví dụ | Ý nghĩa |
|---|---|---|
| `chessId`, `baseId`, `goldenId`, `isGolden` | `"chess_char_1_01_b"`, `"chess_char_1_01_a"`, `"chess_char_1_01_b"`, `true` | cặp thường/tinh anh |
| `tier` | `1` | Bậc I–VI (bậc cửa hàng) |
| `identifier`, `shopSortId` | `133`, `1` | thứ tự chính thức |
| `isHidden`, `isDiy`, `visible` | | `visible = !isHidden && !isDiy` (chỉ quân cờ visible mới vào bể cửa hàng) |
| `chessType` | `"PRESET"` | `PRESET` / `NORMAL` / `DIY` |
| `backup` | `{"charId":"char_611_acnipe","tmplId":null,"skillIndex":2,"uniEquipId":"uniequip_002_acnipe","potRank":0}` (`chess_char_5_22_a/_b`, Nymph / 妮芙) | các trường thay thế chính thức của hàng cửa hàng, nguyên văn (`backupCharId`, `backupTmplId`, `backupCharSkillIndex`, `backupCharUniEquipId`, `backupCharPotRank`), giống nhau ở cả hai dạng: PRESET (Đặc phép) = chính nó, NORMAL = người thay thế Bổ sung (补位) được ra sân khi người chơi đánh dấu chưa sở hữu cán viên đó (Sở hữu cán viên, §18), DIY = không có (`charId` null) |
| `charId` | `"char_498_inside"` | cán viên (null cho DIY) |
| `name`, `appellation` | `"隐现"`, `"Insider"` | |
| `rarity` | `5` | số sao 1–6 |
| `profession`, `subProfessionId`, `subProfessionName`, `position` | `"SNIPER"`, `"fastshot"`, `"速射手"`, `"RANGED"` | |
| `placeOnRanged` | `true` (chỉ có mặt khi thỏa) | quân cờ MELEE có đặc tính tiếng Trung khi không gắn module (`traitBase`, nếu không có thì `trait`) chứa 「可以放置于远程位」 — đặc tính nhánh Hookmaster / Pusher: Gladiia, Cliffheart, Enforcer, cả thường lẫn tinh anh; module không ảnh hưởng (mọi module của ba người này đều giữ dòng đó). Lưu tại thời điểm dựng dữ liệu để bản ghi đã bản địa hóa vẫn đặt được: lớp phủ thay thế văn bản đặc tính, và en / ja / ko / zh-TW (於) không còn chứa dòng Giản thể (GitHub #676). Đọc tại thời điểm đặt quân (`shared/highGround.js meleeOnHighGround`, cũng khớp dòng đó khi thiếu cờ — bản ghi tiếng Trung hoặc plugin — `board.js positionClass`); quyết định ngày 2026-10-05 của chủ sở hữu theo PRTS (đảo ngược quyết định ngày 2026-10-04: chỉ Gladiia tinh anh với HOK-Y). Một dạng plugin MELEE rút gọn có thể đặt cùng giá trị boolean này [ASSUMED]; `expandRecords` chỉ chép `true` sang quân cờ và dạng Tự chọn (`shared/plugins/records.js`). `position` vẫn giữ MELEE trong trận. Chuỗi `placement` cũ không còn được lưu |
| `nationId` | `"laterano"` | |
| `bonds[]` | `["lateranoShip","swiftShip"]` | các bondId (→ `bonds.json`) |
| `garrisonIds[]` | `["garrison_16_b"]` | Đặc chất (→ `garrisons.json`); phần tử đầu = đặc chất hiển thị |
| `price`, `sellPrice` | `2`, `1` | |
| `upgradeNum`, `upgradeChessId` | `3`, `"chess_char_1_01_b"` | số bản sao cần để hợp nhất (Kazemaru / 风丸 2; tinh anh 0) |
| `status` | `{"phase":2,"level":50,"skillLevel":7,"equipLevel":1}` | trạng thái bồi dưỡng dùng cho mọi con số |
| `stats` | `{"maxHp":1421,"atk":531,"def":167,"res":0,"cost":12,"blockCnt":1,"bat":1,"aspd":100,"respawnTime":70,"spRecovery":1,"hpRecoveryPerSec":0,"moveSpeed":1,"tauntLevel":0,"massLevel":0,"deployLimit":1,"deckStack":0}` | nội suy tuyến tính các khung hình chính tại `status` **cộng thêm toàn bộ bổ chính thuộc tính tiềm năng** (tiềm năng tối đa, Tiềm năng 6 — mặc định; `character_table` `potentialRanks` 1–5 — 「攻击力+N」, 「部署费用-1」, 「再部署时间-N秒」, Máu / Phòng thủ / Kháng phép / Tốc đánh — cộng vào giá trị thô: bản ghi chính thức không mang tiềm năng, một video giải đấu cho thấy Thornstar / 刺玫 có ATK 435 / chi phí 15 = mức E1 Lv55 413 / 17 của cô + 攻击力+22 và hai lần 部署费用-1; tiềm năng thấp hơn — thiết lập Điều phối cán viên của người chơi từ 0.2.2 — đọc `potDown`, §2.3), làm tròn hp/atk/def/cost/block/respawn; **tinh anh bao gồm cả phần cộng thuộc tính từ module**. `aspd` 100 = cơ bản (cộng `attack_speed` của module). Tăng chỉ số từ thiên phú KHÔNG được gộp vào đây. |
| `immunities` | `{"stun":false,"silence":false,"sleep":false,"frozen":false,"levitate":false}` | |
| `rangeId`, `rangeGrid` | `"3-3"`, `[[1,0],[1,1],…]` | tầm đánh ở `status` |
| `dmgType` | `"phys"` | `phys` / `arts` / `heal` (suy xuất, xem §2.1) |
| `attackKind` | `"ranged"` | `melee` / `ranged` / `heal` / `none` |
| `projectile` | `"arrow"` | `arrow` (vật lý tầm xa) / `bolt` (phép tầm xa) / `orb` (hồi máu) / `none` |
| `canHitFly` | `true` | |
| `targetPriority` | `"fly"` | từ văn bản đặc tính: `fly` (优先攻击空中单位), `lowestDef` (防御力最低), else `null` |
| `skill.beginAnim` / `skills[].beginAnim` | `{"clip":"Skill_2_Start","dur":1}` (`chess_char_4_09_a` Mizuki S3) | (fork) clip mở đầu mà client phát trước khi kỹ năng bắt đầu — chỉ những kỹ năng được đánh dấu `_playSkillBeginAnim` (tools/assets/skill-begin-anims.mjs, từ `[uc]skills.ab`) —, thời lượng của nó (s) trên mô hình chính diện mặc định: bộ mô phỏng bắt đầu kỹ năng khi clip kết thúc (SIM.md "Skills with a begin clip"). Cũng có trên kỹ năng của các dạng trong backups.json. Chỉ bản mặc định. `tools/build-data.mjs operatorBeginAnims` |
| `attackAnim` | `{"clip":"Attack","dur":1.3,"hit":0.4,"maxScale":-1}` (`chess_char_5_07_a` Surtr) | (fork) clip đánh thường của cán viên — `anims.attack.loop` trong data/assets.json của mô hình chính diện mặc định —, thời lượng (s) và khung ra đòn (`hits`), giống `attackAnim` của địch, và `maxScale`: `_maxAnimScale` của kỹ năng đánh thường từ client (docs/research/15-attack-anim-scale.json, `tools/anim_scale.py`; −1 = không giới hạn; vắng mặt = không có trong dữ liệu client): bộ mô phỏng xuất chiêu mỗi đòn đánh và cho trúng đích sau `hit × clamp(interval / dur, 0.1, maxScale)` (SIM.md "Operator attacks: cast → hit"). Cũng có trên các đơn vị backups.json (người thay thế và lựa chọn Tự chọn tự ghép vào, shared/standIn.js) và các bản ghi tokens.json có mô hình trong manifest (6 trên 22; vật triệu hồi của backups.json không có). Chỉ bản mặc định: dữ liệu các phiên bản cũ hơn không có (dùng timing cũ). `tools/build-data.mjs operatorAttackAnims` |
| `trait` | `{"desc":"优先攻击空中单位","descRaw":"…","bb":{"atk_scale":1.1},"bbStr":{},"rangeGrid":null,"moduleDesc":"攻击空中单位时攻击力提升至110%","moduleDescRaw":"…"}` | đặc tính nghề (+ nâng cấp đặc tính từ module tinh anh gộp vào `bb`; `rangeGrid` = vùng hiệu lực đặc tính, ví dụ hàng trước của Spreadshooter — **không phải** tầm đánh). `desc` = đặc tính nhánh, hoặc bản viết lại của module (`overrideDescripton` chính thức); `moduleDesc` = dòng cộng thêm của module (`additionalDescription` chính thức, PRTS 「特性追加」), được client hiện sau `desc`, không bao giờ hiện đơn lẻ (0.2.0, báo cáo cộng đồng mục 16.2). Một phần module chỉ thêm dòng hiển thị (mục tiêu chính thức `DISPLAY`, không viết lại) sẽ điền dòng đó bằng blackboard của nó và giữ nguyên các con số của đặc tính nhánh trong `desc` — Executor the Ex Foedere REA-Y: `desc` hồi 50, `moduleDesc` 攻击速度+12 (0.2.2, GitHub #400); `bb` vẫn gộp mọi phần (thứ bộ kit đọc). `rangeExpand` (chỉ có mặt khi thỏa) là `moduleDesc` tiếng Trung khớp 「攻击范围扩大」; `modeOnly` (chỉ có mặt khi thỏa) khớp 「集成战略」. Bản xem trước đọc các boolean đó (`shared/loadoutRecord.js`, GitHub #700) và vẫn khớp dòng Giản thể khi thiếu cờ. Bộ kit chiến đấu vẫn đọc văn bản tiếng Trung |
| `skill` | xem bên dưới | kỹ năng mặc định ở `status.skillLevel` (thường 4, tinh anh 7) |
| `skills[]` | `[{…bản ghi kỹ năng…, "index":0, "isDefault":false}, {…, "index":1, "isDefault":true}]` | **lựa chọn trang bị kỹ năng** (DESIGN §16): mọi kỹ năng mở khóa ở `status` (E1 ⇒ S1–S2, E2 ⇒ S1–S3; mặc định luôn được liệt kê), cùng cấu trúc với `skill` + `isDefault`, ở cấp kỹ năng của quân cờ, `trigger` được phân giải **cho đúng chỉ số kỹ năng đó** (§2.2). Mục có `isDefault` bằng `skill` |
| `modules[]`, `statsBase`, `traitBase`, `talentsBase` | xem §2.2 | chỉ quân cờ tinh anh có `equipLevel > 0`: các module chọn được + bản nền không module mà chúng áp dụng lên |
| `talents[]` | `{"index":0,"name":"火力支援","desc":"…","descRaw":"…","bb":{"self_ammo":3,"duration":20,"ally_ammo":1},"bbStr":{},"rangeGrid":null,"tokenKey":null,"hidden":false,"fromModule":false}` | ứng viên tốt nhất đã mở khóa ở `status` tại tiềm năng tối đa (các ứng viên tới `requiredPotentialRank` 5: các bước 「天赋效果增强」; ứng viên thiên phú module tương tự — mục bị tiềm năng thấp hơn làm thay đổi sẽ nối chuỗi các ứng viên thấp hơn của nó, `potMin` / `potBelow`, §2.3); tinh anh: đã áp dụng nâng cấp thiên phú module (`fromModule`); thiên phú chỉ có dữ liệu của module có `name:null, hidden:true`. Nâng cấp module lên một thiên phú sẵn có sẽ **gộp** blackboard (khóa của module thắng, khóa nền không nêu lại được giữ — ví dụ Utage giữ `min_attack_speed`; nâng cấp của Qiu Bai thêm `atk_scale_t` bên cạnh `atk_scale` cũ: ưu tiên khóa mà văn bản sử dụng). Phần module gắn cờ `isToken` **không** áp dụng lên cán viên; chúng nâng cấp vật triệu hồi của người đó (biến thể `tokens.json`). `containerTokenKey`: id vật triệu hồi thiên phú chính thức khi nó là một container bị thiếu trong character_table (SilverAsh Phong Ấn / 凛御银灰), khi đó `tokenKey` giữ vật triệu hồi của kỹ năng mặc định |
| `tokens[]` | `["token_10028_vigil_wolf"]` | vật triệu hồi (→ `tokens.json`): displayTokenDict + `overrideTokenKey` kỹ năng mặc định + `tokenKey` thiên phú; `tokens.json → variants[chessId].sources` cho biết nguồn nào (một vật triệu hồi chỉ có `display` không được sinh ra bởi kỹ năng mặc định hoặc thiên phú của quân cờ này) |
| `module` | `{"id":"uniequip_002_inside","name":"“最初的惊喜”","type":"MAR-X","level":1,"active":true}` | chỉ kích hoạt trên quân cờ tinh anh |
| `assets` | `{"avatar":"char_498_inside_2","portrait":"char_498_inside_2","spine":"char_498_inside","skillIcon":"skchr_inside_2","subProfIcon":"sub_fastshot_icon"}` | các **id** tài nguyên (URL trong `data/assets.json`); tinh anh dùng ảnh E2 khi có |
| `diyRequirement` | `"TIER_6"` | chỉ dành cho DIY |
| `potDown` | `{"0":{"stats.cost":17},"1":{"stats.respawnTime":70},"2":{"stats.atk":413},"4":{"stats.cost":16}}` (`chess_char_1_06_a`, Thornstar / 刺玫) | những gì tiềm năng thấp hơn làm thay đổi (§2.3; vắng mặt khi không có gì đổi: các ô DIY, 盟约·辅助干员) |

`skill`:

| Trường | Ví dụ | Ý nghĩa |
|---|---|---|
| `skillId`, `iconId`, `name`, `level`, `index` | `"skchr_inside_2"`, `"skchr_inside_2"`, `"“解决麻烦”"`, `7`, `1` | `index` = ô kỹ năng của nhân vật |
| `desc`, `descRaw` | `"攻击力+100%，…攻击装有14发弹药…"` | đã phân giải placeholder |
| `skillType` | `"MANUAL"` | `MANUAL` / `AUTO` / `PASSIVE` |
| `durationType` | `"AMMO"` | `NONE` / `AMMO` |
| `duration` | `0` | giây (0 = tức thời/đạn dược) |
| `spType` | `"INCREASE_WITH_TIME"` | còn có `INCREASE_WHEN_ATTACK`, `INCREASE_WHEN_TAKEN_DAMAGE`, `ON_DEPLOY` (bị động, không SP) |
| `spCost`, `initSp`, `maxChargeTime`, `increment` | `20`, `10`, `1`, `1` | `maxChargeTime > 1` ⇒ nạp tích trữ |
| `bb`, `bbStr` | `{"atk":1,"base_attack_time":-0.3,"attack@trigger_time":14}` | đầu vào bộ kit (DESIGN §5.6) |
| `rangeId`, `rangeGrid` | `null` | ghi đè tầm kỹ năng |
| `activeRange` | `true` (chỉ có mặt khi thỏa) | (fork) `desc` tiếng Trung thay đổi tầm đánh (ATTACK_RANGE_CHANGE của build-data, không phải 「被动效果：攻击范围扩大」) và `rangeGrid` không rỗng: lưới đó là tầm đánh khi kỹ năng đang bật — phần xem trước tầm Kỹ năng của thẻ (`shared/loadoutRecord.js skillAttackRangeGrid`) |
| `activeExtend` | số nguyên ≥ 1 (chỉ có mặt khi thỏa) | (fork) cùng văn bản nhưng không có lưới, kèm `ability_range_forward_extend` N (Archetto S3 "攻击距离+1"): tầm đánh của cán viên mở rộng thêm N khi kỹ năng đang bật |
| `passiveRange` | `true` (chỉ có mặt khi thỏa) | `desc` tiếng Trung khớp 「被动效果：攻击范围扩大」 và `rangeGrid` không rỗng (Thorns the Lodestar S3). Phần xem trước dùng lưới của kỹ năng này (GitHub #700). Khi vắng mặt: cùng dòng Giản thể đó vẫn chọn nó. `desc` đã bản địa hóa thì không |
| `prefabId`, `overrideTokenKey` | | |
| `trigger` | `{"rule":"DEFAULT","rawRule":"DEFAULT","customRangeGrid":null}` | quy tắc tự động tung chiêu (Chiến lược kỹ năng chính thức, PRTS 卫戍协议/帮助 §作战阶段 技能操作; §2.2). Phiên bản mặc định mang danh sách của client thực tế (§2.2: `official`, và `also` = các quy tắc tiếp theo của danh sách, thử sau `rule`; không sai lệch); phần còn lại của ô này mô tả các phiên bản khác. `rule` ∈ `DEFAULT` (chiến lược cơ bản), `SKILL_RANGE` (kỹ năng MANUAL có 技能范围 riêng: `customRangeGrid` = `rangeGrid` của nó, `rawRule` `DEFAULT` — không có dòng chính thức), `ACTIVE_RANGE` (sai lệch có chủ đích ngày 2026-10-05 của chủ sở hữu: kỹ năng MANUAL theo chiến lược cơ bản — gồm cả sai lệch của Deepcolor / 深巡 S2 — hoặc theo dòng `SEARCH` có tầm đánh khi chạy chứa hoàn toàn tầm riêng của cán viên: `customRangeGrid` = tầm khi chạy đó, `rawRule` là dòng chính thức, `DEFAULT` / `SEARCH` / `TAKE_DAMAGE` của 深巡), `TAKE_DAMAGE` (mọi kỹ năng MANUAL Hộ vệ trừ bảy kỹ năng: 深巡 / Liskarm S2, Horn S2 / S3 và Ashlock S1 / S2 là `DEFAULT` với `rawRule` `TAKE_DAMAGE` — sai lệch có chủ đích, `tools/build-data.mjs TRIGGER_DEVIATIONS`, DESIGN §21.29; 深巡 S2 sau đó thành `ACTIVE_RANGE` trên 3-2 — và Yu / 余 S2 là `SKILL_RANGE` với `rawRule` `TAKE_DAMAGE` và `customRangeGrid` là x-1 của cậu, DESIGN §22.10), `SP_FULL` (`ALWAYS` chính thức: các kỹ năng MANUAL của Flagbearer / Tactician / Bard), `CUSTOM_RANGE` (`CUSTOM_RANGE_SEARCH_ENEMY` chính thức, dùng `customRangeGrid`), `SEARCH` (kỹ năng MANUAL của Liberator / Phalanx Caster, Angelina S2/S3 — trừ những kỹ năng có tầm khi chạy lớn hơn thành `ACTIVE_RANGE`: Mint S1, Beeswax S1, Carnelian S3, Młynar S2, Angelina S3), `MLYSS_WTRMAN` (Muelsyse), `GDGLOW_SKILL_2` (Lappland the Decadenza, Eyjafjalla the Hvít Aska S3: "全场存在可选目标时释放技能"). `allies: true` (chỉ có mặt khi thỏa): một dòng đồng minh mà engine chơi như một trong các quy tắc của nó lên đồng minh bị thương, hồi máu được trong `customRangeGrid` — Shu S3 (`data/backups.json`): `TRY_SEARCH_ALLY_SKILL` chính thức ("技能范围内存在可治疗的我方单位时释放技能") → `SKILL_RANGE` trên x-2 (`tools/build-data.mjs TRIGGER_ALLY_RULES`). |

### 2.1 Phương pháp suy luận phân loại chiến đấu (`dmgType` / `attackKind` / `projectile` / `canHitFly`)
- `dmgType`: MEDIC (trừ `incantationmedic`) và `bard` → `heal`; văn bản đặc tính chứa 法术伤害 hoặc nghề CASTER → `arts` — nhưng đặc tính mà 法术伤害 chỉ có khi kỹ năng đang bật ("技能开启时普通攻击会造成法术伤害": Arts Protector, Hoshiguma the Breacher) giữ `phys` cho đòn đánh thường (hiển thị / bot; bộ kit chuyển sang arts khi kỹ năng chạy; 0.2.0); còn lại → `phys`.
- `attackKind`: `bard`, `phalanx`, `librator` → `none` (không đánh thường); heal → `heal`; vị trí RANGED hoặc các nhánh cận chiến có đòn đánh thường tầm xa (`lord`, `fortress`, `shotprotector`, `agent`, `hookmaster`) → `ranged`; còn lại → `melee`.
- `canHitFly`: đơn vị đánh tầm xa trừ khi đặc tính ghi 地面敌人 (Flinger) hoặc nhánh là `fortress` (Pháo đài: Ashlock, Horn — DESIGN §22.13); `skywalker` (Contrail / 蒂比) là true.
- Đây là các giá trị mặc định cho engine chung; bộ kit có thể ghi đè.

### 2.2 Lựa chọn trang bị: kỹ năng & module (DESIGN §16)

Trước trận đấu, người chơi có thể chọn cho mỗi quân cờ gốc **kỹ năng** được trang bị (mọi chỉ số hợp lệ cho cả bản thường lẫn bản tinh anh — `shared/protocol.js loadoutOptions`) và **module** cho bản tinh anh (hoặc không gắn). Dữ liệu mang
đầy đủ thông tin cần thiết để phân giải đơn vị cho `(chessId, skillIndex, moduleId)` (`simdata resolveLoadout / loadoutRecord`,
`DataSource.getChess(id, loadout)`):

- `skills[]` — xem bảng trên. **Phiên bản mặc định sử dụng các trigger chính thức** (từ 2026-11-10, quyết định của chủ sở hữu: "build any that was wrong compared to official. everything"): `tools/versions/act2autochess.mjs skillTriggers` trỏ tới `tools/versions/official-skill-triggers.json`, tức `skillTriggerDataList` / `skillRangeDict` của client thực tế (Kengxxiao/ArknightsGameData 6f63c14e, CN 2.7.91), và `server/plugins/officialUnitBuilder.js officialTrigger` phân giải từng kỹ năng đúng như `AutoChessBattleTrigger` của client — chỉ kỹ năng MANUAL; dòng của cán viên ứng với chỉ số kỹ năng đó (hoặc −1), nếu không có thì dòng nhánh (subProfession), nếu không có thì dòng nghề (mọi chỉ số kỹ năng), nếu không có thì `[COMBAT_OR_ATTACK, SKILL_RANGE_ENEMY]`; các kiểu trong một dòng được thử lần lượt (OR). `rule` là kiểu đầu tiên ánh xạ sang quy tắc của chúng ta, `also` là các kiểu còn lại (`[{ rule, customRangeGrid, allies? }]`), `official` là danh sách của client, `rawRule` là kiểu đầu tiên của nó. ALWAYS → `SP_FULL`, ON_TAKE_DAMAGE → `TAKE_DAMAGE`, COMBAT_OR_ATTACK → `DEFAULT`, ATTACK_RANGE_ENEMY → `SEARCH`, SKILL_RANGE_ENEMY → `SKILL_RANGE` trên `rangeGrid` của kỹ năng (`SEARCH` nếu không có: client lùi về tầm đánh), CUSTOM_RANGE_ENEMY → `CUSTOM_RANGE`, các kiểu ALLY → `SKILL_RANGE` kèm `allies` (không lưới: tầm đánh), GLOBAL_RANGE_ENEMY → `GDGLOW_SKILL_2`. Hai sai lệch được giữ lại (`OFFICIAL_TRIGGER_DEVIATIONS`, quyết định ngày 2026-11-10 của người dùng — client đã được kiểm tra: Mùa 3 chính thức hành xử đúng như người chơi báo cáo nên đây là lựa chọn gameplay): Yu / 余 S2 chỉ là `SKILL_RANGE` trên x-1 của cậu, không bao giờ kích khi bị đánh (GitHub sganggs/Stronghold-Protocol#32 mục 1); và 7 kỹ năng MANUAL không có tầm riêng nhưng tầm đánh khi chạy chứa hoàn toàn tầm của cán viên (Archetto S3, Passenger S2, Hellagur S3, Saga S3, Pallas S2, Hoederer S3, Jessica the Liberated S3 — không gồm Surtr S2 / S3 vốn có tầm riêng trên dòng của mình, cũng không gồm Fiammetta S1 vốn bị client thực tế bỏ qua phần +1) được thêm `ACTIVE_RANGE` trên tầm đó vào danh sách; `trigger.deviation` nêu tên từng trường hợp. Không còn quy tắc cũ nào khác được áp dụng ở đây (không có `TRIGGER_DEVIATIONS`, `STANDIN_TRIGGER_DEVIATIONS`, `UNIT_TRIGGER_CORRECTIONS`, các `ACTIVE_RANGE` khác hay đổi tên dòng đồng minh); các quy tắc bên dưới thuộc về các phiên bản khác (với các bảng ghim riêng của chúng). Trigger theo kỹ năng (`tools/build-data.mjs resolveTrigger`): dòng theo charId (`skillIndex` chính xác, hoặc −1 = mọi kỹ năng) → dòng theo subProfession → dòng theo profession. Các dòng theo lớp áp dụng cho **mọi chỉ số kỹ năng** — PRTS nêu cả lớp ("重装干员", "先锋-战术家、先锋-执旗手、辅助-吟游者分支干员", "近卫-解放者、术师-阵法术师分支干员"; một Phalanx không bao giờ đánh khi tắt kỹ năng nên dòng này phải bao phủ cả S2 mặc định của Mint) — nhưng chỉ cho kỹ năng **MANUAL**: kỹ năng AUTO giữ nguyên quy tắc riêng (DEFAULT; bộ kit thêm quy tắc bản gốc khi cần, ví dụ Gummy S1). Sau đó, một kỹ năng MANUAL của cán viên có `rangeId` là 技能范围 — mô tả không phải thay đổi tầm đánh ("攻击范围扩大 / 改变 / 缩小 / 缩短", "攻击距离+N / 加长 / 缩短") — là `SKILL_RANGE` với `customRangeGrid` = `rangeGrid` của nó; vật triệu hồi giữ DEFAULT. `customRangeGrid` của `CUSTOM_RANGE` lấy từ `skillRangeDict[skillId]`. Cuối cùng, quy tắc ngày 2026-10-05 của chủ sở hữu (một sai lệch có chủ đích): một kỹ năng MANUAL của cán viên ở DEFAULT (không có dòng, hoặc mục DEFAULT của `TRIGGER_DEVIATIONS` / `STANDIN_TRIGGER_DEVIATIONS` — 深巡 S2) hoặc ở dòng `SEARCH` (cũng là quyết định ngày 2026-10-05 của chủ sở hữu) có tầm đánh khi chạy — lưới `rangeId` của nó khi văn bản là thay đổi tầm đánh, ngược lại là tầm của cán viên mở rộng thêm `ability_range_forward_extend`; tuyệt đối không tính "被动效果：攻击范围扩大" (Thorns the Lodestar S3) — chứa hoàn toàn `rangeGrid` của chính bản ghi là `ACTIVE_RANGE` với `customRangeGrid` = tầm khi chạy đó (`activeAttackGrid`, `ACTIVE_RANGE_OVER`; các dạng thay thế cũng vậy). (Research 03 Addendum C1 từng đọc `skillIndex 0` của các dòng là "chỉ kỹ năng 1" theo bản chép lại của BWIKI; đã bị thay thế sau user playtest #6.)
- `modules[]` (tinh anh, `equipLevel > 0`): mọi `uniequip` **ADVANCED** của nhân vật (`uniequip_001_*` INITIAL là "không gắn module" = lựa chọn `'none'`), theo thứ tự chính thức, ở `equipLevel` của quân cờ (1, T6: 3):

| Trường | Ví dụ (`chess_char_6_11_b`) | Ý nghĩa |
|---|---|---|
| `uniEquipId`, `name`, `typeName`, `typeIcon`, `icon` | `"uniequip_003_mlyss"`, `"落叶四季"`, `"TAC-Y"`, `"tac-y"`, `"uniequip_003_mlyss"` | |
| `isDefault`, `level` | `false`, `3` | mặc định = `defaultUniEquipId` (= `module.id`) |
| `attr` | `{"maxHp":170,"atk":28,"def":28}` | phần cộng thẳng chỉ số (tên trường của stats): `stats = statsBase[f] + attr[f]` (đã làm sạch nhiễu float) |
| `traitOverride` | `{"desc":"…提升至165%","descRaw":…,"bb":{"atk_scale":1.65},"bbStr":{},"rangeGrid":null,"moduleDesc"?:…}` \| `null` | toàn bộ đặc tính với module này (`desc`, rồi dòng cộng thêm `moduleDesc` khi có — xem `trait` ở trên); `null` ⇒ `traitBase` |
| `talentChanges[]` | `{"talentIndex":1,"name":"开源节流","desc":…,"descRaw":…,"bb":{"cost":-2,"runtime_cost":-2},"bbStr":{},"rangeGrid":null,"tokenKey":null,"hidden":false}` | các bổ sung/ghi đè thiên phú (`talentIndex` −1 = thiên phú ẩn mới chỉ có dữ liệu); áp dụng lên `talentsBase` bằng quy tắc gộp của bản dựng (`simdata composeTalents`: ghi đè lên chỉ số có sẵn sẽ gộp blackboard, khóa của module thắng) |

- `statsBase` / `traitBase` / `talentsBase` — bản ghi tinh anh **khi không có** bất kỳ module nào (`stats` / `trait` / `talents` giữ nguyên module mặc định, không đổi). `test/data.test.js` chứng minh rằng việc ghép module mặc định lên bản nền tái tạo chính xác `stats`, `trait` và `talents` cho mọi quân cờ tinh anh.
- Bản tinh anh không có module (Contrail / 蒂比, SilverAsh Phong Ấn / 凛御银灰): `modules: []`, base = giá trị của chính nó. Quân cờ thường không có các trường này.
- Các phần module gắn cờ `isToken` và blackboard thuộc tính theo vật triệu hồi đi vào vật triệu hồi: `tokens.json → variants[owner].byModule` (§14). Lựa chọn module không bao giờ làm thay đổi phân loại chiến đấu (`dmgType`…; trình dựng sẽ cảnh báo nếu có module nào làm đổi).

### 2.3 Tiềm năng thấp hơn tối đa: `potDown` và thiên phú nối chuỗi (0.2.2)

Tiềm năng (潜能 1–6) là thiết lập theo từng cán viên của người chơi (Điều phối cán viên, quyết định ngày 2026-10-08 của chủ sở hữu — mặc định Tiềm năng 6;
chính thức: 调度手册 「卫戍协议中干员潜能由自身已持有干员潜能决定」). Mọi bản ghi được dựng ở **tiềm năng tối đa** và mang theo
những gì các mức thấp hơn thay đổi; `shared/potential.js atPotential(rec, potential)` tổng hợp bản ghi tại một mức tiềm năng
(hạng dữ liệu r = potential − 1, `potentialRanks[r]` của character_table là bước chuyển từ hạng r lên r + 1). Cùng kiểu chú thích này
có trên bản ghi quân cờ, các dạng đơn vị `backups.json` (§18) và biến thể vật triệu hồi (`tokens.json` và biến thể `tokens` của `backups.json`,
§14 — tiềm năng của chủ sở hữu; các mặc định cấp cao nhất của bản ghi token giữ ở mức tối đa):

- `potDown`: `{ "<rank>": { "<dotted.path>": value } }` — với mỗi hạng 0–4, giá trị chính xác tại hạng đó của mọi lá dữ liệu
  khác với hạng ngay trên nó (`stats.*` / `statsBase.*` của bản ghi, `stats.*` của một dạng; các mục `stats.deployLimit`, `stats.deckStack`, `count`, `bySkill.<i>.count`, `byModule.<id>.stats.*` của một biến thể). Áp dụng từ hạng 4
  xuống tới hạng mong muốn, mỗi giá trị ghi đè lên trước, để mọi lá kết thúc đúng ở giá trị của hạng đó.
- một mục thiên phú (`talents`, `talentsBase`, `modules[].talentChanges`; `talents` và `byModule[*].talents` của một biến thể)
  mà hạng thấp hơn làm thay đổi: `potMin` = hạng thấp nhất mà nó còn hiệu lực, `potBelow` = các trường mà mục ngay dưới nó
  thay đổi (`desc`, `descRaw`, `bb` …), bản thân nó lại nối chuỗi theo đúng cách đó — các ứng viên theo `requiredPotentialRank`
  (土壤基肥改良 của 刺玫 `potMin` 4: 11% → 8%; 不毁重构 của Mon3tr dưới hạng 4 của chủ sở hữu: 3 s / 1200).

`tools/build-data.mjs` chạy trình dựng chess / backups / tokens ở mọi hạng (`ctx.potRank`) và chú thích bản dựng hạng tối đa từ các bản còn lại; quá trình dựng sẽ thất bại nếu `atRank` không tái tạo chính xác mọi hạng, và sự tương đồng dạng đơn vị (§18) phải đúng ở mọi hạng. Không có thứ gì khác phụ thuộc vào tiềm năng (không có kỹ năng, đặc tính hay độ dài danh sách). Bản dịch dữ liệu (`data/i18n/*.json`) cũng dịch cả các văn bản nối chuỗi đó. Luyện độ (phần thưởng Tự sở hữu) không phải trường trong bản ghi: nó là `char_attribute_mul` của các bản ghi `CHAR_MAP` `aceffect_char_1…4` trong `effects.json` (§7), được áp dụng lên đơn vị.

### 2.4 Xưởng Cán Viên / Operator Forge (fork)

Cài đặt → *Thêm cán viên* (*添加干员*) mở `/tools/add-operator.html`, luồng đầy đủ (xem [docs/OPERATOR_FORGE.md](OPERATOR_FORGE.md)).
Nó phân giải một trang wiki sang một id `char_*` chính thức, chạy cùng các hàm hỗ trợ `buildChess()` / `buildTokens()` như trình dựng này,
tải Spine/mỹ thuật của cán viên đó và ghi một cặp quân cờ thường + tinh anh vào `data/chess.json` / `data/tokens.json`. `server/operator-forge.js` mở các endpoint `GET /api/operator-forge/meta|search` và
`POST /api/operator-forge/preview|apply|edit|revert|delete`; quyền ghi mặc định giới hạn cho loopback/mạng riêng hoặc bảo vệ bởi `OPERATOR_FORGE_TOKEN`. Các cán viên thêm vào được lưu bền vững trong `data/custom-operators.json` (quân cờ, vật triệu hồi, thành viên minh ước/đặc chất, các bản ghi đặc chất tự soạn đầy đủ dưới `custom.garrisonRecords` và danh mục entries). Văn bản Đặc chất / Thuộc tính tiếng Việt tự soạn được biên dịch bởi `shared/garrison-effect-compiler.js` chỉ sử dụng các con số của tác giả và các id đồng minh từ `/api/operator-forge/meta`; mỗi quy tắc trở thành một bản ghi `garrison_x_bf_<charId>_NN` và một id trong `garrisonIds` của cán viên. `tools/build-data.mjs` gộp lại lớp phủ đó *sau* các bước kiểm tra toàn vẹn chính thức — nên việc dựng lại không bao giờ làm rơi mất cán viên thêm từ Forge hay các bản ghi đặc chất tự soạn dù id của chúng nằm ngoài số lượng kỳ vọng của hồ sơ phiên bản. Chuỗi hiển thị được gộp vào `public/i18n/en.json` / `vi.json` kèm lớp phủ bền vững trong `data/custom-i18n.json` (§[I18N](I18N.md)). `/apply` nạp lại snapshot dữ liệu của máy chủ; client cần tải lại trang và tạo trận mới để thấy cán viên. `/edit` thay thế cặp bản ghi được sinh ra của một mục (bậc là một phần của chess id nên toàn bộ bản ghi, vật triệu hồi, thành viên, tham chiếu tài nguyên và dữ liệu nghiên cứu đều được tạo lại); `/delete` hoàn tác phần ghi. Cả hai đều sao lưu mọi tệp chạm tới theo cùng một dấu thời gian và nạp lại snapshot máy chủ. Thay vào đó, việc sửa một cán viên có sẵn (shipped) lưu bản snapshot cặp đầy đủ dưới `custom.shippedReplacements[<baseId>]` và bản snapshot đầu tiên trước khi sửa dưới `custom.shippedOriginals[<baseId>]`; `/revert` khôi phục bản sau và xóa bản trước. Trình dựng áp dụng lại các bản thay thế đã lưu sau khi dựng lại các bảng chính thức, còn bản gốc chỉ dùng để hoàn tác và không bao giờ gộp vào dữ liệu game.
Cùng bộ dữ liệu và mỹ thuật đó có thể xuất ra thành APK ngoại tuyến và cài bằng `adb` ngay từ trang công cụ (§[OPERATOR_FORGE](OPERATOR_FORGE.md));
APK xuất ra đóng gói đúng `data/` và `public/assets/` hiện tại nên khớp với những gì máy chủ vừa nạp lại.
Các preset cung cấp sẵn đã có trong lớp phủ đó [src: `data/custom-operators.json:3-10`] được nhận diện bằng char / chess id chính xác trong `public/js/ui/loadoutModel.js`: chúng không phải ô Trang bị Cán viên (Operator Loadout), và một lựa chọn hay tiềm năng cũ lưu lại cho chúng sẽ không được đếm hay gửi đi. Các cán viên thêm qua Forge vẫn đủ điều kiện; cờ `custom: true` dùng chung cho cả hai nhóm và không bao giờ được dùng làm bộ lọc.

### 2.5 Xưởng Minh Ước / Bond Forge (fork)

Cài đặt → *Xưởng Minh Ước* (*盟约工坊*) mở `/tools/add-bond.html` (không yêu cầu cổng studio). Trình biên dịch trên trình duyệt
(`public/tools/bond-effect-compiler.js`) có văn phạm đóng: nó chuyển các giá trị ATK / DEF / HP / ASPD / RES tiếng Việt, xuyên DEF/RES, sát thương nhận/gây ra, hút máu (`Hút máu … theo sát thương gây ra`),
xác suất tăng chỉ số theo từng lớp (`Mỗi lớp có X% xác suất tăng N% ATK`), hệ số đòn tất sát tự soạn (`… đòn tất sát … ×N`), hồi SP (`skillEnd` / `deploy`), tiêu hao SP và một token id triệu hồi
thành cùng định dạng `bb` / `buffs` như các minh ước có sẵn, với các dòng `Mỗi lớp …` cho giá trị theo lớp. Dấu `+` / `-` viết sẵn (hoặc *Giảm*) được giữ nguyên theo dấu của tác giả; không tự suy diễn dấu.
Vật triệu hồi chỉ có thể dùng token đã có sẵn trong `data/tokens.json`, được chọn ngay trong biểu mẫu. Bộ chọn ngôn ngữ của trang tải và ghi nhớ một gói ngôn ngữ (`switchLang`), mang lựa chọn đó sang Xưởng Cán Viên và vẽ lại tên vật triệu hồi từ dữ liệu game đã bản địa hóa; `中文` được cung cấp bên cạnh năm gói ngôn ngữ. Trình biên dịch báo các câu nó không hiểu thay vì tự bịa số; điều kiện kích hoạt hoặc thời lượng nêu trong văn bản chỉ là chữ xem trước — bản ghi thực thi áp dụng các con số đó thành chỉ số cố định theo từng lớp. `server/bond-forge.js` mở `GET /api/bond-forge/meta|entry|wiki-icon` và `POST /api/bond-forge/preview|apply|edit|delete`, với cùng cổng loopback/mạng riêng hoặc `OPERATOR_FORGE_TOKEN` như công cụ cán viên; proxy lấy icon wiki giới hạn 12 yêu cầu/phút mỗi client và ảnh tối đa 4 MiB. `tools/bond-forge.mjs` lưu bản ghi vào `data/custom-bonds.json`, gộp vào `data/bonds.json`, và lưu các lớp phủ dịch thuật có gắn hash vào `data/i18n/forge.<lang>.json` (bắt buộc `vi` và `en`; `ja`, `ko` và `zh-TW` tùy chọn). Icon được ghi ra `public/assets/bond/<id>.<hash>.<ext>` và URL đó được lưu vào `bonds[id]` của `data/assets.json`;
mã băm là 12 chữ số hex đầu của SHA-256 của tệp [src: `tools/bond-forge.mjs bondIconPath`], nên thay thế ảnh cùng định dạng vẫn làm đổi URL và không thể bị phục vụ từ mục cache immutable cũ. Chỉnh sửa không tải ảnh mới giữ nguyên URL hiện tại; tệp cũ cùng id bị xóa và `/entry` trả về URL đó để biểu mẫu Edit hiển thị. `/entry` cũng trả về `levelTexts`, tên, ngưỡng, token, phân loại và thành viên đã lưu, nhờ vậy **Edit** nạp lại nguyên văn các câu tác chiến/phi tác chiến của tác giả; việc vẽ lại các hàng cấp độ khi đang nạp hay đặt lại biểu mẫu không còn ghi đè lên văn bản của biểu mẫu trước. Các bản ghi lưu trước khi có `levelTexts` lùi về dùng dòng `source` lưu trên từng hiệu ứng đã biên dịch. `tools/build-data.mjs` gộp lại lớp phủ sau các kiểm tra toàn vẹn, và `/apply` nạp lại snapshot dữ liệu máy chủ nên minh ước xuất hiện trong lựa chọn minh ước của công cụ cán viên ở lần tải trang tiếp theo. `server/sim/content/bonds/custom.js` chỉ áp dụng các bản ghi mang buff `bondforge:effect`; khi không có bản ghi nào như vậy thì không làm gì cả, nên các minh ước có sẵn không bị ảnh hưởng. Khi chiến đấu, nó đọc `customForgeEffects` cho các hành động SP, triệu hồi và hút máu, dùng cùng các khóa và hook của engine như minh ước có sẵn (`defIgnorePct` / `resIgnorePct`, `spCostMul`, `gainSp`, `spawnToken`); hút máu đi qua `damageApplied` [src: `server/sim/professions.js:147-153`] và hồi máu cho người gây sát thương theo tỷ lệ tác giả đặt của lượng sát thương sau giảm trừ. Hồi máu không phải xác suất nên tỷ lệ nhân theo lớp không bị áp trần 100% bịa đặt. Vị trí đặt vật triệu hồi là điểm đơn giản hóa có chủ đích duy nhất phía tác giả.

Biểu mẫu hiện tách riêng trường hiệu ứng **tác chiến** và **phi tác chiến**, đồng thời hỏi phân loại SEASON / REGULAR (*Liên minh cốt lõi / Core Alliance* và *Liên minh phụ thêm / Add-on Alliance*); Xưởng Cán Viên dùng cùng tên gọi tiếng Việt này như thay đổi thuần nhãn cho các nhóm minh ước và nhãn đặc chất. Văn bản phi tác chiến là một văn phạm đóng bao gồm các mốc `Mỗi N lớp nhận … tiền / vật phẩm cùng cấp cửa hàng / nhân vật cùng cấp cửa hàng` và các mệnh đề bán. Một câu bán có thể liệt kê nhiều phần thưởng cách nhau bằng dấu phẩy sau `Bán nhân vật có X% xác suất …`: `nhận thêm N tiền`, `nhận N vật phẩm cùng cấp cửa hàng`, `nhận N nhân vật cùng cấp cửa hàng` hoặc `nhận N nhân vật cấp T`. Cụm `Mỗi lớp +Y% xác suất` theo sau áp dụng cho **mọi** xác suất bán đã viết (xác suất nhận tiền 100% vẫn bị kẹp ở 100%); nó không bao giờ gắn vào tỷ lệ hút máu hay phần trăm chỉ số thuần túy. Mọi mốc, số lượng, phần trăm và bậc cố định phải do tác giả tự viết (phần thưởng ngẫu nhiên cũng phải viết rõ `cùng cấp cửa hàng`), câu nằm ngoài các mẫu này sẽ bị liệt kê là không nhận diện được. Bộ xử lý meta toàn cục của nó thanh toán mỗi mốc một lần từ số lớp bền vững mà **không có cổng yêu cầu hiện diện trên bàn cờ hay kích hoạt** ([FORGE] hành vi phía tác giả; bản tương đương có nguồn `bond_layer_gain_coin` [src: `data/bonds.json` visiShip / miraShip, `server/sim/content/bonds/addon/meta.js:45-67`] còn yêu cầu minh ước phải đang kích hoạt). Nó đi qua các hook bắt kịp có sẵn [src: `server/sim/content/bonds/addon/meta.js:32`] cộng thêm `onLayers`; phần thưởng cùng cấp đọc `ctx.shopLevel()` và truyền bậc đó vào `ctx.rollItem({tier})` / `ctx.rollChess({tier})` [src: `server/match/effectsMeta.js:545,648-656`]. Các câu bán thì đi qua `onSold`: mỗi mệnh đề quay `ctx.rng()` với `baseChance + perLayerChance × layers` (kẹp tối đa 1) và trả thưởng khi trúng lượt quay riêng của nó, được cất sang vòng sau sau khi giai đoạn chuẩn bị kết thúc giống tiền minh ước phụ thêm có sẵn [src: `server/sim/content/bonds/addon/meta.js:32,142-144`]. Các hiệu ứng forge này dùng khóa riêng: con số hút máu chính thức nằm trong khóa trang bị / bộ kit cán viên (`attack@steal_hp` / `attack@steal_hp_max` [src: `server/sim/content/kits/ops/chess_char_5_06-etlchi.js:114`]), không phải khóa cấp minh ước, nên tác giả viết thẳng phần trăm thay vì chép các con số đó. Phần thưởng vật phẩm và cán viên cùng cấp được trao ngay ở cấp cửa hàng hiện tại; bậc cố định viết ra chỉ quay đúng bậc đó. Chỉ tiền mới được cất giữ sau khi kết thúc chuẩn bị. [FORGE] Chí mạng đi qua hook `hit` và nhân `c.dmg.mul` cho các đòn đánh do thành viên gây ra [src: `server/sim/content/kits/ops/chess_char_4_06-kroos2.js:32-45`]. Xác suất tăng chỉ số theo lớp quay một lần cho mỗi lớp khi thiết lập trận đấu và ở mỗi `layerGain`; số lần trúng được cộng dồn trên tập hợp cục bộ của trận đấu và gộp vào `forgeMods`, nên làm mới không bao giờ quay lại một lớp đã định đoạt. Hút máu, mọi xác suất bán, xác suất chỉ số và chí mạng đều gắn chỉ số mô tả `{i:0%}` tự điền từ `effectDescParams` [src: `docs/DATA.md` §3], nên thẻ hiển thị đúng con số tác giả nhập mà không cần nhập tay lại.

Hiệu ứng minh ước cũng có thể viết theo từng bậc. Biểu mẫu tạo một cặp ngưỡng/hiệu ứng cho mỗi mốc số lượng được tác giả điền; hiệu ứng để trống sẽ không thêm buff nào ở bậc đó. Chế độ *cộng dồn* (*cumulative*) mặc định áp dụng mọi bậc đã đạt (bậc cao bao gồm cả các hiệu ứng bậc thấp); tác giả có thể chọn *chỉ bậc cao nhất đã đạt* (*highest reached level only*) để phần hiệu ứng riêng của bậc đó thay thế các bậc thấp hơn. Lựa chọn được lưu dưới dạng `customForgeEffects.tierEffectMode` (`'cumulative'` hoặc `'highest'`); trường vắng mặt giữ nguyên quy tắc cộng dồn cũ. `customForgeEffects.tierEffects[]` giữ phần dữ liệu chạy không hậu tố cho từng bậc, trong khi `bb` / `buffs` có hậu tố của bản ghi giữ cho mô tả và hiển thị bậc đầu tiên đọc được. Các bản ghi phẳng kiểu cũ vẫn hợp lệ. Trình biên dịch đánh lại toàn bộ chỉ số placeholder mô tả ở mức toàn cục, và trình phân giải thẻ dùng cùng cách chọn bậc với trình cài đặt chiến đấu, nên `{i:0%}` được điền từ đúng dữ liệu đang có hiệu lực.

Kích hoạt có hai chế độ. Chế độ tăng dần (Upward) nhận bất kỳ 2–16 mốc số lượng tăng nghiêm ngặt do tác giả điền; chế độ chính xác (exact) nhận một mốc N duy nhất và ghi `count_threshold_downward` với `maxCount: N`, nên chỉ kích hoạt khi có đúng N — quy tắc Độc Hành (Solo) tổng quát hóa từ `thresholds: [1], maxCount: 1` [src: `data/bonds.json` soloShip, `server/match/bondsMeta.js:169-177`]. Mọi bản ghi forge giữ `weight: 10` và phân tách `isCore` / `bondType`, nên lượt bốc thăm cấm trước trận lấy mẫu chúng từ cùng các nhóm cốt lõi / phụ thêm như các minh ước có sẵn [src: `tools/bond-forge.mjs` buildRecord, `server/match/pool.js:41-50`]. Trang web liên kết tới một bảng tra cứu cú pháp ngay trong trang bao gồm chỉ số theo lớp, hút máu hồi theo sát thương gây ra, xác suất chỉ số theo lớp, hệ số chí mạng, tiền và vật phẩm theo xác suất bán, mốc nhận tiền, phần thưởng cùng cấp cửa hàng và vật triệu hồi.

---

## 3. `bonds.json` — `{ [bondId]: Bond }` (23 minh ước, 8 cốt lõi)

| Trường | Ví dụ (`deputShip`) | Ý nghĩa |
|---|---|---|
| `bondId`, `name`, `identifier` | `"deputShip"`, `"助力"`, `14` | |
| `isCore`, `bondType`, `bondOrder`, `powerIdList` | `false`, `"REGULAR"`, `2`, `[]` | cốt lõi = `isPower` (SEASON); `powerIdList` = danh sách id quốc gia/nhóm/đội để suy xuất minh ước cho DIY (`backups.json diy.operators[*].bonds`, §18) |
| `iconId` | `"icon_deputShip"` | |
| `activeCount` | `2` | số lượng kích hoạt chính thức |
| `thresholds` | `[2,3]` | các mốc số lượng thành viên tăng dần giúp nâng bậc (bậc = số ngưỡng đã đạt). yan `[3,6,9]`, egir `[3,5]`, sunt `[2,5]`, solo `[1]` |
| `maxCount` | `null` (solo `1`) | `count_threshold_downward`: chỉ kích hoạt khi `count ≤ maxCount` |
| `thresholdTemplate` | `"count_threshold_upward"` | còn có `_downward` (Độc Hành), `_upward_golden` (Tuyệt Kỹ) |
| `countMode` | `"BOARD"` | `BOARD` (quân cờ gốc khác nhau trên bàn), `BOARD_AND_DECK` (+bài tay: Viễn Kiến/Kỳ Tích/Đầu Tư), `BOARD_ALL_CHESS` (Tuyệt Kỹ: mọi quân cờ tinh anh trên bàn, tính cả trùng lặp) |
| `countsHand`, `countsGoldenOnly` | `false`, `false` | các cờ tiện ích |
| `activeType`, `isActiveInDeck`, `noStack`, `weight`, `maxInactiveBondCount` | `"BATTLE"`, `false`, `false`, `10`, `-1` | `weight` 0 ⇒ không bao giờ bị bốc để cấm đầu trận |
| `layerMilestones[]` | `[{"layer":25,"mode":"every","effect":"bond_layer_added_reward_equip"}]` | sức mạnh theo số lớp: `reach` (khi L ≥ layer), `every` (mỗi bội số), `first` (chốt một lần) |
| `desc`, `descRaw` | | văn bản bảng minh ước |
| `effectId`, `effectName`, `effectDesc`, `effectDescRaw` | `"bondeffect_deput"`, …, `"所有干员防御力+{0:0%}（受层数影响）…"` | văn bản trong trận có các placeholder **theo vị trí** |
| `effectDescParams[]` | `[{"index":0,"format":"0%","base":"base_def","perStack":"def_per_stack"}]` | `{i:fmt}` = `bb[base] + bb[perStack] × layers` — số lớp không bao giờ vượt 999 (`MAX_GARRISON_STACK` chính thức, không nằm trong bảng nào: `shared/constants.js` `BOND_LAYER_CAP`, research 11) |
| `bb`, `bbStr` | `{"base_def":0.15,"def_per_stack":0.012,"respawn_time":-0.3,"layer":2,"count":3,"more_layer":4}` | toàn bộ buff gộp lại (cái đầu thắng) |
| `buffs[]` | `[{"key":"env_gbuff_new","bb":{…},"bbStr":{"key":"act1autochess_bond_eff_deput"}}, …]` | các buff chính thức chính xác (ví dụ Sargon có buff thứ hai chỉ hợp lệ với `band_narant`) |
| `baseParams`, `perStackParams` | `["base_def"]`, `["def_per_stack"]` | descParamBaseList / descParamPerStackList chính thức |
| `members[]`, `visibleMembers[]` | `["chess_char_1_06_a",…]` | các chessId gốc (thường) bao gồm ẩn / chỉ visible |
| `spec` | `{"tiers":[{"need":"…","effect":"…"}],"formulas":{…},"layerGain":"…",…}` | đặc tả cài đặt research 02 (null nếu không có research) |

## 4. `garrisons.json` — `{ [garrisonId]: Garrison }` (249; 43 `effectKey` phân biệt)

| Trường | Ví dụ | Ý nghĩa |
|---|---|---|
| `garrisonId` | `"garrison_30_a"` | `_a` thường, `_b` bản tinh anh; bản ghi tự soạn dùng `garrison_x_bf_<charId>_NN` |
| `desc`, `descRaw` | `"<获得时>获得等于当前调度中心等级的【炎】层数（无需激活盟约）"` | chuỗi tiếng Trung là nguồn cho bộ mô phỏng; các dòng tiếng Việt tự soạn là lớp phủ khóa theo đường dẫn trong `data/i18n/forge.<lang>.json` |
| `eventType`, `eventTypeDesc`, `eventTypeIcon` | `"SERVER_GAIN"`, `"单次叠加"`, `"icon_bond"` | `IN_BATTLE`, `SERVER_GAIN` khi nhận được, `SERVER_PREP_START` khi vào giai đoạn chuẩn bị, `SERVER_PREP_FIN` khi kết thúc giai đoạn chuẩn bị, `SERVER_CHESS_SOLD`, `SERVER_PRICE`, `SERVER_REFRESH_SHOP` |
| `effectType` | `"SERVER_ADD_BOND_METHOD"` | |
| `effectKey` | `"SERVER_ADD_BOND_METHOD"` / `"act1autochess_gar_eff_attrByBond"` | khóa trình xử lý: `bbStr.key` (rune chiến đấu) else `effectType` |
| `battleRuneKey`, `charLevel` | `null`, `0` | |
| `bb`, `bbStr` | `{"multi":1}`, `{"add_method":"shoplv","bond":"yanShip"}` | |
| `owners[]` | `["chess_char_1_03_a"]` | các quân cờ mang nó (bao gồm đặc chất được tham chiếu bởi đặc chất khác, có thể không có chủ sở hữu) |

## 5. `items.json` — `{ [itemChessId]: Item }` (115 = 56 EQUIP × 2 + 3 MAGIC)

| Trường | Ví dụ (`chess_item_1_01_e_a`) | Ý nghĩa |
|---|---|---|
| `id`, `baseId`, `goldenId`, `isGolden` | `"chess_item_1_01_e_a"`, …, `"chess_item_1_01_e_b"`, `false` | |
| `trapId`, `iconId` | `"trap_1041_acarm041"` | id icon = trapId |
| `identifier`, `shopSortId` | `267`, `1` | |
| `name` | `"维式重锤"` | |
| `itemType` | `"EQUIP"` | `EQUIP` (trang bị, tối đa 2) / `MAGIC` (Phép / Arts, thả lên một ô) |
| `tier`, `price`, `hideInShop` | `1`, `1`, `false` | giá bản tinh anh là 5 (không bao giờ bán ở cửa hàng) |
| `shopExcluded`, `shopExcludedBy` | `false`, `null` / `true`, `"维多利亚盟约每25层 / 洛洛的定制品"` | các vật phẩm chỉ tạo từ hiệu ứng mà cửa hàng không bao giờ bán dù bảng chính thức không ẩn chúng (`tools/build-data.mjs SHOP_EXCLUDED_ITEMS`, có nguồn: 4 Búa Trọng Lực Victoria đặc biệt — Run rẩy / Bất tử / Tăng tốc / Thiêu đốt — và Tế Bào Đột Biến; user playtest #4 mục 5), cả thường lẫn tinh anh. `sim/simdata.js isShopItem` (EQUIP không phải tinh anh, không `hideInShop`, không `shopExcluded`) là vị từ duy nhất của mọi lượt rút vật phẩm cửa hàng (ô vật phẩm cửa hàng, thẻ Tiếp tế Đạo cụ / Cửa hàng Bí mật, `pool_equip_normal` / `_shop_1` / `_kathe` / `_narant`, `Match.rollItemId`): 51 trên 56 vật phẩm thường; thẻ vật phẩm hiện `shopExcludedBy` làm nguồn gốc |
| `mergeable`, `upgradeNum`, `upgradeChessId` | `true`, `2`, `"chess_item_1_01_e_b"` | 2 bản sao → tinh anh; `upgradeNum` 100 = không bao giờ hợp nhất |
| `duration` | `-1` | trapDuration |
| `giveBondId`, `givePowerId`, `canGiveBond` | `"victoriaShip"`, `null`, `false` | Thể Đồng Cấu Biến Hình (`canGiveBond`) cấp `giveBondId` của trang bị *còn lại* đang gắn |
| `requiresBondId` | `null` / `"yanShip"` | trang bị đặc trưng minh ước bậc VI (research 04) |
| `effectId`, `effectName`, `desc`, `descRaw` | `"eff_acarm041"`, …, `"攻击力+15%"` | |
| `noDiy` | `true` / vắng mặt | chỉ có mặt khi văn bản hiệu ứng chính thức khớp 「无法装备给自编干员」 hoặc 「无法装备给自选干员」 (Đèn hiệu / 信标, cả hai phẩm chất). Luồng trang bị từ chối vật mang là Tự chọn. Các vật phẩm khác bỏ qua trường này |
| `buffs[]`, `params` | `[{"key":"env_gbuff_new_with_verify","countType":"NONE","bb":{"atk":0.15},"bbStr":{"key":"attr_common_global_buff"}}]` | |
| `category`, `kind`, `family`, `implFormula` | `"STAT"`, `"passive"`, `null`, `"ATK% += atk …"` | research 04 (các nhóm: STAT, ON_HIT, SURVIVAL, SP, ECONOMY, RECRUIT, BOND, BOND_GRANT, SET, BOND_SIGNATURE, MAGIC); `implFormula` bị ghi đè bởi `tools/build-data.mjs ITEM_RULES` ở chỗ research 04 bị sai (Tế Bào Đột Biến; mục research của nó cũng mang phần đính chính) |
| `note` | `null` / `"生效时原干员销毁，突变细胞与其他装备退回整备区，可再次配发；随后获得一名高一阶的随机初始干员（最高6阶），进入整备区，需要重新部署"` | quy tắc bị lược trong văn bản chính thức (`ITEM_RULES`, có nguồn; thường và tinh anh), hiển thị dưới hiệu ứng trên thẻ vật phẩm — Tế Bào Đột Biến không bị tiêu hao (phản hồi người chơi sau 0.1.0: PRTS 下半 记录 备注 "生效时，原干员销毁…", người chơi tiêm lại mỗi vòng) và cán viên mới của nó vào khu chuẩn bị, ô của vật mang để trống (footage chính thức; PR #2) |
| `rangeGrid` | `[[0,0]]` | vùng Phép (Họa Quyển `[[0,0],[0,1]]`) |
| `flavor` | | |

## 6. `bands.json` — `{ [bandId]: Band }` (40)

| Trường | Ví dụ | Ý nghĩa |
|---|---|---|
| `bandId`, `sortId`, `name`, `iconId` | `"band_bldsk"`, `1`, `"华法琳"`, `"icon_bldsk"` | |
| `modeTypeList` | `["LOCAL","SINGLE","MULTI"]` | |
| `totalHp` | `28` | LP khởi đầu (20–45) |
| `effectId`, `effectName`, `desc`, `descRaw` | `"aceffect_band_21"`, `"重点监护"`, `"【重点监护】开始作战时…"` | |
| `buffs[]`, `params` | `[{"key":"prep_finish_char_bond_add_layer","bb":{"layer":2},"bbStr":{}}]` | |
| `victorCount`, `rewardModulus`, `unlockDesc` | `3`, `1`, `null` | |
| `bondIds` | `["lateranoShip"]` (Paganini / 潘格尼尼) / `[]` | các minh ước mà chiến lược xoay quanh (`shared/bandBonds.js`: tên minh ước trong `<…>` của văn bản — gồm cả ghi chú chính thức "在<X>部分干员缺席时体验可能不完整" — cùng các bond id / bể minh ước trong blackboard của nó, `pool` → `choices.json` `pools[pool].bond`); có 9 chiến lược bị ràng buộc. Bot không bao giờ chọn, và lượt chọn chiến lược đánh dấu «Bị cấm trận này» cho chiến lược có minh ước bị chế độ tắt (DESIGN §21.26) |

## 7. `effects.json` — `{ [effectId]: Effect }` (361: mọi hiệu ứng của mùa giải)

Các kiểu: `BAND_INITIAL` 41, `BOND` 23, `EQUIP` 115, `ENEMY_GAIN` 129 (Treo thưởng), `BUFF_GAIN` 43 (Quyết sách Chiến thuật), `ENEMY` 6 (`aceffect_enemy_*` bộ điều chỉnh toàn cục), `CHAR_MAP` 4 (ánh xạ luyện độ nhân vật — các bậc luyện độ Tự sở hữu `aceffect_char_1…4`, Chưa tinh anh / Tinh anh 1 / Tinh anh 2 / Tinh anh 2 cấp 60, theo thứ tự `autoChessData.cultivateEffectList`: buff `char_attribute_mul` của chúng — `atk` / `def` / `max_hp` 1, 1.05, 1.1 — là hệ số nhân luyện độ của đơn vị, `shared/potential.js cultivateMul`, 0.2.2).

| Trường | Ví dụ | Ý nghĩa |
|---|---|---|
| `effectId`, `effectType`, `name` | `"aceffect_band_21"`, `"BAND_INITIAL"`, `"重点监护"` | |
| `desc`, `descRaw` | | |
| `counterType`, `continuedRound`, `decoIconId`, `enemyPrice` | `"NONE"`, `-1`, `null`, `0` | `enemyPrice` = tiền thưởng (coin) |
| `buffs[]` | `{"key":"…","countType":"NONE","bb":{…},"bbStr":{…}}` | |
| `params` | `{"layer":2}` | góc nhìn tiện ích đã gộp |

## 8. `choices.json` — dữ liệu lượt chọn Cơ biến

| Khóa | Ví dụ | Ý nghĩa |
|---|---|---|
| `events[id]` | `{"id":"enemy_initial_1","choiceType":"BOUNTY_HUNT","effectType":"ENEMY_GAIN","name":"悬赏决策","desc":"…","color":"#35d8b4","family":"bounty","solo":false,"training":false}` | 109 sự kiện lựa chọn chính thức; `_s` = bản độc lập; `usedBy` trên các sự kiện do vật phẩm mở (`hunter_band_1` ← Giáo tiên / “Khách hàng bí ẩn”) |
| `families` | `{"bounty":{"name":"悬赏决策",…},"supply":{…},"shop":{…},"tactic":{…}}` | Quyết sách Treo thưởng / Tiếp tế Đạo cụ / Cửa hàng Bí mật / Quyết sách Chiến thuật; `desc` = tiêu đề phụ dưới tên, văn bản sự kiện chính thức (Quyết sách Chiến thuật "进行协同调整，做好迎战准备。", như trên màn hình chính thức và trong `effectChoiceInfoDict` `buff_select_*`) |
| `format` | `{"multi":{"cards":6,"pickOrder":"random","firstPickSec":30,"otherPickSec":16,"onTimeout":"autoPickRandom","eachPlayerPicks":1},"solo":{"cards":3,"timer":null},"opensAfterIncome":true}` | |
| `cards.bounty[]` | `{"effectId":"enemyeffect_10_4","name":"悬赏·飞行I","tier":1,"coin":1,"payout":"kill","rounds":2,"multiRound":false,"enemyKey":"enemy_1005_yokai","count":1,"adds":[…],"draft":true,"draftExcluded":null,"draftPool":"initial","series":10}` | `payout` `kill` (người kết liễu nhận xu, đồng đội Liên phòng hỗ trợ cũng nhận) / `perfect` (giai đoạn của chính người chọn hoàn hảo); `rounds` = số trận chịu ảnh hưởng (99 = toàn bộ các trận còn lại); `tier` từ hậu tố I/II/III (nếu không thì theo giá trị xu); `enemyKey` = `enemy_id` của hiệu ứng (cố định theo thẻ; tiêu đề chỉ nêu hạng mục và bậc); `draft` = được chào trong một lượt Quyết sách Treo thưởng (86 thẻ); ngược lại `draftExcluded` là `perfect` (Đặc huấn chiến thuật: "仅由法术教鞭生成" — các thẻ của Phép Giáo Tiên; 20) / `hidden` (Vịt Chúa / Gopnik / Crying Boy / Viên Tử; 4) / `unseen` (không thấy trong bất kỳ lượt treo thưởng chính thức nào trong 59 lượt từ 66 ảnh chụp màn hình của người dùng: 7 thẻ nhiều vòng, `enemyeffect_3_*`, tiền thưởng thủ lĩnh không thuộc nhóm R9 nào đã thấy; 19, [ASSUMED] không được chào) — build-data `bountyDraftExclusion`, `server/match/choices.js draftBounty`, user playtest #6 mục 4, phản hồi người chơi sau 0.1.0 báo cáo #2; `draftPool` = loại lượt chọn chào thẻ đó: `initial` (R3: 42 thẻ "接下来两场作战"), `boss` (R9: 19 tiền thưởng thủ lĩnh + Bọ Nguyên Thạch · Đặc huấn), `hunter` (R11: 16 thẻ phe _7 / _8 và chuỗi Đặc dị "下场战斗", 24), null khi không đưa vào lượt chọn; `series` = N của `enemyeffect_N_M` (null nếu không) |
| `cards.tactic[]` | `{"effectId":"map_m01_1","name":"模拟战场演变·模式一","kind":"terrain","stageId":"act1autochess_m01","team":false}` | `kind` `ally` / `enemyDebuff` / `terrain` (chỉ cho chiến trường của trận); `team` = cũng trao cho đồng đội. Quyết sách Chiến thuật rút độc lập từng thẻ, có hoàn lại, nên cùng một thẻ có thể ra hai lần (trận chính thức 7 R11: Tiếp tế ×2; `tacticDraft`) |
| `bountyDrafts[kind]` | `{"initial":{"events":[…],"slots":10,"pick":"slot","groups":[{"cards":[…6],"seen":[1,3,5,9,17]},…],"rule":{"series":[10,…,15,20],"tiers":[1,1,1,2,2,3],"perSeries":2,"prefer":["enemyeffect_10_6","enemyeffect_20_6"]},"count":6},"boss":{"events":[…],"slots":6,"pick":"seen","groups":[{"cards":[…9],"seen":[7,…,21],"weights":[12,13,…]},…],"count":6},"hunter":{"events":[…],"slots":7,"pick":"slot","groups":[{"cards":[…7],"seen":[1,6,21,22],"weights":[…]},{"cards":[…6],"open":1,…},…],"rule":{"size":7,"onePerSeries":[10,…,15],"maxSeries16":2,"giants":[…],"cards":[…]},"count":6}}` | danh sách thẻ Quyết sách Treo thưởng chính thức, đọc từ 66 ảnh chụp của 22 trận đồng minh Tuyệt cảnh / Tối thượng chính thức (phản hồi người chơi sau 0.1.0 báo cáo #2; build-data `BOUNTY_INITIAL_SETS` / `BOUNTY_BOSS_GROUPS` / `BOUNTY_HUNTER_GROUPS`, dữ liệu đọc trong `test/fixtures/official-bounty-drafts.json`, `seen` = số hiệu các trận). Một lượt chọn = một nhóm (`pick` `slot`: một trong `slots` sự kiện, đồng đều — một nhóm đã thấy hoặc, với sự kiện chưa thấy, một danh sách dựng theo `rule`; `seen`: một nhóm theo số trận nó xuất hiện), sau đó rút lần lượt `count` thẻ khác nhau từ `cards` theo `weights` (1 + số lượt chọn của nhóm mà thẻ đó từng xuất hiện; thẻ dựng theo rule là 1). `initial`: 9 tập hợp đã thấy gồm 6 thẻ (hiện cả sáu), tập thứ 10 theo `rule` — bậc I I I II II III, ≤ `perSeries` mỗi chuỗi, thẻ III là một trong `prefer` (hai thẻ hai-trận chưa từng thấy trong lượt chọn nào) [ASSUMED]; `boss`: 6 nhóm gồm 9, 9, 9, 9, 8 và 6 thẻ (mỗi sự kiện `bossInitial` một nhóm; 9 thẻ ở nơi ba thủ lĩnh có tên xuất hiện; ba nhóm chỉ thấy một lượt được điền đủ chỉ bằng các thẻ nền còn thiếu [ASSUMED] — nhóm chỉ toàn thẻ nền ở trận 4 có thể thực chất là một lượt rút của nhóm Mudrock), nhóm Vua Chuột xuất hiện ở 14 trên 22 trận — mọi trận trên bàn xám đậm — nên chọn theo `seen` [ASSUMED: nguyên nhân theo trận còn để ngỏ]; `hunter`: 7 danh sách đã thấy gồm 7 thẻ, `slots` 7 nên chọn một trong số đó đồng đều, do đó không dựng danh sách từ con số không [ASSUMED] (sự kiện nào trong 15 sự kiện R11 kích hoạt vẫn để ngỏ: theo các khối của `effectChoiceInfoDict` có thể là `bounty_hunter_8..15`, cạnh `artifact_paid_4 / 5` và `hardbuff_select`; với 8 sự kiện thì khoảng 1 trong 8 lượt treo thưởng R11 sẽ ra một danh sách chưa từng thấy); `open` = các thẻ vẫn chưa thấy, rút theo `rule`: một thẻ khổng lồ nếu danh sách chưa có, còn lại thẻ bậc I / II, mỗi chuỗi trong `onePerSeries` một thẻ, ≤ `maxSeries16` thẻ trong `16_9..12` [ASSUMED] — cách duy nhất để `12_8 / 16_2 / 16_6` (chưa thấy trong lượt nào) xuất hiện, khoảng 1 trên 15 lượt treo thưởng R11 |
| `schedule[modeId]` | `{"spRounds":[3,6,9],"rounds":{"3":{"families":[{"family":"bounty","weight":50},…],"cards":6,"supplyTiers":[1,4],"bountyDraft":"initial","events":{"bounty":[…],"supply":[…],"shop":[…],"tactic":[…]},"assumed":true}}}` | mặc định research 01 A4: chọn một họ theo trọng số; `supplyTiers` = khoảng bậc vật phẩm cho Tiếp tế Đạo cụ; Cửa hàng Bí mật rút `shopDraft` tại các `rounds` của nó (R11), còn lại rút mọi vật phẩm cửa hàng thường bậc I–VI cho mỗi thẻ (cho phép trùng); `bountyDraft` = loại `bountyDrafts` của Quyết sách Treo thưởng vòng đó (R3 / Hiểm cảnh R6 `initial`, R9 `boss`, R11 `hunter`); Tuyệt cảnh / Tối thượng R11 = Quyết sách Treo thưởng 14 / Cửa hàng Bí mật 4 / Quyết sách Chiến thuật 4 (các R11 đồng minh chính thức trong 22 trận, không có Tiếp tế Đạo cụ; trọng số = số đếm đó [ASSUMED]; độc lập lấy cùng trọng số [ASSUMED: không có ảnh chụp độc lập — ngoại suy từ đồng minh, dữ liệu có các sự kiện treo thưởng R11 độc lập `bounty_hunter_*_s`]); `events` = id sự kiện chính thức của loại đó (`enemy_initial_*`, `bossInitial_*`, `bounty_hunter_*`), dùng được làm tiêu đề giai đoạn |
| `shopDraft` | `{"rounds":[11],"slots":[{"6":1},{"6":1},{"5":1},{"coin":1},{"3":1,"4":2,"5":3,"coin":2},{"3":1,"4":2,"5":3,"coin":2}],"coin":"chess_item_1_03_e_a","itemWeights":{"chess_item_6_09_e_a":5,…},"seen":[2,4,5,8],"count":6}` | Cửa hàng Bí mật chính thức (R11 của các trận 2, 4, 5, 8; build-data `SHOP_DRAFT`; người dùng: "机密商店按官方改成可以重复吧"): sáu ô, mỗi ô rút độc lập — có hoàn lại, nên một vật phẩm có thể ra hai lần (chính thức: Xu Minh Ước ×2, Thể Đồng Cấu Biến Hình ×2) — một bậc (hoặc `coin` = Xu Minh Ước) theo trọng số của ô, rồi một vật phẩm của bậc đó theo `itemWeights` (1 + số thẻ chính thức nó từng xuất hiện; không liệt kê là 1). Mọi cửa hàng chính thức: đúng hai bậc VI, ≥ 1 V, ≥ 1 Xu Minh Ước, không có bậc I / II khác; việc chia ô và trọng số là [ASSUMED]; độc lập lấy 3 trong 6 [ASSUMED]; chỉ ở `rounds` (R11 = Tuyệt cảnh / Tối thượng, vòng có ảnh chụp) — các Cửa hàng Bí mật trước đó ở Tiêu chuẩn R3 / R9 và Hiểm cảnh R3 / R6 / R9 (không có ảnh chụp; các sự kiện cửa hàng trong dữ liệu xếp thành ba khối) giữ kiểu rút cũ, mọi vật phẩm cửa hàng thường bậc I–VI mỗi thẻ, có hoàn lại [ASSUMED]; miễn phí (giá 0) |
| `tacticDraft` | `{"rounds":[11],"kinds":["ally"],"weights":{"allybuff_select_4":4,…},"seen":[7,9,18,20],"count":6}` | Quyết sách Chiến thuật chính thức (R11 của các trận 7, 9, 18, 20; build-data `TACTIC_DRAFT`; người dùng: "战术决策也按官方改成可以重复吧"): sáu thẻ, mỗi thẻ rút độc lập — có hoàn lại, nên một thẻ có thể ra hai lần (chính thức: Tiếp tế ×2 ở trận 7; ba lượt còn lại hiện sáu thẻ khác nhau). Toàn bộ 24 thẻ chính thức đều là thẻ `ally` (không có Bài Xích / Trách Phạt / Phán Quyết, không có Diễn Biến Chiến Trường Mô Phỏng; bốn lượt không có bất kỳ debuff nào: khoảng 0.04% với kiểu rút cũ, 6 thẻ khác nhau từ 26 thẻ ally + 9 thẻ debuff), và Liệt Trang / Tài Phú / Tiếp tế / Chỉnh Bị / Thăng Hoa chiếm 12 trong số đó (đồng đều: khoảng 4.6), nên ở `rounds` (R11 = Tuyệt cảnh / Tối thượng, vòng có ảnh chụp) chỉ lấy các thẻ thuộc `kinds`, mỗi thẻ theo `weights` (1 + số thẻ chính thức nó từng xuất hiện; không liệt kê là 1) [ASSUMED: các trọng số; không có thẻ địa hình ở R11 — không rõ bản đồ của 4 trận đó]; mỗi thẻ độc lập, không chia ô như `shopDraft` [ASSUMED, mở: cả 4 lượt đều có một Trì Viện, một Minh Thệ và hai thẻ trong nhóm Liệt Trang / Tài Phú / Tiếp tế / Chỉnh Bị / Thăng Hoa — khoảng 3% dưới phép rút độc lập, một quy luật nhận ra sau khi tổng kết]; độc lập 3 thẻ [ASSUMED]; các vòng khác (Tiêu chuẩn R3 / R9, Hiểm cảnh R3 / R6 / R9, Hiểm cảnh độc lập R9; không có ảnh chụp) lấy đồng đều mọi thẻ, thẻ địa hình chỉ cho chiến trường của trận, cũng có hoàn lại [ASSUMED]. Thẻ chỉ tác động lên các minh ước đã chết (bị cấm) không bao giờ được chào (`Match.bondLive`). `assumed` liệt kê các phần được giả định |
| `pools[poolId]` | `{"kind":"equip","items":[…]}` / `{"kind":"chess","tier":2,"rule":"shopEligible"}` | các bể phần thưởng phía máy chủ được hiệu ứng tham chiếu (`pool_equip_*`, `pool_chess_shop_N_reward`, `pool_char_later`, …), tất cả đều [ASSUMED]; `rule:"shopEligible"` = các mục visible/không ẩn, `maxTier:"shopLevel"` = ≤ cấp cửa hàng hiện tại, `weighted` = `[[id, weight]]`. `pool_equip_vict` (Victoria, mỗi 25 lớp: "获得一件带有随机特殊效果的维式重锤") và `pool_equip_rockr` (Đồ chế riêng của Rockrock; suy đoán ở research 04 §8 là Bộ tăng tốc hữu hạn / Súng phát laser / Drone khiên / Tay máy hai chế độ / Còi báo động đã bị thay thế) = 4 Búa Trọng Lực Victoria đặc biệt, xác suất đều. `pool_equip_kathe` và `pool_equip_narant` bỏ qua `maxTier` (mọi bậc hợp lệ cửa hàng, xác suất đều [ASSUMED]; 见者有份 §32.14.8). `pool_equip_kathe.also` là Tế Bào Đột Biến (`chess_item_5_08_e_a`), được `Match.rollItemId` nối thêm với cùng trọng số đều [ASSUMED] và ở bất kỳ cấp Trung tâm Điều phối nào (#631, §32.14.24); ô vật phẩm cửa hàng không đọc `also`, nên Tế Bào Đột Biến vẫn giữ `shopExcluded` |

## 9. `enemies.json` — `{ [enemyKey]: Enemy }` (249 khóa có thể xuất hiện)

Thu thập từ mọi mẫu đợt quái (spawns, branches, enemyDbRefs), các mục và bể địch đặc biệt, hiệu ứng treo thưởng,
hiệu ứng chiến lược, thủ lĩnh, placeholder, danh sách cấm theo chế độ, cộng thêm vật triệu hồi (`extraEnemyKeyList`) và các khóa địch trong blackboard của địch (bắc cầu). Cấp = `randomEnemyAttributeDict[key].level` (0 cho tất cả); cấp ghi đè của mùa giải `level_autochess_enemy_data` đã được áp dụng (Chước Đằng / Nguyên Hạch Nghiệt Sinh Giả ATK 400, …).

| Trường | Ví dụ (`enemy_1422_lrsldr`) | Ý nghĩa |
|---|---|---|
| `key`, `name`, `level`, `rank`, `handbookIndex` | …, `"萨卡兹枯朽前锋"`, `0`, `"NORMAL"`, `"NAC18"` | `rank` NORMAL / ELITE / BOSS |
| `desc`, `descRaw`, `applyWay` | …, `"MELEE"` | `applyWay` MELEE / RANGED / ALL / NONE |
| `stats` | `{"maxHp":4700,"atk":300,"def":100,"res":40,"moveSpeed":0.8,"bat":3,"aspd":100,"rangeRadius":0,"rawRangeRadius":-1,"blockCnt":1,"massLevel":1,"lpr":1,"hpRecoveryPerSec":0,"elementRes":0,"elementDmgRes":0,"hitRatePhys":0,"hitRateArts":0,"dmgType":"phys","dmgTypes":["phys","arts"],"motion":"WALK","immunities":{…},"otherImmunities":[],"tauntLevel":0}` | cấp 0 (chưa nhân hệ số). **`rangeRadius` ≥ 0 là bán kính đánh thường theo hợp đồng DESIGN §5.5: `> 0` ⇔ địch tấn công cả các đơn vị nó không bị chặn bởi; luôn bằng 0 với `applyWay` MELEE** (địch cận chiến chỉ đánh người chặn nó; Phấn Toái Công Kiên Thủ / Túc Chủ Sĩ Binh / Thâm Trì Phương Trận Bộ Binh mang giá trị chính thức 1.2–2.5 dùng cho kỹ năng) và các giá trị canh âm trở thành 0. `rawRangeRadius` = giá trị chính thức. `blockCnt` = số ô chặn nó chiếm; `lpr` = `lifePointReduce` (chi phí LP khi lọt; trừ bốn địch `_2` được hoán đổi vào bởi chiến lược Vịt Chúa — danh sách địch `round_start_all_player_change_enemy_2` — tốn 1 thay vì giá trị roguelike 0 trong database: PRTS 下半/PRTS盟约记录 鸭爵 备注 "进入保护目标点将减少1点目标生命值"; build-data `bandSwapEnemyKeys`); `dmgType` = kiểu sát thương đầu tiên trong sổ tay (`phys`/`arts`/`heal`/`none`/…), danh sách đầy đủ trong `dmgTypes`. `elementRes` = Kháng tích lũy tổn thương (`epResistance` chính thức = EP_RESISTANCE, % giảm mọi lần nạp thanh nguyên tố; 10 trên Chuyển Dịch Cơ Đế · α, 0 trên mọi địch khác ở đây) và `elementDmgRes` = Kháng sát thương nguyên tố (`epDamageResistance`, % giảm sát thương nguyên tố — sát thương HP của vụ nổ; 0 trên mọi địch ở đây — địch sự kiện mới hơn trong database đầy đủ đạt 10–15 ở cả hai) — PRTS 元素 / 游戏数据基础 và các dòng Kháng tổn thương / Kháng nguyên tố trên trang địch. Các trường database chưa định nghĩa (`m_defined:false`) mang giá trị 0 sẽ lùi về mặc định `lpr` 1, `bat` 1, `aspd` 100, `moveSpeed` 1 (xem §15) |
| `abilities[]` | `{"text":"位于源石污染区内时，攻击造成法术伤害","textRaw":"…","format":"NORMAL"}` | danh sách năng lực trong sổ tay |
| `talents` | `{"bb":{"1.hp_ratio":0.2,"1.damage_scale":0.5},"bbStr":{}}` | talentBlackboard |
| `skills[]` | `{"prefabKey":"2","priority":0,"cooldown":50,"initCooldown":0,"spCost":0,"bb":{"hp_ratio":0.02},"bbStr":{"branch_id":"boss_summon_enemy","enemy_key":"enemy_1005_yokai"}}` | `branch_id` → `waves[t].branches` |
| `sp` | `{"type":"INCREASE_WHEN_ATTACK","maxSp":3,"initSp":0,"increment":1}` | `spData` từ `enemy_database` của 22 địch có kỹ năng SP (ví dụ Giả Tưởng Địch: Hắc Vân `enemy_9009_acfort`: `INCREASE_WITH_TIME`, `maxSp` 3 = băng đạn của nó); vắng mặt ở các địch khác |
| `notCountInTotal`, `tags` | `false`, `["sarkaz"]` | |
| `be`, `beFactor`, `attrPower`, `isFlyEnemy` | `6620`, `1`, `6620`, `false` | `attrPower` = sức mạnh thuộc tính float32 chính thức `P = atk·5 + maxHp + def·3 + res·3` của bản ghi **enemy_database** (KHÔNG áp dụng ghi đè mùa giải: Chước Đằng / Nguyên Hạch Nghiệt Sinh Giả tính theo ATK trong database) — đầu vào của công thức tính số lượng thay thế (§10); `beFactor` = `randomEnemyAttributeDict.enemyBattleEffectivenessFactor`; `be` = `round(P'/f)` trên chỉ số khi xuất hiện (tham khảo); `isFlyEnemy` = lớp di chuyển chính thức |
| `tokenOnly` | `false` | chỉ do địch khác triệu hồi (triệu hồi / blackboard / tham chiếu màn chơi) — token phục vụ định tuyến Liên phòng (research 08 §5) |
| `acTypes`, `acType` | `[]`, `null` | (các) loại Đặc huấn: FLY/TIMES/ELEMENT/DOT/INVISIBLE/REFLECTION/SPECIAL |
| `templateSlot` | `"N"` | ô giữ chỗ khi khóa là khóa mẫu |
| `summons[]`, `inactiveIn[]`, `seasonOverride` | | các địch được triệu hồi; các chế độ cấm nó; các trường bị ghi đè |
| `iconId`, `spine` | `"enemy_1422_lrsldr"` | id tài nguyên |
| `hitArea` | `{"w":4.95,"h":2.95,"dx":0,"dy":1}` (`enemy_9013_acstmk`) | **chỉ đơn vị khổng lồ** (巨型单位, 7 khóa: Giả Tưởng Địch: Trụ/Trụ Giáp ×2, Giả Tưởng Địch: Quản ×2 — bản Lõi Bí Ẩn `dx` 1 —, Giám mục Gió Muối Quintus, Alastair, “Ý Chí của Sami”): hình chữ nhật nhận đòn, `w` ô theo chiều cột × `h` theo chiều hàng, tâm tại vị trí đơn vị dịch sang phải `dx` cột / lên trên `dy` hàng (sim/body.js; user playtest #5). Không có trong bảng game (collider nằm trong prefab): `tools/build-data.mjs HIT_AREAS` theo `prefabKey`, từ PRTS "巨型单位：受击判定区域为长4.95、宽2.95的长方形，向上偏移1.0" và PRTS盟约记录 (các bản Alastair / “Ý Chí của Sami” của mùa này); vắng mặt = một điểm. Cả 7 cũng đều mang 自缚 + 无法被阻挡 (Thiên phú PRTS — cũng không phải trường dữ liệu: `content/bosses.js SELF_BOUND`) |
| `staticBody` | `true` (`enemy_1005_yokai` Yêu Quái / 妖怪) | **chỉ Vật thể tĩnh** (静态刚体, 28 khóa: mọi đơn vị bay của chế độ trừ “Viêm Hựu” — Yêu Quái ×3, Ngự 4, Bộc Linh, Pháp Sư Thuật Pháp ×2, Hàn Sương, Pháo Hỏa Đế Quốc Tiên Triệu Giả ×2, Hạt Giống Khô Héo, Sứ Đồ Tụ Khô Héo, Hộ Chướng ×2, Viễn Thiếu, Thánh Bôi Hối Hận Hồn Linh, Giả Tưởng Địch: Hắc Vân, “Kiếm Trảm Trụ”, “Chùy Phá Trụ”, Đạn Thích Trụ, Lưỡi Dao Chưa Lắp, Áo Giáp Phòng Hộ, Đơn Vị Thi Thuật Xung Kích, Khí Cầu Lễ Hội, “Cánh / Mắt / Ngẩng Đầu của Sankta” — cộng thêm thủ lĩnh mặt đất Giám mục Gió Muối Quintus): đẩy và kéo không bao giờ làm nó di chuyển, kỹ năng vẫn đánh trúng nó (sim `Battle._displaceable`; báo cáo người chơi sau 0.1.0). PRTS 特殊机制 静态刚体: "该单位的Unity刚体的刚体类型为部分静态（Kinematic）或静态（Static）…无法产生任何速度或移动…※是否为静态刚体与单位的行动方式无关". Không có trong bảng game (rigidbody nằm trong prefab): `tools/build-data.mjs STATIC_BODIES` theo khóa, từ Thiên phú "{{特殊机制|静态刚体}}" trên trang PRTS của từng địch (mọi địch trong tệp, đọc ngày 2026-10-03); vắng mặt = vật thể động |
| `modelScale` | `0.5926` (`enemy_1005_yokai_3` Uy Long) | kích thước vẽ chính thức của mô hình Spine địch so với chuẩn (user playtest #6): tích scale transform của prefab chiến đấu xuống tới Spine renderer (Graphic × FaceSwitcher × Spine; SkeletonDataAsset.scale là 0.01 cho mọi skeleton địch) ÷ 0.27, mức chuẩn của 1454 trên 2147 prefab địch của client (2080 cái có đúng một Spine renderer) và của trang phục chiến đấu cán viên. Trình kết xuất nhân `UNIT.modelScale` với giá trị này (`render/units.js enemyModelScale`). 125 khóa (122 prefab) có giá trị này, từ 0.5926 (Uy Long 0.16; Yêu Quái 0.7407, Hàn Sương 0.6667) tới 2.2222 (Gương Đồng / Trà Khí Sứ Thanh 0.6); vắng mặt = 1. Không có trong bảng game: `tools/build-data.mjs MODEL_SCALES` theo `prefabKey`, đọc từ client cục bộ bởi `tools/local-extract/enemy_scales.py` |
| `modelScaleY` | `1.263` (`enemy_1112_emppnt` Đế Quốc Pháo Hỏa Tiên Triệu Giả) | **chỉ mô hình bị kéo giãn theo chiều dọc** (2 khóa, cặp Tiên Triệu Giả): tỷ lệ `Graphic` scale sy ÷ sx của prefab chính thức — 1.263 vì scale của cặp này là (0.19, 0.24, 0.24), tức game vẽ chúng cao hơn 26% so với mức `modelScale` (vốn chỉ chứa tích ngang) ngụ ý. Trình kết xuất nhân scale **Y** của skeleton (và chiều cao thanh máu) với nó (`render/units.js enemyModelScaleY`). Không có trong bảng game: `tools/build-data.mjs MODEL_STRETCH_Y`, đọc từ client cục bộ bởi `tools/local-extract/enemy_model_offsets.py` (quét toàn bộ 242 prefab địch đọc được không thấy cái nào khác bị méo tỷ lệ), docs/research/12 §3.1 (PR #211 của @xcdoge; quyết định ngày 2026-10-06 của chủ sở hữu) |
| `flyHeight` | `1.2` (`enemy_1005_yokai` Yêu Quái), `1` (`enemy_9012_acloon` Viêm Hựu, cũng trên token của nó), `0.8` (`enemy_1430_lrrook`), `1.5` (`enemy_9014_acstma`) | **chỉ đơn vị bay** (24 trên 28 khóa `motion: 'FLY'`): độ cao bay chính thức tính bằng ô — `Enemy._height` ở gốc prefab (dump.cs `Enemy` field +0x308; `Enemy.get_originHeight` → `Enemy.OnInit` → `HeightController.OnInit`, độ cao mà client sinh đơn vị; ô là đơn vị thế giới, `Defaults.HIGHLAND_HEIGHT` 0.4). Trình kết xuất vẽ thân đơn vị cao hơn mặt đường từng đó (`render/units.js flyHeightOf`); đơn vị bay không có trường này — bốn bộ phận thủ lĩnh `enemy_9016_acstmr`, `enemy_10028_vtswd`, `enemy_10029_vtshld`, `enemy_10030_vtwand` có prefab ghi 0 — giữ `FLY_HOVER` 1.3 cũ. Không có trong bảng game: `tools/build-data.mjs FLY_HEIGHTS`, đọc từ client cục bộ bởi `tools/local-extract/enemy_model_offsets.py --heights` (docs/research/12 §7, 2026-11-14) |
| `mirrorX` | `true` (`enemy_1196_msfyin` Mộc Chế Thụy Ấn) | **chỉ mô hình lật gương** (1 khóa): `Graphic` X scale trong prefab chính thức là số âm (−0.4), nên game vẽ mô hình gốc bị lật ngược; luồng tính kích thước lấy `abs(sx)`, và trình kết xuất lật mô hình này chồng lên phép lật theo hướng thông thường (`render/units.js mirrorX`). Cùng nguồn trích xuất với `modelScaleY` (`tools/build-data.mjs MIRRORED_PREFABS`) |
| `attackAnim` | `{"clip":"Attack","dur":1,"hit":0.533}` (`enemy_1019_jshoot` Ẩn Hình Nỗ Thủ) | clip tấn công của địch — clip mà client phát cho đòn đánh của nó (`anims.attack.loop` trong data/assets.json của mô hình nó, không phải bản thế Idle) —, thời lượng (s) và khung ra đòn đầu tiên (`hits`, sự kiện OnAttack; vắng mặt khi clip không có). Địch đánh xa không bị chặn sẽ đứng yên trong thời lượng clip này ở mỗi đòn đánh (`sim/ai.js attackStand`, GitHub #58) — bất kỳ địch nào sau đòn đánh nếu trạng thái chặn kết thúc giữa chừng cũng đứng nốt phần còn lại (0.2.0) —, và mọi đòn đánh của địch giáng xuống ở giây `hit` sau khi bắt đầu vung tay — bị choáng trước đó sẽ cắt đòn vung tay (`sim/ai.js attackWindup`, 0.2.0). 213 khóa; vắng mặt = chưa biết clip tấn công (Ngự 4, Hàn Sương, các cổ vật Tuế …: sim giữ `ATTACK_PAUSE`). Không có trong bảng game: `tools/build-data.mjs enemyAttackAnim` đọc manifest tài nguyên đã commit (`tools/fetch-assets.mjs`, từ các skeleton Spine) |
| `attackMoves` | `true` | **chỉ kẻ tấn công 「不停止移动」**: văn bản năng lực trong sổ tay ghi nó tấn công khi đang di chuyển (Tứ Hướng Công Kích của “Giao Lộ” Bản Sản Xuất Hàng Loạt) — không bao giờ dừng lại để đánh (`sim/ai.js attackStand`). Chưa có địch nào trong chế độ này có nó (build-data `attacksOnTheMove`) |

## 10. `factions.json` — địch đặc biệt (Đặc huấn địch nhân)

| Khóa | Ví dụ | Ý nghĩa |
|---|---|---|
| `templateSlots` | `{"N":"enemy_1422_lrsldr","E":"enemy_1427_lrnazg","S":"enemy_1425_lrcmra","NF":"enemy_1005_yokai","EF":"enemy_1042_frostd","SF":"enemy_1040_bombd","T":"enemy_1000_gopro_2","TF":"enemy_1041_lazerd"}` | các khóa giữ chỗ trong mẫu đợt quái |
| `types[type]` | `{"type":"FLY","name":"特训敌人·飞行","desc":"…","icon":"fly_icon","sortId":2,"typeIdentifier":2,"involveRandom":true,"count":3,"weight":3,"pool":[…],"entries":[…]}` | 7 loại |
| `entries[key]` | `{"key":"enemy_1041_lazerd","type":"FLY","weight":10,"firstHalf":true,"fly":true,"N":[{"key":"enemy_10083_hlbird"}],"E":[{"key":"enemy_1005_yokai_2"}],"inactiveIn":[]}` | 67 mục (`specialEnemyInfoDict`); `fly` = lớp di chuyển dùng chung giữa khóa đặc biệt, thường và tinh anh; `inactiveIn` = các chế độ có `inactiveEnemyKey` cấm khóa SPECIAL (khóa đính kèm không bao giờ bị lọc) |
| `handbookLevels[]` | `{"level":"E","maxHp":[0,1000],"atk":[0,200],"def":[0,100],"res":[0,1],"moveSpeed":[0,0.3],"interval":[6.9,null],"elementRes":[0,1],"elementDmgRes":[0,1]}` | 10 hạng chữ cái trong sổ tay địch, từ E … SS yếu nhất trước (`enemy_handbook_table.levelInfoList`): với mỗi chỉ số là khoảng `[min, max)` chính thức (`null` = không chặn trên); `interval` là chu kỳ đánh tính bằng giây (`attackSpeed` trong bảng: chu kỳ càng ngắn thì hạng càng cao). Chỉ để hiển thị: Đồ giám địch xếp hạng từng chỉ số theo khoảng của nó (`screens/sweep.js enemyGrade`) |
| `generation` | `{"specialEnemyNum":3,"maxLevelCnt":15,"fillType":"SPECIAL","typeSlots":{"FLY":3,…},"firstHalfMaxRound":7,"minReplacedEnemyCount":1,"maxReplacedEnemyCount":5,"minActionIntervalRatio":0.05,"beFactors":{…},"placeholders":{"enemy_1422_lrsldr":{"slot":"N","cls":"normal","fly":false},…},"powerFormula":"…","countFormula":"…","timingFormula":"…","notes":[…]}` | tham số của bộ sinh **chính thức** (`RandomEnemyGenerater` của client, research 08 §2 — chuẩn quy phạm) |

Bộ sinh chính thức (được cài đặt bởi `server/match/waves.js`):
1. **Trận đấu:** 3 loại ngẫu nhiên (xáo trộn 6 loại `involveRandom`, giữ 3); mỗi loại chiếm `typeSlots[t]` (3) ô trong 15
   ô vòng đấu, `fillType` (SPECIAL) chiếm 6 ô còn lại; các ô được xáo trộn → một loại cho mỗi vòng. Toàn bộ 15 lựa chọn vòng được rút
   lúc bắt đầu trận (mục có trọng số thuộc loại đó và nửa trận đó mà khóa SPECIAL được chế độ cho phép; N / E đính kèm chọn ngẫu nhiên).
2. **Vòng đấu:** mọi hành động SPAWN trong mẫu có khóa nằm trong `placeholders` trở thành khóa thường / tinh anh / đặc biệt
   của lựa chọn đó, hoặc bị **bỏ qua** nếu lớp di chuyển của khóa đó khác với placeholder (vòng mặt đất bỏ
   NF/EF/SF, vòng FLY bỏ N/E/S). Số lượng của nó `n' = clamp(roundHalfEven(f32(f32(f32(n·P(tpl))/f(tpl)) /
   f32(P(new)/f(new)))), 1, 5)` (P = `enemies[k].attrPower`, f = `beFactor`), đơn vị thứ *i* tại
   `time + i·max(n·interval/n', 0.05·n·interval)`. Khóa trực tiếp và khóa token T / TF được giữ nguyên.
3. **Vòng thủ lĩnh / ẩn** dùng lựa chọn của ô riêng của nó (14 / 15; Tiêu chuẩn độc lập 9): chỉ sinh hộ tống E **hoặc** EF.

## 11. `waves.json` — `{ [templateId]: Wave }` (38 mẫu)

Vòng không phải thủ lĩnh dùng `act1autochess_01…07`, `h01…h06`; thủ lĩnh `h07_0X` (+`_s` độc lập; `boss_5` là `act2autochess_h07_05`);
lõi bí ẩn `h08_0X`; Liên phòng `act1autochess_escaped_single|multi`; huấn luyện `tr01/02/04`.

| Trường | Ví dụ | Ý nghĩa |
|---|---|---|
| `id`, `kind`, `solo` | `"act1autochess_03"`, `"normal"`, `false` | `kind` normal / boss / hidden / escaped / training |
| `bossId` | `null` / `"boss_8"` | |
| `maxPlayTime` | `55` | giây **thực** của trận đấu ép 2× (DESIGN §4; các mốc `time` spawn bên dưới là giây trong game) |
| `dp`, `characterLimit`, `moveMultiplier`, `bgm` | `{"init":10,"perSec":1,"max":99}`, `8`, `0.5`, `"bat_kazimierz2_2"` | tùy chọn màn chơi |
| `routes[]` | `{"motion":"FLY","start":[9,10],"end":[9,2],"checkpoints":[[9,9],[12,9],…]}` | tuyến WALK có 0–1 điểm kiểm tra (thường là đích) ⇒ tìm đường trên lưới chiến trường giữa chúng; `motion:"E_NUM"` (đầu/cuối `[0,0]`) = tuyến giả của hành động không phải SPAWN (chỉ có `ACTIVATE_PREDEFINED` trong các nhánh của `boss_4`) |
| `routes[].steps` | `[{"t":"move","p":[1,17]},{"t":"disappear"},{"t":"wait","s":3},{"t":"appear","p":[5,10]}]` | chỉ có mặt khi tuyến có điểm kiểm tra khác MOVE (`move`, `patrol`, `wait` s, `disappear`, `appear` p); có hiệu lực tối cao khi xuất hiện |
| `routes[].spawnRandom` | `[0.3,0.3]` | độ lệch vị trí xuất hiện ngẫu nhiên (ô), tùy chọn |
| `extraRoutes[]` | cùng cấu trúc | các tuyến được `branches` sử dụng |
| `spawns[]` | `{"time":6,"key":"enemy_1422_lrsldr","count":10,"interval":6,"routeIndex":0,"slot":"N"}` | `time` = giây trong game tuyệt đối của đơn vị đầu tiên; đơn vị thứ i xuất hiện ở `time + i·interval`. Tùy chọn: `slot` (placeholder N/E/S/NF/EF/SF/T/TF → thay thế theo `factions`), `tag` (`boss` / `part`), `hidden`/`hiddenGroup`, `group`/`pack`/`weight` (nhóm xuất hiện ngẫu nhiên: `group:"local"` = chỉ trên nửa sân cục bộ), `unharmful` (tính là bị hạ), `action` (hành động không phải SPAWN, ví dụ `ACTIVATE_PREDEFINED` với `key` = bí danh thiết bị) |
| `branches[name]` | `{"boss_summon_enemy":[[{"time":0,"key":"enemy_1005_yokai","count":1,"interval":1,"routeIndex":5}]]}` | đợt xuất hiện kích hoạt bởi script (`skills[].bbStr.branch_id`, `dragon` = Viêm Hựu, `boss_escaped_walk/fly`, `boss_battle_multi_player` = thủ lĩnh đối xứng chia sẻ HP); mảng các **giai đoạn (phase)**, thời gian tính tương đối từ lúc bắt đầu giai đoạn, `routeIndex` → `extraRoutes`. [ASSUMED] giai đoạn thứ *i* chạy ở lần kích hoạt thứ *i* (kẹp ở phần tử cuối) |
| `overrides[enemyKey]` | `{"enemy_1430_lrrook":{"stats":{"maxHp":60000}}}` | ghi đè địch theo từng mẫu (thủ lĩnh): `stats`, `talents`, `skills` từng phần |
| `devices[]` | `{"key":"trap_039_dstnta","alias":"trap_039_dstnta#1","pos":[5,9],"dir":"…","hidden":true}` | các đối tượng định nghĩa trước của mẫu (được nhánh kích hoạt) |
| `totalCount`, `slotCounts` | `22`, `{"N":10,"E":1,"NF":9,"EF":2}` | số lượng SPAWN trước khi thay thế (không gồm `unharmful`) |
| `usedBy[]` | `{"modeId":"mode_multi_normal","round":3,"bossId":null}` | |

Thời gian: các mẫu chỉ có một đợt với một phân đoạn, nên `time = wave.preDelay + fragment.preDelay + action.preDelay`
chính xác (trình dựng sẽ cảnh báo nếu xuất hiện mẫu nhiều phân đoạn).

## 12. `stages.json` — `{ [stageId]: Stage }` (11 địa hình, 8 hoạt động, + 2 bản đồ của các màn escaped)

11 chiến trường của `stageDatasDict` — mọi sân đấu của một trận diễn ra trên chiến trường của nó: các bàn cờ riêng, các sân thủ lĩnh
và sân Liên phòng (cả hai nửa, `GEO.UNITE_RECT`; quyết định ngày 2026-10-07 của chủ sở hữu) — rồi tới bản đồ của hai màn escaped:
constData của `act2autochess` (`escapedBattleTemplateMapSinglePlayer` / `MultiPlayer`) nêu tên màn của đợt quái Liên phòng
(`level_act1autochess_escaped_single` / `_multi`, các mẫu đợt quái cùng id trong `waves.json`). Bản đồ của chúng là
lưới giữ chỗ mà mọi màn mẫu đợt quái mang theo, từng ô một (các mẫu vòng `01…07` và `h01…h08`, kể cả huấn luyện `trXX`): hai nửa đường (cột 3–9 và 11–17, hàng 9–12) nối ở cột 10, điểm mục tiêu ở (9,2), không có thiết bị hay
địa hình đặc biệt. 0.2.0 từng đánh trận Liên phòng trên đó (GitHub #41); từ 0.2.1 không sân nào dùng hai bản ghi này nữa — chúng được giữ
làm dữ liệu màn chính thức, và các bài sim test dùng chúng như một mặt đường hai nửa trơn.

| Trường | Ví dụ | Ý nghĩa |
|---|---|---|
| `id`, `name` | `"act2autochess_m01"`, `"战场#05(下半) 源石流发生装置"` | tên hiển thị cho người chơi từ research 05 (bảng chính thức không có; lùi về dùng id). Trình dựng bỏ các đoạn trong ngoặc chứa chữ cái Latin (ghi chú nghiên cứu như `战场#01 (upper half #01)` → `战场#01`), ghi cảnh báo và báo lỗi xác thực nếu vẫn còn chữ Latin. Bản đồ của hai màn escaped: `联防阵地（1名玩家）` / `联防阵地（2名玩家）`, nhãn riêng của bản remake [ASSUMED] (không bảng hay trang PRTS nào đặt tên cho chúng; không màn hình nào hiển thị) |
| `weight`, `active`, `modes` | `50`, `true`, `["mode_single_normal",…]` | trọng số chọn lúc bắt đầu trận (act1 m05–m07 trọng số 0); bản đồ hai màn escaped: `0`, `false`, `[]` (không bao giờ là chiến trường của trận) |
| `kind`, `helpers` | `"unite"`, `1` | chỉ có trên hai bản đồ màn escaped: số người hỗ trợ của mẫu đợt quái tương ứng (= `config.unite.templates`; trình dựng thất bại khi hai bên không khớp); không trận nào đánh trên đó |
| `size` | `[19,21]` | |
| `rows[]` | `rows[9] = "##Errr#rrrSrrr#rrrS##"` | 19 chuỗi, **chỉ số = hàng (0 = dưới cùng)**, mỗi ký tự một cột |
| `tiles[glyph]` | `{"tileKey":"tile_road","height":"LOW","buildable":"ALL","passable":"ALL","groundPassable":true,"flyPassable":true,"special":null,"bb":{}}` | thuộc tính thực tế của từng ký tự ô được dùng. `buildable` là kiểu triển khai **hiệu lực**: `buildableType` của màn, ngoại trừ ô có cơ chế từ chối triển khai — Vùng Nước Sâu `tile_deepsea` (PRTS 深水区 地形信息 "部署类型 全部位 … 地形机制 拒绝部署（待补充）"; báo cáo người chơi #3 sau 0.1.0) — có giá trị là `NONE` và giữ giá trị của màn trong `buildableType` (`server/sim/grid.js DEPLOY_REFUSED_TILES`, dùng chung với trình dựng) |
| `devices[]` | `{"key":"trap_013_blower","name":"源石流发生装置","alias":"trap_013_blower#001","pos":[13,5],"dir":"DOWN","hidden":false,"role":"blower","active":true,"stats":{…},"rangeGrid":[[0,0],…],"rangeTiles":[[13,5],[12,5],[11,5],[10,5]],"skill":{"skillId":"sktok_blower","bb":{"blower_s_character[equal].atk":0.3,…}},"desc":null}` | thiết bị định nghĩa sẵn; `role` ∈ crate, platform, mound, blower, mireController, tideController, turret (Bệ Pháo Hai Mí, kích hoạt bởi chiến lược Viện Trợ Cơ Khí), coldWind, sandstorm, waterPlatform, sealedFloor, bush, bossSpawn; `active` = có mặt khi bắt đầu trận (= không `hidden` trong tệp màn chơi); `rangeGrid` theo hướng quay sang phải, `rangeTiles` = các ô tuyệt đối sau khi xoay theo `dir` (RIGHT `(dr,dc)`, UP `(dc,−dr)`, LEFT `(−dr,−dc)`, DOWN `(−dc,dr)`), cắt theo lưới (null nếu không có tầm). Thẻ địa hình / hiệu ứng chiến lược bật tắt thiết bị theo `alias` |
| `mapChars[]` | `{"key":"char_605_cmedic","alias":"char_605_cmedic#1","pos":[10,2],…}` | nhân vật bản đồ của `band_amedic` (→ `tokens.json`) |
| `special` | `{"mire":{"intervalSec":1,"aspdPerStack":-0.05,"moveMulPerStack":-0.05,"maxStacks":10,"heavyWeight":3,…}}`, `{"infection":{"bb":{"damage":70,"atk":0.2,"attack_speed":20,"duration":300}}}`, `{"deepsea":{"skillId":"sktok_tidectrl_3","bb":{…}}}`, `{"smog":{"rule":"operatorsNotTargetableByEnemyRanged"}}`, `{"blower":{…}}` | tham số địa hình đặc biệt |
| `runes[]`, `globalBuffs[]` | `{"key":"map_tile_blackb_assign","bb":{…},"bbStr":{…}}` | các rune của màn (rune sậy ở act2 m03 không có ô sậy nào — đồ thừa) |
| `deployTiles` | `{"normal":{"melee":[[9,3],…],"rangedOnly":[[10,4],…],"changedByDevices":[…]},"bossLeft":{…},"bossRight":{…}}` | các ô triển khai được lúc bắt đầu trận: `melee` = LOW (hiệu lực) có thể triển khai ALL/MELEE (tầm xa cũng dùng được) — và Vùng Nước Sâu nằm dưới một Bục Nổi Chế Tác Đặc Biệt đang hoạt động (`waterPlatform`, "在水上建立可以部署任意单位的平台"; chỉ có ở act1 m05 — chỉ trên bản đồ triển khai lúc chuẩn bị: sim không mô hình hóa các chiếc thuyền nên Grid của nó giữ các ô đó là NONE, đặt tự động né chúng và phép ưu tiên đường đi coi chúng là không thể chặn [ASSUMED, trọng số 0 mùa này]) —, `rangedOnly` = ô cao / bệ đang hoạt động; các ô dưới thùng gỗ/ụ đất đang hoạt động và Vùng Nước Sâu bị loại trừ. `bossLeft` / `bossRight` (tọa độ chiến trường, các hàng thủ lĩnh 1–5) là những ô người chơi được phép triển khai trong giai đoạn chuẩn bị vòng thủ lĩnh: bàn cờ (r, c) = thủ lĩnh (r − 7, c) / nửa phải lật gương (r − 7, 20 − c) (`server/match/board.js field`, user playtest #5 mục 7) |
| `groundPaths` / `groundPathsWithDevices` | `{"12,10->9,2":[[12,10],[12,9],…,[12,3],[11,3],[10,3],[9,3],[9,2]]}` | tuyến đường mặt đất theo trường dòng chảy `server/sim/grid.js` của chính sim (research 08 §3.4: SPFA 4 hướng từ đích, thùng gỗ tốn 1000, làm mượt đường ngắm Bresenham — giữ nguyên độ dài tuyến chính thức trừ khi tuyến ưu tiên đường-hơn-sàn của bản remake (0.1.0) đi qua ít hơn hẳn số ô sàn / cổng / Vùng Nước Sâu không thể chặn và không qua nhiều Vùng Nước Sâu hơn (GitHub #375) — ít nhất trong số các chuỗi cùng độ dài, làm mượt không bao giờ cắt ngang qua sàn mà tuyến lưới của nó không đi qua; chạm góc không tính là đi qua — ví dụ cổng dưới của Chiến trường#01 đi đường cột 8 thay vì làn sàn cột 9, trong khi Chiến trường#04 vẫn giữ đường chéo chính thức từ hàng 9 sang hàng 10; đính chính DESIGN §14, `test/sim/pathing-official.test.js`) là các ô địch đi qua trên toàn bản đồ, khi không có / khi có các thiết bị lúc bắt đầu trận (thùng gỗ tốn 1000, bệ / ụ đất chặn đường [ASSUMED]); trận đấu đọc lại trường dòng chảy trực tiếp |
| `options`, `config` | `{"characterLimit":8,"moveMultiplier":0.5}`, `{…chuỗi configBlackBoard…}` | |

Bảng chú giải ký tự (`rows`):

| Ký tự | tileKey | Độ cao | Triển khai | Mặt đất | Ý nghĩa |
|---|---|---|---|---|---|
| `#` | tile_forbidden | HIGH | NONE | không (bay có) | khoảng trống / cấm |
| `X` | tile_forbidden | HIGH | NONE | không (bay không) | vách ngăn cứng (hàng 6, 13) |
| `r` | tile_road | LOW | ALL | có | mặt đất triển khai được |
| `R` | tile_road | LOW | NONE | có | đường không triển khai được |
| `f` | tile_floor | LOW | NONE | có | làn cột 9 / chuồng xem trước |
| `p` | tile_floor | LOW | NONE | có | hàng xem trước (previewNotAlloed) |
| `h` | tile_wall | HIGH | RANGED | không | ô cao |
| `b` | tile_fence_bound | LOW | ALL | không | vùng thấp có rào (triển khai được, chặn mặt đất) |
| `a` | tile_achand | HIGH | ALL | không | ô bài tay (hàng 7 cột 0–9; hàng 0 ghế chờ thủ lĩnh) |
| `A` | tile_achand | HIGH | ALL | không | ô bài tay tạm (hàng 8 cột 4–8) |
| `S` / `E` | tile_start / tile_end | LOW | NONE | có | cổng đỏ / mục tiêu xanh |
| `I` / `O` | tile_telin / tile_telout | LOW | NONE | có | cổng dịch chuyển vào / ra (sân thủ lĩnh) |
| `m` `g` `i` | tile_mire / tile_smog / tile_infection | LOW | ALL | có | địa hình đặc biệt (xem `special`) |
| `d` | tile_deepsea | LOW | NONE (level: ALL) | có | Vùng Nước Sâu (xem `special.deepsea`): địch lội qua; không đơn vị nào được triển khai lên (PRTS 深水区 地形信息 "拒绝部署（待补充）") — hồ nước của Chiến trường#08 ở bàn cờ (10–12, 6), (10–12, 14), thủ lĩnh (3–5, 6) / (3–5, 14) |

## 13. `bosses.json` — `{ [bossId]: Boss }` (10; boss_8–10 ẩn)

| Trường | Ví dụ (`boss_5`) | Ý nghĩa |
|---|---|---|
| `bossId`, `enemyKey`, `handbookId`, `name`, `sortId` | `"boss_5"`, `"enemy_2016_csphtm"`, …, `"卢西恩，“猩红血钻”"`, `5` | `enemyKey` = `activity_table autoChessData.bossInfoDict[*].enemyId`, danh sách `IsBossEnemy` chính thức: các đơn vị chịu giới hạn sát thương (限伤: một đòn ≥ 300000 trong trận thủ lĩnh gây 0; `shared/constants.js BOSS_HIT_LIMIT`, research 11 §2.3) — các mẫu đợt quái gắn thẻ `boss` cho đúng các khóa này |
| `weight`, `hidden` | `10`, `false` | trọng số chọn trong vòng của nó |
| `bloodPoint` | `{"FUNNY":200000,"NORMAL":390000,"HARD":780000,"ABYSS":3000000}` | bể HP thủ lĩnh dùng chung theo độ khó: `bloodPoint` / `bloodPointNormal` / `bloodPointHard` / `bloodPointAbyss` trong `bossInfoDict` của dữ liệu hiện tại (bảng thủ lĩnh của PRTS 盟约记录 là bản sửa đổi cũ hơn: Súng Hiểm cảnh, Trụ / Súng / Sami Tuyệt cảnh khác biệt, không có Tối thượng, không có Lucien); không đòn đơn lẻ nào ≥ 300000 được tính vào nó (giới hạn sát thương, `BOSS_HIT_LIMIT`) |
| `lpr` | `30` | lượng LP mất nếu nó lọt |
| `templates[modeId]` | `{"round":14,"template":"act2autochess_h07_05"}` | |
| `escortsByTemplate[templateId]` | `[{"key":"enemy_2009_csaudc","slot":null,"count":4},…]` | các lượt xuất hiện không phải thủ lĩnh (`slot` = vẫn còn giữ chỗ) |
| `parts[]` | `["enemy_9014_acstma","enemy_9015_acstmb"]` | các bộ phận thủ lĩnh (nhóm cục bộ ngẫu nhiên / unharmful); không phải thủ lĩnh — giới hạn sát thương không bao giờ áp dụng cho chúng |
| `abilities[]` | văn bản sổ tay | |

## 14. `tokens.json` — `{ [tokenId]: Token }` (22)

`kind`: `summon` (19 vật triệu hồi của quân cờ), `bondSummon` (`enemy_9012_acloon` Viêm Hựu cho Viêm 6/9), `mapChar` (`char_605_cmedic`
Cán Viên Dự Bị - Y Tế / `char_613_acmedc` Touch đặt bởi chiến lược `band_amedic`).

| Trường | Ví dụ (`token_10028_vigil_wolf`) | Ý nghĩa |
|---|---|---|
| `tokenId`, `kind`, `name`, `appellation`, `desc`, `descRaw` | …, `"summon"`, `"狼群"` | |
| `profession`, `subProfessionId`, `position` | `"TOKEN"`, `"notchar1"`, `"MELEE"` | `position` = của dòng token, trừ khi PRTS ghi nhận dòng của client bị sai (`tools/build-data.mjs TOKEN_POSITION_CORRECTIONS`): Quân cờ của Chongyue/Wang/望 là `ALL` (PRTS 棋子 部署位置 "全部位", 备注 "游戏内召唤物信息与实际不符（显示为仅部署在近战位）") — lớp vị trí đặt lúc chuẩn bị (`board.js positionClass`) |
| `displayType`, `placeable` | `"DEFAULT"`, `true` | `shopStateTokenDict` DEFAULT / HIDDEN (chỉ trong trận) / `null` (không liệt kê). `placeable` (một quân bài tay chuẩn bị) = vật triệu hồi có thể triển khai thủ công (PRTS 卫戍协议/帮助 "可手动部署的附属召唤物…加入手牌区"; user playtest #6): không phải HIDDEN và được tạo bởi thiên phú hoặc kỹ năng của chủ sở hữu — Thiết Bị Dò Y Tế (Silence S2), Búp Bê Nguyền Rủa (Shamare S2), Sea Terror, Bầy Sói, Hình Thể Dòng Chảy và Đơn Vị Phòng Hộ · Crawler (thiết bị thiên phú của Catherine — vật triệu hồi duy nhất trong bể bị thiếu khỏi `shopStateTokenDict`, đọc như hiển thị: được đặt bằng tay trong game gốc theo báo cáo của bạn bè và được người dùng xác nhận sau playtest #6, DESIGN §20); Tọa Độ Thả Hàng (HIDDEN) thì không; và một vật triệu hồi không được chủ sở hữu hiển thị (nguồn `display` của nó, `displayTokenDict` của chủ sở hữu — đối tượng riêng của một kỹ năng: mọi vật triệu hồi như vậy đều là HIDDEN trừ “Hẹn gặp lại!” ở S3 của Angelina Nguyện Ước, vốn không có trong danh sách trạng thái cửa hàng; PRTS 予愿安洁莉娜 S3 备注, 0.2.0) cũng không. Trong trận, vật triệu hồi của kỹ năng được triển khai một lần lúc bắt đầu trận, sau đó lên ô của mình mỗi khi kỹ năng cấp một con (SIM.md, token pieces) |
| `ownerRange` | `true` | văn bản token có ghi "只能部署在召唤者攻击范围内" (`desc`; Viện Quân của Tactician — Bầy Sói, Hình Thể Dòng Chảy; PRTS 狼群 特性) — hoặc trong `data/backups.json`, thiên phú của chủ sở hữu nêu tên token có ghi "可以在攻击范围内(的地面)部署 / 使用…" (Cấu Thể Tái Tạo của Mon3tr; Thú Cát của Ray ghi cả hai): quân bài tay của nó chỉ có thể đặt trên một ô thuộc tầm đánh của chủ sở hữu (`server/match/board.js ownerRangeKeys`, `PlayerState._legal`, `gameLogic.summonRange` của client; báo cáo người chơi #9 sau 0.1.0). `false` cho mọi token khác |
| `ownerRangeOutside`, `rangedTilesOnly` | `true` (chỉ có mặt khi thỏa) | `data/backups.json`: văn bản token ghi "部署在…攻击范围外" / "仅可以部署在…远程位" — Điểm Neo Chiến Thuật của Kal'tsit Tư Hành Thác "仅可以部署在凯尔希·思衡托攻击范围外的远程位" (PRTS 战术锚点 特性): quân bài tay của nó chỉ có thể đặt bên ngoài tầm đánh của chủ sở hữu (`PlayerState.summonExcluded`, `gameLogic.summonExcluded` của client) và trên ô tầm xa (ô cao) (lớp đặt `high` trong `board.js`; quy tắc "mọi cán viên tầm xa trong hành động này có thể đặt ở ô cận chiến" của chế độ chỉ áp dụng cho cán viên [ASSUMED]) (0.2.0) |
| `owners[]` | `["chess_char_3_19_a","chess_char_3_19_b"]` | |
| `stats`, `rangeGrid`, `dmgType`, `attackKind`, `projectile`, `canHitFly` | giá trị của chủ sở hữu đầu tiên | mặc định |
| `skill` | `{"skillId":"sktok_vigil_wolf_3","bb":{…}}` | kỹ năng token mặc định (cùng ô kỹ năng với kỹ năng của chủ sở hữu) |
| `deployLimit`, `count` | `1`, `1` | `deployLimit` = `stats.deployLimit` của chủ sở hữu đầu tiên. `count` = số bản sao đưa vào bài tay / sinh ra (`cnt` của thiên phú/kỹ năng); `null` ⇒ dùng `deployLimit` |
| `abnormal[]` | `["healFree"]` | các hiệu ứng bất thường mà vật triệu hồi mang sẵn từ đầu, không bảng chính thức nào lưu chúng — `tools/build-data.mjs TOKEN_ABNORMAL` từ các trang vật triệu hồi PRTS (user playtest #6 mục 18): `healFree` = Cấm hồi máu (“Tiểu Tự Tại”, “Diệu Dương”, Sea Terror của Skadi, Bia Cát, Hình Thể Dòng Chảy, Bầy Sói, Trang Bị Chiến Thuật của Rosmontis, Hoàng Kim Minh Thệ, Mục Tiêu Bảo Vệ (Trạng Thái Đóng Băng)), `isolated` = Cô lập "无法被同阵营选中" (“Viêm Hựu”, Hướng Không Bao Giờ Nhầm Lẫn); `[]` nếu không có. Sim đặt `noHeal` / `isolated` (docs/SIM.md §3) |
| `variants[ownerChessId]` | `{"phase":2,"level":1,"stats":{…},"immunities":{…},"rangeGrid":…,"trait":{…},"dmgType":…,"skill":{bản ghi kỹ năng đầy đủ},"talents":[…],"count":1,"sources":["talent","display"]}` | chỉ số ở phase/level của chủ sở hữu (kẹp theo cấp tối đa của token) — **không gồm bất kỳ bổ chính thuộc tính tiềm năng nào của chủ sở hữu** (token không có bậc tiềm năng) — + `tokenAttributeBlackboard` của module tinh anh + phần cộng của chính thiên phú token vào `deployLimit` / `deckStack` (blackboard `max_deploy_count` / `max_deck_stack_cnt` — thiên phú "TOKEN数" ẩn của vật triệu hồi của Magallan / Ling và thiết bị của Stainless, Ảo Ảnh của Nightingale; phần module token của cùng thiên phú sẽ thay thế nó: `tools/build-data.mjs tokenTalentDeckBonus`, 0.2.0 — không vật triệu hồi nào trong `tokens.json` có phần này; PRTS 幻影 备注 "最大可部署数量为3", phần "最多同时部署3个" của chủ sở hữu); các ứng viên `talents` / `trait` của nó được chọn theo **tiềm năng của chủ sở hữu** (tối đa; `requiredPotentialRank` của chúng phản chiếu 「天赋效果增强」 của chủ sở hữu — “Tiểu Tự Tại” 18 lớp của Dusk, Mon3tr của Kal'tsit, Quân cờ của Wang +1 nắm giữ / triển khai — và biến thể nối chuỗi các mức thấp hơn, §2.3: `atPotential(variant, ownerPotential)`); các phần module của chủ sở hữu gắn cờ `isToken` nâng cấp `trait` (+`moduleDesc`) và `talents` của biến thể (sói của Vigil, Hình Thể Dòng Chảy `scale` 1 của Muelsyse, Sea Terror 30 s của Skadi, “Diệu Dương” `atk_scale` 1.15). `sources` ⊆ `talent`/`skill`/`display`: cách chủ sở hữu tạo ra nó (`display` đơn thuần = có liệt kê trên nhân vật nhưng không được dùng bởi kỹ năng mặc định/thiên phú của nó, ví dụ Rosmontis S2, SilverAsh Phong Ấn eagle1/3). `count` = số bản sao từ `cnt` của thiên phú hoặc `cnt` của kỹ năng mặc định khi kỹ năng đó ghi đè token này; `null` ⇒ dùng `deployLimit` |
| `variants[o].bySkill[i]` | `{"skill":{…},"count":1,"sources":["talent","display"]}` | trang bị kỹ năng của chủ sở hữu với chỉ số kỹ năng không mặc định `i` (mỗi kỹ năng chọn được khác của chủ sở hữu một mục): kỹ năng token của ô đó (sói của Vigil, Hình Thể Dòng Chảy của Muelsyse, đại bàng của SilverAsh Phong Ấn…), số lượng và cách quân cờ tạo ra nó khi đó (`sources` có thể là `[]`: Kazemaru S1 không tạo Búp Bê Giấy; Silence / Shamare S1 chỉ có `display` ⇒ không có quân bài tay). Sim phân giải chúng cho một loadout của chủ sở hữu: `simdata getToken(id, ownerChessId, loadout)` → `def.sources` / `def.count` |
| `variants[o].byModule[m]` | `{"stats":{…},"immunities":{…},"trait":{…},"talents":[…]}` | chủ sở hữu tinh anh gắn module khác `m` hoặc `'none'`: token như khi gắn module đó (`tokenAttributeBlackboard` của module, các phần trait/talent `isToken`) |
| `assets` | `{"avatar":"token_10028_vigil_wolf","spine":"token_10028_vigil_wolf"}` | |
| bổ sung của mapChar | `phase`, `level`, `trait`, `talents`, `positions:[{"alias":"char_613_acmedc#2_multi_only","pos":[10,10],"dir":"RIGHT","multiOnly":true}]`, `source` | |
| bổ sung của bondSummon | `bondId`, `motion`, `skills`, `talents`, `assets.isEnemyModel` | mẫu nền Viêm Hựu (600 ATK / 12000 HP; Giai đoạn 1 - Nửa đầu V1_1: 300 / 6000, hồi chiêu kỹ năng 25 s thay vì 15 s và `2.ep_damage_scale` 1.15 thay vì `2.damage_scale` (văn bản Viêm của nó: 15% Yếu Nguyên Tố), DESIGN §35.22.5); lúc bắt đầu trận 30% tổng ATK / HP của các cán viên Viêm được **cộng thêm** vào nó (PRTS "（最终加算）", `bonds.yanShip`; mức ATK ×1.5 của 9-Viêm lên toàn bộ ATK là [ASSUMED]) |

---

## 15. Các bất thường phát hiện khi ghép dữ liệu (cũng có trong `.cache/build-data-report.json`)

1. **Token container của SilverAsh Phong Ấn (凛御银灰)** `token_10057_svash2_eagle` (`tokenKey` của thiên phú) không có trong `character_table`:
   `tokenKey` của thiên phú được ánh xạ lại sang token của kỹ năng mặc định (S2 → `…_eagle2`, `containerTokenKey` giữ lại id chính thức).
   `…_eagle1/3` vẫn được liệt kê (`sources:["display"]`, thuộc về S1/S3). Khi chọn kỹ năng khác (DESIGN §16),
   thiên phú đi theo đại bàng của kỹ năng đó (`simdata loadoutRecord`; `variants[o].bySkill[i].sources`).
2. **Quân cờ DIY** (`chess_char_5_diy1/2`, `chess_char_6_diy1/2`, `_a` và `_b` = 8 bản ghi): không `charId`, không stats/skill; `visible:false`,
   tên giữ chỗ `甄选干员`, không bán trong cửa hàng. Lựa chọn và quy tắc minh ước của chúng nằm trong `backups.json diy` (§18); một ô chỉ chiến đấu
   dưới dạng quân Tự chọn — một mục `PlayerBattleInput` có lựa chọn `diy` của nó (docs/SIM.md §12; `shared/diy.js`) — và một ô
   không có lựa chọn hợp lệ sẽ không ra sân đơn vị nào. Đã chơi được từ 0.2.0: người chơi điền các ô trên thẻ Tự chọn Đội hình (`room.diy`)
   và cửa hàng riêng của họ sẽ bán chúng (`server/match/player/diy.js`; §18).
3. **Quân cờ không có module**: Contrail / 蒂比 (`chess_char_2_13`) và SilverAsh Phong Ấn / 凛御银灰 (`chess_char_5_14`) không có module; bản ghi tinh anh của họ
   có `module:{id:null,active:false}` và không được cộng chỉ số module.
4. **Quân cờ ẩn (17)** được giữ với `visible:false`; nhiều cán viên tồn tại ở hai bậc trong đó một bậc bị ẩn
   (Tin Man, Kjera, Puzzle, Ptilopsis, Gavial the Invincible, Civilight Eterna, Warfarin, Nymph).
5. **Mọi quân cờ không phải DIY (258 bản ghi: 129 thường + 129 tinh anh) đều có kỹ năng mặc định, chỉ số và tầm phân giải được** — không có
   bất thường kỹ năng nào.
6. **Trigger kỹ năng** (§2.2): phiên bản mặc định: mọi kỹ năng MANUAL mang danh sách chính thức (`trigger.official`); `ACTIVE_RANGE` chỉ xuất hiện như một quy tắc phụ của sai lệch mở rộng tầm, và Yu / 余 S2 chỉ có `SKILL_RANGE` trên x-1 (`validateAll`, `expect.triggerDeviations` `'official'`). Các phiên bản khác: các dòng theo lớp bao phủ mọi kỹ năng MANUAL của lớp (toàn bộ kỹ năng MANUAL Hộ vệ là
   `TAKE_DAMAGE` trừ sáu kỹ năng của sai lệch có chủ đích, DESIGN §21.29, vốn là `DEFAULT` với `rawRule` `TAKE_DAMAGE` (深巡 S2 sau đó thành `ACTIVE_RANGE`), và Yu / 余 S2 là `SKILL_RANGE` trên x-1 của cậu (DESIGN §22.10); Mint / Carnelian / Beeswax S2 và Młynar S1 là `SEARCH`; Vigil / Civilight Eterna / Skadi the Corrupting Heart S3 là `SP_FULL`) và không có kỹ năng AUTO nào (Gummy /
   Liskarm / Blemishine / Saria / Horn / Spuria / Tin Man / Phalanx / … S1, Vigil S1/S2, Civilight Eterna S1 — cụ thể: Gummy / Liskarm / Blemishine / Saria / Horn / Spuria S1, Vigil S1/S2, Civilight Eterna S1); 13 kỹ năng MANUAL (26 bản ghi thường + tinh anh) có
   技能范围 riêng là `SKILL_RANGE` (Texas S2, SilverAsh Phong Ấn S2, Degenbrecher S2/S3, Passenger S3, Vulpisfoglia S2, Flametail S2 …); Yu / 余 S2 gia nhập nhóm này theo sai lệch §22.10, thành 14 kỹ năng / 28 bản ghi trong dữ liệu; 39 kỹ năng MANUAL (78 bản ghi) có
   tầm đánh khi chạy chứa hoàn toàn tầm riêng của cán viên là `ACTIVE_RANGE` (quy tắc ngày 2026-10-05 của chủ sở hữu; Mostima S3,
   SilverAsh S3, Surtr S2 / S3 …; từ dòng `SEARCH` gồm Mint S1, Beeswax S1, Carnelian S3, Młynar S2, Angelina S3, và 深巡 S2 đè lên
   sai lệch của nó), cộng thêm Cán Viên Dự Bị Touch S2 / S3 và Raidian S3 trong `backups.json`.
7. **`rangeId` của ứng viên đặc tính** (Executor, Pinecone 1-3; Kazemaru, Specter the Unchained x-4) là vùng hiệu lực đặc tính, được xuất ra dưới dạng
   `trait.rangeGrid`, không phải tầm đánh.
8. **Kỹ năng bị động** dùng `spType` số 8 trong `skill_table` → chuẩn hóa thành `ON_DEPLOY`.
9. **`effectDesc` của Minh Ước** giữ nguyên placeholder theo vị trí theo thiết kế (`effectDescParams`).
10. **Thiên phú module ẩn**: các ứng viên thiên phú chỉ có dữ liệu của module không có tên/văn bản; giữ nguyên `hidden:true,fromModule:true`.
11. **act1 m02**: các thùng gỗ và bệ đều `hidden` trong tệp màn chơi Nửa sau và không có trong ảnh chụp PRTS Nửa sau
    ⇒ **không có thùng gỗ lúc bắt đầu** (`active` = `!hidden` cho mọi thiết bị; research 08 §3.3 — một bản dựng trước đây giữ
    #001–#004 hoạt động, làm chặn đường trên). Các thẻ địa hình của nó chỉ có thể tác động lên các thiết bị ẩn.
    Bệ/ụ đất chặn di chuyển mặt đất [ASSUMED]; thùng gỗ giống vật cản (chi phí 1000), không phải tường.
12. **Ghi đè thủ lĩnh theo từng mẫu** (ví dụ Thánh Bôi Hối Hận Hồn Linh HP 60 000, Quintus ATK 480, Lucien ATK 700/600) nằm trong
    `waves[t].overrides`, không nằm trong `enemies.json`.
13. `act1autochess_h08_01` `totalCount` 15 loại trừ hai bộ phận tay unharmful (research từng đếm 17).
14. Các mẫu Escaped (Liên phòng) có `maxPlayTime 1` trong dữ liệu; hãy dùng `combatTimeLimit` của vòng đấu.
15. Tên Viêm Hựu trong enemy DB là `"炎佑"` với dấu ngoặc kép ASCII nguyên bản.
16. Các trường chỉ có từ research (null khi thiếu `docs/research`): `name` của chiến trường, `category/kind/family/implFormula/requiresBondId/rangeGrid/flavor` của vật phẩm, `spec` của minh ước, tính khả dụng ảnh E2 (lùi về "nhân vật có giai đoạn E2").
17. Nội dung [ASSUMED] (được gắn cờ trong dữ liệu): lịch trình họ Cơ biến và bể phía máy chủ, tiêu chí danh hiệu, trần thu nhập 12, bộ đếm chọn chiến lược theo lượt 50 s (`timers.bandTurn`, đồng hồ duy nhất của bước này — user playtest #4; 50 từ báo cáo chơi chính thức ngày 2026-10-10 của chủ sở hữu), danh sách vật phẩm chỉ rơi ngoài cửa hàng (`SHOP_EXCLUDED_ITEMS`, từ thực chiến), tỷ lệ `alive / 4` của tùy chọn thu phóng theo số người còn sống của bể cố định (`bossHpScale.aliveAssumed`; `aliveScaling` đang tắt). Bộ sinh địch đặc biệt, bảng thủ lĩnh (`bloodPoint`, một bể cho mọi sân) và thời điểm xuất hiện Liên phòng đều là chính thức; phép nhân `× số người chơi còn sống` của bể máu là quyết định ngày 2026-10-06 của chủ sở hữu (PR #209: quan sát của người chơi, không có văn bản chính thức).
18. **Các phần module gắn cờ `isToken`** (Vigil, Skadi the Corrupting Heart, Muelsyse, Nearl the Radiant Knight tinh anh) chỉ nâng cấp vật triệu hồi; chúng được áp dụng lên biến thể `tokens.json`, không bao giờ lên thiên phú/đặc tính của cán viên.
19. **Các trường enemy-database chưa định nghĩa** (`m_defined:false`): `m_value` bằng 0 nghĩa là "chưa từng đặt" và lùi về mặc định (`lifePointReduce` 1 — Chiến Sĩ Triều Đình Sarkaz, Chiến Sĩ Trục Hỏa Thâm Trì, Kiếm Sĩ Thánh Đường…; `attackSpeed` 100 — Lucien, Chiến Xa Khô Héo Sarkaz…; `baseAttackTime` 1 — Hạt Giống Khô Héo); `m_value` khác 0 là giá trị của prefab và được giữ lại (kháng miễn nhiễm của bộ phận thủ lĩnh). Các giá trị đã định nghĩa không bao giờ bị sửa: Giả Tưởng Địch: Súng/Quản/Huyền có `aspd` chính thức bằng 0 (vận hành bằng kỹ năng; engine tự kẹp).
20. **Địch MELEE có bán kính chính thức** (Phấn Toái Công Kiên Thủ 2.5, Túc Chủ Sĩ Binh 2.5, Tượng Khổng Lồ Lạc Lối 2.5, Thanh Minh/Đường Hoàng 2, Đội Phá Băng Tuyết Quái 1.9, Bọ Nguyên Thạch Nổ Băng 1.75, Bộ Binh Phương Trận Thâm Trì 1.5, Vệ Đội Hỏa Hữu Thâm Trì 1.4, Đầu Mục Sơn Hải Chúng 1.2 …): `rangeRadius` 0, giá trị giữ trong `rawRangeRadius`.
21. **Số lượng token**: `cnt` của kỹ năng chỉ được dùng làm số lượng token khi kỹ năng đó ghi đè token (`cnt` 2 ở S1 của Dusk là số lần nạp tích trữ ⇒ `count` của “Tiểu Tự Tại” là null).
22. **Thời điểm xuất hiện Liên phòng** (client `GenerateHelpBattleEnemyData` → `_GetSpEnemyActionData` → `_CalculateActionPredelayConsiderUid`, giải mã từ `GameAssembly.dll`; `server/match/waves.js buildUniteWave`): mỗi địch bị lọt là một hành động 1 đơn vị trên tuyến của hành động `lrsldr` (đi bộ) / `yokai` (bay) / `gopro_2` / `lazerd` (token) đầu tiên trong mẫu escaped, nếu không có thì hành động 0. Theo mỗi hành động chủ, với `W = count·interval` của hành động đó và `M` = nhóm theo chủ sở hữu lớn nhất, `step = min(max(W/M, 0.05·W), 5 s)`; chủ sở hữu thứ `k` (theo thứ tự lọt đầu tiên) bắt đầu sau `0.5·k s` kể từ `preDelay` của hành động (không giới hạn trần) và đơn vị thứ `i` của họ xuất hiện sau `i·step`.
23. **Vùng xem trước** (`waves.js gateOf`, client `AutoChessEnemyPreviewManager`): hàng mục tiêu = hàng xuất phát của tuyến + 6 (vòng thủ lĩnh / ẩn + 13); vùng chuồng trên (neo (18,7)) yêu cầu hàng mục tiêu ≥ 18, mọi thứ khác đi vào vùng dưới (15,7). Sân thường: chỉ cổng (12,10) là ở trên; sân thủ lĩnh: (5,10) ở trên, cổng (2,10) và các thủ lĩnh xuất phát ở (3,x) / (4,x) ở dưới.

## 16. Số lượng (bản dựng hiện tại)

`chess 266 (112 visible; 283 kỹ năng chọn được trên các quân cờ visible, 189 lựa chọn module trên 129 tinh anh; 74 PRESET / 55 NORMAL / 4 DIY quân cờ gốc)`, `bonds 23`, `garrisons 249 (43 khóa hiệu ứng)`, `items 115`, `bands 40`, `effects 361`,
`enemies 249`, `factions 67 mục`, `waves 38`, `stages 13 (11 chiến trường + 2 escaped; 8 hoạt động)`, `bosses 10`, `tokens 22`, `sự kiện lựa chọn 109`,
`thẻ treo thưởng 129`, `thẻ chiến thuật 43`, `backups: 93 đơn vị (17 thay thế, 76 lựa chọn 6★ sở hữu; 271 dạng), 38 vật triệu hồi Tự chọn, 4 ô DIY, 15 / 9 lựa chọn nguyên mẫu (bậc 5 / 6), 76 lựa chọn 6★ sở hữu (đã loại 6 cán viên collab)`, tiềm năng (§2.3): `256 bản ghi quân cờ, 219 dạng / biến thể có potDown; 442 + 401 + 19 mục thiên phú nối chuỗi (chess, backups, tokens)`.

## 17. Đảm bảo toàn vẹn (được kiểm tra bởi trình dựng và `test/data.test.js`)

Lượt kiểm tra tham chiếu tái sử dụng được là `shared/plugins/validate.js validateReferences`; các số đếm chính thức và khẳng định đặc thù nguồn vẫn nằm trong `tools/build-data.mjs validateAll`. `P1b validateData` kiểm tra thêm hình dạng và tham chiếu hành vi của dữ liệu plugin sau khi gộp.

Mọi quân cờ PRESET là bản dự phòng của chính nó và trình dựng thay thế trả lại nó khớp từng trường (§18); mọi quân cờ NORMAL
(cả hai dạng) ghép thành bản thay thế của nó với kỹ năng dự phòng đã mở khóa và, ở dạng tinh anh, module của nó ở cấp đó;
mọi lựa chọn nguyên mẫu DIY có một dạng cho cả hai trạng thái ô cùng kỹ năng / module bị khóa của nó tại đó; mọi lựa chọn sở hữu có
cả hai dạng ô với ba kỹ năng của nó, mọi module của nhân vật ở bậc tinh anh và một biến thể `tokens` cho mỗi
vật triệu hồi; các minh ước DIY suy xuất phải tồn tại; không id vật triệu hồi Tự chọn nào là bản ghi của `tokens.json` (`test/backups.test.js` cũng suy xuất lại
các trường dự phòng, các con số thay thế, bể sở hữu và id phe phái từ các bảng thô).
Id minh ước/đặc chất/token/base/tinh anh của quân cờ phân giải được; token thiên phú có mặt trong `chess.tokens`; mọi quân cờ không phải DIY đều có
`skills[]` với đúng một mục mặc định bằng `skill` (và mọi token kỹ năng đều liệt kê trong `chess.tokens`); các lựa chọn module tinh anh nhất quán (có một mục mặc định khi và chỉ khi `module.active`, có các trường base; ghép mục mặc định tái tạo lại bản ghi); biến thể token mang `bySkill` / `byModule` cho đúng các lựa chọn khác của chủ sở hữu; thành viên minh ước tồn tại và mang minh ước đó; vật phẩm/chiến lược/minh ước tham chiếu tới các hiệu ứng đang tồn tại; khóa đợt xuất hiện và khóa nhánh của wave phân giải được trong `enemies.json`, chỉ số tuyến tồn tại; mọi vòng chế độ đều có mẫu (hoặc mẫu thủ lĩnh) tồn tại trong `waves.json`;
chiến trường có kích thước 19 × 21 với các ký tự đã biết và các làn hỗ trợ liền mạch; thủ lĩnh/phe phái/token/bể lựa chọn phân giải được; biến thể token mang `sources`; địch có `maxHp`/`bat` > 0, `aspd`/`moveSpeed`/`lpr` ≥ 0 và `rangeRadius` ≥ 0 (0 cho MELEE); không có số không hữu hạn; tổng kích thước < 6 MB. `test/data.test.js` còn suy xuất lại mọi chỉ số quân cờ/địch từ các bảng chính thức thô (kể cả `attrPower` float32) và dựng lại ngoại tuyến để chứng minh `data/` không bị cũ (cả hai bỏ qua khi thiếu cache); các mục phe phái không mang bản sao `k` và dùng chung một lớp di chuyển; `active` của mọi thiết bị = `!hidden`; các làn hỗ trợ của act1 m02 / m04 / act2 m02 đúng là các làn chính thức (research 08 §3.2).
`test/match/waves-official.test.js` kiểm tra bộ sinh trước 429 tổ hợp mục × vòng chính thức (`test/fixtures/official-waves.json`); khi có cache, `test/match/waves-crosscheck.test.js` cài đặt lại bộ sinh của client và vùng xem trước trên các tệp màn chơi thô cho mọi chế độ × vòng × mẫu (gồm cả vòng thủ lĩnh và vòng ẩn) × mục được phép, và `test/sim/pathing-crosscheck.test.js` cài đặt lại SPFA + làm mượt của client trên toàn bộ bản đồ cho mọi ô đi được của sân thường / Liên phòng / thủ lĩnh thuộc 8 chiến trường (mở rộng bởi ưu tiên đường-hơn-sàn; so với thuật toán chính thức thuần: độ dài tuyến giống hệt, không bao giờ cắt nhiều ô không thể chặn hơn).

## 18. `backups.json` — Dữ liệu thay thế Bổ sung (补位) và Tự chọn (DIY) — `{ units, tokens, diy }`

Dữ liệu của hai tính năng chính thức: **Bổ sung (补位)** — một quân cờ NORMAL mà người chơi chưa sở hữu cán viên đó được ra sân dưới dạng
cán viên thay thế chính thức của nó (Cán Viên Nguyên Mẫu); chơi được từ 0.2.0: người chơi đánh dấu cán viên chưa sở hữu ở thẻ Sở hữu Cán viên
(`room.ownership { notOwned }`, DESIGN §25.3, docs/PLAYING.md §3), trận đấu ra sân các quân cờ đó với
`standIn: true` — và **Đội hình Tự chọn (自选编队)** — hai ô DIY bậc 5 và hai ô DIY bậc 6, mỗi ô điền một 6★ người chơi sở hữu hoặc một
nguyên mẫu. Dựng bởi `tools/build-data.mjs buildBackups`; `shared/standIn.js` ghép nó thành các bản ghi dạng quân cờ,
`shared/diy.js` bổ sung các quy tắc Tự chọn lên trên. Sim đưa cả hai ra sân (docs/SIM.md §12). Chơi được từ 0.2.0: người chơi điền
bốn ô trên thẻ Đội hình Tự chọn (`room.diy { picks }`, docs/PLAYING.md §3; `shared/protocol.js checkDiyPicks` giữ lại các lựa chọn
hợp lệ), trận đấu lấy các lựa chọn ghế đó có lúc bắt đầu (`PlayerState.diy`), và mỗi quân lắp sẵn chỉ bán trong
cửa hàng của chính người chơi đó — kho riêng của nó (số bản sao trong bể của bậc đó, 8 / 5 [ASSUMED], gấp đôi ở đồng minh như bể dùng chung
— DESIGN §32.14.31). Cửa hàng thường rút nó từ cấp Trung tâm Điều phối `shopLevel`; phần thưởng thăng cấp rút Tự chọn
ở bậc phần thưởng, sớm hơn một cấp cửa hàng (DESIGN §30.23).
Nó không có trong kho khi mọi minh ước của nó bị cấm ở trận này, và nó đóng vai trò cán viên cho mọi quy tắc của người chơi đó (góc nhìn dữ liệu của nó:
`server/match/player/diy.js`, docs/META.md §3). Các quy tắc trong dữ liệu (`activity_table act2autochess charShopChessDatas`; PRTS 卫戍协议, 卫戍协议：盟约 下半/PRTS盟约记录):

- PRESET (74, Đặc phép) luôn ra sân đúng cán viên thật (`backup.charId` = chính nó); NORMAL (55) chỉ định một trong 17 người thay thế —
  các 4★ Cán Viên Dự Bị `char_600–607`, các 6★ `char_608–615` và Lord · Sharp `char_617` ("Các nhánh khác"); DIY (4) không có.
- Một người thay thế giữ nguyên minh ước, đặc chất, bậc, giá, hợp nhất và trạng thái của quân cờ (dạng tinh anh dùng cùng người thay thế ở
  hàng tinh anh) và chiến đấu với tư cách `backup.charId` ở trạng thái đó với kỹ năng `backup.skillIndex` (cố định theo quân cờ: cùng một
  nhân vật mang S2 ở quân cờ này và S3 ở quân cờ khác), module `backup.uniEquipId` (null ở bậc 3–4 và với mọi 4★, nên ngay cả dạng tinh anh của chúng cũng không có) và tiềm năng của hàng (`potRank` 0 trên cả 55) — không ảnh hưởng: 17 Cán Viên Nguyên Mẫu không có
  bậc tiềm năng, và người thay thế không nhận tiềm năng hay luyện độ Tự sở hữu của người chơi (0.2.2).

`units[charId]` — đầu tiên là 17 người thay thế, sau đó là 76 lựa chọn 6★ sở hữu Tự chọn (`diy.ownedPool`); không có đơn vị cho quân cờ PRESET hay DIY:

| Trường | Ví dụ (`char_611_acnipe`) | Ý nghĩa |
|---|---|---|
| `charId`, `name`, `appellation`, `rarity`, `profession`, `subProfessionId`, `subProfessionName`, `position`, `nationId`, `isNotObtainable` | `"char_611_acnipe"`, `"Stormeye"`, `"Stormeye"`, `6`, `"SNIPER"`, `"fastshot"`, `"速射手"`, `"RANGED"`, `null`, `true` | như trên bản ghi quân cờ (`isNotObtainable` false cho các lựa chọn sở hữu) |
| `assets` | `{"avatar":"char_611_acnipe","avatarGolden":"char_611_acnipe","portrait":"char_611_acnipe_1","portraitGolden":"char_611_acnipe_1","spine":"char_611_acnipe","subProfIcon":"sub_fastshot_icon"}` | các id mỹ thuật (URL trong `data/assets.json`, nơi chứa cả 89 — các lựa chọn sở hữu từ 0.2.0, ASSETS.md); dạng tinh anh lấy ảnh E2 khi có — trong số người thay thế chỉ Lord · Sharp có, mọi lựa chọn sở hữu đều có |
| `moduleNames` | `{"uniequip_001_acnipe":{"name":"Stormeye证章","typeName":"ORIGINAL"},"uniequip_002_acnipe":{"name":"Stormeye证章","typeName":"MAR-X"}}` | mọi module của nhân vật (một bản ghi đã ghép cũng ghi tên module của nó ở dạng thường) |
| `standsIn[]` | `["chess_char_3_21_a","chess_char_4_02_a","chess_char_5_18_a","chess_char_5_22_a","chess_char_6_01_a","chess_char_6_05_a"]` | các quân cờ gốc NORMAL mà nó thay thế (`[]` cho lựa chọn sở hữu) |
| `forms[statusKey]` | các khóa `"2/1/4/0"`, `"2/60/7/1"`, `"2/60/7/3"` | nhân vật ở mọi trạng thái mà nó chiến đấu — của các quân cờ nó thay thế và các ô DIY nó có thể điền (`statusKey(status)` = `phase/level/skillLevel/equipLevel`): 3 dạng cho mỗi 6★ (lựa chọn sở hữu: đúng ba trạng thái ô DIY — E2 Lv1 kỹ năng hạng 4 không module, E2 Lv60 hạng 7 với mọi module ở cấp 1 và cấp 3), 2 dạng cho mỗi 4★ |

Một **form** giữ các trường cán viên của một bản ghi quân cờ khi **chưa chọn gì**: `status`; `stats`, `trait`, `talents`
**không có** module, ở tiềm năng tối đa như trên quân cờ (`potDown` / thiên phú nối chuỗi cho các mức thấp hơn, §2.3); `immunities`, `rangeId`, `rangeGrid`, `dmgType`, `attackKind`, `projectile`, `canHitFly`,
`targetPriority`; `placeOnRanged` (chỉ có mặt khi đặc tính tiếng Trung đó chứa 「可以放置于远程位」 — các dạng của Weedy — hoặc dạng plugin MELEE rút gọn đặt `true` [ASSUMED]; bản ghi Tự chọn đã ghép sao chép nó, GitHub #676); `skills[]` — mọi kỹ năng mở khóa ở trạng thái đó, tại cấp kỹ năng của nó, `trigger` được phân giải theo từng kỹ năng, `passiveRange` khi văn bản tiếng Trung của kỹ năng đó là tầm riêng của nó (GitHub #700), không có
`isDefault`; `displayTokens` / `tokens` (vật triệu hồi — không ai trong 17 người thay thế có; 27 người trong nhóm lựa chọn sở hữu có, bản ghi của chúng nằm trong `tokens` bên dưới); ở `equipLevel > 0` có `modules[]` (cấu trúc §2.2 không có `isDefault`). `buildUnitForm` dùng các hàm hỗ trợ và quy tắc của `buildChess`, và quá trình dựng sẽ thất bại nếu `buildUnitForm` + `composeUnitRecord` không trả lại chính xác từng trường của mọi quân cờ PRESET (mỗi quân là bản dự phòng của chính nó), nên bất kỳ thay đổi nào sau này với `buildChess` mà phần thay thế bỏ sót sẽ chặn quá trình dựng. Các sai lệch trigger của quân cờ (§2.2, DESIGN §21.29) chỉ định theo quân cờ và không bao giờ áp dụng cho một form; các người thay thế Hộ vệ có quy tắc riêng theo charId (`tools/build-data.mjs STANDIN_TRIGGER_DEVIATIONS`, quyết định ngày 2026-10-05 của chủ sở hữu trong kế hoạch Bổ sung đã duyệt): mọi kỹ năng của 预备干员-重装 và Mechanist là `DEFAULT` — tung khi có địch trong tầm — với `rawRule` là `TAKE_DAMAGE` chính thức, trên mọi dạng.

**Ghép bản ghi** (`shared/standIn.js`, ESM thuần cho máy chủ, sim và client): `standInRecord(chess, backups)` là
quân cờ NORMAL dưới dạng người thay thế của nó — `IDENTITY_FIELDS` (các id, bậc, `isHidden` / `visible`, `chessType`, `backup`, `bonds`,
`garrisonIds`, giá, hợp nhất, `status`) từ quân cờ, mọi trường khác từ dạng của đơn vị ở `status` của quân cờ
với `backup.skillIndex` / `backup.uniEquipId` làm mặc định, cộng `standInFor` (charId bị thay thế: dấu Bổ sung chính thức trên avatar). Kết quả có hình dạng giống hệt một bản ghi quân cờ (`skill` = mục `isDefault` của `skills[]`;
bản tinh anh có `statsBase` / `traitBase` / `talentsBase` / `modules[]`), nên `normalizeChess`, `resolveLoadout` (không có loadout ⇒ lựa chọn dự phòng) và `loadoutRecord` đọc nó mà không cần sửa đổi; null với quân cờ PRESET hoặc DIY. `isDroppableChess(chess)` cho biết những quân cờ nào người chơi có thể đánh dấu là chưa sở hữu (55 quân cờ gốc NORMAL; `shared/protocol.js checkNotOwned` giữ lại các mục thuộc danh sách `room.ownership`). **Trong trận đấu** (`server/match/player/basics.js`: `PlayerState.standIns`, `fieldsStandIn`, `fieldRecord = gd.standIn(id)`) quân của người chơi giữ nguyên danh tính quân cờ cho mọi quy tắc meta (giá, minh ước, đặc chất, hợp nhất, bể) và được triển khai với tư cách người thay thế (lớp đặt quân, tầm triệu hồi / bot; không vật triệu hồi — không ai trong 17 người có); mọi thứ hiển thị quân cờ đều hiện người thay thế (ảnh trinh sát chuẩn bị của quân trên bàn và hàng chờ, `standInFor` của đội hình `m.result`, tên trên thông báo tinh anh và quà tặng — trí nhớ của chủ sở hữu về chế độ chính thức, 2026-10-06). **Trong chiến đấu**, một mục `PlayerBattleInput` có `standIn: true` (`PlayerState.battleInput`: sân riêng của người chơi, Liên phòng và sân thủ lĩnh đều như nhau) được ra sân dưới dạng `getChess(chessId, { standIn: true })` (docs/SIM.md §12: bản ghi này đã chuẩn hóa), và bộ kit của nó được tìm theo `charId` (`server/sim/content/index.js kitOf`; `kits/README.md` "Stand-in kits") — không bao giờ tìm theo chess id mà nó giữ, vì id đó gọi tên bộ kit của cán viên bị thay thế. Client ghép cùng bản ghi đó (`public/js/ui/gameLogic/standIn.js standInOf`, `data.standIn` của trình kết xuất) để hiển thị người thay thế trên thẻ cửa hàng / phần thưởng, mô hình quân của mình (bài tay, khu chuẩn bị tạm, bàn cờ), thẻ chi tiết, cửa sổ minh ước và đội hình kết quả, kèm một dấu nhỏ 「替补」.
Quân Tự chọn được ghép bởi `shared/diy.js`:
`checkDiyPick(slotId, pick, data)` kiểm tra một lựa chọn `{ charId, skillIndex?, uniEquipId? }` với một ô (một lựa chọn thuộc bậc của ô; nguyên mẫu lấy lựa chọn `diy.locked` của nó, kỹ năng khác bị từ chối; lựa chọn sở hữu nêu tên một trong ba kỹ năng và tùy chọn một module ở dạng tinh anh tại giai đoạn của ô), `diySlot(id, data)` cho biết bậc, bản tinh anh tương ứng và `shopLevel` của ô, `diyRecord(slotId, pick, { elite, data })` / `diyRecordOf(slot, pick, data)` trả về bản ghi — danh tính của ô (bậc, giá, hợp nhất, trạng thái; không có đặc chất), các minh ước suy xuất của lựa chọn, dạng của cán viên ở trạng thái của ô với kỹ năng và module đó (chỉ kích hoạt trên bản tinh anh), cộng `diyFor` = id gốc của ô —, `diyPool(tier, { data, kitted })` trả về các lựa chọn hợp lệ của một bậc (nguyên mẫu, rồi bể sở hữu; khi có `kitted`, chỉ lấy cán viên đã có bộ kit: `server/sim/content/kits/index.js KITTED_CHARS`) và `validateDiyPicks(picks, { data, kitted })` kiểm tra một đội hình (một nguyên mẫu có thể điền cả một ô bậc 5 lẫn một ô bậc 6, một cán viên sở hữu chỉ một ô, các lựa chọn trong cùng bậc phải khác nhau, không có module của chế độ chơi khác — `isDiyModule` / `DIY_EXCLUDED_MODULE_TYPE`: các module Tích Hợp Chiến Lược ISW-A (Kal'tsit, Phantom, Fiammetta, Typhon, Irene, Ho'olheyak) và SO-A / SO-B (Raidian, Mechanist — "在【岁的界园志异】中", "在【沉沦者的黑流树海】中") và module Sinh Tức Diễn Toán RA-A (Eunectes) không bao giờ là lựa chọn của người chơi [ASSUMED], quyết định ngày 2026-10-05 của chủ sở hữu cho ISW-A và cùng lý do cho SO / RA, trong khi bản ghi và sim vẫn ghép chúng cho các bài test của bộ kit). **Trong chiến đấu**, một mục `PlayerBattleInput` của ô DIY mang `diy` (lựa chọn) và được ra sân dưới dạng `getChess(slotId, { diy })` (docs/SIM.md §12); bộ kit của nó là `KITS[charId]` (`kits/README.md` "How to add an operator (自选)").

`diy`:

| Trường | Ví dụ | Ý nghĩa |
|---|---|---|
| `slots[slotId]` | `{"tier":5,"goldenId":"chess_char_5_diy1_b","shopLevel":5,"requirement":"TIER_6"}` | bốn quân cờ DIY `chess_char_5_diy1/2_a`, `chess_char_6_diy1/2_a` (`chess.json`: giá 4, bán 1, `diyRequirement`, `bonds` / `garrisonIds` rỗng); `shopLevel` = cấp Trung tâm Điều phối có `shopLevelDisplayDataDict.charChessDiySlotIdList` liệt kê ô này |
| `prototypes[tier]` | `{"5":[…15],"6":[…9]}` | các lựa chọn nguyên mẫu hợp lệ: chín 6★ ở cả hai bậc, ở bậc 5 còn có thêm sáu 4★ không thuộc Tiên phong / Đặc chủng ("第5阶可额外从6名四星原型干员（先锋、特种职业除外）中选取"; `DIY_EXTRA_PROTOTYPES`). Một nguyên mẫu có thể điền cả ô bậc 5 lẫn ô bậc 6 ("原型干员可于5、6阶之间重复选取") |
| `locked[tier][charId]` | `{"skillIndex":2,"uniEquipId":"uniequip_002_acguad","from":["chess_char_5_06_a","chess_char_5_13_a"]}` | kỹ năng và module mà một nguyên mẫu mang trong ô thuộc bậc đó — "技能携带规则与系统补位时一致" (PRTS 卫戍协议), đọc dưới dạng [ASSUMED] (quyết định ngày 2026-10-05 của chủ sở hữu) là lựa chọn từ các hàng Bổ sung của nó ở bậc đó (`from`): tám bản tinh anh 6★ S3 kèm module riêng, Lord · Sharp S1, các cán viên dự bị S3 không module; Cán Viên Dự Bị - Y Tế không có hàng bậc 5: S3 theo suy luận tương đồng (`from` `[]`, `DIY_PROTOTYPE_FALLBACK_SKILL`) |
| `ownedPool[]` | 76 charId | các 6★ sở hữu mà người chơi có thể lắp: nhận được thông thường, độ hiếm = yêu cầu, và không có quân cờ nào gọi tên — kể cả quân cờ ẩn ("不可甄选加入已在名单中的固定干员"); mỗi người tối đa một lần mỗi đội hình ("玩家已拥有干员不可重复选取"). Không gồm các cán viên hợp tác collab (`excluded`) |
| `excluded[]` | `["char_456_ash","char_1029_yato2","char_1048_orchd2","char_4123_ela","char_4141_marcil","char_4217_makoto"]` | 6 cán viên 6★ nhận được thông thường nằm ngoài bể vì đến từ một đợt chiêu mộ collab — một đội collab trong `mainPower` / `subPower` (`DIY_EXCLUDED_TEAMS`: rainbow, action4, sees, laios — Ash, Kirin R Yato, Ela, Marcille, Makoto Yuki) hoặc một chuỗi collab trong `displayNumber` (`DIY_EXCLUDED_NUMBER_PREFIXES` MH / RS / PS / DD — cũng như Rathalos S Noir Corne / Diễm Hồ Long Tử Lan MH05 có đội `reserve6` không nêu collab): bị loại khỏi dữ liệu và bể theo quyết định ngày 2026-10-05 của chủ sở hữu (bản quyền); bảng excel không loại trừ họ. Togawa Sakiko (mujica, AM01) đã được gỡ cấm theo quyết định ngày 2026-10-15 của chủ sở hữu: là một lựa chọn sở hữu với bộ kit riêng — chỉ ở mùa hiện tại; các phiên bản cũ hơn vẫn giữ cô ở đây (hồ sơ `diyExcludedTeams`, "Các phiên bản chính thức (M0)") |
| `operators[charId]` | `{"name":"煌","rarity":6,"profession":"WARRIOR","subProfessionId":"centurion","obtainable":true,"powers":["rhodes","elite","yan","victoria"],"bonds":["yanShip","victoriaShip"]}` | mọi lựa chọn (bể sở hữu + nguyên mẫu): `powers` = `nationId` / `groupId` / `teamId` của `mainPower` và của mọi `subPower` (thế lực ẩn); `bonds` = các minh ước cốt lõi có `powerIdList` khớp với chúng — một hoặc nhiều — nếu không thì `economy.fallbackBondId` Hiệp Phòng Cán Viên ("甄选加入的干员会根据其实际阵营所属分配核心盟约，若没有可匹配的则改为分配协防干员盟约"); mọi nguyên mẫu đều nhận `["emptyShip"]` |

`tokens[tokenId]` — vật triệu hồi của các lựa chọn sở hữu (38 token của 27 cán viên): một bản ghi `tokens.json` (§14: tên, văn bản,
`placeable`, `ownerRange`, `abnormal`, `assets`) có `variants` được đánh khóa theo FORM chủ sở hữu `<charId>@<statusKey>`
(`owners` = các khóa đó; `shared/diy.js diyTokenOwner`) thay cho một chess id — quân DIY là một ô, và hai người chơi có thể
điền một ô bằng hai cán viên khác nhau. Một biến thể là token ở trạng thái của chủ sở hữu với kỹ năng đầu tiên và không module,
`bySkill[i]` là kỹ năng / số lượng / nguồn của token dưới mỗi kỹ năng khác, `byModule[id]` là thuộc tính,
đặc tính và thiên phú token của mỗi module (`tools/build-data.mjs buildDiyTokens`); `simdata getToken` gộp chúng với lựa chọn đóng vai trò
trang bị kỹ năng/module của chủ sở hữu. Không có id nào đồng thời là bản ghi của `tokens.json`.

(Fork) `outfits.json`: trang phục chính thức của dàn nhân vật (时装), dựng bởi `tools/build-outfits.mjs`, không phải `build-data`. Chỉ phục vụ
hiển thị (sim không bao giờ đọc nó); xem docs/OUTFITS.md.

(Fork) `avatars.json`: ảnh đại diện hồ sơ người chơi chính thức (头像, `display_meta_table playerAvatarData`), dựng bởi
`tools/build-avatars.mjs` từ bảng CN và EN ghim theo một commit, không phải `build-data`: `defaultId`, `groups` (các nhóm
chính thức theo thứ tự sortId, trừ ASSISTANT không có ảnh) và `avatars` (`{ type, name, unofficial? }`).
`name` là tên tiếng Trung; `data/i18n/<lang>.json files.avatars` dịch nó (`tools/build-i18n.mjs`: các bảng chính thức,
sau đó `tools/i18n/fallback-avatars-en.json` cho các icon mà client EN thiếu — tên theo wiki, và những cái riêng
của chúng tôi liệt kê trong `_unofficial` mà bản ghi đánh dấu `unofficial: true` và bộ chọn gắn nhãn). Mỹ thuật là gói sprite
của client CN, trích xuất dưới dạng WebP vào nhóm mỹ thuật cục bộ `avatar` (`tools/local-extract/extract.py`). Chỉ phục vụ
trình diễn (`server/plugins/identity.js PRESENTATION_DATA`): sảnh kiểm tra `hello.avatar` đối chiếu với nó (`shared/avatars.js`).

Không nằm trong dữ liệu này: danh sách sở hữu cán viên và các lựa chọn Tự chọn của người chơi (thiết lập trình duyệt gửi kèm `room.ownership` / `room.diy`),
kho DIY (theo từng người chơi trong trận, `PlayerState.diyStock`: `config.economy.poolCopies` của bậc ô đó, nhân đôi trong
đồng minh — không có trường excel), lượt mượn Trợ Chiến (`borrowCount` 20), và tiềm năng / luyện độ từng cán viên của người chơi (thiết lập Điều phối cán viên gửi kèm `room.loadout`; các dạng được dựng ở tiềm năng tối đa và mang các hạng thấp hơn, §2.3; luyện độ = `effects.json aceffect_char_1…4`).

### Các tập con nhận thưởng được đính chính ở 0.2.5 (§30.2)

`tools/build-data.mjs` nắm giữ các trọng số tập con đo được của Rockrock/Flametail từ
[路标月报#2](https://www.bilibili.com/video/BV1eLXXBqEgF/). Rockrock: búa thường 10; búa run rẩy, bất tử, tăng tốc,
thiêu đốt mỗi loại 2; bộ tăng tốc hữu hạn 1; drone khiên và súng phát laser mỗi loại 4. Flametail: Wild Mane 10,
Ashlock 10, Fartooth 3. Dựng lại `choices.json` ngoại tuyến; các trọng số này không miễn trừ lượt rút khỏi tính khả dụng dùng chung.
Runtime suy xuất các họ quà tặng cố định không giới hạn từ `SERVER_GAIN_EQUIP`; đây là một ngoại lệ nguồn cấp,
không phải cờ chiếm dụng bằng 0 hay một danh sách thứ hai duy trì thủ công trong dữ liệu được tạo.

## 19. `terms.json` — bảng thuật ngữ từ khóa trạng thái — `{ [termId]: { name, desc } }` (55)

Định nghĩa chính thức của các từ khóa trạng thái được gắn thẻ trong văn bản (`<$ba.stun>晕眩</>`; `public/js/ui/richText.js` giữ
id làm `termId`), từ `excel/gamedata_const.json termDescriptionDict` (`termName` → `name`, `description` → `desc`):
mọi term id tìm thấy trong các tệp đã dựng khác, cộng thêm các thuật ngữ được nhắc tới trong mô tả của chính chúng (`desc` là văn bản giàu và
có thể gắn thẻ các từ khóa khác — Tổn Thương Nguyên Tố liệt kê năm loại Tổn Thương). Khóa được sắp xếp. Chạm vào từ khóa được gắn thẻ sẽ mở định nghĩa của nó
(`public/js/ui/termTip.js`). Các lớp phủ ngôn ngữ (`data/i18n/<code>.json files.terms`) lấy văn bản chính thức từ
`termDescriptionDict` của từng client; các từ khóa mà client thiếu lùi về `tools/i18n/fallback-remake[.<code>].json`
(docs/I18N.md §2), nếu không thì về tiếng Trung.

## Siêu dữ liệu rút gọn của plugin (0.3.1)

Bản ghi plugin có thể mang `origin` tùy chọn (nguồn gốc charId/chessId chính thức) và `assets.voice` (id ngân hàng lồng tiếng).
`assets.spine` và các id mỹ thuật khác có thể khác nhau theo từng dạng. Tham chiếu cặp, không phải hậu tố, dùng để định danh dạng thường/tinh anh.
Các bổ sung ẩn giữ lại bản ghi với `isHidden: true`, `visible: false` và lược bỏ khỏi các bể hiển thị.
Xem [PLUGINS §16](PLUGINS.md#16-forge-import) để biết đầu vào rút gọn và các mặc định [ASSUMED].


### Bản ghi chỉ dành cho plugin (0.3.1)

`server/plugins/gameplayRecords.js` thêm các minh ước theo namespace và các cặp vật phẩm được hỗ trợ đầy đủ vào một tổ hợp nội dung,
mà không làm thay đổi các tệp được tạo này. Danh sách thành viên được dựng lại từ các bản ghi quân cờ. Các dạng cán viên có thể giữ lại thẻ tag
và id token sẵn có. `server/plugins/officialUnitBuilder.js` xuất hàm hỗ trợ chỉ dùng cho import `deriveOfficialUnit`; `tools/build-data.mjs` dùng chung
các luồng chỉ số, tiềm năng, kỹ năng, thiên phú, tầm và phân loại của trình dựng thường của nó; việc nạp nó không thực hiện I/O dòng lệnh nào.
Xem PLUGINS.md để biết namespace, giới hạn và phiên bản bảng cục bộ được ghi lại bởi Forge import.

## Các phiên bản chính thức (M0)

Phần trình diễn được dùng chung qua các bản dựng chính thức: `tools/assets/versions.mjs` đọc danh sách nhân vật của chúng theo `charId`,
`enemyKey` và `iconId`, bao gồm cả backups/DIY, thay vì gộp các chess id bị dùng lại. `fetch-assets` lập kế hoạch phần hợp nhất;
`local-extract` điền bù mỹ thuật và hiệu ứng chính thức còn thiếu. Xem [ASSETS.md](ASSETS.md#id-scope) và §35.109. Dữ liệu lối chơi
và các mục trình diễn hiện có của phiên bản mặc định vẫn không đổi qua đợt mở rộng tài nguyên này.

Phần dữ liệu của công tắc phiên bản chính thức (0.3.2, DESIGN §35.22): ngoài trò chơi hôm nay, Giai đoạn 2 - Nửa sau, trình dựng tạo ra
ba phiên bản trước đó, đặt tên theo kỳ như người bảo trì đã đặt (2026-10-22): Giai đoạn 1 là
`act1autochess` chính thức (Hoạt động「卫戍协议：盟约」 Nửa đầu), Giai đoạn 2 là `act2autochess` (Hoạt động Nửa sau), và nửa đầu / nửa sau của mỗi kỳ là các
phiên bản con `V1_1 / V1_2` và `V2_1 / V2_2`. (「第一期」 trên PRTS là 卫戍协议 năm 2024, `act1vautochess`, chưa được làm.)
Một từ 上半 / 下半 đứng trơ trụi ở đây và trong chú thích mã vẫn giữ nghĩa hoạt động chính thức (上半 = Giai đoạn 1 / `act1autochess`, 下半 =
Giai đoạn 2 / `act2autochess`); các nửa của một kỳ luôn được viết kèm kỳ (Giai đoạn 1 - Nửa đầu …) hoặc dạng `V1_1 … V2_2`.
**Nhân và bộ kit M2 đã vào** (DESIGN §35.22.7–§35.22.9): golden và botbench nạp phiên bản được chọn, và phòng theo phiên bản chơi bằng quy tắc và bộ kit của phiên bản đó. **M1 phục vụ các phiên bản đã bật** (DESIGN §35.23; "Phục vụ các phiên bản (M1)" bên dưới): `server/http/static.js` chỉ phục vụ `data/versions/<slug>/` khi máy chủ bật phiên bản đó. Không đặt gì thì bật cả bốn nên các tệp đó được phục vụ (§35.23.11); phiên bản mà máy chủ không bật, và máy chủ thu hẹp về chỉ riêng Giai đoạn 2 - Nửa sau, vẫn trả về 404. `data/versions/` được theo dõi trong git, nên các gói zip phát hành và Docker đều mang theo nó (48 tệp, 15.0 MB trên đĩa, khoảng 1.3 MB khi nén zip). Phiên bản mặc định không thay đổi — `data/*.json`, `data/i18n/`, kho golden, công thức `cs` và `room.state` của phòng mặc định đều được ghim: `test/data.test.js` và `test/golden.test.js` bảo vệ dữ liệu và golden, `test/versions-default-guard.test.js` (G2–G4) bảo vệ các đầu vào `cs`, công thức, phòng mặc định và danh sách phiên bản của thông điệp chào mừng. Các mã băm tệp (G1) từng là bước kiểm tra gộp M0 và đã bị xóa khi M1 bắt đầu (DESIGN §35.22.2, §35.23).

**Nghiên cứu và quy tắc M2:** `docs/research/versions/<slug>/02-bonds.json` và `04-items.json` dùng chính văn bản
của từng snapshot. `01-core-data.json` của mùa đầu tiên cung cấp các hệ số nhân blackboard 11-18 và giữ lại Giai đoạn chuẩn bị độc lập 300 giây;
`config.version.rules` được engine/match đọc. Các tệp nghiên cứu còn thiếu khác vẫn lùi về dùng bản mặc định kèm cảnh báo và là
[ASSUMED], bao gồm các giá trị cấm/kho/lịch trình chưa đo đạc. Xem [history §35.22.7](history/0.3.2.md#35227-historical-core-rules-m2)
để có danh sách đầy đủ và [bản rà soát blackboard toàn diện](research/versions/blackboard-review.json). Các ghi chú hồ sơ dưới đây mô tả các phần dự phòng ban đầu của M0; các ghi đè của M2 được ưu tiên hơn.

**Bảng đăng ký** (`shared/versions.js`, thuần, an toàn cho trình duyệt). `DEFAULT_VERSION = 'act2autochess'` là một hằng số mã, không bao giờ là
thiết lập máy chủ: dữ liệu, phòng và nhật ký không có phiên bản nghĩa là Giai đoạn 2 - Nửa sau (`act2autochess` V2_2).

| id | là gì | nhãn (msgid; bản dịch [ASSUMED]) | thư mục dữ liệu |
|---|---|---|---|
| `act2autochess` | 盟约·下半 V2_2 (2026-03-27 → 04-25), mặc định | 第二期下半 | `data/` (không đổi) |
| `act2autochess@V2_1` | 盟约·下半 V2_1 (2026-03-14 16:00 → 03-27 16:00) | 第二期上半 | `data/versions/act2autochess-v2_1/` |
| `act1autochess` | 盟约·上半 chung cuộc, V1_2 (2025-11-25 16:00 → 12-12) | 第一期下半 | `data/versions/act1autochess/` |
| `act1autochess@V1_1` | 盟约·上半 V1_1 kèm bản vá nóng 11-18 (2025-11-14 16:00 → 11-25 16:00) | 第一期上半 | `data/versions/act1autochess-v1_1/` |

Một id là activity id chính thức (`activity_table AUTOCHESS_SEASON`), cộng `@<versionInfoDict id>` cho một phiên bản con
(`autoChessData.versionInfoDict`: V1_1 từ 2025-11-14 16:00, V1_2 từ 2025-11-25 16:00, V2_1 từ 2026-03-14 16:00,
V2_2 từ 2026-03-27 16:00); id không có hậu tố là phiên bản con cuối cùng của mùa. Bất cứ thứ gì trở thành đường dẫn hoặc
tên tệp đều dùng `versionSlug(entry)` — đoạn cuối của `dir` (viết thường, không có `@`), hoặc id cho bản mặc định.
`versionOfData(data)` đọc `config.version.id`, nếu không có thì trả về mặc định. Bản 卫戍协议 năm 2024 (`act1vautochess`) không phải là một phiên bản
(quyết định ngày 2026-10-22 của người bảo trì).

Hai khác biệt có chủ đích so với bản thảo thiết kế vòng 50 (ghi chú cục bộ, không có trong kho mã nguồn): không có `data/versions/index.json` (bảng đăng ký chính là
chỉ mục; M1 đọc `shared/versions.js`), và thư mục của một phiên bản được đặt tên theo slug chứ không theo id (`@` không an toàn trên
mọi hệ thống tệp và URL).

**Hồ sơ** (`tools/versions/<slug>.mjs`, được nạp bởi `tools/versions/profiles.mjs loadProfile`, vốn kiểm tra `id` và
`season` đối chiếu với bảng đăng ký): `{ id, season, pins, adapters, research, tables, pools?, diyExcludedTeams?, config: { hiddenCore, rules? }, expect }`.

- **`pins`**: commit `Kengxxiao/ArknightsGameData` mà từng nhóm tệp được đọc từ đó (`pins[group] ?? pins.default`;
  `null` = master; phiên bản mặc định cũng được ghim từ 2026-11-02, DESIGN §37.91). Các nhóm: `activity` (`excel/activity_table.json`), `character` (các bảng character / skill /
  uniequip / battle_equip), `range` (`excel/range_table.json`), `enemy` (`excel/enemy_handbook_table.json`,
  `levels/enemydata/enemy_database.json`), `levels` (`levels/activities/**`). Bảng trên nhánh master không còn chứa Nửa đầu thuần: commit
  `12e0a020` (2026-03-10) đã di trú `act1autochess` sang lược đồ Nửa sau và thay thế `autoChessData` dùng chung.

  | phiên bản | mã ghim mặc định | mã ghim khác | lý do |
  |---|---|---|---|
  | `act2autochess` (mặc định) | `17759cc8` (2026-10-08, CN 2.7.81: bản dựng của `data/*.json` từ 0.2.3) | `character: 08ba2aea` (2026-11-01, CN 2.7.91: Đống Hà, Quốc Độ, Talulah và các module của Horn, SilverAsh Phong Ấn, Muelsyse, Tố Quang Tinh Nguyên) | `activity_table` trên master đã mất mùa 盟约 từ CN 2.7.91 (卫戍协议·规程: `activity.AUTOCHESS_SEASON` biến mất, `autoChessData` rỗng), nên bản mặc định đọc mọi tệp khác tại commit cuối cùng mà nó từng được dựng; chỉ các bảng cán viên tiến tiếp (DESIGN §37.91) |
  | `act1autochess` | `21b1f240` (2025-12-05, Nửa đầu chung cuộc; các mục autochess của nó bằng `fdf34ff5` … `3421eaff`, các màn của nó bằng bản cập nhật V1_2 `23c99d5d`, bảng tầm đánh bằng `dcc057f6`) | `enemy: ee2cabff` (thay đổi địch cuối cùng trong mùa, 12-05) | Giai đoạn 1 - Nửa sau là trạng thái cuối của V1_2 (DESIGN §35.22): V1_2 mở ngày 11-25 với `23c99d5d`, và commit 12-05 đã thêm module `uniequip_002_papyrs` của Papyrus (tinh anh ATK 412 → 450, DEF 150 → 173), Nasti `char_4212_nasti` vào bể Tự chọn sở hữu (71 → 72, kèm 3 token), các module Tự chọn `uniequip_003_ray` và `uniequip_001_monstr` / `_002_monstr` của Mon3tr, cùng 10 văn bản minh ước. Commit này cũng sửa ba mẫu chiến đấu Nửa đầu mà trình dựng không đọc (kiểm tra tầm của Linh Xảo `x-1` → `x-4`, kiểm tra mặt đất của Hồi Thu Lợi Dụng, `_forceFlag` của Tấn Tiệp Tác Chiến Lương). Việc 11-25 → 12-05 có phải một phiên bản con riêng hay không để ngỏ cho người bảo trì |
  | `act1autochess@V1_1` | `8303c922` (2025-11-14, lúc ra mắt: range, enemies, levels) | `activity` và `character: ea164ef7` (bản vá nóng 11-18); không ghim enemy: `enemy_database` đổi tiếp ở `23c99d5d`, nên `ee2cabff` của V1_2 sẽ làm lọt địch V1_2 | quyết định ngày 2026-10-22 của người bảo trì: V1_1 bao gồm bản vá nóng (xem bên dưới). Các màn chơi của V1_1 là bản lúc ra mắt; bản cập nhật V1_2 `23c99d5d` chỉ sửa ba màn lõi bí ẩn độc lập `h08_0X_s`, có các tuyến kết thúc ở lối vào dịch chuyển (1,3) thay vì điểm bảo vệ (2,2) (`waves.json routes[].end`, 22 giá trị) |
  | `act2autochess@V2_1` | `1457587e` (2026-03-14, lúc ra mắt Nửa sau) | không: không có tệp nào trình dựng đọc bị đổi trước V2_2 (`86b6e749`; lịch sử GitHub theo đường dẫn), các màn chơi đổi tiếp ở `a24a8ad1` (04-08) | `987b4cd5` (2026-03-17) chỉ sửa các mẫu chiến đấu (`battle/buff_template_data.json`, không phải đầu vào dựng dữ liệu; trong đó có ATK của Tinh Chuẩn, thứ sim đã cấp đúng như văn bản ghi), nên thư mục là giống nhau dù có hay không: Giai đoạn 2 - Nửa đầu đại diện cho V2_1 kèm bản sửa 03-17 [ASSUMED], giống như V1_1 kèm bản vá nóng của nó; việc 03-17 có phải 「第一次改动」 của người bảo trì hay không vẫn để ngỏ (DESIGN §35.22) |

  **Bản vá nóng V1_1**: `versionInfoDict` tính bản vá nóng 11-18 (`ea164ef70736ca2d1a356b3bf7b1cd7540960dc1`) là
  V1_1, và 7 trong 11 ngày của V1_1 (11-18 → 11-25 16:00) chạy trên nó, nên V1_1 được dựng cùng với nó (người bảo trì, 2026-10-22).
  Mọi thay đổi mà trình dựng đọc đều nằm trong `activity_table`, trong đó có: HP thủ lĩnh ×0.75 (bể Funny / Normal; −5…−12.5%
  Hard), `modeFactorInfo.SINGLE` 1.0 → 1.25, `borrowCount` 8 → 20, các hiệu ứng địch Công Kiên Trang Bị II / III
  (`aceffect_enemy_4` / `_5`), trọng số Chiến trường m06 40 → 60, trọng số m07 40 → 5 và chỉ ở các chế độ Hard (bỏ khỏi cả hai chế độ Normal:
  bể chiến trường của chúng giảm từ 6 xuống 5, như trong V1_2), trọng số địch đặc biệt Mặc Lãng / Sứ Đồ Tụ Khô Héo 10 → 0, trọng số thủ lĩnh
  của `boss_2` (Giả Tưởng Địch: Súng) 5 → 2, thêm 9 địch bị vô hiệu hóa ở các chế độ Normal (một trong số đó, Trầm Sa `enemy_1207_sfji`,
  cũng ở các chế độ Funny), và `effectDesc` của Vật Chất Nghĩ Thái (`eff_acarm069` và bản tinh anh `eff_acgarm069`:
  "若已拥有至少2名该干员，则再获得1名该干员" trở thành "该初始干员…同盟约初始干员"), được mang bởi `effects.json` và mô tả
  vật phẩm; cách diễn đạt Cán Viên Khởi Đầu là ghi chú cho trình xử lý M2 của Vật Chất Nghĩ Thái. Commit này cũng thực hiện thay đổi câu chữ tương tự trong
  `skill_table.json`, ở hai mô tả `sktok_acarm069_1` / `_2`, nên nhóm `character` cũng được ghim về nó
  (các dòng trình dựng không đọc: đầu ra bằng với bản dựng dùng các bảng nhân vật lúc ra mắt, và character /
  uniequip / battle_equip đều giống nhau ở cả hai commit), và thêm một bản sửa lỗi Lua phía client cho trạng thái kéo thả, không phải đầu vào dựng dữ liệu.
- **Cache**: một tệp được ghim được lưu cache trong `.cache/gamedata@<sha>/<repo path>` và tải từ
  `https://raw.githubusercontent.com/Kengxxiao/ArknightsGameData/<sha>/zh_CN/gamedata/<path>` (khoảng 60 MB mỗi phiên bản:
  8 bảng và các tệp màn chơi; V1_1 qua hai commit, khoảng 19 MB từ `8303c922` (bảng range, 2 bảng
  enemy và 43 tệp level) cộng khoảng 41 MB từ `ea164ef7` (bảng activity và 4 bảng của nhóm `character`),
  V1_2 qua hai commit, `21b1f240` 48 MB gồm 6 bảng và các màn cộng
  `ee2cabff` 13 MB gồm 2 bảng enemy, V2_1 trong một commit, `1457587e` 65 MB gồm 8 bảng và 50 tệp level của
  cả hai mùa). `--offline` / `--refresh` giữ nguyên ý nghĩa theo từng tệp; `--cache
  <dir>` di chuyển mọi cache (`<dir>` và `<dir>@<sha>`).
- **`adapters`** (`tools/versions/adapters.mjs`, áp dụng lên phần mùa giải ngay sau khi nạp, không bao giờ cho
  bản mặc định; mỗi cái đều ném lỗi nếu gặp cấu trúc không nhận diện được):
  - `bondActiveType` — `bondInfoDict` của Nửa đầu kích hoạt bằng `activeType` + `isActiveInDeck`; Nửa sau bằng `activeCondition` +
    `activeConditionTemplate` + `activeParamList` + `maxInactiveBondCount`. `ALL` + deck (Đầu Tư, Viễn Kiến, Kỳ Tích) →
    `BOARD_AND_DECK`; `BATTLE` → `BOARD`; `MANI` (Điều Hòa) → `BOARD`; mỗi cái là `count_threshold_upward` trên `[activeCount]`, −1 —
    đúng như những gì Nửa sau viết cho cùng các minh ước đó.
  - `selfBackupPreset` — một hàng cửa hàng NORMAL tự bổ sung cho chính nó trở thành PRESET với kỹ năng mặc định và module của nó làm
    phần dự phòng, giống như Nửa sau viết. Ở Nửa đầu chỉ có `chess_char_1_15` (盟约·辅助干员, ẩn) đạt điều kiện. [ASSUMED]
  - `launchModes` — các chế độ mở lúc ra mắt mùa giải: bảng của V2_1 (`1457587e`) đã liệt kê sẵn các chế độ Tối thượng
    `mode_single_abyss` / `mode_multi_abyss` với `startTime` 1774598400 (2026-03-27 16:00, V2_2); mọi chế độ có
    `startTime` muộn hơn chế độ sớm nhất sẽ rời khỏi `modeDataDict`, `battleDataDict` và danh sách chế độ của các chiến trường.
    `bosses.json` giữ lại các bể ABYSS trong bảng (`boss_1` 2 400 000; V2_2 nâng lên 3 600 000), thứ mà không chế độ nào
    đọc tới.
  - `launchMilestones` — các cấp công huân mở lúc ra mắt mùa giải (V1_1 và V2_1): cả hai bảng lúc ra mắt đều liệt kê đủ 60
    cấp của `milestoneList`, và các cấp 36–60 mang `availableTime` của phiên bản con thứ hai (1764057600 = 2025-11-25
    16:00 tại `8303c922` / `ea164ef7`, 1774598400 = 2026-03-27 16:00 tại `1457587e`). Mọi cấp có `availableTime`
    muộn hơn cấp sớm nhất sẽ rời khỏi danh sách, nên `config.rewards.milestones` (thanh LV tổng kết) có
    35 cấp; V1_2 giữ 60 cấp.
  - Thiếu `bloodPointAbyss` (không có Tối thượng ở Nửa đầu: `bosses.json` bỏ qua `ABYSS`) và `enemyDataLevelId` (không có cấp ghi đè địch mùa giải) nên không cần adapter.
- **`research`**: thư mục research của phiên bản. V2_1 trỏ tới chính `docs/research/`: cùng một mùa giải, research áp dụng theo id (bondId, trapId, id địch và chiến trường) [ASSUMED], vốn được viết trên V2_2. Các thư mục của Nửa đầu (`docs/research/versions/<slug>/`) chưa có trong M0; một tệp bị thiếu ở đó lùi về `docs/research/<name>` kèm một cảnh báo — mọi trường Nửa đầu lấy từ research đều là giá trị Nửa sau [ASSUMED] cho tới M2 (hệ số nhân địch, bộ đếm giờ, phần thưởng). Điều đó bao gồm cả các lớp phủ mô tả khóa theo bondId hoặc trapId: `spec` của `bonds.json` (Viêm của Nửa đầu nhận bậc thứ ba và "đánh tối đa 3 mục tiêu" của Nửa sau, thứ Nửa đầu không có), và các văn bản `implFormula` / `howToPlay` của vật phẩm. Sim không đọc bất kỳ mục nào trong số đó, nhưng màn hình M1 (S.W.E.E.P., hướng dẫn) không được hiển thị chúng như quy tắc của Nửa đầu. PRTS (卫戍协议：盟约) ghi nhận hệ số địch độc lập 70% / đồng minh 80% của Nửa đầu từ bản vá nóng 11-18, thứ V1_1 có bao gồm; các giá trị theo từng vòng (research 01 A3) vẫn là của Nửa sau [ASSUMED]. Lớp phủ của V2_1 cũng là của bản mặc định, viết trên V2_2, và một số điểm mâu thuẫn với chính blackboard của nó, nên cùng lưu ý M1 đó vẫn áp dụng: `implFormula` của Pháp Trận Áo Thuật nêu 失能 (`silence`) mà vật phẩm ở V2_1 thiếu; `spec` của Kỳ Tích có p = 0.18 + 0.003·L và 20 tiền mỗi 100 lớp (V2_1: gốc 0.25, 10 mỗi 50); bậc thứ ba của Đầu Tư ở L ≥ 100 (V2_1: 70); bậc 150 lớp của Viễn Kiến "thay thế phần trên" (quy tắc ngày 3-27); thuật toán của Aegir xếp thứ tự 「更靠左和靠上」 (văn bản của V2_1: 「靠下和靠左」). M2 bổ sung các ghi đè `docs/research/versions/act2autochess-v2_1/` [ASSUMED].
- **`tables`**: `'default'` chạy các bảng đo được ở Nửa sau của bản dựng; `null` bỏ qua một bảng [ASSUMED] cho tới M2 —
  `stock` (chỉ phần ghi đè theo từng danh tính `economy.poolCopiesOverrides` / `itemPoolCopiesOverrides` trở thành `{}`: các bản sao theo bậc `poolCopies` / `itemPoolCopies` giữ nguyên giá trị gốc được trích dẫn cho Nửa sau ở §1, nên mọi quân cờ và vật phẩm Nửa đầu dùng số bản sao cơ bản của bậc đó ở Nửa sau), `shopDraft`, `tacticDraft` và `bountyDrafts` (khóa trong `choices.json` bị lược bỏ, và với `bountyDrafts`, việc chặn thẻ thủ lĩnh và kiểm tra tập hợp chọn bị bỏ qua). Trận đấu vốn tự rút đồng đều khi thiếu khóa. Cả hai hồ sơ Nửa đầu đều bỏ qua cả bốn bảng; V2_1 chạy cả bốn (`'default'`) [ASSUMED]: các sự kiện Cơ biến và hàng cửa hàng của nó giống hệt từng byte với hiện tại, các thẻ treo thưởng của nó có cùng id và dữ liệu lượt chọn với hiện tại (chỉ khác một câu chữ, Treo thưởng·Khúc xạ II `enemyeffect_15_7`: 卫队 / 卫士, 04-14), và kho (2026-03-29) cùng các lượt chọn chính thức (cuối tháng 3/2026) chỉ nêu tên các cán viên và vật phẩm mà V2_1 có. Việc phân loại `draft` / `draftPool` của riêng từng thẻ treo thưởng vẫn chạy cho Nửa đầu [ASSUMED]: `HIDDEN_BOUNTY_IDS` và các dạng effect-id của `bountyDraftPool` (`enemyeffect_b_*` / `enemyeffect_5_1` → boss, `enemyeffect_1[0-5]_[78]` / `16_*` → hunter, mọi thẻ hạ gục khác → `unseen`, không bao giờ đưa vào chọn) đến từ bảng PRTS và ảnh chụp màn hình của Nửa sau, và trận đấu tuân theo chúng (`server/match/choices.js`). 93 thẻ treo thưởng của Nửa đầu: bị loại `perfect` 20, `unseen` 14, `hidden` 4; đưa vào chọn `boss` 19, `initial` 18, `hunter` 18. Nghiên cứu của M2 quyết định bể riêng của Nửa đầu. Bốn id được đưa vào chọn cũng đổi nghĩa ở cả hai bản dựng Nửa đầu: `enemyeffect_12_7` và `15_7` là bậc II ở Nửa sau, bậc I ở Nửa đầu (bậc được đọc từ tên nên ra đúng); Treo thưởng·Tần suất III `enemyeffect_11_6` (bể `initial`) nhắm tới Trầm Sa `enemy_1207_sfji` ở Nửa đầu, `enemy_1209_sfden` ở Nửa sau; và “Vua Chuột”·Treo thưởng `enemyeffect_b_11` (bể `boss`) là bậc 3 / 3 xu ở Nửa đầu, 2 / 2 ở Nửa sau.
  Hai quy tắc dựng nữa chỉ đến từ bản ghi PRTS của Nửa sau 「卫戍协议：盟约 下半/PRTS盟约记录」 và được mang sang Nửa đầu [ASSUMED] (DESIGN §35.22.3; M2 đối chiếu cả hai với Nửa đầu): `DIY_EXTRA_PROTOTYPES`, sáu nguyên mẫu 4★ bổ sung của các ô Tự chọn bậc 5 (bỏ Tiên phong / Đặc chủng: `backups.json diy.prototypes` 15 ở bậc 5, 9 ở bậc 6, giống bản mặc định; trang Nửa đầu của PRTS không nói gì về nguyên mẫu 4★ trong Tự chọn), và `BAND_SWAP_LPR` 1, các địch bị hoán đổi vào bởi Vịt Chúa tốn 1 LP (§策略 鸭爵 备注: `enemy_2001_duckmi_2` / `enemy_2002_bearmi_2` của cả hai bản dựng Nửa đầu đều nhận `lpr` 1; bảng của V1_1 đã mang sẵn hiệu ứng Vịt Chúa, không dùng tới ở đó: V1_1 không có chiến lược Vịt Chúa).
- **`pools`** (tùy chọn): `{ <pool id>: [charId…] }` thay thế các cán viên mà trình dựng ghi cho một bể quân cờ viết tay nơi văn bản đặc tính của phiên bản đó nêu tên người khác. Cả hai hồ sơ Nửa đầu đều đặt `pool_chess_glady` thành Skadi / Specter / Andreana (`garrison_39`: 「斯卡蒂、幽灵鲨或安哲拉」; Nửa sau: Deepcolor / 深巡); V2_1 và bản mặc định không có mục này.
- **`diyExcludedTeams`** (tùy chọn, fork): các đội collab bị loại khỏi bể sở hữu Tự chọn của phiên bản chồng lên `DIY_EXCLUDED_TEAMS` (`backups.json diy.excluded`). Ba phiên bản cũ hơn (V1_1, V1_2, V2_1) đặt `['mujica']`: Togawa Sakiko `char_4182_oblvns` vẫn nằm ngoài bể của chúng theo quyết định ngày 2026-11-15 của chủ sở hữu, trong khi bản mặc định giữ lại cô (đợt gỡ ngày 2026-10-15). Các bảng chính thức của từng mã ghim đều liệt kê cô (`character_table char_4182_oblvns`, AM01).
- **`config`**: `hiddenCore` single / multi (Nửa sau 350 / 1200, V2_1 cũng vậy; Nửa đầu 300 / 1000, PRTS 卫戍协议：盟约); `rules` — V2_1: `{}`, của bản mặc định (mọi công tắc Nửa sau tính từ 2026-03-14); Nửa đầu: `deployOrder 'rowBottomUp'`, `soloTimed true`, `benchEquip false`, `bossMirrorShare false` (PRTS 卫戍协议/帮助; tin tức 5114 mô tả các thay đổi trang bị / thủ lĩnh sau đó). Hạn chế `benchFullSwap false` trước đây đã bị xóa như một **SAI LỆCH CÓ CHỦ ĐÍCH (INTENTIONAL DEVIATION / 有意偏差)**: sau khi xem xét [tin tức chính thức 5114](https://ak.hypergryph.com/news/5114), người bảo trì quyết định vào ngày 2026-10-25 cho phép tráo đổi trong cả Giai đoạn 1 - Nửa đầu / Nửa sau. Giai đoạn 1 chính thức không cho phép; giai đoạn 2 mới thêm vào. Tiện ích này áp dụng cho cả bốn phiên bản ([§36.2](history/0.3.3.md)). M2 đọc `rules` (§35.22.7): một trận độc lập mùa đầu sẽ tính giờ trừ khi phòng chọn `soloUnlimited` (§35.23.10).
  `constants.singleReconnectTime` là `null` ở phiên bản mà constData không có nó: Nửa đầu không có (đợt viết lại `12e0a020` ngày 2026-03-10 mới thêm nó), nên trình dựng không ghi giá trị Nửa sau làm dữ liệu chính thức. Cơ chế dự phòng riêng của sảnh sau đó vẫn giữ một trận độc lập bị rớt mạng có thể nối lại trong 24 giờ (`server/lobby.js SOLO_RECONNECT_FALLBACK_SEC`). Cửa sổ 24 giờ đó là một tiện ích kế thừa [ASSUMED], không phải dữ liệu Giai đoạn 1 chính thức: M2 không thêm hằng số đó và đường chạy mã không thay đổi (§35.23.10).
  **Mang sang chưa rà soát [ASSUMED]**: các hằng số quy tắc mà `tools/build-data.mjs` viết dưới dạng literal (khối return `buildConfig` của nó là tập đầy đủ; một script so sánh `data/config.json` với cả hai cấu hình Nửa đầu thấy chúng bằng nhau) đi vào `config.json` của Nửa đầu theo số đo ở Nửa sau. Trong số đó có: `bans` (NORMAL / HARD 3 cốt lõi + 4 phụ thêm: Nửa sau có 8 minh ước cốt lõi, Nửa đầu 6, nên cùng lượt bốc cấm một nửa số của Nửa đầu), các trường phụ của `hiddenCore` (`minTeamLpExclusive`, `checkedAfterRound`, và `difficulties` vốn nêu ABYSS dù Nửa đầu và V2_1 không có chế độ ABYSS — vô tác dụng vì không chế độ nào đọc nó; `trophies.hiddenCore` và `rewards.difficultyFactor` cũng vậy), `trophies`, `bossOvertimeAfter` / `bossOvertimeDrainPerSec` / `bossHpScale`, `unite`, `finalAssault` và `bandDraft`; các literal kinh tế — kho bậc `poolCopies` `{12, 14, 18, 16, 8, 5}` và `itemPoolCopies` `{4, 6, 7, 8, 7, 3}` (khi bỏ `stock`, mọi quân cờ và vật phẩm Nửa đầu đều dùng chúng), `coopPoolMultiplier` 2, `goldenCopies` 3, `mergeCount` 3 / `itemMergeCount` 2, `rewardOffer`, `freeze`, `tempSize` 5, `equipPerChess` 2, `maxArtsPerRound` 2 và `incomeCapAlternative` / `incomeAssumedAfterRound`; `dp` `{10, 1, 99}`; các literal đếm giờ `timers.spFirst` 30, `bandTurn` 50 (báo cáo chơi chính thức ngày 2026-10-10 của chủ sở hữu, Nửa sau) và `soloPrepTimeData` 300 (liên quan tới chế độ độc lập tính giờ của Nửa đầu, `rules.soloTimed`); và các quy tắc chỉ số danh hiệu (`titles[].stat` / `rule`, `titleRule`). Chúng bằng với mặc định nên `tools/bb-audit.mjs` không thể liệt kê chúng; `bans` là một mục M2 (DESIGN §35.22.5).
- **`config.version`**: một bản dựng không mặc định nối thêm `version: { id, family, rules }` làm khóa cuối cùng của `config.json`; `data/config.json` không bao giờ có nó. Thư mục không mặc định cũng mang theo `tuning.json`, một bản sao từng byte của `data/tuning.json` được duy trì thủ công (một tệp gameplay được `loadData` và mã băm nội dung đọc) [ASSUMED] cùng mức tinh chỉnh.
- **`expect`**: các số lượng mà `validateAll` kiểm tra, và `triggerDeviations`: `'default'` kiểm tra mọi sai lệch trigger có chủ đích; `'present'` (V2_1) kiểm tra những cái của các cán viên phiên bản đó có (Liskarm gia nhập từ V2_2); `'none'` khẳng định không có kỹ năng quân cờ hay dạng backups nào có dòng `TAKE_DAMAGE` (Nửa đầu không có dòng Hộ vệ).

**Các bảng được đánh khóa theo id ổn định** (nhờ vậy một phiên bản dùng lại cùng id cho thứ khác không bao giờ bị khớp nhầm theo nó: 50 trên 100 chess id của Nửa đầu gọi tên một cán viên khác ở Nửa sau; 72 trên 89 bản ghi vật phẩm của nó mang một hiệu ứng khác ở Nửa sau và 6 cái không tồn tại ở đó):

- `SHOP_EXCLUDED_ITEMS` và `ITEM_RULES` theo `effectId` của vật phẩm NORMAL (`eff_acarm042`–`045` bốn Búa Trọng Lực Victoria đặc biệt, `eff_acarm072` Tế Bào Đột Biến; `chess_item_2_03_e_a` của Nửa đầu là Thiêu đốt chứ không phải Run rẩy). Phiên bản mặc định yêu cầu đúng một vật phẩm EQUIP thường cho mỗi hiệu ứng, phiên bản khác tối đa một.
- research 04 theo trap id của vật phẩm (`trapId`), các bể `choices.json` theo `effectId` / `charId` (mục bị thiếu bị loại bỏ kèm cảnh báo bên ngoài bản mặc định [ASSUMED]: Nửa đầu không bán Wild Mane, Ashlock, Fartooth dưới dạng quân cờ cửa hàng (Fartooth là cán viên Tự chọn ở đó), nên `pool_char_pinus` rỗng). `pools` của một hồ sơ thay thế các cán viên của một bể quân cờ viết tay nơi văn bản đặc tính của phiên bản gọi tên người khác: cả hai bản dựng Giai đoạn 1 liệt kê Skadi / Specter / Andreana trong `pool_chess_glady`, đúng như `garrison_39` của chúng ghi (Nửa sau: Deepcolor, người cũng là quân cờ cửa hàng ở Giai đoạn 1 nên chỉ tra cứu charId đã giữ lại cậu; DESIGN §35.22.3).
- `TRIGGER_DEVIATIONS` (`server/plugins/officialUnitBuilder.js`) theo `charId` và skill id của cán viên, và giống `STANDIN_TRIGGER_DEVIATIONS`, chỉ áp dụng đè lên một dòng `TAKE_DAMAGE` chính thức — dòng mà chúng ghi đè (DESIGN §21.29, §22.10). Mọi mục Nửa sau đều gặp một dòng như vậy (V2_1: tất cả trừ Liskarm, người gia nhập từ V2_2); ở Nửa đầu không mục nào áp dụng.
- `TOKEN_ABNORMAL` / `TOKEN_POSITION_CORRECTIONS` vẫn đánh khóa theo token id: một token được liệt kê mà phiên bản không dựng chỉ là lỗi ở bản mặc định. Các bảng địch, prefab và DIY giữ nguyên khóa (ổn định) của chúng.

**Số lượng** (bản dựng này; cảnh báo trong `.cache/build-data-report.<slug>.json`):

| | chess (visible phi-DIY, ẩn, DIY) | bonds | bands | items | effects | garrisons | enemies | waves | stages | bosses | tokens | bytes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `act2autochess` | 266 (112, 17, 4) | 23 | 40 | 115 | 361 | 249 | 249 | 38 | 13 | 10 | 22 | 5.81 MB |
| `act2autochess@V2_1` | 240 (115, 1, 4) | 23 | 36 | 115 | 361 | 229 | 249 | 38 | 13 | 10 | 21 | 5.40 MB |
| `act1autochess` | 200 (95, 1, 4) | 18 | 30 | 89 | 281 | 174 | 197 | 36 | 9 | 9 | 12 | 4.85 MB |
| `act1autochess@V1_1` | 200 (95, 1, 4) | 18 | 20 | 89 | 281 | 170 | 197 | 36 | 9 | 9 | 12 | 4.76 MB |

`stages` đếm các chiến trường cộng thêm 2 bản đồ của màn escaped (mặc định: 11 + 2, §16; Nửa đầu: 7 + 2). Giới hạn 6 MB áp dụng theo từng phiên bản (15 tệp được dựng). V2_1 cũng khác với dữ liệu ngày nay dưới cùng các id, và dữ liệu mang theo từng khác biệt đó (không sửa code; DESIGN §35.22.5, ghim bởi `test/data-versions.test.js`): Khí Cầu Lễ Hội `enemy_10040_cnvbln` không tính vào tổng số (không mất LP khi lọt) và Viên Tử `enemy_2085_skzjxd` / `_2` là NORMAL (hiện nay là ELITE; `level_autochess_enemy_data` đổi ngày 04-14, `86da4cfa`); các tuyến tuần tra `act2autochess_h07_05` / `_s` của Lucien có 3 điểm kiểm tra, không phải vòng lặp 19 điểm kiểm tra hiện nay (04-14); 13 bản ghi tinh anh thiếu một module được thêm sau ngày 03-14 (`uniequip_003` / `004`), cũng như hai mục `byModule` của vật triệu hồi và bốn dạng Tự chọn (Fiammetta, Typhon, Shu, Narantuya); module RA-A `uniequip_004_pasngr` của Passenger `chess_char_6_05_b` đổi 机理分析 thành ×1.2 ở mọi tiềm năng (`battle_equip` tại `1457587e` chỉ có ứng viên hạng 0; hiện nay ×1.25 từ Tiềm năng 5, giá trị của thiên phú nền); thế lực và minh ước của các cán viên Tự chọn là của `character_table` ngày 03-14, nên Pozyomka và Mantra là 盟约·辅助干员 (`emptyShip`), không phải Sargon (`sargonShip`), và bảy cán viên Tự chọn khác thiếu một thế lực; 9 cán viên Tự chọn ra mắt sau ngày 03-14 (Angelina Nguyện Ước, Zima Nộ Triều, Kal'tsit Tư Hành Thác, Vex/Wey/维伊, Closure, Muin/谬因, Mechanist, Clemensa/克莱门莎, Sambi/珊比) vắng mặt, nên `diy.ownedPool` giữ 67 so với 72 (4 lựa chọn chỉ có ở V2_1 là SilverAsh, Archetto, Carnelian và Vigil đang chờ, và cổng `kitted` loại chúng) và `diy.excluded` là 5 so với 7 (Rathalos S Noir Corne và Makoto Yuki đến sau); và một vài câu chữ khác biệt (kỹ năng, thiên phú, năng lực địch, một thẻ treo thưởng).

Các cảnh báo của V2_1: chú thích tên nghiên cứu bị loại khỏi Chiến trường#01 (như bản mặc định) và đội `sees` trong `DIY_EXCLUDED_TEAMS` không có lựa chọn 6★ sở hữu nào (như ở Nửa đầu). Các cảnh báo còn lại của các bản dựng Nửa đầu: research lùi về Nửa sau (6 tệp, [ASSUMED]); đội `sees` trong `DIY_EXCLUDED_TEAMS` không có lựa chọn 6★ sở hữu nào; hai địch `STATIC_BODIES` (`hummbd`, `cnvbln`) vắng mặt khỏi các chế độ Nửa đầu; 6 địch chỉ có ở Nửa đầu mà mô hình của chúng bị thiếu trong `data/assets.json` (Mặc Lãng `enemy_1201_sfzhi`, `enemy_1249_lysdb`, `enemy_1254_lypa`, `enemy_1275_dwlock`, `enemy_1373_ltnhor_2`, `enemy_1376_ltndru`: không có `attackAnim`, mỗi tên một cảnh báo, DESIGN §35.22.5); chú thích tên nghiên cứu bị loại khỏi Chiến trường#01; các mục bể của Wild Mane / Ashlock / Fartooth.

**Dựng và xác minh**:

```
node tools/build-data.mjs --version act1autochess            # Nửa đầu V1_2 → data/versions/act1autochess/
node tools/build-data.mjs --version act1autochess@V1_1       # Nửa đầu V1_1 → data/versions/act1autochess-v1_1/
node tools/build-data.mjs --version act2autochess@V2_1       # Nửa sau V2_1 → data/versions/act2autochess-v2_1/
node tools/build-data.mjs --version act1autochess --offline  # chỉ từ .cache/gamedata@<sha>/
node --test test/data-versions.test.js test/versions-default-guard.test.js
```

`test/data-versions.test.js` dựng lại từng phiên bản ngoại tuyến và đối chiếu cả 16 tệp; nếu thiếu cache đã ghim sẽ bỏ qua và nêu tên thư mục `.cache/gamedata@<sha>/` bị thiếu. **Đầu vào ẩn**: một bản dựng phiên bản cũng đọc tệp `data/assets.json` đã commit (clip đánh của địch: một manifest thuộc các mô hình của Nửa sau, nên 6 địch chỉ có ở Nửa đầu nói trên không có `attackAnim` và sim giữ `ATTACK_PAUSE` cho chúng — Mặc Lãng, Thuật Sư Vương Đình Sarkaz và Nhạc Công Kèn Đồng Vu Vương đều đánh tầm xa, nên nhịp đánh của chúng bị lệch — cho tới khi M2 bổ sung mô hình của chúng; `data/assets.json` là tệp dữ liệu mặc định, nên thay đổi đó buộc dựng lại mọi thư mục phiên bản; G1 vốn cũng ghim nó đã bị xóa khi M1 bắt đầu, DESIGN §35.22.2), `data/tuning.json` (bản sao từng byte của nó; `test/data-versions.test.js` thất bại khi một bản sao khác biệt) và `docs/research/*.json` (nghiên cứu của bản mặc định, thứ V2_1 đọc theo id và Nửa đầu dùng làm dự phòng) — một thay đổi phía mặc định ở các tệp đó làm các thư mục phiên bản bị cũ dù không có nguyên nhân liên quan đến phiên bản. Hãy dựng lại mọi phiên bản khi đó (`--version` cho từng id). `server/data.js`: `versionDataDir(id)`, `getVersionData(id)` (mặc định trả về `getData()`; phiên bản khác nạp thư mục của nó một lần, đóng băng sâu, với `VERSION_DATA_FILES`, không bao giờ điền vào cache official-bounds), `resetVersionData()`; `loadData(DATA_DIR)` chỉ đọc cấp trên cùng.

### Phục vụ các phiên bản (M1)

DESIGN §35.23. Một máy chủ cung cấp các phiên bản mà chủ sở hữu của nó bật; phòng chơi một trong số đó (`server/lobby.js` phần đầu "Official versions"), và trận đấu của chúng chạy trong một match host có singleton dữ liệu là của phiên bản đó.

**Cấu hình** (`server/http/config.js` versionsFrom): tùy chọn `versions: { enabled, default, maxHosts }` của `startServer` thắng biến môi trường — `SP_VERSIONS` (`all` hoặc danh sách id bảng đăng ký cách nhau bởi dấu phẩy), `SP_VERSION_DEFAULT`, `SP_MAX_VERSION_HOSTS`. Không đặt gì sẽ bật mọi id trong bảng đăng ký (công tắc sảnh bật; phiên bản mặc định vẫn là `act2autochess`, §35.23.11). `SP_VERSIONS=act2autochess`, hoặc `versions.enabled` chỉ có một id đó, là chỉ riêng Giai đoạn 2 - Nửa sau (công tắc tắt). Id không xác định bị cảnh báo và loại bỏ (không còn id nào: `act2autochess`); mặc định không nằm trong danh sách bật bị cảnh báo và thay bằng id đầu tiên được bật theo thứ tự bảng đăng ký; `maxHosts` mặc định bằng số phiên bản không mặc định đã bật (tối thiểu 1 khi có một phiên bản như vậy). Match host theo phiên bản được fork ở trận đấu đầu tiên của một phiên bản, không bao giờ lúc khởi động. Log khởi động in một dòng, ví dụ:
`[versions] enabled: act2autochess (第二期下半, default), act1autochess (第一期下半)`.

**Dịch vụ** (`server/versions.js` createVersionSets): lúc khởi động, mỗi phiên bản không mặc định được bật đều tính `cs` — `contentHashOf({ app, sim, data })` trên mã bản gốc (`app`, `sim`, cùng các tệp `/sim/` và `/shared/` được phục vụ) và sha256 của các tệp gameplay trong thư mục của nó (`server/plugins/identity.js versionContentOf`; 16 bảng, không có manifest mỹ thuật; chỉ tính byte, không phân tích JSON) — cùng các chế độ trong `config.json` của nó (các độ khó nó cung cấp: Giai đoạn 1 và Giai đoạn 2 - Nửa đầu không có Tối thượng). Phiên bản nào thiếu tệp hoặc không đọc được trong thư mục sẽ bị cảnh báo và giữ trạng thái vô hiệu. Dữ liệu của nó (`loadData` của thư mục đó, đóng băng sâu), snapshot official-bounds của nó (`shared/plugins/officialBounds.js officialBoundsOf`: các cực đại riêng của nó — cache của tiến trình chính vẫn giữ của Giai đoạn 2 - Nửa sau) và manifest của nó được nạp ở lần sử dụng đầu tiên. Lần nạp thất bại lúc chạy được ghi log một lần và ghi nhớ cho đến khi khởi động lại máy chủ: phiên bản đó trở thành không khả dụng (`available(id)` false — `room.create` / `room.proposeVersion` trả về `VERSION_UNSUPPORTED`, các thông điệp chào mừng sau lược bỏ nó, và khi nó là mặc định đã cấu hình, các phòng tạo không chỉ định phiên bản và cài đặt ngoài phòng dùng Giai đoạn 2 - Nửa sau, ngược lại dùng phiên bản đã bật đầu tiên nạp được mà thông điệp chào mừng đánh dấu là mặc định), trong khi `/healthz` `versions` vẫn liệt kê nó dưới `enabled` và giữ nguyên `default` đã cấu hình. Phiên bản mặc định là nội dung bản gốc và dữ liệu của máy chủ.

**HTTP** (`server/http/static.js`):

| đường dẫn | phản hồi |
|---|---|
| `/data/versions/<slug>/<file>.json` | tệp của một phiên bản đã bật; `?v=<sha8>` immutable giống `/data/`. Mọi đường dẫn khác dưới `data/versions/` (phiên bản bị tắt, chính thư mục đó, cách viết khác của một đường dẫn) đều là 404: đường dẫn thật phải nằm trong thư mục thật của một phiên bản đã bật |
| `/cs/<cs16>/index.json` | manifest của một phiên bản đã bật: `{ v: 1, cs, app, vanilla: true, version, sim, simFiles, data: { <name>: { url: '/data/versions/<slug>/<name>.json?v=<sha8>', sha256, bytes } }, plugins: [], settings: {}, bounds: { official: { url, sha256, bytes } } }`, immutable |
| `/cs/<cs16>/bounds/official.json` | snapshot official-bounds của nó, JSON chuẩn `{ v: 1, bb, fields, bbMin, fieldMin, text }` |

`/cs/<cs16>/index.json` bản gốc giống hệt từng byte (không `version`, không `bounds`, các URL dưới `/data/`). Tag bản dựng (`server/http/buildTag.js`) chỉ đếm các thư mục phiên bản được phục vụ, nên dựng lại một phiên bản mà máy chủ không cung cấp sẽ không tạo bản dựng mới. `/healthz` chỉ thêm `versions: { enabled, default, hosts: { workers, matches, transport } }` khi có một phiên bản không mặc định được bật.

**Match host**: các phòng của một phiên bản không mặc định bắt đầu trận đấu trong `server/match/host/` với `kind: 'version'` — một tiến trình con cho mỗi `cs` phiên bản, tối đa `maxHosts`, đếm tách biệt với các plugin host (`docs/design/match.md`). Host kiểm tra sha256 của từng tệp dữ liệu đối chiếu với đầu vào mã băm của phiên bản, cài đặt dữ liệu bằng `setData` và snapshot bounds của phiên bản, và từ chối trận đấu có `opts.version` không khớp với phiên bản dữ liệu của nó. Nhật ký kiểm thử của một trận như vậy mang `init.options.version` và phát lại trong một tiến trình có singleton dữ liệu là của phiên bản đó (`server/match/testReplay.js`).
