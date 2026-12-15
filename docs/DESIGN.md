# 卫戍协议：盟约 — Bản dựng lại Web · Kiến trúc & Quy ước (DESIGN.md)

Đây là **nguồn chân lý duy nhất (single source of truth)** cho mọi lập trình viên. Tài liệu nghiên cứu nằm trong `docs/research/` (bắt đầu từ `00-INDEX.md`; khi phần thân của một tệp nghiên cứu và mục "Addendum (critic)" của nó mâu thuẫn, phần addendum sẽ thắng). Khi tài liệu này và phần nghiên cứu mâu thuẫn, **tài liệu này thắng**; khi tài liệu này im lặng, hãy tuân theo tài liệu nghiên cứu; khi cả hai đều im lặng, hãy chọn hành vi trung thực và đơn giản nhất rồi ghi lại vào phần chú thích đầu module.

Ngôn ngữ: văn bản hiển thị cho người chơi mặc định là **Tiếng Trung Giản thể**, có tùy chọn chuyển sang tiếng Anh từ bản 0.2.0 (§25.2, docs/I18N.md: chuỗi giao diện đi qua `t('中文')`, văn bản game lấy từ dữ liệu tiếng Trung chính thức hoặc client EN chính thức). Mã nguồn, chú thích và định danh đều bằng tiếng Anh.

Các phiên bản: bản phát hành công khai đầu tiên là **0.1.0** (2026-10-02, trạng thái của §0–§20.15); các bản sau đó bổ sung phản hồi người chơi và báo cáo trên GitHub — 0.1.1 §21, 0.1.2 §22, 0.1.3 §23, 0.1.4 §24 — và **0.2.0** (2026-10-07; `CHANGELOG.md`) với đợt tái cấu trúc tăng khả năng bảo trì, song ngữ, 补位 (cán viên thay thế), 自选编队 (tự chọn đội hình) và công tác đối chiếu độ trung thực — §25 — **0.2.1** (2026-10-07) khôi phục chiến trường Liên phòng (联防), mở tối đa tiềm năng và các bản sửa lỗi GitHub sau đó — §26 — và **0.2.2** (2026-10-09) bổ sung Tiềm năng / Mức độ bồi dưỡng theo từng cán viên (潜能 / 练度), lồng tiếng Nhật, trang thống kê, trạng thái Mất thăng bằng (失衡), nhịp tấn công tròn khung hình và các bản sửa lỗi GitHub sau 0.2.1 — §27. **0.2.3** (2026-10-10; `package.json`, `shared/constants.js APP_VERSION`) bổ sung 克莱门莎 và các module mới, bản sửa từ cộng đồng, cỡ chữ, giọng lồng tiếng theo từng cán viên, cài đặt PWA, rút lại đầu trận và khôi phục ván đấu cục bộ — §28. **0.2.4** (2026-10-11) bổ sung bể thẻ và kho trang bị dùng chung chính thức, hồi sinh Raid cùng #475, và các bản sửa từ cộng đồng sau 0.2.3 — §29. **0.2.5** (2026-10-12) bổ sung quà tặng cố định và thẻ cán viên đã hiển thị dưới kho dùng chung, ghép cặp thủ lĩnh ngẫu nhiên, khung cảnh chiến trường chính thức trên bàn cờ 3D (hình ảnh cục bộ tùy chọn: gói đầy đủ sẽ bao gồm khi được trích xuất, thiếu cảnh sẽ giữ bàn cờ kim loại; §15, §30.21), tùy chọn hiển thị số sát thương chính thức, phần chuyển ngữ của 驭械术师 / ô trúng đòn / bot và các bản sửa từ cộng đồng sau 0.2.4 — §30; các quy tắc của bản này thay thế các quy tắc tương ứng của 0.2.4. **0.2.6** (2026-10-13) bổ sung các lớp tiết kiệm băng thông máy chủ 0 và 1 (không tải nhạc nền khi tắt nhạc, nén WebSocket, URL tài nguyên gắn mã băm kèm bộ nhớ đệm dài hạn, brotli, trang hướng dẫn WebP), mức tăng ánh sáng khung cảnh chính thức, giới hạn impostor, phát lại hoạt ảnh ra sân, tùy chọn hiển thị số đạn và các bản sửa từ cộng đồng sau 0.2.5 — §31; các quy tắc của bản này thay thế các quy tắc tương ứng của 0.2.5. **0.3.0** (2026-10-14) bổ sung hệ thống plugin (插件) và các bản sửa sau 0.2.6 — §32; **0.3.1** (2026-10-18) bổ sung phần mở rộng gói Forge, mẫu Studio và các bản sửa sau 0.3.0 — §34; **0.3.2** (2026-10-24) là các bản sửa sau 0.3.1 — [§35](history/0.3.2.md); **0.3.3** (2026-10-25) là bản vá nóng gồm ba sửa lỗi — [§36](history/0.3.3.md), chính là trạng thái mà tài liệu này mô tả; nó bao gồm hai cột mốc đầu tiên của tính năng chuyển phiên bản chính thức: M0 (§35.22: registry phiên bản, bản dựng của các phiên bản cũ, hành vi gắn theo charId / effectId, bản mặc định được ghim bằng test), ẩn với người chơi, và M1 (§35.23: nút phiên bản ở sảnh, phiên bản phòng được chuyển bằng bỏ phiếu của chủ phòng, các match host theo phiên bản, cài đặt theo cán viên và thống kê theo phiên bản), bật mặc định cho cả bốn phiên bản chính thức (`SP_VERSIONS` thu hẹp danh sách, §35.23.11). Các nhãn v1 / v2 / v2.1–v2.5.2 trong §0, §14–§20 và trong các bảng so sánh BALANCE / SIM đặt tên cho các thế hệ thiết kế và bản playtest nội bộ trước đó; chúng được giữ lại làm tư liệu lịch sử.

---

Các công việc đang phát triển cho bản 0.3.4 được ghi lại trong [§37](history/0.3.4.md); phiên bản phát hành mới nhất vẫn là 0.3.3.

Phần hoàn thiện tích hợp Forge / trình duyệt của bản 0.3.1 nằm ở [§34.27](history/0.3.1.md#3427-plugin-polish-after-the-end-to-end-checks):
gợi ý ngoại trang đi kèm, báo cáo nhập chính xác, kiểm tra quyền DSL bản ghi và bảng kết quả hữu dụng (§32.8/§32.12).

Phần biên soạn trình diễn của Studio mở rộng §32.9 trong [§34.30](history/0.3.1.md#3430-studio-templates-for-the-031-presentation-features): các biểu mẫu chủ đề, thông báo, hiệu ứng và trang phục tái sử dụng các trình xác thực, slot và route chạy thử hiện có.

Clip tấn công S2 của Blemishine mở rộng §9 trong [§34.31](history/0.3.1.md#3431-official-effects-and-a-skill-clip-the-maintainer-reported-after-030):
ánh xạ chế độ đã xác minh chỉ dành cho 瑕光 S2, dù có hay không có chỉ mục hiệu ứng; vòng lặp kỹ năng giữ trạng thái và mọi kỹ năng khác giữ nguyên vai trò của chúng.

Danh sách đã xác minh được mở rộng trong [§35.20](history/0.3.2.md#3520-verified-skill-attack-clips): 德克萨斯 S1/S2, 伺夜 S1/S2,
归溟幽灵鲨 S1, 焰影苇草 S2 và 耀骑士临光 S2 sử dụng vai trò đòn đánh thường của mô hình trên mọi hướng quay và trang phục.
Ứng viên 郁金香 S2 trước đây vẫn chưa được triển khai do sai lệch danh tính được ghi nhận tại
[§35.21](history/0.3.2.md#3521-tulips-s2-candidate-remains-unimplemented). Quy ước hiện tại: [design/client.md](design/client.md).
(fork) Clip tấn công chế độ S2 của 野鬃 và phần khởi đầu không có clip: [§37.107](history/0.3.4.md#37107-wild-mane-s2-no-lunge-at-the-skills-start-fork).
(fork) Thời điểm đơn vị chuyển sang impostor, ưu tiên kẻ địch trước, và tùy chọn 设置「简化单位动画」: [§37.108](history/0.3.4.md#37108-impostors-later-and-shorter-in-big-fields-设置简化单位动画-fork); quy ước: [design/client.md](design/client.md) §9.
(fork) Khẩu súng thứ hai của cặp 铳 trong Lõi Bí Ẩn khi bắt đầu trận, không chia sát thương xe và hệ số ×0.2 của mỗi khẩu từ các đơn vị nó đánh dấu: [§37.109](history/0.3.4.md#37109-hidden-core-铳-pair-the-cars-chase-both-guns-in-turn-no-damage-split-between-them-fork).
(fork) Thiết lập「单人模式选项」— vô hạn kinh phí chỉ cho chơi đơn, triển khai không giới hạn và bật/tắt Minh Ước + số tầng cố định, lưu khi tạo phòng và (§37.118) đổi được ngay trong Giai đoạn chuẩn bị solo: [§37.110](history/0.3.4.md#37110-settings单人模式选项-solo-only-funds-deployment-and-covenant-aids-fork); quy ước: [design/client.md](design/client.md) §10, [design/network.md](design/network.md) §8, [design/match.md](design/match.md) §6.2.
(fork) Phạm vi chiến đấu theo thành viên / toàn bộ cán viên trên sân cho từng bậc của Bond Forge và mô tả trực tiếp theo giá trị bậc đã giải: [§37.120](history/0.3.4.md#37120-bond-forge-scopes-each-tier-and-supports-live-descriptions-fork); quy ước: [design/engine.md](design/engine.md), [design/client.md](design/client.md), [BOND_FORGE.md](BOND_FORGE.md).
(fork) Giọng chiến đấu tùy chọn từ arknights.wiki.gg của Operator Forge cho cán viên thêm mới: [§37.112](history/0.3.4.md#37112-operator-forge-optional-battle-voices-from-arknightswikigg-fork); tham chiếu: [OPERATOR_FORGE.md](OPERATOR_FORGE.md) "Battle voices".
(fork) Khả năng chi trả cửa hàng khi vô hạn kinh phí chơi đơn, phát giọng nói Forge và sửa bể cửa hàng bậc 1: [§37.113](history/0.3.4.md#37113-solo-infinite-funds-shop-affordability-forge-voice-playback-and-tier-1-shop-pool-fixes-fork); quy ước: [design/client.md](design/client.md) §10, [design/network.md](design/network.md) §8, [design/match.md](design/match.md) §6.2, [OPERATOR_FORGE.md](OPERATOR_FORGE.md).

(fork) Ngôn ngữ tùy chọn Forge, làm mới dữ liệu sau khi áp dụng và báo cáo cửa hàng bậc < 3: [§37.114](history/0.3.4.md#37114-forge-option-language-post-apply-data-refresh-and-tier--3-shop-report-fork); quy ước: [design/client.md](design/client.md) §10, [design/network.md](design/network.md) §8, [design/match.md](design/match.md) §6.2, [I18N.md](I18N.md) §1, [OPERATOR_FORGE.md](OPERATOR_FORGE.md).

(fork) Cán viên thêm qua Forge: tương đồng về cửa hàng và cấm chọn ở bậc đi kèm: [§37.115](history/0.3.4.md#37115-forge-added-operators-shipped-tier-shop-and-ban-parity-fork); quy ước: [design/match.md](design/match.md) §6.2, [OPERATOR_FORGE.md](OPERATOR_FORGE.md).

(fork) Ghi dữ liệu Forge chạm tới bộ lấy dữ liệu trực tiếp của Lobby, để bể cửa hàng ván tiếp theo nhìn thấy cán viên mới: [§37.116](history/0.3.4.md#37116-a-forge-write-reaches-the-lobbys-live-data-getter-fork); quy ước: [design/match.md](design/match.md) §6.2, [OPERATOR_FORGE.md](OPERATOR_FORGE.md).

(fork) Giọng chiến đấu Forge: chọn bản lồng tiếng được cài đặt và tùy chọn tái sử dụng mọi câu thoại trên wiki để sự kiện lặp lại không phát mãi một câu: [§37.117](history/0.3.4.md#37117-forge-battle-voices-chosen-dub-and-wiki-wide-variety-fork); quy ước: [OPERATOR_FORGE.md](OPERATOR_FORGE.md) §Battle voices.

(fork) Tùy chọn chơi đơn có hiệu lực ngay trong Giai đoạn chuẩn bị hiện tại: công tắc kinh phí / triển khai và bật/tắt + ghi đè số tầng theo từng Minh Ước gửi qua `g.soloOptions`, chỉ dành cho chủ phòng / người chơi duy nhất: [§37.118](history/0.3.4.md#37118-solo-options-take-effect-in-the-current-prep-fork); quy ước: [design/client.md](design/client.md) §10, [design/network.md](design/network.md) §8, [design/match.md](design/match.md) §6.2.

Phần điều tra sim và hiệu chỉnh quy tắc của bản 0.3.1 nằm ở [§34.32](history/0.3.1.md#3432-瑕光-attacks-the-enemies-she-put-to-sleep-琳琅诗怀雅s-s3-keeps-its-coins):
瑕光 S2 giữ nguyên việc chọn mục tiêu đang ngủ và sự kiện phát lại đòn đánh; 琳琅诗怀雅 S3 giữ đánh đúp và đồng xu khi đạt trần,
tuân theo quy tắc không tự đóng của chế độ chính thức. Quy ước hiện tại: [design/engine.md](design/engine.md).

Phím Q / X ưu tiên cán viên đang được chọn, nếu không thì dùng cán viên đang di chuột qua (PR #859, quyết định của người bảo trì ngày 2026-10-23) trong
[§35.31](history/0.3.2.md#3531-q--x-prefer-the-selected-operator-otherwise-use-hover-pr-859-felixsion28).
Quy ước tương tác hiện tại: [design/client.md](design/client.md).

Tùy chọn 设置 → 异形屏适配 →「界面大小」 (75–100 %, thủ công, mặc định 100 %, chỉ bật khi 文字大小 là 小) thu phóng gốc bố cục và mọi ngưỡng px trong khi ngưỡng chạm vẫn giữ nguyên: [§35.43](history/0.3.2.md#3543-界面大小-in-异形屏适配-837-pr-838-reworked-zasx77771); quy ước:
[design/client.md](design/client.md).

Quy trình kết toán sát thương tuân theo PRTS 伤判效果 / 伤害分类 từ bản 0.3.2 (chuỗi PR của @Siornya): điểm vào công khai `server/sim/attack.js` và xuyên giáp cố định trước phần trăm trong
[§35.30](history/0.3.2.md#3530-settlement-penetration-order-prs-796-and-798-siornya), đường ống theo thứ tự và các bên tiêu thụ phụ thuộc vào nó trong [§35.32](history/0.3.2.md#3532-ordered-settlement-pipeline-and-dependent-consumers-pr-802-siornya)–§35.34,
quy ước và phần kiểm chứng của chuỗi PR trong [§35.35](history/0.3.2.md#3535-settlement-contract-and-the-series-verification-pr-856-siornya).
Quy ước hiện tại: [design/engine.md](design/engine.md) §5.5 và [SIM.md](SIM.md) §4. Đợt rà soát hợp nhất của loạt PR này
(sát thương bộc phát có thể né, giảm trừ cố định theo tên, manifest của #848, 界面大小 chỉ ở mức 小) nằm tại
[§35.44](history/0.3.2.md#3544-merge-review-of-the-pr-batch-2026-10-23); đợt rà soát thứ hai (các trường thương tổn trong SIM §3, phần đọc 界面大小) là [§35.45](history/0.3.2.md#3545-second-review-of-the-pr-batch-2026-10-23), thứ ba là
[§35.46](history/0.3.2.md#3546-third-review-of-the-pr-batch-2026-10-23), thứ tư (dòng bị vô hiệu hóa của 界面大小 và hộp thoại sảnh chờ ở mức 75 %, ghi công #796, một thông báo né cho mỗi đòn bị che chắn, giới hạn tần suất rút lại khi chỉ có một người chơi) là
[§35.47](history/0.3.2.md#3547-fourth-review-of-the-pr-batch-2026-10-23).

Trang phục chỉ có ảnh (Picture-only outfits) có thể mặc được theo phương án A ngày 2026-10-18 của người bảo trì trong
[§35.4](history/0.3.2.md#354-picture-only-outfits-b6): ảnh riêng theo ghế cùng mô hình chiến đấu mặc định;
quy tắc kết xuất hiện tại nằm trong [design/client.md](design/client.md) và [SKINS.md](SKINS.md).

Việc gỡ bỏ buff đệ quy (Re-entrant buff removal) được đặc tả trong [§35.5](history/0.3.2.md#355-re-entrant-buff-removal): danh sách ứng viên theo thứ tự ngược, tra cứu đối tượng hiện hành và số lượng gỡ thực tế; chính sách extension API là `[ASSUMED]`. Quy ước hiện tại: [design/engine.md](design/engine.md) §5.3 và [SIM.md](SIM.md) §3.

Ngoại lệ đẩy mục tiêu phía sau của Wild Mane S2 được thay thế bởi bản ghi hình chính thức của người bảo trì trong
[§35.10](history/0.3.2.md#3510-wild-mane-s2-rear-push-782): hướng tâm tỏa ra ngoài, cấp lực −2, khoảng 0.09 ô ở trọng lượng 1.
Khoảng cách phía trước giữ nguyên; việc chỉ dùng cột hiệu ứng ở phía sau cô là phạm vi `[ASSUMED]`, không phải phân loại phụ thuộc hướng chính thức. Quy ước hiện tại: [design/engine.md](design/engine.md) §5.4 và [SIM.md](SIM.md) §6.

Các kỹ năng thuộc nhóm đòn đánh 大潮 / 崩坍 của 盐风主教昆图斯 chiếm lượt của đòn đánh thường theo quy tắc kỹ năng PRTS trong
[§35.19](history/0.3.2.md#3519-quintuss-tide-takes-the-attacks-turn-maintainer-recordings-2026-10-22): thời gian hồi tính từ cuối clip, các mức ưu tiên bằng nhau chọn ngẫu nhiên, 断裂生殖 giới hạn theo nhánh màn chơi. Các thủ lĩnh và kẻ địch khác tuân theo cùng lượt đánh trong §35.29 / §35.52; clip dài giữ lại đòn đánh kế tiếp và 破桎而出 của “自在” cần có mục tiêu tấn công trong §35.54. 断裂生殖 / 物种爆发 của 昆图斯 gia nhập hệ thống lượt trong §35.55. Quy ước hiện tại: [SIM.md](SIM.md) §1.2 và
[design/engine.md](design/engine.md) §7. Các lần thi triển theo lượt đánh phát đúng clip chính thức trong §35.57
([design/client.md](design/client.md)); tiêu đề chọn đội, thông tin ván đấu và lớp phủ Ứng biến tự co vừa chữ lớn trong §35.56.

Chức năng chuyển phiên bản chính thức bắt đầu ở bản 0.3.2 với M0, được ghi nhận tại
[§35.22](history/0.3.2.md#3522-official-versions-groundwork-m0): bốn phiên bản đặt tên theo kỳ, như người bảo trì đã đặt ngày 2026-10-22 — 第一期 là sự kiện chính thức `act1autochess` (hoạt động nửa đầu 「卫戍协议：盟约」), 第二期 `act2autochess` (hoạt động nửa sau), và 上半 / 下半 của mỗi kỳ là các tiểu phiên bản V1_1 / V1_2 và V2_1 / V2_2; 第二期下半, tức trò chơi hiện nay, giữ nguyên mặc định từng byte. M1, được ghi nhận tại [§35.23](history/0.3.2.md#3523-official-versions-the-version-switch-m1), cho phép chơi chúng mặc định (cả bốn; `SP_VERSIONS` thu hẹp danh sách, [§35.23.11](history/0.3.2.md#352311-every-official-version-is-enabled-unless-the-list-is-narrowed)): nút chuyển ở sảnh của từng người chơi, phiên bản phòng được đổi trước ván đấu bằng biểu quyết đồng thuận của các người chơi đang ngồi (chủ phòng đề xuất, giống như 重刷), mỗi phiên bản một tiến trình ván đấu; các phiên bản cũ vẫn chơi theo quy tắc của 第二期下半 ở những điểm còn khác biệt (M2). Quy ước hiện tại:
[DATA.md](DATA.md) mục "Official versions (M0)" (registry, hồ sơ, bản dựng) và "Serving the versions (M1)",
[design/network.md](design/network.md) §8.5 (các thông điệp), [design/client.md](design/client.md) "Official versions"
và [SIM.md](SIM.md) §7.2 (hành vi gắn theo charId / effectId).

Các sai lệch có chủ đích giữa các phiên bản (Versions' intentional deviations / 有意偏差): những tiện ích chủ động của bản dựng lại này được áp dụng xuyên suốt mọi phiên bản (§35.22). Kể từ 0.3.3, thao tác hoán đổi khi đầy khu dự bị cũng được phép trong 第一期上／下半 theo quyết định ngày 2026-10-25 của người bảo trì, sau khi xem lại [tin tức chính thức 5114](https://ak.hypergryph.com/news/5114): kỳ đầu tiên chính thức không cho phép hoán đổi này; kỳ thứ hai mới bổ sung. Đây là một **SAI LỆCH CÓ CHỦ ĐÍCH (INTENTIONAL DEVIATION)**, được ghi nhận tại
[§36.2](history/0.3.3.md), [design/match.md](design/match.md), [META.md](META.md) và [DATA.md](DATA.md).

Các thay đổi chưa phát hành của bản 0.3.4 xem tại [§37](history/0.3.4.md). Phạm vi lựa chọn Cán viên Danh thiếp được mở rộng sang bể tự chọn đội hình của phiên bản hiện tại (#877) xem tại [§37.50](history/0.3.4.md): ứng viên = cán viên chess hiển thị, không thuộc tự chọn ∪ `backups.diy.ownedPool`, danh sách trắng phía server và `ui/loadoutSync.js installCardSync` dùng chung một danh sách; cán viên liên kỳ lần này chưa làm.

## Vị trí từng mục

Các bản sửa lỗi kiểm tra trang bị cửa hàng và hiển thị ô trống kỳ 1 của bản 0.3.3 (phát hành 2026-10-25, bản vá nóng của 0.3.2) xem tại [§36.1](history/0.3.3.md), bản sửa hoán đổi khi đầy khu dự bị xem tại mục §36.2 cùng tệp.
Bản sửa lỗi bộ nhớ đệm tra cứu kết xuất và biểu tượng trang bị liên phiên bản của bản 0.3.3 xem tại [§36.3](history/0.3.3.md); quy ước định danh cache hiện tại xem tại
[design/client.md](design/client.md)「Official versions」 và [ASSETS.md](ASSETS.md)「Id scope」.
Quy tắc hiện tại xem tại [design/match.md](design/match.md), các trường bố cục ô trống xem tại [design/network.md](design/network.md).

Các công thức đóng băng/tái triển khai có nguồn tham chiếu của cố vấn trong [§35.12](history/0.3.2.md#3512-regenerable-advisor-strategy-playbook)
đòi hỏi các vai trò nòng cốt có tên chạm tới được và các ngưỡng tách biệt; dữ liệu hiện hành ghi đè cách viết tắt cộng đồng.
Đây là các khuyến nghị `[ASSUMED]`, được đặc tả tại [AI-STRATEGY §9](AI-STRATEGY.md#9-sourced-freeze-and-redeployment-builds-assumed).

Tùy chọn đồng hồ đếm Minh Ước cho đơn vị đang chọn (#746, được người bảo trì phê duyệt ngày 2026-10-18) mở rộng §9 trong
[§35.3](history/0.3.2.md#353-optional-selected-unit-bond-timers-746): HUD tiện ích mặc định tắt, thời hạn từng tầng Sargon độc lập và tách biệt hiệu ứng triển khai/ẩn nấp/hậu ẩn nấp của Siracusa, tất cả đều đọc từ snapshot mô phỏng.
Bản game chính thức không có HUD đồng hồ số; cách hiển thị là `[ASSUMED]`. Quy ước hiện tại: [design/client.md](design/client.md).

Studio §32.9 được bổ sung năm mẫu lối chơi đồ họa và bài kiểm thử Match cô lập trong
[§34.29](history/0.3.1.md#3429-studio-templates-for-the-031-gameplay-features); quy ước UI hiện tại nằm trong
[design/client.md](design/client.md#plugin-studio-gameplay-previews-3291).

Số mục là toàn cục và không bao giờ thay đổi: mã nguồn, bài test và các tài liệu khác trích dẫn chúng dưới dạng "DESIGN §N". Các quy tắc hiện hành theo từng mảng nằm trong `docs/design/`, các bản sửa đổi theo từng phiên bản (bằng chứng đằng sau mỗi quy tắc) nằm trong `docs/history/`. Khi một bản sửa đổi thay đổi một quy tắc, quy tắc trong `docs/design/` cũng được viết lại (bản sửa đổi sẽ liệt kê những dòng quy phạm mà nó đã viết lại).

Hình ảnh chính thức tùy chọn cho cán viên plugin nằm ngoài danh sách gốc được đặc tả tại [§34.28](history/0.3.1.md#3428-official-art-for-plugin-operators-outside-the-roster), cập nhật phần tổ hợp manifest cài đặt của §32.3.
Các bản sửa sau rà soát giữ nguyên phân loại quyền của §32.3 trên manifest gốc trong khi tham chiếu dùng hình ảnh đã gộp;
việc phát hiện đòi hỏi phải thuộc bảng dữ liệu chính thức, giới hạn số lượng cán viên riêng biệt, và trích xuất đầy đủ cần có sự đồng ý trích xuất ảnh tường minh.

Các bảng chính thức cho cán viên plugin ngoài danh sách gốc được tải theo nhu cầu khi nhập Forge và chuẩn bị phần thiếu lúc khởi động/cập nhật của setup, theo quyết định ngày 2026-10-17 của người bảo trì trong
[§34.33](history/0.3.1.md#3433-official-tables-for-plugin-operators-outside-the-roster-downloaded-when-needed).
Kiểm tra ngoại tuyến và thời gian chạy game không bao giờ tải chúng; các bản ghi dẫn xuất và định dạng plugin giữ nguyên.

| các mục | tệp | nội dung |
|---|---|---|
| §0, §1, §2, §11, §12 | [design/overview.md](design/overview.md) | Phạm vi, ngăn xếp công nghệ, bố cục kho mã nguồn, tiêu chuẩn chất lượng |
| §3, §4 | [design/geometry-time.md](design/geometry-time.md) | Tọa độ, chiến trường, hình học và thời gian |
| §5, §7 | [design/engine.md](design/engine.md) | Bộ máy chiến đấu (server/sim) và các module nội dung |
| §6, §16 | [design/match.md](design/match.md) | Bộ máy ván đấu và meta (server/match), thiết lập cán viên |
| §8, §14 | [design/network.md](design/network.md) | Giao thức mạng và mô phỏng chiến đấu phía client |
| §9, §10, §13, §15 | [design/client.md](design/client.md) | Kết xuất đồ họa, UI, tài nguyên client cục bộ, bàn cờ 3D |
| §17 | [history/v2.2-playtest3.md](history/v2.2-playtest3.md) | Thử nghiệm người dùng #3 (v2.2) |
| §18 | [history/v2.3-playtest4.md](history/v2.3-playtest4.md) | Thử nghiệm người dùng #4 (v2.3) |
| §19 | [history/v2.4-playtest5.md](history/v2.4-playtest5.md) | Thử nghiệm người dùng #5 (v2.4) |
| §20 | [history/v2.5-playtest6.md](history/v2.5-playtest6.md) | Thử nghiệm người dùng #6 (v2.5) và các phần tiếp theo tới 0.1.0 |
| §21 | [history/0.1.1.md](history/0.1.1.md) | 0.1.1 — phản hồi người chơi sau 0.1.0 |
| §22 | [history/0.1.2.md](history/0.1.2.md) | 0.1.2 — các issue GitHub sau 0.1.1 |
| §23 | [history/0.1.3.md](history/0.1.3.md) | 0.1.3 — báo cáo cộng đồng sau 0.1.2 |
| §24 | [history/0.1.4.md](history/0.1.4.md) | 0.1.4 — báo cáo cộng đồng sau 0.1.3 |
| §25 | [history/0.2.0.md](history/0.2.0.md) | 0.2.0 |
| §26 | [history/0.2.1.md](history/0.2.1.md) | 0.2.1 — sau bản phát hành 0.2.0 |
| §27 | [history/0.2.2.md](history/0.2.2.md) | 0.2.2 — sau bản phát hành 0.2.1 (2026-10-09) |
| §28 | [history/0.2.3.md](history/0.2.3.md) | 0.2.3 — sau bản phát hành 0.2.2 (2026-10-10) |
| §29 | [history/0.2.4.md](history/0.2.4.md) | 0.2.4 — sau bản phát hành 0.2.3 (2026-10-11) |
| §30 | [history/0.2.5.md](history/0.2.5.md) | 0.2.5 — sau bản phát hành 0.2.4 (2026-10-12) |
| §31 | [history/0.2.6.md](history/0.2.6.md) | 0.2.6 — sau bản phát hành 0.2.5 (2026-10-13) |
| §90 | [design/matchmaking.md](design/matchmaking.md) | Tìm đồng đội / hàng chờ đơn (fork): các phòng tự gộp ở sảnh theo phiên bản, độ khó và quy mô, có cổng sẵn sàng và bàn giao ghế; Bác sĩ đi lẻ xếp hàng không cần tạo phòng |
| §91 | [design/large-rooms.md](design/large-rooms.md) | Đại Đồng Minh (大同盟): 8 ghế chia hai đội, chỉ dành cho người chơi; chế độ One for All, bỏ phiếu chiến lược bí mật của phòng (§91.9) — chỉ có trên fork |
| §32 | [history/0.3.0.md](history/0.3.0.md) | 0.3.0 — hệ thống plugin (插件) và các bản sửa sau 0.2.6 (2026-10-14) |
| §33 | [design/vfx-format.md](design/vfx-format.md) | Hiệu ứng chiến đấu chính thức (特效): định dạng đã trích xuất mà runtime đọc |
| §34 | [history/0.3.1.md](history/0.3.1.md) | 0.3.1 — phát hành 2026-10-18, sau bản 0.3.0 (2026-10-16): kiểm tra hiệu ứng R18–R21, nhập Forge U1–U6, cài đặt, vòng lặp kỹ năng Spine, vùng duy trì và hiệu ứng đứng yên dưới hiệu ứng chính thức, mô hình client của 阻隔工事 (#663), bàn điều khiển kiểm thử, đặt 高台 ở mọi ngôn ngữ (#676), âm thanh tấn công kỹ năng theo chế độ (#679), kiểm tra local-extract (#665), bản đồ cảnh không mất dữ liệu và phát xạ (#658), biến chủ đề và thông báo (§34.14), bốn công tắc quy tắc plugin (§34.15), bản ghi lối chơi mới và cán viên chính thức ngoài danh sách (§34.16), lớp tương thích bảng Forge (§34.17), hiệu ứng cán viên plugin (§34.18), tính điểm 联防 chỉ theo đợt thoát cuối (#675, §34.19), cửa sổ tương tác plugin (§34.20, #682), cảnh báo kiểm tra cột giữa của boss (#34.21, #659), 突变细胞 của 凯瑟琳 mỗi người mỗi ván một lần (§34.22, #677), trang phục cán viên (§34.23, #685 / #686), loại bỏ trình kết xuất cảnh trùng hệt (§34.24, #684), âm thanh đánh / trúng đòn theo bể âm thanh chính thức (§34.25, #680), đặc chất cán viên tùy chỉnh (§34.26, #671), hoàn thiện plugin sau kiểm thử đầu-cuối (§34.27), ảnh chính thức cho cán viên plugin ngoài danh sách (§34.28), mẫu Studio cho tính năng lối chơi (§34.29), mẫu Studio cho tính năng trình diễn (§34.30), hiệu ứng được báo cáo và clip kỹ năng của 瑕光 (§34.31), mục tiêu ngủ của 瑕光 và đồng xu của 琳琅诗怀雅 (§34.32), tải bảng chính thức khi cần (§34.33), tách nhỏ PR UI cũ #643 (§34.34) |
| §35 | [history/0.3.2.md](history/0.3.2.md) | 0.3.2 — phát hành 2026-10-24, các bản sửa sau 0.3.1; khung chiến lược AI (§35.7), AI ngoài (§35.8; [API](EXTERNAL_AI.md), chỉ dành cho phát triển và bỏ khỏi gói phát hành, §35.66); kế hoạch cố vấn tùy chọn, tri thức và đo chuẩn (§35.9); kế hoạch LLM mẫu đã commit và chẩn đoán riêng (§35.11); [cẩm nang chiến lược](AI-STRATEGY.md) tái sinh được và ứng viên phân giai đoạn (§35.12); sàn cấp độ cố vấn, giữ lại có lý do và chi tiêu kinh phí sắp hết hạn (§35.13); độ trung thực thực thi của cố vấn, ID chính xác và bảo vệ chỗ trống khu dự bị (§35.14); đầu vào cố vấn cho lối chơi thuần thục (§35.15); tách các phần UI sự kiện của #643 bởi @isomerpoi — chế độ xem thẻ thiết lập, trung tâm sảnh chờ, thẻ ghế đồng bộ trang phục, hình nền và nhạc sảnh riêng, thanh trên trong ván, luồng trước trận (§35.18); nền móng phiên bản chính thức M0 (§35.22); nút chuyển phiên bản M1 (§35.23); cấp chiến lược khi bắt đầu chuẩn bị (§35.24); chu kỳ bot tối thượng và chạy thử Đợt tấn công cuối (§35.62–§35.64); mỗi vòng tối đa một lần xuất hiện 鸭爵 (§35.26); vẽ mới các cặp của Lõi Bí Ẩn (§35.27); 火力电台 theo ghi chú PRTS (§35.28); kỹ năng nhóm đòn đánh của các thủ lĩnh khác trong lượt đánh (§35.29); clip kỹ năng kẻ địch theo năng lực chính thức (§35.48); phần UI còn lại của §35.18 (§35.51); kỹ năng nhóm đòn đánh của thủ lĩnh treo thưởng và kẻ địch thường trong lượt đánh (§35.52); đặc chất「进入休整期时」của cán viên khi bắt đầu chuẩn bị (§35.53); clip kỹ năng dài và mục tiêu đánh của 自在 (§35.54); các lượt kỹ năng còn lại của 昆图斯 (§35.55); độ vừa vặn chữ trước trận (§35.56); clip thi triển theo lượt đánh (§35.57); loạt PR — kết toán (§35.30–§35.35), danh sách mở (§35.36), khóa chỉ mục hình ảnh (§35.37), âm thanh chế độ kỹ năng (§35.38), tâm ngắm của 蕾缪安 (§35.39), lỗi zip (§35.40), 重刷本局 (§35.41), chuỗi msgid nguyên văn trong PR #850 (§35.42), 界面大小 (§35.43) và các đợt rà soát loạt PR (§35.44–§35.47) |
| §36 | [history/0.3.3.md](history/0.3.3.md) | 0.3.3 — phát hành 2026-10-25, bản vá nóng của 0.3.2; kiểm tra trang bị cửa hàng và hiển thị ô trống kỳ 1 (§36.1), hoán đổi khi đầy khu dự bị (§36.2), bộ nhớ đệm biểu tượng trang bị liên phiên bản (§36.3) |
| §37 | [history/0.3.4.md](history/0.3.4.md) | 0.3.4 — chưa phát hành: sửa lỗi round54, tính năng nhỏ, bot và các PR đã hợp nhất; cố vấn LLM đang phát triển (§37.21–§37.23, không phát hành kèm phiên bản, tạm gác từ 2026-11-05, §37.85), cán viên danh thiếp cho phép chọn cán viên tự chọn đội hình (§37.50); thi triển duy trì (狂欢式演奏, 死亡之眼) trong lúc thi triển chỉ dừng di chuyển (§37.56) |

Quy tắc bàn giao AI cho khán giả (mặc định tắt, quyết định của người bảo trì ngày 2026-10-24, §35.100): [Quy tắc bàn giao AI](history/0.3.2/ai-handover.md).

Các bản sửa đổi hướng tới **0.3.4 (chưa phát hành)** sau bản 0.3.3 được ghi nhận trong [§37](history/0.3.4.md).
