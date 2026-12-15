# CI (Tích hợp liên tục)

Việc chia mảnh (sharding) chỉ phân bổ các tệp kiểm thử chứ không làm giảm bộ kiểm thử đầy đủ. #835 và #836 được gộp cùng lúc; cấu hình của `.github/workflows/ci.yml` như sau:

- `test (os, node, shard)`: Ubuntu / Windows × Node 22 × mảnh 0–3, tổng cộng 8 tác vụ. Mỗi tác vụ thực hiện kiểm tra setup, chạy các bài kiểm thử thuộc mảnh của mình và kiểm tra khói (smoke test) máy chủ, giới hạn thời gian (timeout) 20 phút.
- `node24`: Ubuntu / Node 24, chỉ chạy `npm run test:guards` (kiểm tra chia mảnh, đấu nối workflow, trình chạy kiểm thử), timeout 15 phút. Người bảo trì #833 chấp nhận phạm vi này, không đồng nghĩa bộ kiểm thử đầy đủ trên Node 24 đã được xác minh.
- `tooling`: Ubuntu / Node 22 chạy lint, kiểm tra ranh giới import và kiểm tra kiểu (type check); các cảnh báo lint không làm thất bại tác vụ.
- `golden`: tác vụ Ubuntu / Node 22 độc lập, chạy toàn bộ `npm run golden`, thất bại nếu có sai lệch và tuyệt đối không tự cập nhật kết quả kỳ vọng.
- `golden-refresh` (fork, `.github/workflows/golden-refresh.yml`): chỉ có thể chạy thủ công (`workflow_dispatch`), chạy `npm run golden:update` theo phiên bản trên nhánh đã chọn, chỉ tải lên các tệp golden thay đổi và bản tóm tắt các kịch bản bị dịch chuyển dưới dạng artifact lưu 3 ngày; chỉ có quyền đọc, không bao giờ commit hay push. Xem cách dùng tại [test/golden/README.md](../test/golden/README.md) mục «Refreshing on GitHub».

Trên máy cục bộ, `npm run ci` (`node tools/ci.mjs`) chạy tuần tự setup, toàn bộ bài kiểm thử, smoke test, các guard của CI, lint, ranh giới import và kiểm tra kiểu.
Xem thêm `--only`, `--keep-going`, `--list` tại [CONTRIBUTING.md](../CONTRIBUTING.md). Bước kiểm thử cục bộ sẽ xóa biến `SHARD` và `JUNIT` kế thừa từ môi trường để đảm bảo chạy toàn bộ và không vô tình ghi báo cáo; bộ golden đầy đủ được chạy riêng bằng `npm run golden`. Máy cục bộ không mô phỏng lại ma trận hệ điều hành hay phiên bản Node của CI.

## Hợp đồng chia mảnh (Sharding Contract)

`ci-shards.json` lưu đầu vào tính trọng số cho bốn mảnh; `tools/ci-shards.mjs` đọc cùng danh sách `TEST_FILES` với `tools/ci.mjs`, sắp xếp theo trọng số giảm dần và lần lượt đưa vào mảnh nhẹ nhất, phân xử khi trùng trọng số theo tên tệp và khi trùng tải theo số mảnh.

1. Mỗi tệp kiểm thử xuất hiện đúng một lần; tệp mới thêm được tính trọng số theo `defaultMs`.
2. Tỷ lệ giữa tải ước tính lớn nhất và nhỏ nhất không vượt quá `MAX_IMBALANCE = 1.3`.
3. Việc phân bổ không phụ thuộc vào đồng hồ, mạng hay số ngẫu nhiên.
4. Workflow phải liệt kê đủ `0..SHARD_COUNT-1`, mỗi số mảnh một lần; thiếu mảnh, trùng mảnh hoặc thay đổi tổ hợp hệ điều hành/Node sẽ khiến `test/ci.test.js` thất bại.

`test/ci-shards.test.js` kiểm tra độ phủ tệp, khóa lỗi thời, tỷ lệ chưa đo đạc và tải; `test/test-run.test.js` kiểm tra ánh xạ từ môi trường sang tệp thực thi.

```bash
npm run shards -- --check
node tools/ci-shards.mjs --print 0
node tools/ci-shards.mjs --run 0
SHARD=2 npm test
```

Khi không đặt `SHARD`, `npm test` vẫn chạy toàn bộ; chỉ khi đặt thủ công mới chạy mảnh chỉ định. `JUNIT=report.xml npm test` có thể xuất thêm báo cáo JUnit, tham số reporter phải đứng trước danh sách tệp kiểm thử. CI hiện không bật tải lên JUnit.

## Nguồn trọng số và cập nhật

Sử dụng bảng của #836, không dùng bảng cũ của #835. Nguồn trích từ lần chạy CI **39617468541** do tác giả báo cáo trong bình luận: trung vị của `fullmatch-coop.test.js` là **235132 ms**, thời gian thực tế (wall-clock) mảnh 0 trên Windows là **397 s**. Lần này không đối chiếu độc lập lại GitHub run; đây là xuất xứ trọng số, không phải kết luận hiệu năng đo lại trên máy cục bộ. Tổng thời gian các tệp là khối lượng công việc ước tính, không bằng thời gian thực tế của tác vụ vì các tệp chạy song song; không được lấy thời gian đo trên máy cục bộ để thay thế trọng số CI.

Tệp kiểm thử mới thêm thường không cần tính lại trọng số; khi một tệp chậm đi rõ rệt, cập nhật từ báo cáo CI có thể quy về từng tệp:

```bash
node tools/test-timings.mjs report.xml
node tools/ci-shards.mjs --write --timings report.xml
```

Trình phân tích chỉ chấp nhận `<testcase file="…" time="…">`, từ chối tính trọng số cho báo cáo không có `file`, không đoán đường dẫn từ tên test case. JUnit của một số phiên bản Node không cung cấp `file`; cần lấy báo cáo có thông tin tệp trước, chuẩn hóa đường dẫn về thư mục gốc repo theo `test/` hoặc `plugins/`. Với nhiều báo cáo, lấy trung vị dưới (lower median) cho từng tệp; tệp không xuất hiện giữ nguyên trọng số cũ. Sau mỗi lần sửa bảng, kiểm tra lại thời gian thực tế của tác vụ chậm nhất rồi mới quyết định timeout; mức 20 phút để dự phòng chênh lệch phần cứng runner và tải hệ thống.

## Sửa đổi workflow

Trường hợp kiểm thử add-only FX của `test/version-assets.test.js` chỉ kiểm tra việc gộp metadata, dùng tham số PNG và cấm import Pillow,
đảm bảo mục này vẫn chạy trên CI chưa cài bộ mã hóa ảnh. Kiểm tra mã hóa WebP thực tế được bao phủ bởi bài kiểm thử texture có guard kiểm tra Pillow (#881).

Cần đối chiếu nhánh và workflow của kho lưu trữ đích trước, không đưa giả định về nhánh của fork vào upstream. Số lượng mảnh, ma trận và các guard phải được cập nhật đồng thời; giữ nguyên kiểm tra Golden độc lập và kiểm tra cú pháp Python 3.8; tác vụ sau cố định trên `ubuntu-24.04`: `ubuntu-latest` từ ngày 2026-11-02 đã chuyển sang Ubuntu 26.04, `actions/setup-python` không có bản dựng Python 3.8 cho nó (history §37.96), trước khi đổi runner hãy kiểm tra danh sách của `actions/python-versions`. Các lỗi không liên quan đến thay đổi cần nêu rõ nguồn gốc trong báo cáo, không được che giấu bằng cách thu hẹp tập kiểm thử.
