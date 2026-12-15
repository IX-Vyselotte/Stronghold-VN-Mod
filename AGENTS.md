# AGENTS.md

Điểm khởi đầu dành cho các trợ lý lập trình AI (Codex, Claude Code, Cursor, Copilot …) khi làm việc trên kho lưu trữ này. Tệp này chỉ lập chỉ mục các tài liệu hiện có và các quy tắc cứng của chúng; khi tệp này và một tài liệu được liên kết có điểm bất đồng, tài liệu được liên kết sẽ được ưu tiên.
Người đóng góp là con người: [CONTRIBUTING.md](CONTRIBUTING.md) chứa toàn bộ nội dung tương tự ở dạng đầy đủ.

## Dự án này là gì

Một bản tái hiện phi thương mại do người hâm mộ thực hiện của Arknights «卫戍协议：盟约» chạy trên trình duyệt: gồm một server Node.js (kinh tế, vòng đấu, phòng chơi) và một bộ mô phỏng chiến đấu tất định (deterministic) dùng chung giữa server và trình duyệt. Dự án hướng tới sự trung thực với chế độ chơi chính thức.

## Đọc trước tiên

1. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — bản đồ mã nguồn: mọi thứ nằm ở đâu, luồng dữ liệu, kết quả chuẩn (golden), ranh giới import, và nơi bắt đầu cho các thay đổi phổ biến.
2. [docs/DESIGN.md](docs/DESIGN.md) — mục lục các quy tắc: quy tắc hiện hành trong `docs/design/`, các lần sửa đổi của từng phiên bản và bằng chứng của chúng trong `docs/history/`.
3. Tài liệu tham chiếu cho phần bạn chỉnh sửa: [docs/SIM.md](docs/SIM.md) (API engine chiến đấu, hook, harness kiểm thử), [docs/META.md](docs/META.md) (luồng trận đấu, cửa hàng, giao thức), [docs/DATA.md](docs/DATA.md) (dữ liệu được tạo), [docs/I18N.md](docs/I18N.md) (chuỗi giao diện), `server/sim/content/kits/README.md` (kit của Cán viên).
4. Trước khi chỉnh sửa mã mô phỏng chiến đấu, hãy đọc [server/sim/AGENTS.md](server/sim/AGENTS.md) để xem hướng dẫn ngắn về cách dùng API kết toán.
5. [docs/CI.md](docs/CI.md) — các job CI, hợp đồng chia shard kiểm thử (`ci-shards.json`), cách cân lại trọng số, chính sách timeout, và những cách mà phép đo CI có thể gây hiểu nhầm.
6. [docs/doc-map.json](docs/doc-map.json) — cần đọc mục tài liệu nào trước khi sửa từng vùng mã (`node tools/doc-map.mjs <path>`); nêu các con số và hành vi chính thức kèm nguồn dẫn, `[src: …]` hoặc `[unverified]` (changes/README.md mục "Sourced claims").

## Quy tắc cứng

- **Định dạng.** Dùng hai dấu cách để thụt lề JavaScript; không đưa dấu Tab vào mã nguồn.
- **Bản chính thức là trên hết.** Quy tắc lấy từ các bảng dữ liệu chính thức (`.cache/gamedata/excel/` sau khi setup) và [PRTS](https://prts.wiki/). Chi tiết nào không có nguồn xác nhận được triển khai theo cách đơn giản nhất và đánh dấu `[ASSUMED]` trong mã nguồn và PR. Các sai khác có chủ đích so với chế độ chính thức chỉ do người bảo trì quyết định.
- **(fork) Không đoán giá trị.** Trên fork này, hướng đi `[ASSUMED]` nêu trên cần có sự đồng ý của người bảo trì trước. Thời gian, tỷ lệ, tầm và số lượng phải trích dẫn nguồn chính thức trong chú thích (tệp + trường). Không có nguồn thì không đưa số vào bản phát hành: bỏ qua và nêu rõ, hoặc hỏi lại. Một dòng `[ASSUMED] …` mới cần có `user OK YYYY-MM-DD` trên cùng dòng (`npm run changelog -- --check` kiểm tra điều này, cũng như công cụ covering-test của nhóm).
- **Tính tất định (Determinism).** `server/sim/` là ESM thuần chạy trên cả Node và trình duyệt: không dùng API của Node, không dùng `Math.random`, không dùng đồng hồ, và không dùng các hàm `Math` bị engine xấp xỉ (hãy dùng `server/sim/detmath.js`; ESLint và `test/sim/detmath.test.js` thực thi quy tắc này).
- **Kết quả chuẩn (Golden).** Một lần tái cấu trúc (refactor) không được làm thay đổi `test/golden/*.json`. Một thay đổi gameplay có chủ đích phải chạy `npm run golden:update` trong cùng commit, và commit / PR phải nêu tên mọi kịch bản đã thay đổi cùng lý do ([test/golden/README.md](test/golden/README.md)).
- **Dữ liệu được tạo.** Không bao giờ sửa tay `data/*.json`: hãy sửa `tools/build-data.mjs` và tạo lại.
- **(fork) Danh sách tài nguyên và snapshot bể.** Một thay đổi đối với `data/assets.json` phải chạy lại `npm run assets:pool-snapshot -- --update` trong cùng commit. Không tệp nào trong hai tệp này được gộp (merge) bằng tay: sau khi merge hãy chạy `npm run merge:generated` ([docs/ASSETS.md](docs/ASSETS.md) mục "Merging branches").
- **(fork) Mảnh nhật ký thay đổi (Changelog fragments).** Một nhánh không bao giờ sửa trực tiếp `FORK-CHANGELOG.md`: nó thêm một tệp `changes/<what-it-changes>.md` ([changes/README.md](changes/README.md)); trưởng nhóm gộp chúng trên `dev-0.2` bằng `npm run changelog -- --write`. `FORK-CHANGELOG.md` là công khai và dành cho người chơi: mỗi mảnh ghi `Kind: player` (được gộp) hoặc `Kind: internal` (tooling, script, CI, test, deploy: bị xóa mà không gộp; khi không chắc thì chọn internal), và tên máy chủ, vùng, tên miền, câu lệnh và số liệu lưu lượng riêng của chúng ta tuyệt đối không được đưa vào các mục của nó (`Operator notes:`). Một thay đổi dành cho người chơi có tính chất tin tức cần thêm khối `News:`: dòng tin cập nhật bằng `en`, `zh`, `ja`, `ko` và `zh-TW`, tên riêng chỉ viết qua `{name:<game-data id>}` / `{term:<Chinese UI text>}` (changes/README.md mục "News lines"); `npm run changelog` kiểm tra phần này.
- **(fork) Chi phí máy chủ (Server cost).** Mọi mảnh đều kết thúc bằng `Server cost: none` hoặc các con số (mức điển hình và trường hợp xấu nhất cho mỗi người chơi, mỗi phòng và cho 300 người chơi: MB/s và GB/day, % CPU, MB bộ nhớ, MB/day ổ đĩa, ms/round của bot, mức trần, được đo đạc hoặc ước tính; [changes/README.md](changes/README.md) mục "Server cost"). `npm run server-cost` sẽ báo lỗi cho nhánh có đụng vào mã server, mạng hoặc bot mà thiếu phần này; đo bằng `SP_TRAFFIC_METER=1` và `npm run traffic-report`.
- **Không đưa mỹ thuật trò chơi vào git.** `public/assets/` bị bỏ qua bởi git; không bao giờ commit các tệp trò chơi đã trích xuất hoặc tải về.
- **Chuỗi giao diện** đi qua `t('…')`, có mục tương ứng trong mọi gói ngôn ngữ dưới `public/i18n/` (`node tools/i18n.mjs check --all --strict`).
- **Tài liệu theo sát mã nguồn.** Một thay đổi quy tắc phải cập nhật `docs/design/`, tệp `docs/history/` hiện tại và các tài liệu tham chiếu; chạy `node --test test/docs-consistency.test.js test/docs-paths.test.js`.
- **Commit và PR**: mỗi PR một chủ đề; thông điệp một dòng nêu rõ đã thay đổi gì (tiếng Trung hoặc tiếng Anh) kèm mã issue; không có dòng đuôi ghi công (`Co-Authored-By:`, `Generated with …`). Mô tả PR nêu rõ thay đổi gì, vì sao, các nguồn dẫn, các điểm `[ASSUMED]`, các test bạn đã chạy (dán các dòng tóm tắt) và các thay đổi golden. Không quảng cáo, thanh toán hoặc hình thức kiếm tiền nào khác — dự án giữ nguyên tính phi thương mại. (fork) Dòng tiêu đề tối đa khoảng ~70 ký tự; chi tiết đặt trong mảnh changelog. Các merge commit được miễn quy tắc này.

## Xác minh

Chạy trước các bài kiểm thử của phần bạn đã chạm vào, sau đó chạy toàn bộ trước khi mở PR:

```bash
node --test test/<area>/<file>.test.js      # có mục tiêu
npm run ci                                  # các bước kiểm tra CI tại máy (tools/ci.mjs): npm test, smoke, lint, imports, types
npm run golden                              # kết quả chuẩn (golden)
```

Các bộ kiểm thử trình duyệt mặc định tắt và cần Chrome: `SP_E2E=1` (UI), `SP_REAL_E2E=1` (trận đấu thật, cần tài nguyên), `RENDER_E2E=1`, `SIM_E2E=1` — xem CONTRIBUTING.md §2. Không bao giờ ghi cứng cờ GL của một nền tảng trong test: hãy dùng `gpuArgs()` từ `tools/perfbench.mjs`. Trình duyệt kiểm thử luôn tắt tiếng (`--mute-audio`, có trong `gpuArgs()` và mọi lần khởi chạy): kiểm tra âm thanh thông qua các request hoặc nhật ký lệnh phát, tuyệt đối không bằng cách nghe. Test chiến đấu dễ viết nhất bằng các hàm phụ trợ mô tả trong docs/SIM.md (mục test harness) và theo mẫu trong `test/content/op_siege.test.js`.
