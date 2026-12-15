# Gói di động Windows (Phương án không cần cài đặt)

Tài liệu này hướng dẫn cách đóng gói một bản Windows di động (portable) theo hướng «máy đích không cần cài đặt bất cứ thứ gì», liệt kê những gì có trong gói, những gì không có, cũng như các điều khoản bản quyền cần xác nhận trước khi gửi đi.
Mã nguồn liên quan: `scripts/make-windows-bundle.mjs` (đóng gói), `scripts/launch.mjs` (chuẩn bị + khởi động máy chủ + mở trình duyệt).

## 1. Gói này giải quyết vấn đề gì

Gói di động chỉ làm một việc duy nhất: **biến chiếc máy tính Windows đó thành máy chủ** — bên trong gói đã tích hợp sẵn Node, tài nguyên (assets) và các thư viện phụ thuộc môi trường chạy (production dependencies), máy đích không cần cài thêm gì,
chỉ cần nhấp đúp `启动游戏.bat` để mở máy chủ trên máy và tự động mở trình duyệt, cửa sổ dòng lệnh sẽ in ra địa chỉ mạng LAN để gửi cho bạn bè
(chơi một mình hoặc chơi cùng bạn bè chung ký túc xá / văn phòng).

**Kết nối tới máy chủ của người khác không cần gói này**: chỉ cần mở trực tiếp địa chỉ web của đối phương bằng trình duyệt, giống hệt như khi bạn nhập URL vào trình duyệt,
máy cá nhân không cần chạy dịch vụ hay tải tài nguyên. Vì vậy trong gói không có nút «Kết nối máy chủ».

## 2. Đóng gói một bản di động

Trước tiên hãy chuẩn bị tài nguyên (`public/assets`, `public/fonts`, `public/vendor` đều không đưa vào kho mã nguồn):

```bash
node tools/setup.mjs
```

Sau đó thực thi lệnh trong kho mã nguồn (**trên bất kỳ nền tảng nào**, miễn là có Node 22+ và có mạng để tải bản lưu trữ Node chính thức):

```bash
node scripts/make-windows-bundle.mjs                    # Đầu ra mặc định tại <thư mục cha của repo>/Stronghold-Protocol-Windows
node scripts/make-windows-bundle.mjs --out D:\Game\Stronghold-Protocol-Windows --force
node scripts/make-windows-bundle.mjs --no-node          # Không cần kèm Node di động nếu máy đích đã cài sẵn Node 22+
node scripts/make-windows-bundle.mjs --node-version v22.23.3 --sha256 <64 ký tự hex>   # Đổi phiên bản Node
```

Với `--out`, hãy chỉ định một **thư mục riêng** (trỏ vào thư mục con nằm dưới một thư mục cha như ví dụ trên). Khi thêm `--force`, công cụ chỉ xóa trong hai trường hợp:
thư mục đang rỗng, hoặc bên trong chính là gói di động từ lần đóng gói trước (tại gốc gói có `README-开箱即用.md` và `app\`).
Mọi trường hợp còn lại đều bị từ chối và báo lỗi — tránh lỡ tay trỏ `--out` vào kho mã nguồn, Desktop hoặc thư mục đang có dữ liệu rồi `--force` xóa mất.
Nếu trỏ vào chính kho mã nguồn hoặc thư mục cha của kho mã nguồn thì sẽ bị chặn ngay từ bước đầu tiên.

Sản phẩm tạo ra luôn là gói cho **Windows** (bên trong chứa `node.exe` bản win-x64), nhưng **có thể đóng gói trên macOS / Linux**:
cấu trúc giải nén từ bản lưu trữ chính thức luôn cố định là `<tên zip>/node.exe`, không phụ thuộc vào hệ điều hành của máy đóng gói.

Nội dung đầu ra:

```
node\node.exe            Bản Node di động Windows x64 chính thức (phiên bản và sha256 được ghim cứng trong repo, chỉ lấy node.exe)
node\LICENSE-node.txt    Giấy phép của Node (MIT, trích từ cùng gói lưu trữ chính thức với node.exe)
app\                     Phần lõi game: mã nguồn + thư viện chạy + public (toàn bộ tài nguyên) + data, chạy hoàn toàn ngoại tuyến
启动游戏.bat             app\scripts\launch.mjs --no-setup
启动游戏-插件沙箱.bat    Tương tự trên, thêm --scripts sandbox (chạy plugin kịch bản trong sandbox)
README-开箱即用.md       Hướng dẫn cho người chơi (gồm tuyên bố phi chính thức / nghiêm cấm thương mại / bản quyền tài nguyên)
LICENSE / NOTICE.md / THIRD-PARTY-NOTICES.md
```

Chép toàn bộ thư mục sang máy đích — **không cần cài đặt gì**, nhấp đúp `启动游戏.bat` là chạy (tương đương `app\scripts\launch.mjs --no-setup`:
tài nguyên đã có sẵn trong gói nên bỏ qua bước chuẩn bị qua mạng, khởi động máy chủ và mở trình duyệt ngay).
Gỡ cài đặt = xóa thư mục (không ghi registry, không chép vào thư mục hệ thống). Phần tài nguyên khoảng 330 MB là dung lượng cố định nên gói khá lớn.

## 3. Những gì được đưa vào gói và những gì không

Danh sách tệp của `app\` lấy từ **`git ls-files`**, không phải danh sách loại trừ viết tay. Nhờ đó các tệp cục bộ bị `.gitignore` chặn khỏi kho mã nguồn
(`.env`, `.venv*`, `.claude/`, `scripts/service.env.cmd` …) **tự nhiên không thể lọt vào gói** —
chúng có thể chứa khóa bí mật hoặc đường dẫn cục bộ; cách làm cũ dùng danh sách loại trừ hẹp để sao chép nguyên cây thư mục, hễ sót một mục là đóng gói nhầm vào tệp nén gửi cho người khác.

Bên cạnh đó, gói bổ sung ba phần tài nguyên không nằm trong repo nhưng bắt buộc phải có để chạy game, cùng các thư viện chạy được **cài mới lại** bằng `npm ci --omit=dev`:

* `public/assets`, `public/fonts`, `public/vendor` (do `tools/setup.mjs` tải / tạo);
* `node_modules` chỉ chứa dependencies phục vụ vận hành — các `devDependency` như `puppeteer-core` dùng cho phát triển/kiểm thử, nhét vào bản phát hành chỉ làm phình dung lượng vô ích;
* `data/local-assets.json` (chỉ có khi máy đã trích xuất texture bàn cờ 3D): bản thân texture nằm trong `public/assets/local` (khoảng 68 MB, đi kèm theo `public/assets`), nhưng game dựa vào tệp JSON này để biết có những texture nào khả dụng — chỉ mang theo texture mà thiếu manifest thì người chơi nhận về 68 MB tệp không dùng được. Nếu thiếu manifest, công cụ sẽ nhắc chạy `node tools/setup.mjs --local` trước.
* `test/` luôn bị loại khỏi gói (giảm dung lượng).

Khi sao chép toàn bộ cây thư mục, công cụ sẽ bỏ qua symlink và **các mục bắt đầu bằng dấu chấm**: tệp `.DS_Store` của máy đóng gói không thuộc dự án và cũng không nên xuất hiện trong gói người khác tải về.

Phiên bản Node và mã sha256 được **ghim cứng trong `NODE_PIN` của `scripts/make-windows-bundle.mjs`** (không dùng `latest-v22.x`):
nếu dùng nhánh trượt, bản đóng gói hôm nay và tháng trước sẽ khác nhau, khi xảy ra lỗi sẽ không thể tái hiện. Muốn đổi phiên bản phải truyền tường minh `--node-version` (viết đúng dạng phiên bản cụ thể như `vX.Y.Z`) + `--sha256`.

Bộ nhớ đệm (cache) tải zip chính thức nằm trong **`.cache/`** của kho mã nguồn (không đưa vào repo), còn **`node.exe` mỗi lần đều được giải nén lại từ tệp zip đã kiểm chứng**:
đích giải nén là thư mục tạm mới tạo và xóa ngay sau khi dùng xong. Thứ được cache là tệp zip chứ không phải kết quả giải nén — một tệp `node.exe` bị lỗi do giải nén dở dang sẽ không khớp với zip đã xác minh, tái sử dụng nó đồng nghĩa phát tán tệp hỏng; hơn nữa trên Linux thư mục tạm hệ thống còn dùng chung.
Công cụ giải nén dự phòng theo nền tảng: `tar` (bsdtar có sẵn từ Windows 10+ và macOS đều đọc được zip) → `unzip` (GNU tar không giải nén được zip, trên Linux dùng công cụ này) → `Expand-Archive` có sẵn trên Windows.

Về `--out` và `--force`: nếu `--out` trỏ vào **chính kho mã nguồn hoặc thư mục cha của nó** thì bị từ chối ngay; ngay cả khi trỏ đi chỗ khác, `--force` cũng chỉ xóa khi
«thư mục rỗng» hoặc «bên trong là gói di động từ lần trước (tại gốc gói có `README-开箱即用.md` và `app\`)»,
mọi trường hợp khác đều từ chối và không đụng vào thư mục đó — so sánh đường dẫn không ngăn được các biến thể chữ hoa/thường, symlink hay tên ngắn 8.3, nên quy tắc được viết ngược lại:
chỉ ra tay khi xác định chắc chắn «đây là sản phẩm của lần trước».

## 4. Giấy phép & Tuyên bố (Vui lòng xác nhận đồng ý trước khi gửi đi)

Gói di động mang nguyên vẹn trò chơi trao cho người khác, vì vậy tại gốc gói luôn kèm theo các tệp tuyên bố của dự án, và `README-开箱即用.md` bên trong cũng lặp lại đầy đủ:

> [!IMPORTANT]
> - Dự án này là **tác phẩm fanmade phi chính thức** do người chơi tự thực hiện, **không có bất kỳ mối liên hệ nào** với Shanghai Hypergryph Network Technology Co., Ltd. (Hypergryph), Yostar và các bên liên quan, đồng thời chưa được cấp phép hay chứng thực bởi các đơn vị này.
> - Tên gọi, nhân vật, mỹ thuật, âm nhạc, hiệu ứng âm thanh, văn bản và dữ liệu liên quan đến《Arknights》(《明日方舟》) và「Stronghold Protocol」(「卫戍协议」) thuộc bản quyền của chủ sở hữu quyền gốc. Các tài nguyên này **không áp dụng** giấy phép GPL-3.0 của dự án; GPL chỉ bao phủ phần mã nguồn do dự án tự viết.
> - Chỉ phục vụ mục đích học tập, trao đổi và sử dụng cá nhân phi thương mại. **Nghiêm cấm mọi hình thức kiếm lợi nhuận**, bao gồm nhưng không giới hạn ở: mua bán dự án hoặc gói tổng hợp, thu phí tải xuống hoặc phân phối có phí, thu phí vào máy chủ hoặc mở phòng thuê, kiếm tiền qua quảng cáo / donate / hội viên cũng như mọi mục đích thương mại khác.
> - Gói này đính kèm sẵn tài nguyên hình ảnh và âm thanh để tiện cho người chơi, việc tải xuống đồng nghĩa bạn chấp thuận tuyên bố này. Vui lòng không sử dụng tài nguyên vào mục đích ngoài dự án hoặc **tái phân phối riêng lẻ**. Xem toàn bộ điều khoản tại [NOTICE.md](../NOTICE.md).
> - Nếu chủ sở hữu bản quyền cho rằng dự án xâm phạm quyền lợi của mình, vui lòng liên hệ qua Issue, chúng tôi sẽ **xóa bỏ ngay lập tức** các nội dung liên quan.
> - Dự án được cung cấp theo «nguyên trạng», **không kèm bất kỳ bảo đảm nào**, người dùng tự chịu rủi ro khi sử dụng.

Giấy phép của Node.js tích hợp (MIT) và các thành phần bên thứ ba khác được ghi trong [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md) và
`node\LICENSE-node.txt` (giấy phép riêng của `node.exe`, trích ra từ cùng gói lưu trữ chính thức để phát hành kèm).

## 5. Câu hỏi thường gặp

| Triệu chứng | Cách xử lý |
|---|---|
| Nhấp đúp `.bat` rồi tắt phụt | Chạy `启动游戏.bat` trong cửa sổ dòng lệnh để xem báo lỗi, hoặc chạy thủ công `node\node.exe app\scripts\launch.mjs --no-setup` (`.bat` sẽ tạm dừng khi mã thoát khác 0). **Đừng bỏ `--no-setup`**: thiếu cờ này nó sẽ lên mạng chuẩn bị tài nguyên, và `PATH` chưa chắc đã có `node` |
| Báo không tìm thấy node | Gói di động phải có `node\node.exe`; nếu không có thì là gói `--no-node`, hãy tự cài Node 22/24 LTS |
| Cổng (port) đã bị chiếm | Tắt chương trình đang chiếm cổng 3000 (`node tools/doctor.mjs` sẽ chỉ ra là tiến trình nào), hoặc thêm `--port 3001` sau lệnh khởi động |
| Trình duyệt không tự mở | Truy cập thủ công `http://127.0.0.1:<cổng>`; `--no-open` / `SP_NO_BROWSER=1` sẽ tắt tự động mở trình duyệt |
| Bạn bè không kết nối được | Tường lửa chưa mở cho mạng riêng tư (Private network), hoặc không cùng dải mạng; dùng `node tools/doctor.mjs` để chẩn đoán (trong repo nguồn xem mục tường lửa của [DEPLOY.md](DEPLOY.md)) |
| Vào game hiện hộp thoại «Tải xuống thông tin tệp» | Đó là trình quản lý tải xuống như IDM / Thunder đang bắt mùi URL âm thanh chứ không phải game đang tải tệp. Phiên bản mới đã chuyển sang route `/media/…` không đuôi mở rộng (xem [PR #28](https://github.com/sganggs/Stronghold-Protocol/pull/28)), **lẽ ra không còn hiện nữa**; nếu vẫn hiện, hãy dán địa chỉ hiện lên vào Issue, hoặc thêm ngoại lệ trong trình tải xuống (như `http://127.0.0.1:3000/*`) hoặc tạm thoát nó khi chơi |
| Lần đầu vào game rất chậm | Mỗi người chơi cần tải vài chục MB tài nguyên (khi mở máy chủ trên chính máy mình thì là đọc từ ổ đĩa cục bộ), sau đó sẽ dùng bộ nhớ đệm của trình duyệt |
| Đóng gói trên Linux báo lỗi giải nén | GNU tar không đọc được zip: hãy cài `unzip` (hoặc dùng macOS / Windows để đóng gói trong phạm vi tài liệu cho phép) |

## 6. Ghi chú về bảo mật và dung lượng

* `node.exe` trong gói di động lấy từ bản phát hành chính thức của nodejs.org, chỉ được sao chép sau khi **đối chiếu sha256 được ghim cứng trong kho mã nguồn**, không hề chỉnh sửa;
  đồng thời trích `LICENSE` từ cùng tệp lưu trữ đó làm `node\LICENSE-node.txt` gửi kèm.
* Bên trong `app\` chỉ có các tệp được Git theo dõi + thư viện chạy + tài nguyên + manifest bàn cờ 3D; các tệp cục bộ bị `.gitignore` loại trừ
  (`.env`, `.claude/`, `scripts/service.env.cmd`, v.v.) không lọt vào gói.
* Trò chơi không ghi registry, không cài dịch vụ hệ thống; nội dung `启动游戏.bat` chỉ có vài dòng (chuyển code page sang UTF-8 → tìm `node\node.exe` →
  chạy `app\scripts\launch.mjs --no-setup`).
* Nếu muốn chạy thành dịch vụ Windows tự khởi động cùng hệ thống, dùng `scripts/install-service-windows.ps1` có sẵn trong repo (dành cho bản triển khai từ gói tổng hợp/mã nguồn, xem [DEPLOY.md](DEPLOY.md)).
