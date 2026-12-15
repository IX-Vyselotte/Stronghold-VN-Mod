# Hướng dẫn đóng góp

Rất hoan nghênh các Issue và Pull Request: sửa lỗi, điểm chưa khớp với quy tắc chính thức, logic chiến đấu cho Cán viên mới, bản dịch, hoặc tài liệu. Trước khi bắt tay vào làm, hãy xem qua [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) (bản đồ mã nguồn: quy tắc nào nằm ở tệp nào). Có bản tóm tắt tiếng Anh (đã dịch) ở cuối tài liệu.

## 1. Chuẩn bị môi trường

Cần Node.js 22 hoặc 24 (CI chạy trên hai phiên bản này).

```bash
git clone https://github.com/sganggs/Stronghold-Protocol.git
cd Stronghold-Protocol
npm install        # postinstall sao chép pixi / preact / three vào public/vendor
npm run setup      # tải mỹ thuật / âm thanh (chỉ chạy test thì có thể bỏ qua, các case thiếu tài nguyên sẽ tự động bỏ qua)
npm run dev        # khởi động server (node --watch, tự động khởi động lại khi sửa code server): http://localhost:3000
```

`npm run doctor` kiểm tra phiên bản Node, tài nguyên và cổng. Các bảng dữ liệu chính thức được `tools/build-data.mjs` tải về `.cache/gamedata/`, chỉ cần khi chỉnh sửa dữ liệu.

## 2. Chạy kiểm thử (Test)

Chỉ chạy các bài kiểm thử liên quan đến phần bạn sửa, rồi chạy toàn bộ trước khi gửi PR:

```bash
node --test test/content/op_siege.test.js                        # một tệp
node --test --test-name-pattern="S3" test/content/op_siege.test.js  # một phần các case trong tệp
npm test                                                         # toàn bộ (các case cần trình duyệt / tài nguyên tự động bỏ qua; chạy node --test không kèm tệp còn chạy cả các helper và fixture trong test/)
npm run golden                                                   # kết quả chuẩn (Golden): toàn bộ trận chiến và ván đấu với seed cố định
GOLDEN_FULL=1 node --test test/golden.test.js                    # tương tự, ở dạng node:test
npm run golden:update                                            # tạo lại khi cố ý thay đổi gameplay
npm run lint && npm run check:imports && npm run typecheck       # kiểm tra code style, ranh giới import, kiểu dữ liệu
```

Trước khi gửi PR, bạn có thể dùng một lệnh để chạy toàn bộ các bước kiểm tra test, guard cho node24 và tooling của GitHub CI (`.github/workflows/ci.yml`): `npm run ci` (hoặc `node tools/ci.mjs`).
Thứ tự gồm kiểm tra setup, `npm test`, smoke test cho server (khởi động trên cổng trống, gọi `/healthz` và trang chủ, chạy doctor rồi tắt), CI guard, lint, ranh giới import và kiểm tra kiểu; nếu bước đầu tiên thất bại sẽ dừng lại và in kết quả cùng thời gian từng bước. `--keep-going` tiếp tục chạy sau khi lỗi, `--only lint,test` chỉ chạy các bước chỉ định, `--list` liệt kê các bước.
Lệnh này không bao gồm `npm ci` (hãy tự cài phụ thuộc) và không chạy ma trận phiên bản Node × hệ điều hành.
Toàn bộ bộ kiểm thử Golden chạy trong một job Ubuntu / Node 22 riêng; ở máy cục bộ hãy chạy riêng `npm run golden`. Nếu phát hiện sai khác sẽ báo lỗi ngay và liệt kê kịch bản cùng trường bị lệch; CI không bao giờ tự cập nhật kết quả kỳ vọng.

Ngoài ra còn có bước kiểm tra độc lập `local-extract (Python 3.8 syntax)` (`.github/workflows/local-extract-python.yml`): dùng phiên bản Python 3.8 tối thiểu mà setup chấp nhận để chạy `python -m compileall -q -f tools/local-extract`, không cài đặt phụ thuộc trích xuất và không cần tài nguyên chính thức.

`ci-shards.json` là bảng trọng số chia toàn bộ `npm test` thành 4 shard; mỗi tệp test thuộc về đúng một shard và được cân bằng theo thời gian đo đạc: `npm run shards -- --check` in tải và độ lệch của từng shard, `--print 0` liệt kê các tệp của một shard, `--run 0` chỉ chạy shard đó. Khi thêm tệp test mới không cần đo lại, nó sẽ rơi vào shard nhẹ nhất theo trọng số mặc định; sau khi một tệp chậm đi rõ rệt, dùng `node tools/ci-shards.mjs --write --timings report.xml` để tính lại trọng số (`report.xml` được tạo bằng `node --test --test-reporter=junit --test-reporter-destination=report.xml …`). `test/ci-shards.test.js` bảo đảm quy tắc «mỗi tệp thuộc đúng một shard» và «độ lệch không vượt quá 1.3×». Nguồn trọng số, cách tính timeout và các bẫy khi đo lường xem tại [docs/CI.md](docs/CI.md).

Ma trận kiểm thử CI là Ubuntu/Windows × Node 22 × bốn shard (8 job), còn Node 24 chỉ chạy `test:guards`. Ở máy cục bộ, bước test của `npm run ci` sẽ xóa các biến `SHARD`/`JUNIT` kế thừa và vẫn chạy toàn bộ; có thể dùng `SHARD=2 npm test` để tái hiện thủ công một shard.

Các bộ kiểm thử trình duyệt mặc định không chạy, cần Chrome cài sẵn trên máy (đặt `CHROME_PATH` nếu nằm ở đường dẫn không chuẩn) và bật bằng biến môi trường:

```bash
SP_E2E=1 node --test test/ui/mock.e2e.test.js                    # end-to-end giao diện (không cần tài nguyên)
SP_REAL_E2E=1 node --test test/ui/real.e2e.test.js               # ván đấu thật (cần đã tải tài nguyên)
RENDER_E2E=1 node --test 'test/render/*.browser.test.js'         # kết xuất đồ họa (render)
SIM_E2E=1 node --test 'test/sim/*.browser.test.js'               # mô phỏng chiến đấu trong trình duyệt
npm run test:browser                                             # toàn bộ test trình duyệt, tệp chậm nhất chạy trước (--gate: tập con nhanh để sửa lỗi; --list: chỉ liệt kê tệp)
RENDER_E2E=1 npm run test:perf                                   # ngưỡng FPS và thời gian mỗi khung hình: chạy riêng (không kiểm tra trong toàn bộ test trình duyệt); khi không đặt RENDER_E2E chỉ chạy đo tốc độ mô phỏng và giới hạn CPU chuẩn bị của bot
```

Khi nhiều test trình duyệt chạy đồng thời trên cùng một máy, cần tính theo «làn» (lane): mỗi tệp test đang chạy đồng thời chiếm 1 làn, còn tệp nào khởi động server thật hoặc điều khiển đồng thời trình duyệt của hai người chơi chiếm 2 làn (`node tools/browser-suite.mjs --slots <tệp>` in ra 1 hoặc 2). Tổng số làn không được vượt quá mức máy thực tế chịu được: trên máy bàn 8 nhân con số này là 2 (ở mức 3 làn, test render chậm đi khoảng một phần tư và bước preflight 5 giây của plugin script bị timeout).

Khi một test trình duyệt bị lỗi, trước tiên hãy dùng `node tools/test-repro.mjs <tệp> --test "<tên test>"` để tái hiện trong vòng một hai phút, đừng chạy đi chạy lại cả tệp: công cụ này chạy riêng test đó N lần (`--runs`, mặc định 5), rồi chạy lại N lần ngay sau các test đứng trước nó trong tệp (`--before "<tên test>"` để chỉ định, `--orders` để lấy toàn bộ các test phía trước), sử dụng cùng một tiến trình của tệp đó (các hook `before`, server và trình duyệt riêng của tệp, giữ đúng thứ tự như khi chạy toàn tệp, chỉ bỏ qua các test ở giữa). Việc chạy một mình mà qua chưa chắc là do tải máy: trạng thái do test trước để lại (cache, trang, biến toàn cục) chỉ xuất hiện khi chạy đúng thứ tự. `--cpu 4` làm chậm CPU của Chrome đi 4 lần để giả lập tải nặng; Chrome mặc định dùng tham số GPU của `tools/perfbench.mjs` (`--own-flags` chỉ dùng tham số riêng của tệp, giống `npm run test:browser`). Kết quả là một bảng (trường hợp / số lần / đạt / lỗi / thông báo lỗi đầu tiên); đầu ra spec, console của trang và ảnh chụp màn hình khi lỗi của từng lần chạy được lưu vào `test/e2e/out/repro/`; có lỗi thì mã thoát khác 0. `--list` liệt kê các test trong tệp. Khi đặt `SP_LANE_DIR` (thư mục chứa khóa làn), công cụ chiếm `fix-browser-3.lock` (tệp 2 làn chiếm thêm `fix-browser-2.lock`), và sẽ chờ nếu `perf-quiet` đang tồn tại.

Sau mỗi lần chạy (`test-repro`, `npm run test:browser`, và bất kỳ lần chạy `node --test` nào có tệp JUnit thông qua `node tools/test-repro.mjs --report <junit.xml>`), sẽ có một bảng báo cáo lỗi và `failures.json`: mỗi test lỗi ghi rõ tệp, tên đầy đủ, dòng lỗi đầu tiên, thời điểm bắt đầu tính từ lúc khởi chạy tệp (giá trị chính xác khi có bản ghi từ hook; khi chỉ có JUnit thì là tổng thời gian các test trước đó, đánh dấu ≈), thời lượng tự chạy của nó, tổng thời gian cả tệp, các test đã chạy trước nó trong tệp, cùng ảnh chụp màn hình và console. `tools/browser-suite.json` cũng lưu thời gian của từng test (`--weigh`): trước khi chạy sẽ ước tính thời gian theo các test đã chọn, sau khi chạy sẽ in thời gian thực tế. `--rerun-failed <failures.json>` chỉ chạy lại các test đã lỗi: chạy riêng từng test trước; nếu chạy riêng mà đạt thì kết luận là «phụ thuộc các test trước», sau đó chạy lại một lần nữa ngay sau đúng các test đã chạy trước nó; trước khi bắt đầu sẽ in ra thời gian dự kiến. `--changed <phạm vi git>` (`HEAD` biểu thị cây làm việc so với HEAD) chỉ chạy các test có thể bị ảnh hưởng bởi thay đổi: trong tệp test sửa block `test()` nào thì chạy block đó; sửa hàm phụ trợ hoặc hằng số thì chạy các test thực sự đã thực thi những dòng bị sửa (hoặc dùng tên đó); sửa mã trang (`public/js`, CSS) hoặc mã server chạy cùng tiến trình thì chạy các test có dùng những dòng bị sửa trong bản đồ độ phủ (với CSS là rule khớp được). Bản đồ độ phủ được hook cập nhật sau mỗi lần chạy (`test/e2e/out/coverage/`: tiến trình test ghi theo block mã, script trang ghi theo hàm, stylesheet ghi theo rule khớp). Tệp chưa có dữ liệu độ phủ, sửa phần thiết lập chung như hook before / after, hoặc tệp khởi động tiến trình server độc lập sẽ đều nêu rõ lý do và chạy cả tệp; khi chỉ sửa các tệp như tools, data không ánh xạ tới test nào thì sẽ không khởi chạy gì và giải thích lý do. Không bao giờ âm thầm bỏ qua. `--budget K` đặt timeout cho mỗi test đã có thời gian đo là max(mức sàn, K × thời gian đo) (`--budget-floor`, mặc định 20 giây); nếu quá giờ trong báo cáo sẽ ghi “stopped by budget after N s (expected M s)”, tách biệt với lỗi thật.

Các test trình duyệt dùng server thật không cần phải chờ theo tốc độ đồng hồ trong game: server test được khởi động bởi `startRealServer({ fast })` (`test/e2e/fastServer.mjs`) hỗ trợ hai điều khiển chỉ dành riêng cho công cụ kiểm thử (`test/e2e/harnessControl.mjs`, đi qua kênh IPC của tiến trình test, mọi kết nối mạng đều không chạm tới được): `srv.endPhase(mã phòng, giai đoạn)` làm giai đoạn có giới hạn thời gian hiện tại hết hạn ngay lập tức (đi qua đúng callback hết giờ của nó), và `srv.hold(mã phòng)` / `srv.release(mã phòng)` đóng băng / tiếp tục trận chiến đang diễn ra (đồng hồ chiến đấu của server và trang web cùng dừng lại, đi cùng đường dẫn với tạm dừng chơi đơn nhưng không hiện nhãn «暂停中»). Khi hoàn tất kiểm tra ở các giai đoạn chuyển cảnh cố định thì kết thúc giai đoạn đó, còn khi kiểm tra trong lúc chiến đấu thì đóng băng trước; nhờ vậy có thể đẩy `combatSpeed` lên cao. Điểm vào của server chính thức (`server/index.js`) không nạp chúng (`test/match/harness-control.test.js`). Bốn luồng test server thật của chế độ đồng minh (co-op) được tách thành bốn tệp `test/e2e/coop-{facing,coop,solo,result}.e2e.test.js` để có thể chạy song song.

Chrome chạy không giao diện (headless) mặc định đã dùng GPU thật; đừng ghi cứng tham số đồ họa của một nền tảng cụ thể trong test (`--use-angle=metal` trên Windows sẽ tụt về render bằng phần mềm). Khi cần chỉ định, hãy dùng `gpuArgs()` từ `tools/perfbench.mjs`, hàm này vẫn lấy được WebGL trên máy không có GPU khả dụng; đối với các test khởi chạy bằng hàm này, đặt `SP_E2E_SOFTWARE_GL=1` để ép render bằng phần mềm. `RENDER_E2E=1 node --test test/render/gpu-renderer.browser.test.js` sẽ in ra trình kết xuất thực tế đang dùng.

Các test thích ứng bố cục (ma trận ngôn ngữ × 文字大小 × 界面大小 × cửa sổ hoặc thiết bị) bình thường chỉ chạy một tập mẫu cố định: mỗi ngôn ngữ, mỗi mức cỡ chữ, mỗi cửa sổ và thiết bị ít nhất một lần, bất kỳ cặp giá trị nào cũng được thử cùng nhau ít nhất một lần (với test mở trang mới cho từng ngôn ngữ và cỡ chữ: mỗi giá trị một lần, cộng thêm cỡ chữ `特大` ở mọi ngôn ngữ), cùng với các tổ hợp rủi ro (điện thoại nhỏ nhất với cỡ `特大`, ngôn ngữ dài nhất với cỡ `特大`). `test/helpers/matrix.js` sẽ in `# matrix <tên>: …` liệt kê các tổ hợp đã chạy, giúp tái hiện nguyên trạng khi có lỗi (`SP_MATRIX_SEED=<n>` đổi sang tập mẫu khác). Lần chạy test trình duyệt đầy đủ vào cuối chu kỳ phát triển đặt `SP_FULL_MATRIX=1` để chạy toàn bộ tổ hợp.

Sau khi sửa phần mô phỏng (`server/sim/`), bạn có thể kiểm tra xem kết quả chiến đấu mà các trình duyệt tính ra có còn khớp từng bit với server hay không: `node tools/sim-check.mjs`
ghi lại toàn bộ bộ trận chiến kết quả chuẩn (golden) trên Node, sau đó mở `/dev/sim-check.html` của server trên trình duyệt ở bất kỳ thiết bị nào (kể cả điện thoại) để phát lại và đối chiếu;
thêm `--engines chromium,firefox,webkit` để chạy trực tiếp trên trình duyệt headless (Firefox và WebKit cần cài sẵn playwright). Khi có sai khác,
trang sẽ chỉ ra khoảng thời gian phát hiện lệch đầu tiên, cũng như khác biệt về kết quả, snapshot lấy mẫu hoặc trạng thái đã ghi lại. `--diff` có thể định vị trường của vector trạng thái được xuất ra; riêng sai lệch chỉ ở snapshot hoặc trạng thái sâu thì không đảm bảo định vị được trường.
Dữ liệu tham chiếu chứa dấu vân tay (fingerprint) của mã chạy, dữ liệu và nội dung kịch bản, nên sau khi sửa bắt buộc phải tạo lại; lọc rỗng, chưa chạy xong hoặc chạy lỗi đều không tính là đạt. Chi tiết xem docs/SIM.md
mục «11. Tools».

**Kết quả chuẩn (Golden)** ([test/golden/README.md](test/golden/README.md)): các commit chỉ tái cấu trúc, không đổi gameplay không được phép làm thay đổi `test/golden/*.json`; khi cố ý thay đổi gameplay, chạy `npm run golden:update`, đưa các tệp mới và thay đổi vào cùng một commit, đồng thời ghi rõ trong mô tả commit kịch bản nào đã thay đổi và vì sao.

## 3. Nguyên tắc trung thực với bản gốc

Đây là bản tái hiện chế độ chơi chính thức, nên mọi quy tắc đều lấy bản chính thức làm chuẩn:

- **Nguồn dẫn**: Các bảng dữ liệu chính thức (`.cache/gamedata/excel/`: `character_table`, `skill_table`, `uniequip_table` / `battle_equip_table`, phần `act2autochess` của `activity_table`, `enemy_database`, các tệp màn chơi) và [PRTS](https://prts.wiki/) (trang Cán viên, mục «备注» của kỹ năng và thiên phú, các trang liên quan đến 卫戍协议). Chỉ số cố gắng lấy từ `blackboard`, đừng viết số theo trí nhớ. Ảnh chụp màn hình hoặc video thực nghiệm từ bản chính thức cũng rất giá trị, hãy đính kèm vào Issue / PR.
- **Chi tiết không tìm được nguồn** được triển khai theo cách đơn giản nhất và sát bản chính thức nhất, đánh dấu `[ASSUMED]` trong chú thích mã nguồn và mô tả PR. Quy tắc do người bảo trì chốt được ghi là “the owner's decision of YYYY-MM-DD”. Các quy tắc cố ý khác với bản chính thức chỉ có người bảo trì mới được quyết định và phải ghi vào tài liệu thiết kế ([docs/DESIGN.md](docs/DESIGN.md) là mục lục: quy tắc hiện hành nằm ở `docs/design/`, các lần sửa đổi và căn cứ từng phiên bản nằm ở `docs/history/`).
- **Bản quyền**: Không sao chép từng đoạn dài văn bản có bản quyền như mô tả kỹ năng, cốt truyện vào mã nguồn, tài liệu hay PR; chỉ trích dẫn một câu ngắn và ghi rõ nguồn. Không commit bất kỳ tệp tài nguyên trò chơi nào (`public/assets/` đã được loại trừ trong `.gitignore`).
- **Dữ liệu**: Không sửa tay `data/*.json`. Hãy sửa `tools/build-data.mjs`, tạo lại bằng `node tools/build-data.mjs --offline`, rồi đối chiếu JSON để bảo đảm chỉ thay đổi đúng phần dự định.

## 4. Commit và PR

- Mỗi PR chỉ làm một việc; kit của Cán viên thì mỗi PR chỉ thêm một người để dễ duyệt.
- Thông điệp commit viết gọn trong một dòng nêu rõ đã sửa gì (tiếng Trung hoặc tiếng Anh đều được), gắn kèm mã Issue liên quan, ví dụ `余 S2 casts with an enemy on its x-1 (#32)`.
  Chỉ ghi bản thân thay đổi, không thêm các dòng đuôi ghi công như `Co-Authored-By:`, `Generated with …` (quy ước của người bảo trì). Các PR được gộp sẽ được ghi tên và tri ân tác giả trong CHANGELOG.
- Mô tả PR cần ghi: đã sửa gì, lý do, nguồn dẫn (trường trong bảng dữ liệu, liên kết PRTS), những điểm `[ASSUMED]`, đã chạy những test nào, và kịch bản nào trong kết quả chuẩn (golden) đã thay đổi.
  Thay đổi giao diện phải đính kèm ảnh chụp màn hình.
- Khi quy tắc thay đổi, phải cập nhật đồng bộ tài liệu liên quan: quy tắc tương ứng trong `docs/design/` (xem mục lục của docs/DESIGN.md để biết số chương và tệp), nhật ký sửa đổi của phiên bản hiện tại trong `docs/history/`, docs/SIM.md, docs/META.md, docs/DATA.md, v.v.
  `test/docs-consistency.test.js` khóa một số câu trong tài liệu, hãy chạy thử sau khi sửa tài liệu.
- JavaScript thụt lề 2 dấu cách, không dùng Tab.
- Kết toán chiến đấu: mã nội dung gọi các thao tác trên `battle` (`dealDamage`, `dealElementDamage`, `dealHPLose`, `heal`, `healElement`),
  các hàm phụ trợ dùng chung chỉ nhập từ `server/sim/attack.js`, không tham chiếu trực tiếp các tệp nội bộ trong `server/sim/attack/` (ESLint sẽ báo lỗi). Xem ví dụ ngắn tại
  [server/sim/AGENTS.md](server/sim/AGENTS.md), và quy ước đầy đủ về giai đoạn cùng hook tại docs/SIM.md §4.
- Mã nguồn và chú thích dùng tiếng Anh; tài liệu cho người chơi (README, PLAYING, DEPLOY) dùng tiếng Trung giản thể, tài liệu kỹ thuật dùng tiếng Anh. Chữ trên giao diện viết tiếng Trung và bọc trong `t('…')`, bản tiếng Anh đặt vào `public/i18n/en.json` ([docs/I18N.md](docs/I18N.md)).
- Dịch sang ngôn ngữ mới: mỗi ngôn ngữ là một tệp trong `public/i18n/`, không cần sửa code. Chạy `node tools/i18n.mjs template <mã ngôn ngữ>` để tạo khung,
  sau khi dịch dùng `node tools/i18n.mjs check <mã ngôn ngữ>` để kiểm tra; xem các bước tại [docs/I18N.md](docs/I18N.md) mục «Adding a language»; gói ngôn ngữ là loại đầu tiên của gói nội dung, định dạng xem tại [docs/PACKS.md](docs/PACKS.md).
- Mã nguồn đóng góp được phát hành theo giấy phép GPL-3.0-or-later. Dự án kiên trì mục tiêu phi thương mại, vui lòng không thêm quảng cáo, thanh toán, ủng hộ hay bất kỳ tính năng kiếm tiền nào.

## 5. Thêm Cán viên (Tự chọn đội hình / 自选编队)

Mỗi Cán viên 6★ trong chế độ Tự chọn đội hình (自选编队) đều cần một tệp chiến đấu riêng (kit); cách viết xem mục «How to add an operator (自选)» trong
[server/sim/content/kits/README.md](server/sim/content/kits/README.md). Các bước tóm tắt:

1. Dữ liệu đã được tạo sẵn: `units[charId]` (chỉ số, kỹ năng, thiên phú, mô-đun ở từng hình thái) và `tokens` (vật triệu hồi) trong `data/backups.json`.
   Hãy đối chiếu trước với bảng dữ liệu chính thức và PRTS.
2. Tạo mới `server/sim/content/kits/ops/op-<codename>.js` (`codename` là `charId` bỏ phần `char_<n>_`), export mặc định chỉ có một khóa: `charId`.
3. Thêm tên tệp vào `OPERATOR_KIT_FILES` trong `server/sim/content/kits/index.js` để Cán viên này có thể được chọn trong Tự chọn đội hình.
4. Viết test `test/content/op_<codename>.test.js` (theo mẫu `test/content/op_siege.test.js`: từng hình thái, từng mô-đun, từng kỹ năng),
   chạy `node --test test/content/kits_layout.test.js`, sau đó `npm run golden:update` (chỉ nên phát sinh thêm kịch bản trong `test/golden/diy.json`).
5. Trong PR, tích kiểm tra từng mục trong «Fidelity checklist» của README.

Hiện tại toàn bộ 71 Cán viên trong bể hiện hành đều đã có kit; việc cải tiến các kit hiện có cũng tuân theo cùng danh sách kiểm tra này. Thảo luận liên quan xem GitHub issue #136.

---

## Tóm tắt (từ bản tiếng Anh)

- **Thiết lập**: Node.js 22 hoặc 24; `npm install`, `npm run setup` (mỹ thuật và âm thanh — tùy chọn khi chạy test), `npm run dev`.
  Bản đồ mã nguồn nằm tại [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- **Kiểm thử**: chạy các tệp liên quan (`node --test <file>`, `--test-name-pattern`), sau đó chạy `npm test` và
  `npm run golden` trước khi tạo pull request (chạy `node --test` không tham số cũng chạy cả các helper và fixture trong `test/`);
  `npm run lint`, `npm run check:imports`, `npm run typecheck`.
  `npm run ci` (hoặc `node tools/ci.mjs`) chạy toàn bộ các bước kiểm tra test và tooling của `.github/workflows/ci.yml` trong một lần và dừng ngay ở lỗi đầu tiên
  (`--keep-going`, `--only <steps>`, `--list`); lệnh này không chạy `npm ci`. Toàn bộ kho kiểm thử Golden chạy trong một job Ubuntu / Node 22 riêng; ở máy cục bộ chạy riêng `npm run golden`. Mọi sai khác sẽ báo lỗi kèm chi tiết kịch bản và trường dữ liệu;
  CI không bao giờ tự cập nhật kết quả kỳ vọng. Các bộ kiểm thử trình duyệt cần bật thủ công: `SP_E2E=1`, `SP_REAL_E2E=1` (cần tài nguyên mỹ thuật đã tải), `RENDER_E2E=1`, `SIM_E2E=1` (cần Chrome cục bộ, `CHROME_PATH`). `npm run test:browser` (`tools/browser-suite.mjs`) chạy mọi tệp trình duyệt trong một lần, tệp chậm nhất trước
  (`--gate` cho tập smoke ngắn, `--list` để in thứ tự); ngưỡng FPS và ngân sách mỗi khung hình chỉ được kiểm tra bởi
  `RENDER_E2E=1 npm run test:perf` chạy độc lập, vì khi chạy song song tốc độ khung hình của Chrome phụ thuộc vào tải máy (khi không có
  `RENDER_E2E` thì lệnh chạy benchmark tốc độ mô phỏng và ngưỡng CPU giai đoạn chuẩn bị của bot trong `test/match/bot-smarter.test.js`). Khi
  nhiều lượt chạy trình duyệt dùng chung một máy, hãy tính số làn (lane): một làn cho mỗi tệp test chạy cùng lúc, hai làn cho tệp khởi động server thật hoặc điều khiển trình duyệt của hai người chơi (`node tools/browser-suite.mjs --slots <file>` in ra 1 hoặc 2), và giữ tổng số làn trong giới hạn máy đã đo được: 2 trên máy bàn 8 nhân (ở mức 3, test render chạy chậm hơn khoảng một phần tư và bước preflight 5 giây của một plugin script bị timeout).
  Để tái hiện một test trình duyệt bị lỗi, hãy chạy `node tools/test-repro.mjs <file> --test "<name>"` thay vì chạy lại cả tệp:
  công cụ chạy riêng test đó N lần (`--runs`, mặc định 5), rồi chạy N lần ngay sau từng test đứng trước nó mà bạn chỉ định
  (`--before "<name>"`, hoặc `--orders` cho toàn bộ), trong chính tiến trình của tệp đó (các hook `before`, server và trình duyệt theo đúng thứ tự trong tệp, bỏ qua các test ở giữa), và in ra bảng case / runs / pass / fail / first failure. Chạy một mình mà đạt chưa chứng minh được do tải máy: trạng thái mà test trước để lại (cache đã làm ấm, trang, biến toàn cục) chỉ bộc lộ khi giữ đúng thứ tự.
  `--cpu 4` bóp băng thông CPU của Chrome để giả lập tải nặng; Chrome nhận các cờ GPU của `tools/perfbench.mjs` trừ khi truyền
  `--own-flags` (chỉ dùng cờ riêng của tệp, giống cách `npm run test:browser` khởi chạy). Kết quả spec, console của trang và ảnh chụp màn hình khi lỗi của từng lần chạy được lưu vào `test/e2e/out/repro/`; `--list` in các test của tệp. Khi có `SP_LANE_DIR` (thư mục chứa khóa làn), công cụ chiếm `fix-browser-3.lock` (cộng thêm `fix-browser-2.lock` với tệp hai làn) và chờ khi `perf-quiet` đang tồn tại.
  Sau mỗi lần chạy (`test-repro`, `npm run test:browser`, và mọi tệp JUnit từ `node --test` qua `node tools/test-repro.mjs --report <junit.xml>`) đều có bảng lỗi kèm `failures.json`: với từng test lỗi sẽ có tệp, tên đầy đủ, dòng lỗi đầu tiên, thời điểm bắt đầu tính từ lúc khởi chạy tệp (chính xác từ bản ghi của hook; nếu chỉ từ tệp JUnit thì là tổng các test trước đó, đánh dấu ≈), thời lượng nó đã chạy, tổng thời gian của tệp, các test đã chạy trước nó trong tệp đó, cùng ảnh chụp màn hình và console. `tools/browser-suite.json` cũng lưu thời gian từng test (`--weigh`): thời gian dự kiến của một lượt chạy được in ra từ chính xác các test đã chọn trước khi bắt đầu, và thời gian thực tế sau khi xong.
  `--rerun-failed <failures.json>` chỉ chạy lại các test đã lỗi: chạy riêng từng test trước; test nào chạy riêng mà đạt sẽ được báo cáo là phụ thuộc các test trước đó và được chạy lại sau đúng các test đã chạy trước nó; chi phí thời gian được in ra trước.
  `--changed <git range>` (`HEAD`: cây làm việc so với HEAD) chỉ chạy những gì thay đổi có thể tác động: các block `test()` bị sửa của một tệp test; với một helper hoặc hằng số, các test đã chạy qua các dòng bị sửa (hoặc dòng dùng tên đó); với mã ứng dụng (`public/js`, CSS) và mã server cùng tiến trình, các test có độ phủ được ghi nhận đã dùng các dòng bị sửa (với CSS là khớp rule bị sửa). Hook làm mới bản đồ độ phủ đó sau mỗi lần chạy (`test/e2e/out/coverage/`: tiến trình test theo block, script của trang theo hàm, style sheet theo rule khớp). Tệp chưa có bản ghi, thay đổi ở thiết lập chung (hook before / after) hoặc tệp khởi động tiến trình server riêng sẽ chạy toàn bộ và in ra lý do; thay đổi các tệp không có test ánh xạ tới (tools, data) sẽ không chạy gì và giải thích vì sao. Không gì bị bỏ qua một cách âm thầm. `--budget K` đặt cho mỗi test đã có thời gian đo mức timeout max(floor, K × thời gian đó) (`--budget-floor`, mặc định 20 giây); báo cáo sẽ ghi "stopped by budget after N s (expected M s)", tách biệt khỏi lỗi thật.
  Các test trình duyệt dùng server thật không cần chờ theo tốc độ đồng hồ game: server test của `startRealServer({ fast })` (`test/e2e/fastServer.mjs`) phản hồi hai điều khiển chỉ dành cho harness (`test/e2e/harnessControl.mjs`, qua kênh IPC của tiến trình test; không socket nào chạm tới được): `srv.endPhase(room, phase)` làm hết hạn giai đoạn có tính giờ hiện tại thông qua chính callback hạn chót của nó, và `srv.hold(room)` / `srv.release(room)` đóng băng và tiếp tục trận chiến đang chạy (đồng hồ server và trang, cùng đường dẫn tạm dừng chơi đơn nhưng không hiện bảng thông báo). Hãy kết thúc các bước cố định ngay sau khi kiểm tra xong và đóng băng trận chiến quanh các bước kiểm tra trong trận để có thể tăng `combatSpeed`. Điểm vào production không bao giờ nạp chúng (`test/match/harness-control.test.js`). Bốn luồng đồng minh (co-op) được tách thành bốn tệp `test/e2e/coop-{facing,coop,solo,result}.e2e.test.js`. Tái cấu trúc không bao giờ làm thay đổi `test/golden/*.json`; thay đổi gameplay có chủ đích phải chạy `npm run golden:update` và commit các giá trị digest cùng thay đổi đó, nêu rõ các kịch bản đã dịch chuyển.
  Sau khi sửa phần mô phỏng, `node tools/sim-check.mjs` kiểm tra xem các trình duyệt có vẫn cho ra từng bit giống server hay không: công cụ chạy trace kho trận chiến golden trong Node; `/dev/sim-check.html` phát lại trên bất kỳ thiết bị nào (`--engines chromium,firefox,webkit` headless).
  Các test trình duyệt kiểm tra độ vừa vặn bố cục (ma trận language × 文字大小 × 界面大小 × window hoặc device) mặc định chỉ kiểm tra một tập mẫu cố định: mỗi ngôn ngữ, cỡ chữ, cửa sổ và thiết bị ít nhất một lần, mỗi cặp giá trị đi cùng nhau ít nhất một lần (test mở trang mới cho từng ngôn ngữ và cỡ chữ: mỗi giá trị một lần, cộng thêm `特大` ở mọi ngôn ngữ), cộng các góc rủi ro (điện thoại nhỏ nhất ở cỡ `特大`, ngôn ngữ dài nhất ở cỡ `特大`). `test/helpers/matrix.js` in `# matrix <name>: …` với các tổ hợp đã chạy để có thể phát lại nguyên trạng khi lỗi (`SP_MATRIX_SEED=<n>` chọn mẫu khác). Lần chạy trình duyệt cuối chu kỳ đặt `SP_FULL_MATRIX=1` để kiểm tra mọi tổ hợp.
- **Tính trung thực**: các bảng dữ liệu chính thức (`.cache/gamedata/excel/`) và PRTS (bao gồm các ghi chú `备注`) là nguồn chuẩn; mọi con số lấy từ `blackboard`. Bất kỳ chi tiết nào không có nguồn xác nhận đều được đánh dấu `[ASSUMED]` trong mã nguồn và pull request; quyết định của chủ sở hữu được trích dẫn kèm ngày tháng; các sai khác có chủ đích do chủ sở hữu quyết định và đưa vào tài liệu thiết kế (docs/DESIGN.md là mục lục: quy tắc trong `docs/design/`, sửa đổi theo từng phiên bản trong `docs/history/`). Không dán nguyên văn dài dòng các đoạn văn bản trò chơi có bản quyền (chỉ trích dẫn ngắn và ghi nguồn) và không bao giờ commit tài nguyên trò chơi. Không bao giờ sửa tay `data/*.json`: hãy sửa `tools/build-data.mjs`, tạo lại bằng `--offline`, đối chiếu JSON.
- **Mã nguồn**: thụt lề hai dấu cách, không dùng tab. Nội dung chiến đấu gọi các thao tác kết toán trên `battle` (`dealDamage`, `dealElementDamage`, `dealHPLose`, `heal`, `healElement`) và chỉ nhập hàm phụ trợ từ `server/sim/attack.js`, tuyệt đối không nhập từ `server/sim/attack/` (ESLint sẽ từ chối); xem ví dụ ngắn trong [server/sim/AGENTS.md](server/sim/AGENTS.md), các giai đoạn và hook trong docs/SIM.md §4.
- **Commit và pull request**: mỗi pull request một thay đổi, mỗi kit pull request một Cán viên. Thông điệp commit một dòng nêu rõ đã thay đổi gì, kèm mã issue; không thêm các dòng đuôi ghi công như `Co-Authored-By:` hay `Generated with …` (quy ước của các người bảo trì) — các pull request được gộp sẽ được ghi công trong CHANGELOG. Mô tả các nguồn dẫn, các mục `[ASSUMED]`, các test đã chạy và các kịch bản golden đã thay đổi; cập nhật mọi tài liệu bị sai lệch do thay đổi quy tắc. Mã nguồn và chú thích viết bằng tiếng Anh; văn bản hướng tới người chơi viết bằng tiếng Trung qua `t('…')` với bản tiếng Anh nằm trong `public/i18n/en.json`. Ngôn ngữ mới chỉ là một tệp trong `public/i18n/` và không cần sửa code: `node tools/i18n.mjs template <code>`, dịch, `node tools/i18n.mjs check <code>` (docs/I18N.md mục "Adding a language"; về gói nội dung nói chung: docs/PACKS.md). Mã nguồn theo giấy phép GPL-3.0-or-later; không có tính năng kiếm tiền.
- **Thêm Cán viên (自选)**: làm theo mục "How to add an operator (自选)" trong [server/sim/content/kits/README.md](server/sim/content/kits/README.md): `op-<codename>.js` lấy khóa theo `charId`, đăng ký trong `OPERATOR_KIT_FILES`, một test `test/content/op_<codename>.test.js`, kèm bảng kiểm tra độ trung thực (fidelity checklist) trong pull request. Toàn bộ 71 Cán viên trong bể hiện hành đều đã có kit; mọi cải tiến tuân theo cùng danh sách kiểm tra này (GitHub issue #136).
