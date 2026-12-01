# Hướng dẫn viết `Thuộc tính` / `Hiệu ứng đồn trú` trong Operator Forge

Trong Forge, **`Thuộc tính` là một field duy nhất**. Trong phần đó, ô dịch tiếng Việt nằm **trước**
danh sách bản ghi có sẵn. Bạn có thể (1) viết câu hiệu ứng tiếng Việt trong ô đó và/hoặc (2) tick
các bản ghi có sẵn trong `data/garrisons.json`. Cả hai đi chung một object `garrisonSpec`, được biên
dịch và ghi vào cùng một mảng `garrisonIds` của cả hai dạng thẻ (普通 `_a` / 精英 `_b`). Ô nhập
`"效果文本（每行一句）"` cũ và ô `"句中盟约名称（可选）"` đã bị bỏ; không có chỗ để gõ tên liên minh
hay ID do bạn tự đặt.

```json
{
  "garrisonSpec": {
    "picked": ["garrison_05_a"],
    "text": "Khi vào trận, mỗi 3 tầng Yan, ATK +1%",
    "alliance": "yanShip",
    "allianceLines": [["yanShip"]],
    "label": "Yan"
  }
}
```

Các khoá cũ `garrisons`, `garrisonText`, `garrisonAlliance`, `garrisonLabel` vẫn được chấp nhận
để các token preview cũ và CLI không hỏng, nhưng server chuẩn hoá tất cả về `garrisonSpec` trước
khi build. `allianceLines` có một mảng ID cho **mỗi dòng** của `text`, kể cả dòng trống; server dùng
lại từng dòng nên các câu thuộc nhiều liên minh không bị gộp nhầm. `t('驻守')` trên UI là nhãn của
field này.

## 1. Chọn bản ghi có sẵn

`#garrisons` liệt kê mọi record từ `/api/operator-forge/meta` (`data/garrisons.json` cộng overlay
Bond/Operator Forge). Tick vào đó là đủ: Forge chỉ copy ID vào `garrisonIds` và cập nhật `owners`.
Một ID không tồn tại trong `/meta` bị từ chối, không được tự tạo.

Khi sửa một operator **có sẵn trong `data/chess.json`**, bản ghi thường và bản ghi tinh anh dùng
hai ID song song (`garrison_16_a` / `garrison_16_b`). Forge tự map `_a` → `_b` cho thẻ精英 nếu
`_b` tồn tại; các record do Forge viết (`garrison_x_bf_<charId>_NN`) thì dùng chung cho cả hai.

**Mọi hiệu ứng không nằm trong các mẫu ở mục 3 đều dùng cách này.** Các chỉ số đã tiêu hao / tích
luỹ có handler (xem mục 3, dòng 9–20): tiền đã tiêu trong vòng, số lần làm mới trong vòng, kẻ địch
bị đánh bại, số tầng liên minh đã cộng, HP đã mất và bộ đếm tiêu diệt kẻ địch tăng stat/tầng, hoặc
stat tăng theo số tầng Liên minh hiện tại / số tầng được cộng thêm. Nhóm cuối là
**[ASSUMED] user OK 2026-11-28**：không có bản ghi Forge chính thức, nên đây là quy ước riêng
của công cụ, không phải luật game gốc. Hai dạng bán quân có record shipped (dòng 25) được hỗ trợ;
các hiệu ứng bán quân khác, dùng vật phẩm, hồi máu trực tiếp từ bộ đếm, chí mạng, trigger
`SERVER_PREP_START` hay `conditionkey` tự viết, chỉ số ngoài `ATK` / `HP` / `DEF` / `ASPD` và mọi tỉ lệ
không có trong câu **không được dịch sang handler mới**. Hãy tick record có sẵn.

## 2. Bảng dịch tiếng Việt (chỉ cần nhập tiếng Việt)

Trong phần mở rộng **Thuộc tính / 驻守** của Add Operator, ô **属性翻译（只需越南语输入）** nằm
**trước** danh sách chip驻守 đã tick. Đây là ô duy nhất để viết hiệu ứng tự tạo:

1. Gõ hoặc dán câu tiếng Việt vào **越南语属性文本（每行一句）**, viết theo cách các bản dịch
   Thuộc tính có sẵn. Mỗi dòng là một hiệu ứng; dấu `.` cũng được coi như ranh giới câu.
2. Bấm **翻译**. Bảng hiện từng record sẽ được tạo: `effectKey`, `eventType`, `bb`, `bbStr` và
   mô tả chuẩn. Tên盟约 được nhận diện từ **danh sách `/api/operator-forge/meta.bonds` đã tải**,
   không phải từ ID bạn gõ. Nếu hai盟约 cùng tên, bảng báo cả hai; hãy chọn đúng một trong dropdown
   **关联盟约** ngay dưới ô text rồi bấm **翻译** lại. Mỗi dòng giữ một tập ID riêng, nên có thể dán
   các câu cho nhiều盟约 khác nhau.
3. Bấm **填入驻守** để xác nhận lựa chọn盟约 (khi có tên trùng) và ghi nhận kết quả. Câu gốc đã nằm
   ở ô dịch, nên **không còn bước chép sang ô cũ nào**. Sau đó bấm **预览 / Preview** rồi
   Apply/Update như cũ. Nút *填入驻守* bị vô hiệu hoá khi còn dòng không hợp lệ, nên không thể ghi
   một record "tạm" vào data.

Bảng dịch **không cần ô nhập ID, handler, tỉ lệ hay số tầng**: mọi con số được chép nguyên từ câu
bạn gõ; mọi id盟约 lấy từ `/meta`. Chữ cái hoa/thường và dấu tiếng Việt không làm sai khác kết quả.
Giao diện của bảng (tiêu đề, nút, thông báo lỗi) đi qua `t()` và có trong cả năm pack
`en`, `vi`, `ja`, `ko`, `zh-TW`. Ở chế độ tiếng Việt, bảng hiện lại đúng câu bạn gõ; vì đây là câu
nguồn do người chơi viết nên không bao giờ bị máy dịch thay. Với bốn ngôn ngữ còn lại, nhãn bản
ghi chuẩn được tra trong dictionary của ngôn ngữ đang chọn, nên khi đổi ngôn ngữ (kể cả sau khi
vào sửa) bảng, preview và panel chi tiết cùng đổi theo — không rơi về tiếng Anh hay tiếng Trung.

Hướng dẫn ghi hiệu ứng nằm ngay trong cả hai công cụ: ô **属性翻译** của Add Operator có một
mục `<details>` **属性写法索引**, còn Effect syntax index của Add Bond có mục **12 · 属性 / 驻守效果**
và liên kết quay lại Add Operator. Phần giải thích đi qua `t()` và đổi theo ngôn ngữ đang chọn;
liên kết từ Bond Forge mang theo `?lang=…`. Các câu ví dụ vẫn giữ nguyên tiếng Việt vì compiler
chỉ đọc tiếng Việt — chỉ lời giải thích được bản địa hoá, không phải câu nguồn bạn gõ.

## 3. Các mẫu câu được hỗ trợ

Đây là toàn bộ grammar mà `shared/garrison-effect-compiler.js` hiểu. Mọi dòng khác bị liệt kê là
`unrecognized effect line` và **không** tạo record.

| # | Mẫu tiếng Việt | Record tạo ra | `bb` / `bbStr` |
|---|---|---|---|
| 1 | `<When obtained> +N Tầng cho Liên minh [X] (không cần các Liên minh đang hoạt động)` | `SERVER_ADD_BOND`, `SERVER_GAIN`, mô tả chuẩn chứa `无需激活盟约` | `bb.count = N`; `bbStr.bond` = các id từ `/meta`, nối bằng `,` |
| 2 | `<When obtained> +N Tầng cho Liên minh [X] đang hoạt động` | `SERVER_ADD_BOND`, `SERVER_GAIN`, mô tả chuẩn chứa `已激活盟约` | như trên |
| 3 | `+N% ATK và HP` / `<In battle> ATK và HP +N%` | `GAIN_BUFF`, `IN_BATTLE` | `bb.atk = bb.max_hp = 1 + N/100`; không cần盟约 |
| 4 | `Cứ mỗi M Tầng ... Liên minh [X], Đặc vụ này nhận +N% ATK` (hoặc `HP` / `DEF`) | `act1autochess_gar_eff_attrByBond`, `IN_BATTLE` | `bb.divide_num = M`, `bb.atk|max_hp|def = N/100`, `bbStr.bond_id` = các id từ `/meta` |
| 5 | `... Đặc vụ này nhận +N ASPD` (không có `%`) | handler như dòng 4 | `bb.attack_speed = N` như `garrison_159_a` |
| 6 | `Khi đạt được, <name>层数 +N, không cần kích hoạt` / `..., đã kích hoạt` | `SERVER_ADD_BOND`, `SERVER_GAIN`, `无需激活` / `已激活` | `bb.count = N`, `bbStr.bond = <id từ /meta>` |
| 7 | `Khi vào trận, ATK +N%` / `HP +N%` / `DEF +N%` | `GAIN_BUFF`, `IN_BATTLE` | `bb = {atk|max_hp|def: 1 + N/100}`; không cần盟约 |
| 8 | `Khi vào trận, mỗi M tầng <name>, ATK +N%` (hoặc `HP` / `DEF`) | `act1autochess_gar_eff_attrByBond`, `IN_BATTLE` | `bb.divide_num = M`, `bb = {atk|max_hp|def: N/100}`, `bbStr = {key, bond_id: <id từ /meta>}` |
| 9 | `<When Rest Phase ends> +L Tầng cho Liên minh [X] đang hoạt động với mỗi C Tiền đã tiêu trong vòng này` | `SERVER_ADD_BOND_ROUND_COIN_COST`, `SERVER_PREP_FIN` ([src: `data/garrisons.json` `garrison_121_a`]) | `bb = {layer: L, count: C}`, `bbStr.bond` = id từ `/meta`, `bbStr.conditionkey = character_target_inboard` |
| 10 | `<When Rest Phase ends> +L Tầng cho Liên minh [X] đang hoạt động với mỗi lần làm mới đã thực hiện trong vòng này (tối đa T Tầng)` | `SERVER_ADD_REFRESH_CNT_MULTIPLIER_BOND_LAYER`, `SERVER_PREP_FIN` ([src: `data/garrisons.json` `garrison_122_a`]) | `bb = {multiplier: L, max_layer: T}`, `bbStr.bond` = id từ `/meta`, `bbStr.conditionkey = character_target_inboard` |
| 11 | `Cứ mỗi E đơn vị/kẻ địch bị đánh bại, bị tiêu diệt hoặc đã tiêu diệt, +L Tầng cho mỗi Liên minh [X] đang hoạt động` (có hoặc không `<In battle>` / `Khi vào trận`) | `act1autochess_gar_event_selfkillenemy`, `IN_BATTLE` ([src: `data/garrisons.json` `garrison_38_a`]) | `bb = {check_cnt: E, bond_add_count: L}`, `bbStr.key/bond_id/bond_add_type` theo record shipped; không tự suy giới hạn trận |
| 12 | `Cứ mỗi M Tầng được cộng vào Liên minh [X], Đặc vụ này hồi H HP/giây và nhận +R/giây tốc độ hồi SP tự nhiên` | `act1autochess_gar_eff_attrByBond`, `IN_BATTLE` ([src: `data/garrisons.json` `garrison_84_a`]) | `bb = {divide_num: M, hp_recovery_per_sec: H, sp_recovery_per_sec: R}`, `bbStr.bond_id` = id từ `/meta` |
| 13 | `Khi vào trận, mỗi N HP đã mất, Đặc vụ này nhận +P% ATK` (hoặc `HP` / `DEF`) | `forge_gar_event_counter_gain`, `IN_BATTLE` ([ASSUMED] user OK 2026-11-28) | `bb = {metric_count: N, atk\|max_hp\|def: P/100}`, `bbStr = {key, metric: 'hp_lost', target: 'stat'}` |
| 14 | `Khi vào trận, cứ mỗi N kẻ địch bị tiêu diệt, Đặc vụ này nhận +A ASPD` | handler như dòng 13 ([ASSUMED] user OK 2026-11-28) | `bb = {metric_count: N, attack_speed: A}`, `bbStr.metric = 'kill'`, `bbStr.target = 'stat'` |
| 15 | Thêm `, tạm thời, huỷ bỏ sau khi không ở trạng thái giao tranh trong S giây` (hoặc `huỷ bỏ sau S giây không giao tranh`) vào dòng 13/14 | handler như dòng 13; buff bị huỷ sau `S` giây không gây/chịu sát thương ([ASSUMED] user OK 2026-11-28) | thêm `bb.idle_expire = S` |
| 16 | `Khi vào trận, mỗi N HP đã mất, +L Tầng cho Liên minh [X] đang hoạt động` | `forge_gar_event_counter_gain`, `IN_BATTLE` ([ASSUMED] user OK 2026-11-28) | `bb = {metric_count: N, bond_add_count: L}`, `bbStr.target = 'layer'`, `bbStr.bond_id` = id từ `/meta` |
| 17 | `Sau mỗi vòng, mỗi M tầng Liên minh [X] được cộng thêm trong vòng này, ATK +P%` | `forge_gar_event_round_layer_stat`, `IN_BATTLE`, `bbStr.mode = 'round'` ([ASSUMED] user OK 2026-11-28) | `bb = {divide_num: M, atk: P/100}`, `bbStr = {key, mode: 'round', bond_id: id từ /meta}` |
| 18 | `Sau mỗi vòng, mỗi M tầng Liên minh [X] được cộng thêm vĩnh viễn, ATK +P%` | handler như dòng 17, `bbStr.mode = 'permanent'` | như dòng 17, `mode: 'permanent'` |
| 19 | `Khi vào trận, mỗi M tầng Liên minh [X] được cộng thêm trong trận, ATK +P%` | `forge_gar_event_battle_layer_stat`, `IN_BATTLE`, `bbStr.mode = 'battle'` ([ASSUMED] user OK 2026-11-28) | `bb = {divide_num: M, atk: P/100}`, `bbStr = {key, mode: 'battle', bond_id: id từ /meta}` |
| 20 | Thay `ATK +P%` bằng `A ASPD` ở dòng 17–19 (không viết `%`) | handler tương ứng với dòng đã dùng | `bb.attack_speed = A`; Bond Forge lưu `stats: ['aspd']`, `percent: false` |
| 21 | `<When Rest Phase ends> +L Tầng cho Liên minh [X] đang hoạt động` | `SERVER_ADD_BOND`, `SERVER_PREP_FIN` ([src: `data/garrisons.json` `garrison_69_a`]) | `bb = {count: L}`, `bbStr.bond` = id từ `/meta`, `bbStr.conditionkey = character_target_inboard` |
| 22 | `<In battle> Khi kích hoạt kỹ năng, +L Tầng cho Liên minh [X] đang hoạt động` | `act1autochess_gar_event_useskill`, `IN_BATTLE` ([src: `data/garrisons.json` `garrison_43_a`]) | `bb = {bond_add_count: L}`, `bbStr.key/bond_type/bond_id/bond_add_type` theo record shipped; không tự giới hạn số lần |
| 23 | `<In battle> Khi kích hoạt kỹ năng lần đầu, +L Tầng cho Liên minh [X] đang hoạt động` | handler như dòng 22 ([src: `data/garrisons.json` `garrison_42_a`]) | thêm `bb.max_add_count_per_battle = L`; chỉ cụm `lần đầu` mới ghi giới hạn này |
| 24 | `Tốc độ hồi SP +R/giây` | `attr_common_global_buff`, `IN_BATTLE` ([src: `data/garrisons.json` `garrison_08_a`]) | `bb = {sp_recovery_per_sec: R}`, `bbStr = {key: 'attr_common_global_buff'}`; `R` là số thập phân do người dùng gõ |
| 25 | `<When sold> Nhận C lần Làm mới miễn phí` / `<When sold> Nhận thêm C Tiền vào Giai đoạn nghỉ ngơi tiếp theo` | `SERVER_GAIN_FREE_REFRESH_COUNT` / `SERVER_ONCE_GOLD`, `SERVER_CHESS_SOLD` ([src: `data/garrisons.json` `garrison_120_a` / `garrison_21_a`]) | `bb = {count: C}`, `bbStr = {}`; không suy xác suất hay phần thưởng khác |

Dòng 1–5 là cách viết của bản dịch Thuộc tính đã có; dòng 6–8 là grammar Forge cũ vẫn đọc được
để các operator đã lưu không hỏng. Dòng 9–12 và 21–25 là các **biến chỉ số đã tiêu hao / đã tích luỹ
và trigger có record shipped làm nguồn**; dòng 13–20 là phần mở rộng Forge **[ASSUMED] user OK 2026-11-28**
(không có record chính thức). Dòng 4/8 đã đọc **tổng tầng đang hoạt động** bằng handler shipped `attrByBond`; dòng 17–20
đọc số tầng **được cộng thêm**: `trong vòng này` là tầng mới của vòng hiện tại, `vĩnh viễn` là tổng
tầng đã cộng trong cả trận, còn `trong trận` là tầng cộng sau khi trận bắt đầu. Tên handler và field
của dòng 9–12 và 21–25 được copy từ record shipped được trích dẫn; ở dòng 13–20 tên handler/field là
quy ước của công cụ. Mọi con số vẫn lấy nguyên từ câu bạn gõ. Dòng có
`conditionkey`, nhiều mệnh đề hoặc giới hạn không ghi trong câu bị từ chối thay vì được suy ra. Tên trong `[...]` được đối chiếu chính xác với `name`, `label`
hoặc `desc` của `/meta.bonds` (không phân biệt hoa/thường hay dấu); cụm `Liên minh cốt lõi` dùng
các盟约 `core: true`. `<id từ /meta>` luôn là ID có thật trong danh sách authoritative, kể cả盟约
do Bond Forge tạo. Gõ `yanShip` vào câu không được coi là tên盟约.

Ví dụ điền đầy đủ (các con số và tên ở đây lấy từ câu bạn gõ, không suy ra từ record shipped):

```text
+20% ATK và HP
Cứ mỗi 3 Tầng được cộng vào Liên minh [Kjerag] hoặc [Arcane], Đặc vụ này nhận +1% ATK
<When obtained> +5 Tầng cho Liên minh [Yan] và [Victoria] (không cần các Liên minh đang hoạt động)
Cứ mỗi 3 Tầng được cộng vào Liên minh [Laterano], Đặc vụ này nhận +1 ASPD
Khi vào trận, mỗi 4 HP đã mất, Đặc vụ này nhận +1% ATK
Khi vào trận, cứ mỗi 2 kẻ địch bị tiêu diệt, Đặc vụ này nhận +1 ASPD, tạm thời, huỷ bỏ sau khi không ở trạng thái giao tranh trong 5 giây
Cứ mỗi 3 tầng Liên minh [Yan], Đặc vụ này nhận +2% ATK
Sau mỗi vòng, mỗi 3 tầng Liên minh [Yan] được cộng thêm trong vòng này, ATK +2%
Sau mỗi vòng, mỗi 3 tầng Liên minh [Yan] được cộng thêm vĩnh viễn, ATK +2%
Khi vào trận, mỗi 3 tầng Liên minh [Yan] được cộng thêm trong trận, +2 ASPD
<When Rest Phase ends> +4 Tầng cho Liên minh [Yan] đang hoạt động
<In battle> Khi kích hoạt kỹ năng lần đầu, +5 Tầng cho Liên minh [Yan] đang hoạt động
Tốc độ hồi SP +0.15/giây
<When sold> Nhận 1 lần Làm mới miễn phí
<When sold> Nhận thêm 2 Tiền vào Giai đoạn nghỉ ngơi tiếp theo
```

Preview hiện từng dòng `编译结果` trước khi Apply/Update. Mỗi dòng hợp lệ tạo **đúng một** record,
ID là `garrison_x_bf_<charId>_01`, `_02`, … theo thứ tự dòng. Dòng đầu không cần盟约 nên tập ID của
nó rỗng; các dòng có盟约 giữ riêng tập ID đã nhận diện.

### Validation (chặt)

- Mọi số (số tầng `N`, `M`, phần trăm, giá trị ASPD, số tiền/đơn vị đã tiêu, tốc độ hồi SP) phải
  được gõ trong câu; Forge không suy ra từ bảng装备, wiki hay record shipped nào khác. Số tầng và
  phần trăm nhận **số nguyên dương**; ASPD và tốc độ hồi SP nhận số thập phân dương vì record shipped
  lưu `attack_speed` / `sp_recovery_per_sec` dạng thập phân. Dấu `.` giữa hai chữ số không bị tách
  thành ranh giới câu. `0`, số âm và ký tự lạ bị từ chối.
- Dòng `<When obtained>` cần một số tầng và một cụm `không cần ... hoạt động` hoặc `đang hoạt động`.
  Dòng `Khi đạt được` cần `không cần kích hoạt` hoặc `đã kích hoạt`. Ghi cả hai hoặc không ghi đều
  bị từ chối.
- `ATK` / `HP` / `DEF` chỉ nhận dạng có `%`; `ASPD` (hoặc `tốc độ tấn công`) chỉ nhận dòng theo
  tầng **không có `%`**. Dòng theo tầng cần cả `M`, `N` và tên盟约; nếu dùng bảng dịch, tên được đối
  chiếu với `/meta`. Một dòng có `;` (nhiều hiệu ứng) bị từ chối thay vì tự tách record.
- Các trigger shipped được hỗ trợ ở dòng 21–25 phải viết đúng cụm đã trích dẫn; Forge không đoán handler
  từ câu tương tự nhưng khác cấu trúc. Các trigger shipped khác mang `conditionkey`/`eventType` riêng;
  hãy tick record có sẵn. Ví dụ `<When Rest Phase ends> +4 Tầng cho Liên minh [Yan] đang hoạt động` đã
  được hỗ trợ, nhưng `<When Rest Phase ends>` kèm một biến chưa có record thì vẫn bị từ chối.
- Nhóm "dựa trên HP đã mất / kẻ địch bị tiêu diệt để tăng stat hoặc tầng liên minh" có một tổ hợp
  có nguồn: tiêu diệt kẻ địch → cộng **tầng liên minh** (dòng 11), dùng đúng handler
  `act1autochess_gar_event_selfkillenemy`. Forge chấp nhận cả cách viết `bị đánh bại`, `bị tiêu diệt`
  và `đã tiêu diệt`, có hoặc không có `<In battle>` / `Khi vào trận`, nhưng vẫn chỉ lấy số từ câu và
  ID盟约 từ `/meta`.
- HP đã mất → stat/tầng và tiêu diệt kẻ địch → stat dùng handler Forge riêng `forge_gar_event_counter_gain`
  (dòng 13–16), **[ASSUMED] user OK 2026-11-28**. `HP đã mất` đếm **tổng HP thực mất** của người giữ
  (mỗi `N` HP một lần); kẻ địch bị đánh bại đếm số kill của người giữ. Tăng stat là `+P% ATK/HP/DEF`
  hoặc `+A ASPD` cộng dồn theo từng ngưỡng. Khi có cụm huỷ bỏ, mỗi lần **gây hoặc chịu sát thương**
  (không tính damage đến từ gauge) đặt lại bộ đếm `S` giây; hết `S` giây không có cả hai thì xoá buff
  và đặt lại số tầng stat. Đây không phải fixed-duration của `garrison_115_*`.
- Nhóm "tăng stat theo số tầng Liên minh / số tầng được cộng thêm sau mỗi vòng" (dòng 17–20) là
  **[ASSUMED] user OK 2026-11-28**: `trong vòng này` chỉ đếm tầng cộng trong vòng hiện tại, `vĩnh viễn`
  đếm tổng tầng cộng trong cả trận, `trong trận` đếm tầng cộng sau lúc trận bắt đầu; ba dạng này lấy
  snapshot/bộ đếm riêng, không đọc tổng tầng đang hoạt động như dòng 4/8. Dòng cộng tầng mà không ghi
  `trong vòng này` / `vĩnh viễn` / `trong trận` bị từ chối. `ATK` / `HP` / `DEF` chỉ nhận `%`, ASPD chỉ
  nhận số không có `%`.
- Hồi máu trực tiếp từ bộ đếm, `tạm thời` không kèm số giây, tăng tầng kèm huỷ bỏ, hoặc một dòng vừa
  tăng stat vừa tăng tầng bị từ chối bằng lý do riêng. Không có handler shipped nào cho các tổ hợp đó;
  talent干员 cũng không phải nguồn của Thuộc tính.
- Câu trùng nhau (sau khi chuẩn hoá dấu) bị bỏ qua kèm cảnh báo; dòng không nhận diện được bị đưa
  vào danh sách lỗi, không được chuyển thành hiệu ứng "tạm".
-盟约 chỉ lấy từ option list authoritative; ID tự viết, tên盟约 không có trong câu, `[Tên]` không
  có trong `/meta`, hoặc tên trùng hai盟约 mà chưa chọn trong dropdown đều bị từ chối.
- Với sửa operator shipped, `bonds` phải là danh sách **đầy đủ, tường minh**; gửi `bonds: []` là
  xoá toàn bộ liên minh, không phải "tự suy luận lại từ wiki".

### Dùng chung trong Bond Forge

`shared/forge-counter-grammar.js` là bộ đọc câu duy nhất cho cả hai công cụ, nên các câu ở dòng
13–20 viết được **trực tiếp vào ô hiệu ứng chiến đấu** của Bond Forge; không cần sang Operator Forge
rồi dán link sang. Bond Forge gọi `compileLeveledBond({ allies, selectedAlliances, selfBond })` với
danh sách `/api/bond-forge/meta`, nên mọi id盟约 vẫn lấy từ dữ liệu authoritative.盟约 đang soạn (chưa
apply) cũng được thêm vào option list với id `bond_x_bf_<slug>_one` và tên người dùng vừa gõ. Tên trùng
nhau được giải quyết bằng dropdown `counter-alliance`; gõ id vào câu bị từ chối.

Mỗi câu hợp lệ tạo đúng **một** effect: dòng 13–16 là `{kind: 'counter', metric, count, target, ...}`,
dòng 17–20 là `{kind: 'layerStat', mode, step, stats, amount, percent, bondIds, source}`. Dòng 13–15
thành `{target: 'stat', stats, amount, percent, idleExpire?}`, dòng 16 thành
`{target: 'layer', layerCount, bondIds}` (xem `tools/bond-forge.mjs` để biết validation). Trận đọc
cùng semantics với garrison: `server/sim/content/bonds/custom.js` dùng `hpChanged`/`kill` để đếm theo
từng thành viên, `damaged` để làm mới buff tạm, và `tick` để huỷ buff sau `S` giây không gây/chịu sát
thương; tăng tầng đi qua `S.gainLayers()`. Với layer-stat, `current` cộng tổng tầng đang hoạt động của
các盟约 được chỉ định, `round` / `permanent` đọc `contentInfo.roundLayerGains` /
`contentInfo.totalLayerGains` do `server/sim/content/support/meta.js` ghi từ các lần cộng tầng, còn
`battle` lấy hiệu số tầng từ lúc thiết lập trận và làm mới khi盟约 đó cộng tầng
([ASSUMED] user OK 2026-11-28 cho các tổ hợp Forge-only). Một câu bị từ chối không bao giờ tạo record,
và mọi con số vẫn chỉ đến từ câu người dùng gõ.

## 4. Mapping sang bản ghi `data/garrisons.json`

Bảng dưới lấy từ các record có thật trong shipped data; đây là shape mà compiler/Forge tạo ra.

| Field bản ghi | Ý nghĩa | Ví dụ shipped / authored |
|---|---|---|
| `garrisonId` | ID ổn định. Authored dùng `garrison_x_bf_<charId>_NN` (`01`, `02`, …) | `garrison_16_a`, `garrison_x_bf_char_test_02` |
| `desc` | Nhãn mã hoá chuẩn (tiếng Trung), dùng bởi engine | `<战斗中>攻击力+20%` |
| `descRaw` | `desc` với markup `<@ba.vup>` | `层数<@ba.vup>+5</>` |
| `eventType` | Thời điểm kích hoạt | `IN_BATTLE`, `SERVER_GAIN`, `SERVER_PREP_FIN`, `SERVER_CHESS_SOLD` |
| `eventTypeDesc` / `eventTypeIcon` | Nhãn/icon nhóm hiệu ứng | `作战能力` / `icon_battle`, `单次叠加` / `icon_bond`, `整备能力` / `icon_gold` |
| `effectType` / `effectKey` | Tên handler | `SERVER_ADD_BOND`, `GAIN_BUFF`, `act1autochess_gar_eff_attrByBond` |
| `battleRuneKey` | Rune trong trận (`null` với hiệu ứng ngoài trận) | `env_gbuff_new_with_verify` |
| `bb` | Tham số số | `{"count":5}`, `{"divide_num":5,"attack_speed":1}`, `{"atk":0.01}` |
| `bbStr` | Tham số id/name | `{"bond":"yanShip,victoriaShip"}`, `{"key":"…","bond_id":"lateranoShip"}` |
| `owners` | Các chess được hưởng; phải mirror khi sửa liên minh/đồn trú | `["chess_char_1_01_a"]`, hoặc cả cặp `_a`/`_b` cho authored record |
| `charLevel` | Ngưỡng level, Forge để `0` | `0` |
| `forgeCharId` / `forgeText` | **Chỉ có ở record Forge viết**: charId gốc và câu tiếng Việt người dùng gõ | `char_test` / `Khi vào trận, ATK +20%` |

Ba ví dụ đối chiếu trực tiếp với shipped data:

1. `garrison_35_a` — `eventType: SERVER_GAIN`, `effectType: SERVER_ADD_BOND`, `bb: {"count":5}`,
   `bbStr: {"bond":"yanShip,victoriaShip"}`. Câu Forge tương ứng:
   `<When obtained> +5 Tầng cho Liên minh [Yan] và [Victoria] (không cần các Liên minh đang hoạt động)`
   (hoặc grammar cũ `Khi đạt được, Yan层数 +5, không cần kích hoạt` với `alliance = yanShip`).
2. `garrison_05_a` — `eventType: IN_BATTLE`, `effectKey: act1autochess_gar_eff_attrByBond`,
   `bb: {"divide_num":3,"atk":0.01}`, `bbStr.bond_id: "kjeragShip,arcaneShip"`. Câu Forge tương ứng:
   `Khi vào trận, mỗi 3 tầng Yan, ATK +1%` với `alliance = yanShip`. Tên trong câu là tên hiển thị;
   ID lấy từ dropdown, nên bản Forge sẽ có `bbStr.bond_id: "yanShip"` thay vì hai ID của record shipped này.
3. `garrison_21_a` — `<售出时>进入下个休整期额外获得2资金`, `eventType: SERVER_CHESS_SOLD`,
   `bb: {"count":2}`. Dòng 25 biên dịch đúng dạng này từ
   `<When sold> Nhận thêm 2 Tiền vào Giai đoạn nghỉ ngơi tiếp theo`; Forge vẫn không đoán handler
   từ một câu bán quân khác.

`forgeText` là câu tiếng Việt hiển thị cho người chơi; nó được ghi vào overlay
`data/i18n/forge.vi.json` dưới `files.garrisons.<garrisonId>.desc`. Bốn ngôn ngữ kia (`en`, `ja`,
`ko`, `zh-TW`) có cùng một path-keyed overlay và dictionary riêng trong `data/custom-i18n.json`, nên
chi tiết干员 và bảng dịch hiện đúng ngôn ngữ đang chọn. `desc` tiếng Trung trong data không bị thay
thế, nên engine vẫn chạy y hệt và hash của overlay vẫn khớp. Bảng dịch dùng tên盟约 đã bản địa hoá
chỉ để khớp câu bạn gõ; `descCanonical` trong record vẫn lấy tên gốc từ `/meta`. Khi xoá/sửa, Forge
chỉ dọn record có `forgeCharId` của chính operator đó. Sau khi đổi dictionary bằng tay, chạy
`npm run forge:i18n` để dựng lại năm overlay và pack mà không sửa generated file bằng tay.

## 5. API tương ứng

| Endpoint | Body tối thiểu |
|---|---|
| `POST /api/operator-forge/preview` | `{query, tier, bonds, garrisonSpec}` (thêm `shipped: true, chessId` khi sửa operator shipped) |
| `POST /api/operator-forge/apply` | `{token}` hoặc cùng options ở trên |
| `POST /api/operator-forge/edit` | `{shipped: true, chessId, tier, bonds, garrisonSpec}` cho operator shipped; `{charId, …}` cho operator do Forge tạo |

Preview shipped là plan **chỉ đọc**: nó trả `before`, `after`, `bondDiff`, `garrisonDiff`,
`garrisonEffects.dsl` và token; thêm `withI18n: true` để trả kèm `translations` của riêng câu Attribute
đã viết cho cả năm pack. `/edit` nhận lại dictionary đó qua `garrisonI18n` (hoặc token preview) rồi
tính lại plan từ file hiện tại trước khi ghi, nên token cũ không thể ghi đè thay đổi vừa xảy ra. Mỗi
lần ghi có đúng một backup và không tạo bản chess trùng.
