# Hướng dẫn triển khai (Deploy)

Mục tiêu: mở máy chủ lâu dài trên một máy mini Windows tại nhà để bạn bè chơi qua mạng LAN hoặc Internet công cộng. Phần macOS / Linux / Docker nằm ở phía sau.
Mọi câu lệnh đều thực thi tại thư mục gốc của dự án. Khi gặp sự cố, trước tiên hãy chạy `node tools/doctor.mjs` (chẩn đoán chỉ đọc).

## 0. Yêu cầu tài nguyên

| Hạng mục | Mô tả |
|---|---|
| CPU máy chủ | Trận đấu được mô phỏng ngay trong trình duyệt của từng người chơi (DESIGN §14), máy chủ phụ trách vòng đấu, kinh tế và xác thực; số đo ở chế độ gốc là: **khoảng 1 ms CPU mỗi phòng cho mỗi vòng tác chiến**. Chiến trường của đồng đội AI / người chơi mất kết nối do máy chủ mô phỏng: khi bắt đầu tác chiến, 3 chiến trường AI tốn khoảng 0.2–0.5 s CPU trên máy phát triển, trên máy mini có thể mất vài giây (được chia thành các lát nhỏ 8 ms nên không làm đơ các phòng khác). `SP_VERIFY=all` sẽ tính toán lại từng chiến trường người chơi thật, làm CPU tăng rõ rệt, máy mini nên giữ `off` hoặc `sample`. Việc thử nghiệm đội hình (rehearsal) của AI cũng tiêu tốn CPU; phòng bản gốc có thể đặt `SP_BOT_REHEARSAL=host` để trình duyệt của chủ phòng tính hộ (xem bên dưới). |
| Bộ nhớ máy chủ | Lúc nhàn rỗi khoảng 100 MB, mỗi trận đấu đang diễn ra tăng thêm vài MB. |
| Mạng | Trong trận 4 người, máy chủ gửi xuống khoảng 0.25 MB mỗi vòng (đo thực tế theo DESIGN §14; từ bản 0.2.6 các gói WebSocket từ 1 KB trở lên được nén bằng permessage-deflate, đo thực tế một trận Độc lập giảm lưu lượng thông điệp từ máy chủ từ 173 KB xuống 60 KB, còn khoảng một phần ba). Khi vào game lần đầu, trình duyệt cần tải hình ảnh / mô hình Spine / âm thanh cần thiết từ máy chủ (tải theo nhu cầu, sau đó dùng bộ nhớ đệm trình duyệt), nếu băng thông đường hầm công cộng nhỏ thì lần đầu sẽ hơi chậm. Từ 0.2.6, sau khi khởi động máy chủ sẽ tính mã băm nội dung cho tài nguyên ở chế độ nền (lần đầu mất khoảng 1–20 giây tùy máy và ổ cứng; các lần sau chỉ kiểm tra kích thước và thời gian sửa đổi), mỗi địa chỉ trong danh sách tài nguyên gửi xuống đều kèm mã băm: trình duyệt lưu cache hình ảnh, mô hình và âm thanh trong một năm, nên sau khi cập nhật máy chủ, giải nén lại hoặc dựng lại Docker, người chơi chỉ phải tải lại những tệp thực sự thay đổi nội dung. Mã băm được lưu tại `.cache/asset-hashes.json`, xóa đi sẽ tính lại; khi thư mục không ghi được (ví dụ container chỉ đọc) thì chỉ tính trong RAM. |
| Ổ đĩa | Tài nguyên khoảng 720 MB (`public/assets`, gồm khoảng 65 MB lồng tiếng Trung, 85 MB tiếng Nhật, 71 MB tiếng Anh, 80 MB tiếng Hàn và 18 MB ngôn ngữ bản địa của các Cán viên) + thư viện phụ thuộc khoảng 125 MB (`node_modules`; gói tổng hợp chỉ kèm thư viện vận hành, khoảng 65 MB); tùy chọn trích xuất cục bộ thêm khoảng 40 MB (`.venv-extract`) + khoảng 330 MB (texture, cảnh quan chính thức từng chiến trường và hiệu ứng chiến đấu chính thức, xem Mục 6). Gói đầy đủ sau khi giải nén khoảng 1.16 GB. |
| Thiết bị người chơi | Trình duyệt hiện đại hỗ trợ WebGL (Chrome / Edge / Firefox / Safari bản mới nhất), máy tính hoặc điện thoại / máy tính bảng (màn hình ngang). Thiết bị yếu có thể hạ chất lượng đồ họa trong Cài đặt hoặc truy cập `/?board=2d`. |

Phòng và trận đấu chỉ tồn tại trong RAM, không có cơ sở dữ liệu hay lưu trữ ván đấu. Khởi động lại máy chủ sẽ kết thúc mọi trận đang diễn ra (bao gồm cả trận Mô phỏng độc lập vốn có thể quay lại tiếp tục trong vòng 24 giờ sau khi mất kết nối). Các plugin tự cài hoặc tự tạo, `plugins/config.json` và khóa xưởng (workbench key) được lưu trên đĩa, vui lòng sao lưu `plugins/` khi cần.

**Chủ phòng hỗ trợ thử nghiệm đội hình cho AI (tùy chọn):** Khi biến môi trường `SP_BOT_REHEARSAL` không đặt hoặc đặt là `server`, việc thử nghiệm đội hình của AI vẫn chạy trên máy chủ (mặc định). Khi đặt là `host`, trong Giai đoạn chuẩn bị, trình duyệt của chủ phòng hiện tại sẽ dùng module Worker cùng nguồn (`/js/battle/rehearsalWorker.js`, không vẽ đồ họa, không dùng `eval`) để so sánh vài đội hình của đồng đội AI, chỉ gửi lại số thứ tự được chọn; máy chủ dùng thẳng kết quả đó mà không tính lại. Nếu chủ phòng mất kết nối, đổi người, gặp lỗi, trả lời không hợp lệ hoặc quá thời gian (mặc định 3 giây), máy chủ tự tính lại trên cùng tập ứng viên đó. Nếu giai đoạn chuẩn bị kết thúc trước thì hủy thử nghiệm và giữ đội hình mặc định, không kéo dài vòng. Tác chiến chính thức và chế độ «AI ủy thác» của người chơi thật không bị ảnh hưởng. Phòng bật plugin thay đổi lối chơi không đi theo luồng này: trận đấu nằm trong tiến trình riêng của tổ hợp nội dung nên vẫn do máy chủ tính, tránh trình duyệt dùng sai gói dữ liệu hoặc vượt hạn mức script. Khi không có chủ phòng khả dụng cũng không giảm tải được cho máy chủ. Trình duyệt sẽ tính toán nhiều hơn một chút, thời gian phụ thuộc vào thiết bị chủ phòng và cục diện. Giao diện này (tác vụ, chỉ số đáp án, timeout, quay về máy chủ) sau này có thể thay bằng tính toán cục bộ hoặc bên ngoài; phiên bản hiện tại không tạo yêu cầu mạng ra bên ngoài.

**AI bên ngoài (hiện chỉ có ở nhánh phát triển, không phát hành kèm gói release):** Ngày 2026-10-23, người bảo trì quyết định rằng trước khi tỷ lệ thắng ở độ khó Tối Thượng (Abyss) của ghế mô hình ngôn ngữ tiệm cận 100%, AI bên ngoài và chế độ cố vấn sẽ không được đưa vào gói phát hành, gói cập nhật và Docker image (§35.66). Máy chủ trong gói phát hành khi gặp `SP_BOT_STRATEGY=external`, `external` trong `SP_BOT_STRATEGY_SEATS`, `SP_EXTERNAL_AI_*` hoặc `SP_LLM_*` sẽ không sập, không kết nối ra ngoài, bỏ qua các thiết lập này, dùng AI tích hợp sẵn và ghi một dòng nhật ký. AI tích hợp sẵn và khung chiến lược #673 vẫn đi kèm gói như bình thường. Nhánh phát triển chạy từ mã nguồn vẫn có thể cấu hình theo
[Hướng dẫn kết nối cho chủ máy chủ](EXTERNAL_AI_ZH.md) và [External AI API](EXTERNAL_AI.md); chương trình cục bộ có quyền hạn của máy chủ và dịch vụ bên thứ ba có thể thấy góc nhìn của ghế đó, hãy tự chọn dịch vụ đáng tin cậy.


## 1. Máy mini Windows: Từng bước một

### 1.1 Cài đặt & Khởi chạy lần đầu

1. Cài đặt Node.js 22 LTS và Git (trong PowerShell hoặc «Terminal»; nếu dùng gói tổng hợp bên dưới thì không cần Git):
   ```powershell
   winget install OpenJS.NodeJS.LTS
   winget install Git.Git
   ```
   Cài xong hãy **đóng và mở lại** terminal, `node -v` phải hiển thị v22 trở lên (LTS trên winget hiện là v24.x, vẫn dùng được bình thường). Nếu không có winget, tải bản cài đặt từ <https://nodejs.org/zh-cn/download> và <https://git-scm.com/download/win>.
2. Tải về, chọn một trong ba cách. Nên đặt trong một thư mục cố định, ngắn gọn và **không nằm trong phạm vi đồng bộ của OneDrive**, ví dụ `C:\Stronghold-Protocol`:
   - **Gói đầy đủ (Khuyên dùng)**: Tải bản `Stronghold-Protocol-v<phiên_bản>.zip` mới nhất tại trang [Releases](https://github.com/sganggs/Stronghold-Protocol/releases) của kho mã nguồn (khoảng 800 MB, giải nén ra khoảng 1.16 GB; đã bao gồm thư viện chạy, thư viện frontend và toàn bộ tài nguyên, gồm lồng tiếng Cán viên tiếng Trung, Nhật, Anh, Hàn, bản địa và các tài nguyên client cục bộ như bàn cờ 3D chính thức, cảnh quan chính thức từng chiến trường, hiệu ứng chiến đấu chính thức), giải nén rồi đặt thư mục `Stronghold-Protocol` bên trong vào vị trí trên. Không cần Git, khởi động lần đầu cũng không cần tải thêm tài nguyên. Bản quyền tài nguyên thuộc Shanghai Hypergryph / Yostar, chỉ dùng phi thương mại, xem [NOTICE.md](../NOTICE.md).
   - **Gói rút gọn (Lite)**: Tải `Stronghold-Protocol-v<phiên_bản>-lite.zip` ở cùng trang (khoảng 25 MB). Mã nguồn, thư viện chạy và thư viện frontend giống hệt gói đầy đủ, nhưng không kèm tài nguyên: hình ảnh, mô hình Spine, âm thanh (gồm toàn bộ lồng tiếng Cán viên), phông chữ, biểu cảm và ảnh hướng dẫn «Cách chơi» sẽ được setup tải từ mirror công khai khi khởi động lần đầu (khoảng 720 MB, có thanh tiến độ, hỗ trợ tải tiếp khi gián đoạn; cách thiết lập mirror xem mục «Tải qua mirror nội địa» bên dưới). Các tài nguyên client cục bộ như bàn cờ 3D chính thức cần trích xuất từ client trên máy, hoặc chép từ gói đầy đủ cùng phiên bản (Mục 6). Phù hợp khi không tiện tải tệp lớn hoặc muốn tải trước một gói nhỏ; cách đặt thư mục giống gói đầy đủ.
   - **Mã nguồn**:
     ```powershell
     git clone https://github.com/sganggs/Stronghold-Protocol.git C:\Stronghold-Protocol
     ```
3. Nhấp đúp `C:\Stronghold-Protocol\scripts\start-windows.bat`. Lần đầu sẽ thực hiện: cài thư viện phụ thuộc (`npm ci`; gói tổng hợp đã có sẵn nên bỏ qua) → sao chép thư viện frontend (gói tổng hợp đã có nên bỏ qua) → tải khoảng 550 MB tài nguyên (gói đầy đủ đã có nên bỏ qua; gói rút gọn và mã nguồn tải ở bước này, hiện tiến độ, ngắt giữa chừng chạy lại sẽ tải tiếp) → nếu phát hiện client Arknights trên máy sẽ hỏi có trích xuất texture chính thức hay không (có thể bỏ qua) → khởi động máy chủ và mở trình duyệt.
4. Cửa sổ sẽ in ra địa chỉ để bạn bè truy cập, ví dụ `http://192.168.1.23:3000`. Dùng thiết bị khác mở địa chỉ đó để xác nhận vào được. Đóng cửa sổ là dừng máy chủ.

Các lệnh thủ công tương đương: `npm ci`, `node tools/setup.mjs`, `npm start`.

**Bảng dữ liệu chính thức cần cho plugin (0.3.1):** Cả gói đầy đủ và gói rút gọn đều không tích hợp sẵn cache excel chính thức. Chỉ khi Forge import cần suy diễn Cán viên chính thức nằm ngoài danh sách có sẵn,
hoặc setup (bao gồm kiểm tra thiếu mục khi khởi động và trước khi cập nhật) phát hiện plugin đã cài có tham chiếu tới các Cán viên loại này, công cụ mới tải bổ sung vào
`.cache/gamedata/excel/` các tệp `character_table.json`, `skill_table.json`, `range_table.json`,
`uniequip_table.json`, `battle_equip_table.json`, `activity_table.json` (ước tính khoảng 50 MB chưa nén; nhật ký sẽ liệt kê các bảng thiếu, kích thước và lý do).
Nguồn giống với bảng lồng tiếng: bản sao dữ liệu chính thức zh_CN của Kengxxiao/ArknightsGameData, nguồn gốc → jsDelivr, tuân theo các tùy chọn nguồn và proxy bên dưới.
Bảng đã có sẽ không tải lại, chỉ `--refresh-index` mới lấy lại; chỉ ghi nguyên tử (atomic write) sau khi vượt qua kiểm tra JSON, cấu trúc bảng và kích thước.
`--check`, `--no-assets` không tải các bảng này; bổ sung `--offline` / `--no-network` tương đương `--check` chỉ đọc, toàn bộ setup không kết nối mạng.
Tải thất bại hoặc bị từ chối không làm tắc setup / import: báo cáo import vẫn ghi rõ Cán viên bị bỏ qua và lý do, còn bước dò tìm hình ảnh / hiệu ứng cho các mục thiếu bảng vẫn giữ cơ chế dự phòng như cũ.
Việc tải bảng không đồng nghĩa đồng ý trích xuất mỹ thuật, trích xuất tài nguyên client vẫn chọn riêng theo Mục 6. Sảnh, trận đấu và client game sẽ không tự tải các bảng này.
Quy tắc và giới hạn xem [§34.33](history/0.3.1.md#3433-official-tables-for-plugin-operators-outside-the-roster-downloaded-when-needed) (quyết định ngày 2026-10-17 của người bảo trì).

#### Tải qua mirror nội địa (Trung Quốc)

Mặc định Setup sử dụng «Nguồn gốc GitHub → jsDelivr», không truy vấn IP công cộng và không gửi yêu cầu tới gh-proxy.com. Khi tải từ GitHub thất bại, nó sẽ gợi ý cách bật mirror thủ công; chỉ hiển thị gợi ý chứ không tự động chuyển sang proxy bên thứ ba.

Cách dùng mirror là thêm `https://gh-proxy.com/` vào trước liên kết GitHub đầy đủ, ví dụ:

```text
https://gh-proxy.com/https://raw.githubusercontent.com/OWNER/REPO/BRANCH/file.png
```

Sau khi bật thủ công, thứ tự ưu tiên là «Mirror tiền tố → Nguồn gốc → jsDelivr». Chỉ mục, hình ảnh, Spine, âm thanh và phông chữ đều dùng quy tắc này (nhánh âm thanh voice bỏ qua jsDelivr). Mirror là proxy bên thứ ba; hiện tại chỉ kiểm tra định dạng và kích thước, chưa kiểm tra mã băm nội dung, hãy tự cân nhắc mức độ tin cậy trước khi bật. Thư viện npm / pip không dùng tiền tố GitHub.

```powershell
node tools/setup.mjs --asset-source=mirror  # Bật thủ công ưu tiên mirror nội địa
node tools/setup.mjs --asset-source=direct  # Mặc định: chỉ dùng nguồn gốc và jsDelivr, không dùng proxy tiền tố
$env:SP_ASSET_SOURCE = 'mirror'             # Cũng có thể bật tường minh bằng biến môi trường
```

`node tools/fetch-assets.mjs` cũng hỗ trợ `--asset-source=direct|mirror`. Tham số dòng lệnh được ưu tiên hơn `SP_ASSET_SOURCE`. Tiền tố mirror mặc định là `https://gh-proxy.com/`, có thể chỉ định tiền tố HTTPS khác qua `SP_GITHUB_PROXY`; chỉ cấu hình tiền tố sẽ không tự bật mirror. Đặt `SP_GITHUB_PROXY` thành chuỗi rỗng (hoặc toàn khoảng trắng) sẽ tắt hoàn toàn proxy tiền tố ngay cả khi đã chọn chế độ `mirror`; không đặt biến này khác với đặt rỗng tường minh — trường hợp trước dùng tiền tố mặc định. Một số phiên bản Windows PowerShell coi giá trị rỗng là xóa biến, có thể đặt `$env:SP_GITHUB_PROXY = ' '` hoặc dùng `--asset-source=direct` để tắt rõ ràng. Tiền tố chỉ áp dụng cho liên kết tải GitHub và không thêm trùng lặp.

Mỗi URL chỉ thử qua mirror một lần, timeout header phản hồi là 8 giây, phần thân phản hồi có timeout nhàn rỗi riêng, lỗi là chuyển ngay sang nguồn gốc. Gặp 3 lỗi mạng, lỗi HTTP hoặc nội dung không hợp lệ liên tiếp sẽ tắt mirror trong suốt lần chạy đó, áp dụng chung cho các bước chỉ mục, tài nguyên và phông chữ sau đó; các yêu cầu mirror đang chạy dở cũng bị hủy và chuyển sang nguồn dự phòng. Một lần thành công sẽ đặt lại bộ đếm lỗi liên tiếp về 0; mã 404 / 410 là tài nguyên không tồn tại, không kích hoạt cầu chì ngắt mạch. Chạy lại script sẽ thử lại mirror đã bật thủ công. Cơ chế thử lại nguồn gốc, bỏ qua tệp đã có và bảo vệ chống thu hẹp manifest từ bản 0.1.1 vẫn giữ nguyên.

Các texture bổ sung của Spine được suy ra từ lịch sử tải xuống cũng sẽ chọn lại nguồn theo thiết lập lần này, sau khi tắt mirror sẽ không tiếp tục dùng địa chỉ proxy cũ.

### 1.2 Tường lửa

- Lần khởi chạy đầu tiên Windows sẽ hiện «Cảnh báo Bảo mật Windows»: hãy tích chọn **Mạng riêng tư (Private networks)** rồi bấm «Cho phép truy cập».
- Nếu không hiện thông báo hoặc bấm nhầm, mở PowerShell với quyền **Quản trị viên (Administrator)** để thêm quy tắc (script tự khởi động bên dưới cũng sẽ tự thêm):
  ```powershell
  netsh advfirewall firewall add rule name="Stronghold Protocol" dir=in action=allow protocol=TCP localport=3000 profile=private,domain
  ```
- Nếu mạng ở nhà đang bị nhận là «Mạng công cộng (Public network)», Windows sẽ chặn kết nối đi vào. Hãy đổi sang Private (PowerShell quyền Quản trị viên; xem tên card mạng bằng `Get-NetConnectionProfile`):
  ```powershell
  Set-NetConnectionProfile -InterfaceAlias "以太网" -NetworkCategory Private
  ```
- `node tools/doctor.mjs` sẽ hiển thị quy tắc có tồn tại hay không, loại mạng của từng card và các địa chỉ mà bạn bè có thể dùng.

### 1.3 Cố định IP mạng LAN (Khuyên dùng)

Nếu IP máy chủ thay đổi, địa chỉ bạn bè đã lưu sẽ mất hiệu lực. Khuyên dùng tính năng «Cấp phát DHCP tĩnh / Giữ địa chỉ (Address Reservation)» trong trang quản trị **router** để gắn địa chỉ MAC của máy mini với một IP cố định (như `192.168.1.50`). Cũng có thể thiết lập thủ công trong Windows tại «Cài đặt → Mạng và Internet → Thuộc tính → Gán IP → Chỉnh sửa» (IP, Subnet mask, Gateway, DNS phải khớp với router và không trùng với thiết bị khác).

### 1.4 Tự động chạy ngầm khi bật máy

Trước tiên đóng cửa sổ `start-windows.bat` (tránh xung đột cổng), sau đó chạy lệnh sau trong thư mục dự án (sẽ tự xin quyền Quản trị viên):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\install-service-windows.ps1
```

Script này sẽ: chạy `tools/setup.mjs` một lần → ghi thiết lập vào `scripts\service.env.cmd` (đường dẫn `node.exe`, cổng, v.v.) → đăng ký tác vụ theo lịch **StrongholdProtocol** (chạy `scripts\run-server.cmd` dưới quyền SYSTEM sau khi bật máy 20 giây, không cần đăng nhập; tự khởi động lại sau 5 giây nếu máy chủ thoát) → thêm quy tắc tường lửa → khởi động ngay và hiển thị trạng thái. Nhật ký nằm tại `logs\server.log` (tự động xoay vòng khi vượt quá 10 MB).

| Nhu cầu | Tham số (thêm vào sau `powershell -ExecutionPolicy Bypass -File scripts\install-service-windows.ps1`) |
|---|---|
| Đổi cổng / thiết lập khác | `-Port 8080`, `-Verify sample`, `-Combat server`, `-BindHost 127.0.0.1` (chỉ dùng cho reverse proxy) |
| Mở cả cho mạng công cộng | `-AllowPublicNetwork` (thường không cần; có thể cần nếu card mạng Tailscale bị nhận là mạng công cộng) |
| Xem trạng thái và log gần đây | `-Status` |
| Khởi động lại (sau khi cập nhật code) | `-Restart` |
| Dừng | `-Stop` (lần bật máy sau vẫn tự chạy) |
| Gỡ bỏ | `-Uninstall` (xóa tác vụ theo lịch, quy tắc tường lửa và `service.env.cmd`) |

Nên tắt chế độ ngủ (Sleep) để máy mini không tự ngủ khi không có người thao tác: `powercfg /change standby-timeout-ac 0`.

<details>
<summary>Phương án thay thế: Đăng ký thành Windows Service thực thụ bằng NSSM</summary>

```powershell
winget install NSSM.NSSM            # hoặc tải từ https://nssm.cc
nssm install StrongholdProtocol "C:\Program Files\nodejs\node.exe" server\index.js
nssm set StrongholdProtocol AppDirectory C:\Stronghold-Protocol
nssm set StrongholdProtocol AppEnvironmentExtra PORT=3000 HOST=::
nssm set StrongholdProtocol AppStdout C:\Stronghold-Protocol\logs\server.log
nssm set StrongholdProtocol AppStderr C:\Stronghold-Protocol\logs\server.log
nssm start StrongholdProtocol
```

Quy tắc tường lửa vẫn cần thêm thủ công theo mục 1.2. Chỉ chọn một trong hai cách.
</details>

### 1.5 Cập nhật

```powershell
cd C:\Stronghold-Protocol
powershell -ExecutionPolicy Bypass -File scripts\install-service-windows.ps1 -Stop   # Nếu có cài tự khởi động
git checkout -- data/assets.json    # Manifest tài nguyên do setup tạo lại, khôi phục trước để tránh xung đột khi git pull
git pull
npm ci
node tools/setup.mjs                # Tải bù các tài nguyên mới thêm (tệp đã có sẽ bỏ qua)
powershell -ExecutionPolicy Bypass -File scripts\install-service-windows.ps1 -Restart
```

Nếu không cài tự khởi động, bước cuối đổi thành nhấp đúp lại `start-windows.bat`.

#### Trường hợp cài bằng gói tổng hợp: Gói cập nhật (Update Pack)

Từ bản 0.2.1, ngoài gói đầy đủ và gói rút gọn, mục Releases của mỗi phiên bản còn có gói cập nhật `Stronghold-Protocol-v<phiên_bản>-update.zip`: chỉ chứa các tệp thay đổi so với các phiên bản cũ được liệt kê trong ghi chú phát hành (chương trình, dữ liệu, thư viện chạy và tài nguyên đã đổi), thường chỉ vài MB. Nó dùng để nâng cấp thư mục đã cài từ gói đầy đủ hoặc gói rút gọn từ bản 0.2.0 trở đi (các phiên bản được hỗ trợ ghi trong ghi chú Releases); cài mới hoàn toàn, bản 0.1.x và gói mã nguồn «Download ZIP» của GitHub hãy dùng gói đầy đủ hoặc gói rút gọn, còn bản `git clone` dùng `git pull` như trên.

```powershell
cd C:\Stronghold-Protocol
powershell -ExecutionPolicy Bypass -File scripts\install-service-windows.ps1 -Stop   # Nếu có cài tự khởi động; nếu không thì đóng cửa sổ máy chủ
Expand-Archive -Force <thư_mục_tải>\Stronghold-Protocol-v<phiên_bản>-update.zip C:\  # Giải nén vào thư mục cha của thư mục cài đặt, gộp vào C:\Stronghold-Protocol và ghi đè tệp trùng tên
powershell -ExecutionPolicy Bypass -File scripts\install-service-windows.ps1 -Restart
```

Nếu không cài tự khởi động, bước cuối đổi thành nhấp đúp `start-windows.bat`. Cũng có thể mở tệp zip trong File Explorer, sao chép toàn bộ nội dung bên trong thư mục `Stronghold-Protocol` vào thư mục cài đặt và chọn «Thay thế các tệp trong đích». Trên macOS / Linux: sau khi dừng máy chủ, chạy `unzip -o Stronghold-Protocol-v<phiên_bản>-update.zip -d <thư_mục_cha_của_thư_mục_cài_đặt>` (tên thư mục cài đặt là `Stronghold-Protocol`); không dùng Finder để kéo thả vì nó sẽ thay thế nguyên cả thư mục trùng tên.

Khi khởi động (nhấp đúp chạy, `npm start`, tác vụ tự khởi động, NSSM / systemd đều giống nhau), máy chủ sẽ hoàn tất cập nhật trước: đối chiếu toàn bộ tệp chương trình theo `MANIFEST.json` (mã nguồn, dữ liệu, thư viện chạy, thư viện frontend và tài liệu hướng dẫn; tài nguyên do setup quản lý nên không nằm trong đó), xóa các tệp cũ không còn dùng ở bản mới được liệt kê trong `UPDATE.json` (chỉ xóa tệp có nội dung giống hệt lúc bản cũ phát hành: tệp tự sửa, gói nội dung tự cài, `logs`, `.cache` đều không bị đụng tới), sau đó đổi tên `UPDATE.json` thành `.update-applied.json` rồi khởi động bình thường, trong log sẽ có dòng «Đã cập nhật lên v<phiên_bản>».

- **Thư mục không đúng phiên bản tương ứng với gói cập nhật** (ví dụ 0.1.x, giải nén thiếu, hoặc tệp chương trình đã bị sửa): máy chủ **không khởi động**, báo lỗi «Gói cập nhật này chỉ có thể ghi đè lên bản cài đặt gói tổng hợp từ v0.2.0 … (phát hiện N tệp không khớp hoặc thiếu so với v<phiên_bản>)» và nêu ví dụ vài tệp (với bản tự khởi động có thể xem trong log khi chạy `-Status`). Chạy lẫn lộn tệp cũ và mới rất dễ gây lỗi trông giống lỗi game nên thà không khởi động. Hãy tải gói đầy đủ để cài lại, hoặc giải nén lại trọn vẹn gói cập nhật một lần nữa rồi khởi động (`UPDATE.json` vẫn còn nên sẽ kiểm tra lại; trước lúc đó không xóa bất cứ thứ gì).
- Nếu chỉ có tài liệu hướng dẫn, tệp trong `scripts\` hoặc `tools\` không khớp: vẫn khởi động bình thường, log sẽ liệt kê các tệp đó. Nếu `UPDATE.json` bị hỏng: bỏ qua kèm thông báo, khởi động theo các tệp hiện có.
- **Bản cài từ gói rút gọn cũng dùng được**: phần chương trình giống hệt gói đầy đủ; gói cập nhật mang theo các tài nguyên đã sửa từ gói đầy đủ, phần tài nguyên còn lại vẫn do setup tải bù. Nếu gói cập nhật mang theo manifest tài nguyên client cục bộ mới (`data/local-assets.json`) mà máy này không có các tài nguyên tương ứng, khi khởi động sẽ nhắc: sao chép `public/assets/local/` từ gói đầy đủ cùng phiên bản (Mục 6), hoặc chạy `node tools/setup.mjs --local` để trích xuất, còn nếu không cần thì chỉ cần xóa `data/local-assets.json`.
- Gói cập nhật không kết nối mạng, không tự động cập nhật, tải thủ công từ Releases giống như gói đầy đủ. Dòng «Kiểm tra tệp MANIFEST.json» của `npm run doctor` luôn hiển thị toàn bộ tệp chương trình có khớp với phiên bản này hay không (thư mục mã nguồn không có tệp này nên không kiểm tra).

Không dùng gói cập nhật cũng được: dừng máy chủ, giải nén gói tổng hợp phiên bản mới vào thư mục mới rồi khởi động từ đó (gói đầy đủ đã có sẵn tài nguyên; nếu cài tự khởi động thì chạy lại `install-service-windows.ps1` một lần trong thư mục mới). Nếu dùng gói rút gọn hoặc gói mã nguồn «Download ZIP» của GitHub: sau khi giải nén bản mới, sao chép `public\assets`, `public\fonts`, `.cache` và `data\local-assets.json` (nếu có) từ thư mục cũ sang để tránh phải tải lại (setup sẽ chỉ tải bù các tài nguyên mới thêm).

### 1.6 Bảo trì theo lịch (Trước khi cập nhật)

Cập nhật cần khởi động lại máy chủ, mà khởi động lại sẽ kết thúc các trận đấu đang diễn ra. `scripts/maintenance.mjs` (cũng có thể dùng `npm run maintenance -- …`) đảm nhiệm việc thông báo cho người chơi, ngừng mở trận mới và dừng máy chủ sau khi mọi trận đã kết thúc; bản thân nó không cập nhật hay khởi động bất cứ thứ gì.

**Máy chủ khởi động thủ công từ mã nguồn:** Một dòng lệnh trong mục «Cập nhật máy chủ đang chạy» của README là đủ thực hiện toàn bộ quy trình:
`npm run maintenance -- --close --stop-when-idle --back-in 20 --wait && git checkout -- data/assets.json && git pull && npm ci && scripts/start.sh`.

**Toàn bộ tùy chọn** (có thể dùng chung, mỗi lần chạy sẽ xếp chồng lên thiết lập hiện có):

```powershell
node scripts/maintenance.mjs --status            # Các trận đang chạy, phòng, số người chơi và thiết lập bảo trì hiện tại (--json cho script dùng)
node scripts/maintenance.mjs --in 15             # Trên cùng màn hình mọi người chơi hiện đếm ngược «Máy chủ sẽ bảo trì sau 14:59»
node scripts/maintenance.mjs --at 21:30          # Hoặc chỉ định thời điểm cụ thể (giờ máy chủ; nếu đã qua thì tính sang ngày mai)
node scripts/maintenance.mjs --close             # Từ giờ không thể bắt đầu mô phỏng mới, các trận đang chạy vẫn đánh xong bình thường (--open để hủy)
node scripts/maintenance.mjs --stop-when-idle    # Tự động dừng máy chủ khi không còn trận nào đang chạy, chỉ có hiệu lực một lần (--keep-running để hủy)
node scripts/maintenance.mjs --back-in 20        # Thời gian bảo trì dự kiến báo cho người chơi (hoặc --back-at 21:45)
node scripts/maintenance.mjs --message "Cập nhật 0.2.3"   # Thêm một dòng chữ vào thanh thông báo của người chơi (--message "" để xóa)
node scripts/maintenance.mjs --wait              # Đợi cho đến khi máy chủ thực sự dừng (cần đi kèm --stop-when-idle)
node scripts/maintenance.mjs --cancel            # Hủy toàn bộ, thanh thông báo biến mất
```

- **Người chơi** sẽ thấy thanh thông báo ở đầu mọi giao diện: đồng hồ đếm ngược, «Sau khi trận hiện tại kết thúc máy chủ sẽ khởi động lại», «Tạm ngừng bắt đầu mô phỏng mới», thời gian dự kiến bảo trì và dòng chữ của bạn. Yêu cầu bắt đầu mô phỏng sẽ bị từ chối kèm lý do. Các trận đang chạy không bị ngắt ngang, và khi đếm ngược về 0 cũng không tự làm gì. Khi máy chủ dừng, người chơi sẽ thấy «Máy chủ đang khởi động lại, dự kiến phục hồi lúc 21:45», trang web sẽ chờ kết nối lại và tự nối lại ngay khi máy chủ mở lại.
- Nhấn **Ctrl+C** trong cửa sổ máy chủ là cách dừng bình thường và sạch sẽ. Nếu đang có trận diễn ra, lần bấm đầu sẽ nhắc trước (bấm lần nữa trong vòng 10 giây mới dừng); tín hiệu dừng từ trình quản lý dịch vụ (SIGTERM) sẽ không bị trì hoãn.
- **Hãy dùng `--close --stop-when-idle`**, đừng nhìn `--status` rồi tự dừng thủ công: giữa lúc bạn kiểm tra và lúc bấm Ctrl+C có thể đã có người mở trận mới, còn bản thân máy chủ kiểm tra và dừng trong cùng một bước nguyên tử. Nếu không thêm `--close`, các trận mở mới liên tục sẽ khiến máy chủ không bao giờ dừng.
- **Việc khởi động lại** phụ thuộc vào cách bạn chạy máy chủ: máy chủ chạy thủ công cần bạn tự khởi động lại (dòng lệnh trong README làm tự động); tác vụ tự khởi động và NSSM sẽ tự khởi động lại; `Restart=always` của systemd sẽ khởi động lại, nhưng **`Restart=on-failure` thì không**, vì mã thoát khi dừng lúc nhàn rỗi là 0. Nếu dịch vụ khởi động lại trước khi bạn cập nhật tệp thì nó sẽ chạy lại **phiên bản cũ**: khi chạy dưới dạng dịch vụ, hãy cập nhật tệp trước rồi mới khởi động lại dịch vụ (mục 1.5, `install-service-windows.ps1 -Restart`), đừng dùng dòng lệnh trong README vì nó sẽ mở thêm một máy chủ nữa.
- **Thông báo:** `scripts/announce.mjs` vẫn dùng cho các thông báo một lần; khởi động lại theo lịch hãy dùng script này.
- Thiết lập chỉ có hiệu lực một lần: khi máy chủ dừng sẽ xóa `logs/maintenance.json`; tệp được ghi khi máy chủ không chạy sẽ bị bỏ qua (và xóa đi). Trên VPS hãy chạy bằng user của dịch vụ (`sudo -u stronghold node scripts/maintenance.mjs …`).

**Dành cho script và công cụ riêng của bạn.** Các giao diện sau là ổn định (mọi thay đổi sẽ được cân nhắc kỹ và ghi vào CHANGELOG):
- `logs/maintenance.json`: `{ "createdAt": mili_giây, "at": mili_giây|null, "closed": boolean, "stopWhenIdle": boolean, "backIn": phút|null, "backAt": mili_giây|null, "message": chuỗi|null }`. Tự ghi tệp này có tác dụng giống như chạy script; máy chủ đọc trong vòng khoảng 2 giây và chỉ nhận tệp có `createdAt` muộn hơn thời điểm khởi động của chính nó.
- `GET /healthz`: `matches`, `rooms`, `humans`, `uptimeSec`, cùng `maintenance` (các trường trên bỏ `createdAt`, hoặc `null`).
- `node scripts/maintenance.mjs --status --json`: `{ "file": …, "server": <chính là nội dung /healthz> | null }`.
- Mã thoát của `--wait`: `0` đã dừng, `1` không có máy chủ phản hồi (chưa thay đổi gì), `3` trong lúc chờ máy chủ lại được khởi động lại (do trình quản lý dịch vụ; không nên tiếp tục), `130` bị ngắt (thiết lập bảo trì vẫn giữ nguyên).
- Mã thoát của máy chủ sau khi dừng lúc nhàn rỗi là 0.

Văn bản thông thường của script và câu chữ trên thanh thông báo cho người chơi là để người đọc nên có thể thay đổi. Công cụ của chúng tôi không tự chạy `git pull` và không sửa cấu hình dịch vụ của bạn; nếu muốn phát triển thêm dựa trên chúng, hãy bắt đầu từ `server/maintenance.js` (phía máy chủ), `public/js/ui/maintenance.js` (thanh thông báo) và `docs/design/network.md` (thông điệp `sys.maintenance`).

### 1.7 Thông báo cập nhật thời gian thực (Máy chủ lưu trữ, fork)

Biểu ngữ "Cập nhật" ở sảnh có thể thay đổi mà không cần phát hành phiên bản mới. Một tệp thông báo chứa tất cả ngôn ngữ; máy chủ gửi nó tới từng người chơi, người chơi đang trực tuyến sẽ thấy trong khoảng 10 giây mà không cần tải lại trang.

```bash
sudo -u stronghold node scripts/news.mjs set news.json   # Kiểm tra và đăng
sudo -u stronghold node scripts/news.mjs check news.json # Chỉ kiểm tra, không ghi
sudo -u stronghold node scripts/news.mjs show            # Nội dung đang hiển thị
sudo -u stronghold node scripts/news.mjs clear           # Khôi phục biểu ngữ mặc định của phiên bản
```

- **Tệp:** `{ "id": "0.3.4-2", "langs": { "en": { "title": "…", "highlights": ["…"], "points": ["…"] }, "zh": { … }, "ja": { … }, "ko": { … }, "zh-TW": { … } } }`. `highlights` là các dòng tiêu đề in đậm, `points` là danh sách bên dưới. Ví dụ nhỏ xem `test/news.test.js`.
- **Ngôn ngữ:** Ngôn ngữ của trang, tiếp theo là ngôn ngữ dự phòng của nó, rồi tới `en` trong tệp; nếu không có cái nào thì hiển thị biểu ngữ đi kèm phiên bản.
- **Đóng biểu ngữ** sẽ ghi nhớ `id` của nó: một `id` mới sẽ hiện lại với tất cả mọi người; khi sửa lỗi chính tả mà giữ nguyên `id` thì không hiện lại.
- **Định dạng:** Văn bản thuần túy, cộng thêm các thẻ màu có sẵn của game: `<@ba.vup>Xanh dương</>`, `<@ba.vdown>Đỏ</>`, `<@ba.rem>Cam</>`, `<@autochess.green>Xanh bạc hà</>`, `<@autochess.gray>Xám</>`. Không hỗ trợ HTML và liên kết; nội dung khác giữ nguyên văn.
- **Kiểm tra** (một lần trước khi lệnh gửi đi, một lần trước khi máy chủ sử dụng): tối đa 32 KB, tiêu đề tối đa 60 ký tự, tối đa 8 dòng tiêu đề và 16 ý chính, mỗi mục tối đa 200 ký tự, không được chứa ký tự xuống dòng hoặc ký tự điều khiển. Tệp bị từ chối sẽ không làm thay đổi bất cứ thứ gì. Nếu sửa thủ công làm hỏng tệp trên máy chủ, máy chủ sẽ giữ lại bản thông báo hợp lệ trước đó (nhật ký máy chủ sẽ ghi rõ lý do).
- `logs/` được dùng chung giữa các thế hệ (generation) của máy chủ này, nên thông báo vẫn giữ hiệu lực sau khi khởi động lại và lên phiên bản mới cho đến khi bạn xóa nó.

## 2. Cho phép bạn bè ở ngoài mạng nội bộ tham gia

### 2.1 Tailscale / ZeroTier (Khuyên dùng cho máy mini gia đình)

Tạo một mạng LAN ảo: không cần IP công cộng, không cần chỉnh router, không phơi bày ra Internet.

- **Tailscale**: Cả chủ máy và bạn bè cài <https://tailscale.com/download> (Windows: `winget install Tailscale.Tailscale`) rồi đăng nhập. Khi bạn bè dùng tài khoản riêng của họ, hãy vào trang quản trị Tailscale để «Share» máy chủ này cho họ, hoặc mời họ vào tailnet của bạn. Bạn bè truy cập `http://<địa_chỉ_100.x.y.z_của_máy_chủ>:3000` (xem bằng `tailscale ip -4`; nếu bật MagicDNS cũng có thể dùng `http://<tên_máy_chủ>:3000`).
- **ZeroTier**: Tạo mạng tại <https://my.zerotier.com>, chủ máy và bạn bè cài client và tham gia cùng Network ID, tích duyệt thành viên trong trang quản trị; truy cập `http://<IP_ZeroTier_của_máy_chủ>:3000`.
- Nếu không kết nối được, chạy `node tools/doctor.mjs`: kiểm tra xem card mạng VPN có bị Windows nhận là «Mạng công cộng» không; nếu có, đổi sang Private theo mục 1.2 hoặc thêm `-AllowPublicNetwork` khi cài tự khởi động.

### 2.2 Đường hầm tạm thời cloudflared (Bạn bè không cần cài đặt gì)

```powershell
winget install --id Cloudflare.cloudflared      # macOS: brew install cloudflared
cloudflared tunnel --url http://localhost:3000
```

Gửi địa chỉ `https://xxxx.trycloudflare.com` được in ra cho bạn bè. Khi trang là https, client tự động chuyển sang `wss://`, không cần cấu hình gì; máy chủ sẽ nhận diện nguồn thật thông qua `CF-Connecting-IP` do đường hầm chuyển tiếp (`TRUST_PROXY=auto`). Đường hầm tạm thời mỗi lần chạy lại sẽ ra địa chỉ khác nhau và không có cam kết ổn định; nếu cần địa chỉ cố định hãy dùng tài khoản Cloudflare + tên miền riêng với «Named Tunnel».

**Địa chỉ truy cập cố định tiết kiệm rất nhiều lưu lượng**: Bộ nhớ đệm, cài đặt, thống kê và token khôi phục kết nối của trình duyệt đều được lưu tách biệt theo từng địa chỉ (tên miền hoặc IP + cổng). Hễ đổi địa chỉ, với người chơi đó sẽ là một trang web hoàn toàn mới: mỗi người vào game lại phải tải lại hình ảnh, mô hình và âm thanh một lần nữa (trận đầu khoảng 20–50 MB), cài đặt và thống kê cục bộ cũng không thấy nữa. Đường hầm tạm thời mỗi lần khởi động lại đều đổi tên miền, vì vậy khi mở lâu dài cho nhóm bạn cố định, nên dùng Named Tunnel, Tailscale (2.1) hoặc IP công cộng / IP LAN cố định (1.3) để mọi người luôn dùng chung một địa chỉ.

### 2.3 Mở cổng (Port Forwarding) trên router

Chỉ áp dụng khi bạn có **IPv4 công cộng** (nhiều nhà mạng dùng CGNAT nên không có IP công cộng, lúc này hãy dùng 2.1 / 2.2):

1. Trước tiên cố định IP LAN của máy chủ theo mục 1.3.
2. Trong mục «Virtual Server / Port Forwarding» của router: cổng ngoài 3000 (hoặc cổng bất kỳ) → nội bộ `IP_máy_chủ:3000`, giao thức TCP.
3. Bạn bè truy cập `http://<IP_công_cộng_của_bạn>:cổng_ngoài`.

Lưu ý: Trò chơi không có hệ thống tài khoản, ai biết địa chỉ đều có thể vào. Máy chủ có giới hạn số lượng theo từng mạng đối với kết nối từ Internet (mỗi mạng tối đa 64 kết nối, số phòng / trận đấu cũng có trần), nhưng vẫn khuyên tắt chuyển tiếp cổng khi không chơi hoặc ưu tiên dùng Tailscale.

### 2.4 Reverse Proxy và HTTPS (Khi có tên miền)

Bắt buộc triển khai ở **đường dẫn gốc của tên miền** (client dùng các đường dẫn tuyệt đối như `/data/`, `/vendor/`, `/ws`, không hỗ trợ gắn dưới đường dẫn con). Proxy cần chuyển tiếp nâng cấp WebSocket (đường dẫn `/ws`). Nên để máy chủ chỉ lắng nghe trên máy cục bộ: `HOST=127.0.0.1` (tự khởi động Windows: `-BindHost 127.0.0.1`).

**Caddy** (tự động xin chứng chỉ HTTPS, WebSocket không cần cấu hình thêm):

```caddy
game.example.com {
    reverse_proxy 127.0.0.1:3000
}
```

**Nginx**:

```nginx
map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}
server {
    listen 443 ssl http2;   # Nginx bản mới (từ 1.25.1) viết listen 443 ssl; và thêm một dòng http2 on;
    server_name game.example.com;
    ssl_certificate     /etc/letsencrypt/live/game.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/game.example.com/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 1h;      # Kết nối WebSocket dài hạn
    }
}
```

**HTTP/2**: Client gồm hàng trăm module script nhỏ (từ 0.2.0 khi vào trận tải khoảng 340 tệp), khi chơi qua Internet công cộng nên cấu hình proxy phục vụ qua HTTP/2: mọi module đi chung một kết nối, người chơi ở xa vào trận lần đầu sẽ nhanh hơn rõ rệt. Caddy mặc định bật HTTP/2; Nginx xem dòng `http2` ở trên. Bản thân máy chủ chỉ giao tiếp HTTP/1.1, chơi qua LAN hoặc cục bộ không bị ảnh hưởng. HTTP/2 tiết kiệm thời gian chờ khứ hồi (RTT) chứ không giảm số byte truyền tải.

**Nén dữ liệu**: Máy chủ tự nén script, stylesheet, dữ liệu và các tệp `.skel` / `.atlas` của Spine: dùng brotli nếu trình duyệt hỗ trợ (từ 0.2.6, mức chất lượng 5, nhanh và nhỏ hơn gzip: đo thực tế `.skel` nhỏ hơn khoảng 27%, JSON dữ liệu game nhỏ hơn khoảng 26%, thư viện frontend nhỏ hơn khoảng 14%, script nhỏ hơn khoảng 5%), ngược lại dùng gzip; hình ảnh và âm thanh vốn đã ở định dạng nén nên gửi nguyên bản. Trình duyệt chỉ khai báo hỗ trợ brotli trên trang HTTPS (và `localhost`), nên truy cập qua địa chỉ https của proxy hoặc tunnel sẽ dùng brotli, còn các địa chỉ dạng `http://192.168.x.x:3000` trong LAN dùng gzip. Proxy không cần bật nén thêm (`encode` của Caddy hay `gzip` của Nginx gặp phản hồi đã nén sẽ tự bỏ qua).

**Bộ nhớ đệm Cloudflare** (khi Named Tunnel hoặc tên miền riêng đi qua Cloudflare): Mặc định Cloudflare chỉ cache các phần mở rộng phổ biến; `.skel`, `.atlas` và đường dẫn âm thanh không đuôi `/media/…` không nằm trong số đó, khiến mọi yêu cầu đều dội về máy tính mở server. Trong «Cache Rules» trên bảng điều khiển Cloudflare, hãy thêm một quy tắc: khi Hostname là tên miền game của bạn và URI Path bắt đầu bằng `/assets/`, `/fonts/` hoặc `/media/` thì «Eligible for cache», Edge TTL chọn «Use cache-control header if present». Từ 0.2.6, địa chỉ trong danh sách tài nguyên có kèm mã băm nội dung (`/assets/~<mã_băm>/…`), máy chủ trả về `immutable` thời hạn một năm cho các địa chỉ này; tệp nào đổi nội dung sẽ đổi địa chỉ nên việc cache dài hạn là an toàn; không đưa `/data/`, trang HTML và script vào quy tắc này (chúng cần cập nhật theo máy chủ). Khi dùng cơ chế phân thế hệ không gián đoạn (zero-downtime generations), script, stylesheet, module `/shared/` và `/sim/` dưới `/_build/<thế_hệ>/` cũng mang `immutable` một năm (mỗi thế hệ là một commit, mỗi lần triển khai đều đổi mã mới), Cloudflare mặc định đã cache `.js` và `.css` và tuân thủ header này nên không cần thêm quy tắc cho chúng; chỉ một ít tệp loại khác của thế hệ đó (bản dịch `.json`, `.mjs` của thư viện frontend) mới cần quy tắc để giữ ở edge, còn phía trình duyệt vẫn cache bình thường. Lưu ý: việc cache công khai tài nguyên chính thức trên edge sẽ làm tăng nguy cơ bị khiếu nại, và lượng lớn tệp đa phương tiện cũng cần lưu ý Điều khoản dịch vụ của Cloudflare; nếu chỉ chơi nội bộ với bạn bè thì không cần thêm quy tắc này.

Lưu ý https / wss: khi mở trang qua https, client tự động kết nối `wss://cùng_tên_miền/ws`; qua http thì dùng `ws://`. Bản thân máy chủ chỉ cung cấp http, chứng chỉ SSL do proxy / tunnel phụ trách. Khi proxy nằm cùng máy hoặc trong mạng nội bộ với máy chủ, `TRUST_PROXY=auto` sẽ tin tưởng `X-Forwarded-For` / `X-Real-IP` từ nó; khi proxy nằm trên một máy khác ngoài Internet công cộng, hãy đặt `TRUST_PROXY=1` (đồng thời đảm bảo cổng game chỉ mở cho proxy).

### 2.5 Người chơi nhập tài nguyên có sẵn (Cần HTTPS)

> **（Nhánh fork）** Màn hình tiêu đề của nhánh này không có hai nút đó. Người chơi sử dụng **Cài đặt → Tải trước tài nguyên** (hoặc thẻ tải trước ở màn hình tiêu đề): nó tải tài nguyên từ chính máy chủ này, trong đó mục **Nhập zip** nhận tệp zip tải trước do chủ máy chủ cung cấp ở nơi khác. Dùng `npm run package:preload` (`tools/preload-pack.mjs`) để tạo tệp zip này: toàn bộ các tệp liệt kê trong danh sách tải trước được gộp thành một tệp zip duy nhất, bao gồm cả hiệu ứng chiến đấu chính thức đã trích xuất, khoảng 1.6 GB, không chia nhỏ; tự lưu trữ và chia sẻ liên kết. Khi nhập chỉ giữ lại các tệp có kích thước và mã SHA-1 khớp với danh sách tải trước của máy chủ này, phần còn lại tải như bình thường. Đoạn dưới mô tả các nút ở bản gốc (upstream).

Bên dưới khung đăng nhập ở màn hình tiêu đề có hai nút xếp cạnh nhau: «Tải toàn bộ tài nguyên» tải toàn bộ tài nguyên từ máy chủ này (mở cửa sổ là bắt đầu); «Nhập gói tài nguyên» đọc thư mục hoặc tệp zip sẵn có của người chơi để giảm truyền lại mỹ thuật trùng lặp. Mở cửa sổ nhập sẽ không gửi yêu cầu tài nguyên nào tới máy chủ và chưa bắt đầu tải; chỉ khi thực sự bắt đầu nhập, trình duyệt mới đọc ba bản danh sách tài nguyên từ máy chủ.

- Chỉ **HTTPS** hoặc **localhost** mới nhập được. Trình duyệt chỉ cung cấp Service Worker và Cache Storage khả dụng trong ngữ cảnh bảo mật (secure context). `http://IP_LAN:3000` vẫn chơi game bình thường và dùng được «Tải toàn bộ tài nguyên», nhưng không nhập được; lúc này tài nguyên tải về chỉ nằm được trong HTTP cache của trình duyệt (Chrome trên Windows tối đa khoảng 320 MB), không chứa nổi toàn bộ tài nguyên nên làm mới trang sẽ phải tải lại. Dưới HTTPS hoặc localhost, tài nguyên tải về cũng như tài nguyên nhập vào đều được lưu vào bộ nhớ trang web (site storage, #725). Bên dưới nút và trong cửa sổ nhập đều có giải thích lý do chứ không báo lỗi mù mờ.
- Thứ người chơi nhập là các tệp họ đã có sẵn: gói tài nguyên do người bảo trì cung cấp riêng `Stronghold-Protocol-v<phiên_bản>-assets.zip` (xem Mục 7, không nằm trên GitHub Releases), thư mục `public/assets` lấy từ setup, hoặc tệp zip bản phát hành đầy đủ. Các tệp qua kiểm tra sẽ lưu trên trình duyệt đó và tách riêng theo từng địa chỉ: đổi tên miền hoặc cổng sẽ phải nhập lại. Cả gói tài nguyên có khoảng 31.000 tệp, Chrome bản máy tính nhập mất khoảng 1–2 phút; tệp zip được đọc từng phần nên không nạp nguyên tệp vào RAM.
- Các tệp có SHA-256 khớp với danh sách của máy chủ sẽ không gửi yêu cầu tải tới máy chủ nữa. Toàn bộ mỹ thuật vào khoảng 1 GB (phần tải về khoảng 720 MB, cộng thêm cảnh quan và hiệu ứng chiến đấu chính thức trích xuất cục bộ); lượng người chơi thực sự dùng ở trận đầu tiên thường khoảng 20–50 MB. Việc nhập giúp tiết kiệm chính lượng byte vốn sẽ gửi đi từ máy của bạn. Tệp phiên bản cũ lệch mã băm sẽ bị từ chối và vẫn tải qua mạng.
- Quá trình nhập không đi qua máy chủ nên nhật ký máy chủ không thấy các tệp này. Service Worker chỉ trả lời các đường dẫn có mã băm nội dung dưới `/assets/`, `/fonts/`, `/media/`. Trang HTML, `/data/` và `/ws` vẫn đi qua mạng mỗi lần; trên máy chủ thông thường, script, stylesheet và `/sim/` cũng vậy. Khi dùng cơ chế phân thế hệ không gián đoạn (`scripts/generations.mjs`), trình duyệt cache script, stylesheet và `/sim/` của một thế hệ theo địa chỉ `/_build/<thế_hệ>/` trong một năm, chỉ sau khi triển khai mới (đổi sang địa chỉ mới) mới yêu cầu lại.

## 3. Docker

```bash
# A) Tải tài nguyên lúc build image (cần Internet, khoảng 720 MB)
docker build -t stronghold-protocol --build-arg FETCH_ASSETS=1 .
docker run -d --name stronghold -p 3000:3000 --restart unless-stopped stronghold-protocol

# B) Không đóng gói tài nguyên vào image: chạy node tools/setup.mjs trên máy chủ vật lý trước, rồi mount vào
docker build -t stronghold-protocol .
docker run -d --name stronghold -p 3000:3000 --restart unless-stopped \
  -v "$PWD/public/assets:/app/public/assets:ro" stronghold-protocol
```

Image được dựng từ mã nguồn (`git clone`), các gói tổng hợp trên Releases không chứa `Dockerfile`. Image dựa trên `node:22-alpine`, build nhiều giai đoạn (multi-stage), chỉ gồm các thư viện vận hành (bao gồm `ses@2.3.0` và `acorn@8.18.0`); `public/vendor` (gồm `ses.umd.js` / `acorn.mjs`) được tạo trong lúc build. Giai đoạn build sẽ xóa các tệp tích hợp AI bên ngoài / mô hình ngôn ngữ và ghi tệp `server/release-without-llm`, đồng nhất cổng kiểm soát với gói phát hành (§35.66): máy chủ trong image bỏ qua `SP_BOT_STRATEGY=external` và các biến liên quan, dùng AI tích hợp sẵn. `node_modules` là tệp thật nằm trong thư mục cài đặt của image chứ không phải symlink trỏ ra ngoài image, tiến trình con sandbox script có thể đọc được trong phạm vi `--allow-fs-read`. `.dockerignore` loại trừ `public/assets` (không đưa tài nguyên của máy build vào build context); `public/fonts`, `data/assets.json` và `data/local-assets.json` nếu tồn tại sẽ được sao chép vào. Biến môi trường giống README (`-e SP_VERIFY=sample`, v.v.). Kiểm tra sức khỏe: `GET /healthz`.

**Lưu trữ bền vững plugin**: Mount một named volume hoặc thư mục máy chủ vật lý vào `/app/plugins`, ví dụ thêm `-v stronghold-plugins:/app/plugins`.
Image giữ lại bản chỉ đọc của `_template/`, `README.md` và `AGENTS.md` tại `/app/plugin-resources`, dùng
`SP_PLUGIN_RESOURCES=/app/plugin-resources` để xưởng plugin đọc mẫu; không mount volume đè lên thư mục tài nguyên này.
Ngay cả khi `/app/plugins` trống rỗng, giao diện và mẫu script vẫn dùng được. CLI, Schemas, tài liệu cho tác giả và các hàm hỗ trợ kiểm thử cũng có sẵn trong image.
Lần đầu sử dụng, named volume sẽ kế thừa quyền của user `node` trong thư mục; thư mục bind-mount từ máy chủ vật lý phải cho phép user `node` trong container ghi (khóa xưởng và bản nháp cũng ghi ở đây).
Image không sao chép plugin riêng của máy build, sản phẩm đóng gói plugin hay bản sao lưu.

Chế độ script bật tường minh bằng `-e SP_PLUGIN_SCRIPTS=sandbox`; mặc định vẫn tắt. Container mặc định lắng nghe `0.0.0.0`,
do đó thực thi tin cậy nguyên bản (native trusted) bắt buộc phải chọn `trusted-force` và kiểm duyệt, ghim mã băm theo Mục 10. Khi cần dùng xưởng, hãy truy cập từ địa chỉ cục bộ hoặc mạng LAN.

Ví dụ Docker Compose (named volume plugin tách riêng với mẫu chỉ đọc; script mặc định tắt):

```yaml
services:
  stronghold:
    build:
      context: .
      args: { FETCH_ASSETS: "1" }
    ports: ["3000:3000"]
    restart: unless-stopped
    environment:
      SP_VERIFY: "off"
      # SP_PLUGIN_SCRIPTS: sandbox
    volumes:
      - stronghold-plugins:/app/plugins
volumes:
  stronghold-plugins:
```

## 4. Chạy thường trực trên macOS / Linux

- Mở máy chủ tạm thời: `scripts/start.sh` (hoặc `npm start`), giữ cửa sổ terminal mở. Trên macOS lần đầu sẽ hỏi có cho phép `node` nhận kết nối đến không, chọn «Cho phép».
- Linux systemd (`/etc/systemd/system/stronghold.service`, sửa đường dẫn và user theo thực tế):

  ```ini
  [Unit]
  Description=Stronghold Protocol game server
  After=network-online.target
  Wants=network-online.target

  [Service]
  WorkingDirectory=/opt/Stronghold-Protocol
  ExecStart=/usr/bin/node server/index.js
  Environment=PORT=3000 HOST=::
  Restart=always
  RestartSec=5
  User=stronghold

  [Install]
  WantedBy=multi-user.target
  ```

  `sudo systemctl daemon-reload && sudo systemctl enable --now stronghold`; xem log `journalctl -u stronghold -f`; tường lửa `sudo ufw allow 3000/tcp`.

## 5. Khắc phục sự cố

| Hiện tượng | Cách xử lý |
|---|---|
| Mọi vấn đề | `node tools/doctor.mjs`: kiểm tra phiên bản Node, thư viện, tính toàn vẹn tài nguyên, cổng, địa chỉ LAN, tường lửa, loại mạng |
| `Cổng đã bị chiếm / EADDRINUSE` | Đã có một máy chủ khác đang chạy (tác vụ tự khởi động?) hoặc chương trình khác đang chiếm 3000: đổi cổng `scripts\start-windows.bat --port 3001` |
| Bạn bè không mở được trang | Quy tắc tường lửa / loại mạng (1.2); xác nhận đang dùng địa chỉ `LAN` chứ không phải `localhost`; Wi-Fi khách thường bật «AP Isolation»; không cùng mạng xem Mục 2 |
| Hình ảnh là ảnh giữ chỗ, không có âm thanh | Tài nguyên chưa tải xong: chạy lại `node tools/setup.mjs` (sẽ tải tiếp); chi tiết phần thiếu nằm ở `.cache/assets-report.json`. Mặc định chỉ dùng nguồn gốc và jsDelivr; có thể dùng `--asset-source=mirror` để bật thủ công mirror tiền tố (xem ở trên) |
| Tải tài nguyên rất chậm / thất bại | Lỗi mạng có thể ngắt bất cứ lúc nào, chạy lại sẽ bỏ qua các tệp đã hoàn tất; giảm luồng tải bằng `node tools/fetch-assets.mjs --concurrency=4`. Khi có tệp tải chưa thành công, danh sách `data/assets.json` giữ nguyên (script liệt kê các mục thiếu và thoát với mã khác 0; trong game ảnh thiếu dùng ảnh giữ chỗ, âm thanh thiếu không phát), chỉ cần chạy lại để tải bù |
| Biểu cảm hiện thành icon mặc định, «Cách chơi» chỉ có chữ | Tài nguyên chưa tải đủ: chạy lại `node tools/setup.mjs` (biểu cảm và ảnh hướng dẫn được tải cùng các tài nguyên khác từ mirror công khai, không cần client); chi tiết thiếu nằm ở `.cache/assets-report.json` |
| Trích xuất cục bộ thất bại | Game vẫn chạy bình thường, chỉ vài mục trong bảng Mục 6 chuyển sang kiểu thay thế. Xác nhận client đã tải toàn bộ tài nguyên; nếu phiên bản Python quá mới làm cài thư viện thất bại, hãy cài Python 3.12 rồi xóa `.venv-extract` và chạy lại `node tools/setup.mjs --local` |
| Bàn cờ 3D không xuất hiện | Cần texture bàn cờ trích xuất cục bộ (`node tools/doctor.mjs` sẽ hiện «Bàn cờ 3D khả dụng») và trình duyệt hỗ trợ WebGL2. Máy chủ không có client có thể chép tài nguyên cục bộ từ gói đầy đủ cùng phiên bản (Mục 6) |
| Địa chỉ tài nguyên có dấu `~` kèm chuỗi chữ số | `/assets/~<mã_băm>/…` là địa chỉ gắn phiên bản từ bản 0.2.6 (xem Mục 0 «Mạng»), trình duyệt có thể cache lâu dài, đây là hiện tượng bình thường. Nếu nghi ngờ nó gây lỗi, có thể khởi động máy chủ với `SP_ASSET_INDEX=0` để tạm tắt (danh sách quay về địa chỉ thường), và vui lòng báo trong issue |
| Muốn biết máy chủ đã tải lên bao nhiêu lưu lượng | Mở trình duyệt tại `http://localhost:3000/healthz?traffic=1` (thay bằng cổng của bạn): `traffic.http` là số byte và số yêu cầu từng loại nội dung (`assets` ảnh và mô hình, `audio` âm thanh, `code` trang và script, `data` dữ liệu game và danh sách tài nguyên) đã gửi từ lúc khởi động (số byte thực tế sau nén, `notModified` là số lần chỉ trả lời 304 «không đổi»), `traffic.ws` là số byte WebSocket trên đường truyền (`wireOut` / `wireIn`, sau nén) và số byte thông điệp trước nén (`payloadOut` / `payloadIn`). Số liệu chỉ nằm trong RAM, khởi động lại sẽ đếm lại từ 0; chỉ truy cập từ máy cục bộ và mạng LAN (gồm cả địa chỉ LAN ảo) mới xem được, khách truy cập từ Internet công cộng (kể cả đi qua tunnel / reverse proxy) chỉ nhận được `/healthz` thông thường. Phía người chơi: trong thông tin chẩn đoán sao chép từ Cài đặt → «Phản hồi sự cố» có dòng `traffic:`, là số byte trang này đã tải từ lúc mở (`cached` là lấy thẳng từ cache trình duyệt, không tốn lưu lượng; `external` là trang web khác, ví dụ Google Fonts). (Nhánh fork này) Cùng trang đó còn có `loop` (độ trễ vòng lặp sự kiện luồng chính: mean / p50 / p99 / max của phút hiện tại và phút trước, cùng số lần bị khựng ≥ 50 / 100 / 250 / 1000 ms và lần dài nhất) và `sim` (thời gian máy chủ tự chạy mô phỏng chiến đấu: `headless` ghế AI và chiến trường tiếp quản, `rehearsal` thử nghiệm bố trận AI, `prep` quyết định Giai đoạn chuẩn bị của AI, `boss`, `runner`, gồm số mili-giây, số lát cắt và lát dài nhất của từng mục, cũng như chuỗi lát cắt liên tiếp dài nhất `maxBurstMs` / `maxBurstSlices`) — thời gian người chơi phải chờ khi bấm chính là độ trễ trong `loop`; nếu `sim` cao và tăng cùng `loop` nghĩa là mô phỏng đang chiếm luồng chính |
| Mất kết nối | Trong vòng 10 phút với Mô phỏng đồng minh, 24 giờ với Mô phỏng độc lập (`config.constants.singleReconnectTime`; dữ liệu giai đoạn 1 không có mục này, 24 giờ là tiện ích kế thừa [ASSUMED]), mở lại trang bằng cùng trình duyệt sẽ tự động quay về ghế cũ. Trong lúc mất kết nối ở chế độ Đồng minh, đội hình cũ tự động tác chiến và tự sẵn sàng khi hết giờ (không tự mua giúp; muốn AI đánh hộ hãy dùng «Rời mô phỏng → Tạm vắng (AI ủy thác)»); Mô phỏng độc lập giai đoạn 2 không tính giờ, chờ bạn quay lại. Giai đoạn chuẩn bị và Cơ biến của Mô phỏng độc lập giai đoạn 1 tính giờ theo từng vòng, sau khi mất kết nối vẫn có thể quay lại trong 24 giờ này |

## 6. Tài nguyên client cục bộ (Tùy chọn)

`public/assets/local/` và `data/local-assets.json` là các tài nguyên chính thức trích xuất từ client《Arknights》cài trên máy (`tools/local-extract`, DESIGN §13): `node tools/setup.mjs` sẽ hỏi có trích xuất không khi phát hiện client, sau đó có thể trích xuất lại bằng `node tools/setup.mjs --local` hoặc chỉ định thư mục client bằng `--game "<thư_mục_cài_đặt hoặc …/StreamingAssets/AB/Windows>"` (trỏ vào thư mục cài đặt hay «Arknights Game» đều được, thành công sẽ ghi nhớ thư mục tài nguyên đã phân giải). Tài nguyên mà setup tải từ mirror công khai không bao gồm phần này, nên khi triển khai bằng mã nguồn hoặc gói rút gọn trên máy không có client (ví dụ máy chủ Linux) sẽ không có chúng; gói đầy đủ trên Releases đã đính kèm sẵn.

Khi không có tài nguyên cục bộ, game vẫn chạy bình thường, chỉ các mục sau được đổi sang kiểu thay thế:

| Nội dung | Khi không có tài nguyên cục bộ |
|---|---|
| Bàn cờ 3D chính thức (texture, mô hình, hiệu ứng bản đồ) | Bàn cờ 2D, các ô được vẽ bằng mã chương trình |
| Cảnh quan chính thức từng chiến trường (11 chiến trường như vùng cát, v.v.; gói đầy đủ mang theo sau khi trích xuất, gói rút gọn và mã nguồn có thể tải và trích xuất trên máy, xem bên dưới) | Bàn cờ 3D dùng ô kim loại tạo bằng mã chương trình |
| Một số icon và khung nền UI chính thức: viền nút giao tiếp và bảng biểu cảm, bảng tạm dừng, cửa sổ thay trang bị, giao diện điều phối Cán viên, trạng thái đồng đội và dấu lọt quái, icon loại module, v.v. | Đồ họa, icon hoặc chữ thay thế có kiểu dáng gần giống |
| Mô hình chính thức của Bọ Nguyên Thạch Thiêu Đốt / Rực Cháy | Bọ Nguyên Thạch thường được nhuộm màu cam / đỏ cam |
| Mô hình chính thức của 39 vật triệu hồi (đa số vật triệu hồi Tự chọn, cùng Đơn vị Phòng hộ · Crawler của Catherine, Mắt Bão Tuyết của SilverAsh Phong Ấn; mirror công khai không có) | Ảnh đại diện vật triệu hồi (nền hình thoi) |
| Hiệu ứng chiến đấu chính thức («Hiệu ứng chính thức» từ 0.3.0: đánh thường, đường đạn, trúng đích, trạng thái, tử trận, triển khai và kỹ năng; trích riêng bằng `extract.py --only fx --fx-set used`, khoảng 8800 tệp, chiếm khoảng 190 MB đĩa, danh sách là `data/local-fx.json`; gói đầy đủ kèm một bản, gói rút gọn và mã nguồn cần trích xuất trên máy) | Hiệu ứng tự vẽ của bản remake, trong Cài đặt không hiện mục «Hiệu ứng chính thức» |

Biểu cảm (6 bộ × 6 cái) và 19 trang ảnh hướng dẫn «Cách chơi» cũng có trên mirror công khai: `node tools/setup.mjs` sẽ tải cùng các tài nguyên khác (khoảng 21 MB), không cần client; nếu có tài nguyên cục bộ thì ưu tiên hiển thị bản cục bộ.

**Máy chủ không có client** muốn có các tài nguyên chính thức trong bảng trên, cách đơn giản nhất là chạy `npm run assets:release-local` (xem «Cũng có thể dùng script thay cho sao chép thủ công» bên dưới). Nếu làm thủ công: từ gói đầy đủ **cùng phiên bản** ([Releases](https://github.com/sganggs/Stronghold-Protocol/releases)), sao chép thư mục `public/assets/local/` và `data/local-assets.json` (cùng danh sách hiệu ứng chiến đấu chính thức `data/local-fx.json`) vào đúng vị trí tương ứng trong thư mục dự án trên máy chủ. Máy chủ đọc lại hai nơi này ở mỗi yêu cầu nên không cần khởi động lại, người chơi chỉ cần làm mới trang. Nhất định phải dùng gói đầy đủ cùng phiên bản với mã nguồn máy chủ: nội dung trích xuất và danh sách của các phiên bản có thể khác nhau (ví dụ mô hình Bọ Nguyên Thạch Thiêu Đốt / Rực Cháy chỉ được thêm sau 0.1.0, mô hình vật triệu hồi thêm ở 0.2.0), trộn lẫn tệp của phiên bản khác sẽ bị thiếu ảnh hoặc sai ảnh. Sau khi chép, `node tools/doctor.mjs` sẽ hiển thị số lượng mục tài nguyên cục bộ và «Bàn cờ 3D khả dụng». Nếu phân nhóm hoặc danh sách hiệu ứng chính thức không khớp với phiên bản này, nó sẽ báo hiện có bao nhiêu và phiên bản này kỳ vọng bao nhiêu.

**Cũng có thể dùng script thay cho sao chép thủ công** (Linux, macOS, Windows đều chạy được, chỉ cần Node): `npm run assets:release-local` (`node tools/fetch-release-local.mjs`) dùng HTTP Range request để chỉ đọc mục lục tệp và hai phần này trong gói đầy đủ (khoảng 200 MB trong gói 800 MB) mà không cần giải nén thủ công. Mặc định lấy bản phát hành trùng với phiên bản trong `package.json` của thư mục này (`--tag v0.3.1` chỉ định bản khác, `--latest` lấy bản mới nhất), kiểm tra CRC từng tệp, ngắt giữa chừng chạy lại sẽ tải tiếp; `public/assets/local/` và `data/local-assets.json` cũ sẽ được chuyển vào `.cache/release-local/previous-<thời_gian>/`, không bị xóa. Mọi nội dung khác trong thư mục này (code, dữ liệu, tài nguyên khác, sửa đổi cục bộ) đều giữ nguyên. `--dry-run` chỉ liệt kê những gì sắp tải.

**Phân nhóm không khớp với trình trích xuất của phiên bản này**: `node tools/setup.mjs` đối chiếu với các phân nhóm mà trình trích xuất hiện tại sẽ xuất ra (`expectedGroups` trong `tools/local-extract/extract.py --print-jobs`, không cần client). Nếu thiếu phân nhóm, hoặc số mục ghi trong manifest không khớp với danh sách trong phân nhóm, công cụ sẽ thông báo hiện có bao nhiêu phân nhóm/mục và phiên bản này kỳ vọng bao nhiêu phân nhóm. Nếu phần thiếu không phải cảnh quan chiến trường, hãy chạy `node tools/setup.mjs --local` để trích xuất lại. Nếu các phân nhóm thiếu toàn bộ là `scene/` (một chiến trường nào đó hoặc texture dùng chung `scene/tex`), máy có client đổi sang `node tools/setup.mjs --scenes`, máy không có client thì chép `public/assets/local` và `data/local-assets.json` từ gói đầy đủ cùng phiên bản: `--local` sẽ không tải cảnh quan chiến trường. Mô hình vật triệu hồi là mục trích xuất mới thêm ở 0.2.0 (`spine/token/<id>`); nếu chỉ muốn bổ sung riêng mục này cũng có thể chạy `tools/local-extract/extract.py --only spine/token` trong môi trường Python dùng để trích xuất (tệp mới ghi vào `public/assets/local/spine/token/`, các mục khác trong manifest giữ nguyên). Danh sách hiệu ứng chính thức `data/local-fx.json` là một bước riêng, dùng `.venv-extract/bin/python` trong dự án (trên Windows là `.venv-extract\Scripts\python.exe`) chạy `tools/local-extract/extract.py --only fx --fx-set used`: thiếu nó chỉ ghi một dòng «Chưa trích xuất» chứ không coi phần mỹ thuật cục bộ là thất bại; nếu có nhưng sai phân nhóm, số mục hoặc phiên bản sẽ cảnh báo riêng.

**Cảnh quan chính thức từng chiến trường** (từ 2026-10-12 được người bảo trì kèm theo gói đầy đủ; bản cài từ gói rút gọn và mã nguồn có thể tự tải về máy): Bàn cờ chính thức có một cảnh quan dựng sẵn cho mỗi chiến trường (11 chiến trường, trong đó 9 cái là vùng cát). Khi trích xuất thiếu (thiếu chiến trường nào đó hoặc thiếu texture dùng chung `scene/tex`), setup sẽ không báo đã hoàn tất mà thông báo hiện có bao nhiêu chiến trường và phiên bản này kỳ vọng bao nhiêu. Nếu đủ phân nhóm nhưng bản ghi `scene` (kind là Scene) trong manifest từng chiến trường không khớp với `scenes.version` của `--print-jobs` bản này thì cũng chưa tính là xong: máy có client vui lòng chạy lại `node tools/setup.mjs --scenes` một lần, không có client thì chép từ gói đầy đủ cùng phiên bản. Phiên bản lưới (grid) của `scene.json` không đổi nên cảnh cũ vẫn hiển thị được trước khi trích xuất lại. Máy có client hãy dùng `--scenes` để bổ sung; máy không có client hãy chép từ gói đầy đủ và không hiện nhắc `--scenes`. Khi đã có sẵn một phần chiến trường, bấm Enter luôn hoặc chờ hết giờ sẽ không trích xuất từ client, trả lời «Có» cũng không; chỉ `--scenes` hoặc `--yes` mới làm. Khi đủ phân nhóm nhưng phiên bản cảnh trong manifest bị cũ, câu hỏi vẫn giữ nguyên (mặc định Không, Enter và chờ hết giờ sẽ không trích xuất). Trả lời «Có» sẽ tải và chạy `extract.py --only scene` như lần đầu; trả lời «Không» sẽ được ghi nhớ và không hỏi lại sau này. Gói cảnh quan chỉ được phân phối qua client trong thời gian mở mùa giải, ngoài mùa giải client không có. Kho mã nguồn không lưu trữ các tệp chính thức này. Máy có client có thể chạy `node tools/setup.mjs --scenes` (hỏi hoặc ép tải và trích xuất; `--no-scenes` để bỏ qua). Cũng có thể chia làm hai bước: `python3 tools/local-extract/fetch_scenes.py` (tải 33 gói cảnh của phiên bản mùa giải `26-04-13-12-31-42_e9b560` từ CDN chính thức, tổng cộng 22,801,308 byte, lưu vào `.cache/official-scenes/`; `--list` chỉ xem danh sách không tải), sau đó dùng Python của môi trường trích xuất chạy `tools/local-extract/extract.py --only scene` (material và texture vẫn lấy từ client trên máy; `--game` để chỉ định thư mục client). Khi chưa có Python 3.8+, hoặc chưa cài xong UnityPy / lz4 / Pillow, setup chỉ thông báo và đi tiếp, bàn cờ 3D dùng ô kim loại. Máy không có client sẽ không lấy được texture, hãy chép `public/assets/local/` và `data/local-assets.json` từ gói đầy đủ cùng phiên bản. Tác giả ước tính mỗi cảnh cần tải thêm khoảng 2–7 MB khi vào trận, texture dùng chung các cảnh khoảng 3 MB; trên máy phát triển chưa chạy trích xuất thử nên phần dung lượng giải nén tăng thêm của gói đầy đủ chưa được đo thực tế.

**Lượng tải texture bàn cờ 3D**: Mỗi người chơi khi vào trận đều phải tải 12 tấm texture bàn cờ 3D từ máy tính mở server. Khi trích xuất, công cụ tạo một bản WebP cho mỗi tấm trong 12 tấm này (texture màu nén lossy chất lượng 95, normal và data map nén lossless), manifest liệt kê bản WebP, còn bản PNG cùng tên giữ lại bên cạnh cho công cụ cắt ảnh và setup dùng. Nhờ vậy lượng tải phần này giảm từ khoảng 6.7 MB xuống khoảng 2 MB, rõ rệt nhất khi chơi từ xa mạng chậm. Tài nguyên cục bộ chỉ có PNG (ví dụ được trích xuất trước khi có thay đổi này) có thể dùng môi trường Python lúc trích xuất chạy `tools/local-extract/extract.py --webp` để bổ sung tại chỗ, chỉ cần Pillow, không cần client.

**Khung bao động tác cho thế thân (`data/clip-bounds.json`, fork, 2026-11-09)**: Trong giao tranh quy mô lớn, mỗi đơn vị được vẽ bằng một thế thân (impostor) nhẹ, kích thước thế thân lấy theo khung bao của từng động tác mà mô hình đó sẽ phát. Trước đây trình duyệt của từng người chơi phải đo lần lượt các khung bao này ngay giữa trận, nay do máy chủ đo trước và gửi chung: khi `npm run assets` và `npm run assets:release-local` kết thúc sẽ ghi ra tệp này; **sau khi trích xuất từ client cục bộ (`tools/local-extract`, hoặc trích xuất trong `node tools/setup.mjs`), hoặc sau khi có thay đổi khác dưới `public/assets/`, hãy chạy `npm run clip-bounds`** (`node tools/assets/clip-bounds.mjs`; đặt `SP_NO_CLIP_BOUNDS=1` ở hai bước tài nguyên để bỏ qua). Công cụ dùng đúng cách thức như trình duyệt để đo từng mô hình Spine trên đĩa (khoảng 1.440 bộ xương, trên máy người bảo trì khi đang chạy kèm tác vụ khác mất khoảng 6 phút), ghi ra khoảng 270 KB (thực tế gửi qua mạng nén gzip khoảng 98 KB, brotli khoảng 94 KB). Tệp này được sinh từ tài nguyên nên không đưa vào git. Ngay khi tệp xuất hiện, máy chủ phục vụ nó qua địa chỉ gắn mã băm nội dung (`/data/h/…`, cache một năm); sau khi tạo lại sẽ đổi ngay sang mã băm mới mà không cần khởi động lại. Trên máy chủ triển khai đa thế hệ không ngừng nghỉ (`scripts/generations.mjs`), tệp này nằm tại `app/data/` và mọi thế hệ đều liên kết tới nó; khi triển khai nếu có tải bù tài nguyên thiếu thì tệp sẽ được tạo lại ở đó; sau khi trích xuất cục bộ, hãy chạy `npm run clip-bounds` trong `app/`. Khi tệp bị thiếu hoặc cũ hơn một mô hình nào đó trên đĩa, `node tools/doctor.mjs` sẽ cảnh báo. Thiếu tệp này, hoặc trong tệp thiếu một mô hình nào đó (plugin, DIY, tài nguyên mới thêm sau), cũng không gây lỗi: mô hình đó vẫn được đo trong trình duyệt như cũ, chỉ là khi có cả đám mô hình như vậy xuất hiện cùng lúc thì vài giây đầu giao tranh sẽ hơi giật.

**Lượng tải ảnh hướng dẫn «Cách chơi»** (từ 0.2.6): 19 trang ảnh hướng dẫn trích xuất cục bộ nặng 1.2–1.5 MB mỗi trang, mỗi lần lật trang người chơi đều phải tải từ máy chủ. Khi trích xuất cũng tạo sẵn một bản WebP cho từng trang (lossy, chất lượng 90, phóng to gấp đôi so sánh không thấy khác biệt), manifest liệt kê WebP, PNG giữ lại bên cạnh; tổng 19 trang giảm từ khoảng 25.6 MB xuống khoảng 4.2 MB. Khi xem hướng dẫn chỉ tải trước trang kế tiếp (trước đây tải trước cả trang trước lẫn trang sau). Ai đã trích xuất trước đó cũng có thể dùng `tools/local-extract/extract.py --webp` để bổ sung.

## 7. Đóng gói phát hành (Người bảo trì)

Mặc định lệnh đóng gói sẽ chạy kiểm tra khói khởi động (startup smoke check) sau khi tạo tệp ZIP (#568): gói đầy đủ và gói rút gọn được giải nén riêng vào thư mục tạm; gói cập nhật được ghi đè lên bản sao tạm của từng gói nền `--from`. Chỉ dùng các tệp bên trong gói và thư viện vận hành để chạy `node server/index.js`, lắng nghe cổng trống ngẫu nhiên trên localhost, lần lượt xác minh phiên bản ở `/healthz`, trang chủ và `/vendor/pixi.min.js`. Không tải tài nguyên, không chạy trận đấu, không thêm vào ma trận CI hệ thống. Tệp ZIP chỉ chứa tài nguyên không có máy chủ nên vẫn đi qua bước kiểm tra gói tài nguyên.
Thất bại sẽ khiến lệnh đóng gói trả về mã khác 0, thông báo lỗi chỉ rõ giai đoạn giải nén / khởi động / request cụ thể; nhật ký được giữ lại cạnh tệp ZIP dưới tên `.smoke.log`
(gói cập nhật là `.base-N.smoke.log`). Dù thành công hay thất bại đều đóng tiến trình con lần đó và dọn sạch bản cài tạm.
Có thể kiểm tra lại riêng bằng: `node tools/package-smoke.mjs <release.zip> [base.zip_hoặc_thư_mục]`. Cờ `--no-install` cũng không bỏ qua smoke check,
vì vậy gói debug thiếu thư viện vận hành sẽ thất bại; `--dry-run` không tạo ZIP và cũng không chạy kiểm tra.

Các tệp zip trên Releases (gói đầy đủ, gói rút gọn, từ 0.2.1 có thêm gói cập nhật) được tạo bởi `tools/package.mjs`, chạy trong **kho mã nguồn** (trong gói tổng hợp không có công cụ này):

```bash
npm run package -- --dry-run --list   # Chỉ kiểm tra: liệt kê từng tệp và kích thước, không ghi tệp nào (gói rút gọn thêm --lite)
npm run package -- --out <thư_mục>    # Gói đầy đủ Stronghold-Protocol-v<phiên_bản>.zip
npm run package:lite -- --out <thư_mục>   # Gói rút gọn Stronghold-Protocol-v<phiên_bản>-lite.zip
npm run package -- --update --from <gói_đầy_đủ_bản_cũ>[,<…>] --out <thư_mục>   # Gói cập nhật Stronghold-Protocol-v<phiên_bản>-update.zip
node tools/package.mjs --assets --out <thư_mục>   # Gói tài nguyên Stronghold-Protocol-v<phiên_bản>-assets.zip (dùng cho «Nhập gói tài nguyên», không đưa lên Releases)
```

Gói đầy đủ sẽ kèm `public/assets/local/scene/` nếu máy đóng gói đã trích xuất cảnh quan chiến trường (dòng `battlefield scenes` trong bản tóm tắt `--dry-run`). Khi chưa trích xuất vẫn đóng được gói đầy đủ, bàn cờ sẽ dùng ô kim loại. Để kèm theo 11 cảnh quan chính thức, trước tiên chạy `python3 tools/local-extract/fetch_scenes.py`, rồi dùng Python của môi trường trích xuất chạy `tools/local-extract/extract.py --only scene` (hoặc `node tools/setup.mjs --scenes`), sau đó mới `npm run package`. Gói rút gọn không kèm cảnh quan. `.cache/official-scenes/` nằm trong danh sách từ chối nên không bao giờ lọt vào bất kỳ gói nào. `tools/local-extract/scenes.py` và `fetch_scenes.py` bắt buộc phải được commit trước: công cụ đóng gói đọc từ `git ls-files`, script chưa commit sẽ không vào gói của người chơi.

- **Những gì được đóng gói vào**: `server/`, `shared/`, `data/`, `public/` (không gồm `public/dev/`) nằm trong `git ls-files`, `packs/` (các gói nội dung đã commit theo repo; gói chỉ cài ở máy chưa commit thì không đóng vào), `plugins/` (chỉ cho phép `README.md`, `AGENTS.md` và `_template/`, dù có lỡ track plugin của chủ máy chủ cũng không đóng vào; plugin do máy chủ tự cài sẽ không được commit và cũng không đóng vào, xem [PLUGINS.md](PLUGINS.md)), script khởi động, các công cụ người chơi sẽ chạy (setup, vendor, fetch-assets cùng `tools/assets/`, doctor, cũng như `tools/local-extract/` và `crop-board-atlas.mjs` do setup gọi), `tools/plugin.mjs`, `schemas/`, tài liệu cho tác giả plugin (`docs/PLUGINS.md`, `docs/PLUGIN-GUIDE.md`, `docs/PLUGIN-DSL.md`, `docs/PLUGIN-API.md` và ví dụ thư mục), `test/helpers/battleHarness.js` (dành cho tác giả kiểm thử, chỉ phụ thuộc server/shared trong gói), 4 bảng dữ liệu nghiên cứu được máy chủ và fetch-assets đọc (4 JSON trong `docs/research/`: `03-operators`, `05-enemies`, `05-maps`, `07-assets`), `package.json` / `package-lock.json`, giấy phép và giải thích (`LICENSE`, `NOTICE.md`, `THIRD-PARTY-NOTICES.md`, `README.md`, `CHANGELOG.md`), `docs/PLAYING.md` và tài liệu này; sau đó tạo `packs/index.json` trong thư mục tạm (danh sách gói ngôn ngữ và gói nội dung được đóng vào, dùng cho lưu trữ tĩnh thuần túy; máy chủ tự liệt kê theo thời gian thực, xem [PACKS.md](PACKS.md)), rồi chạy `npm ci --omit=dev` để cài thư viện vận hành và `public/vendor` (bao gồm SES / Acorn bắt buộc cho sandbox cùng tệp trình duyệt của chúng, người chơi không cần tự cài). Gói đầy đủ cộng thêm tài nguyên liệt kê trong `data/assets.json`, `public/fonts`, cùng `public/assets/local/` và `data/local-assets.json` trích xuất cục bộ. Tệp có trên đĩa nhưng không có trong manifest sẽ không được đóng vào (ví dụ tài nguyên cũ của Diễm Hồ Long Tử Lan bị bỏ khỏi Tự chọn ở 0.2.0). Lồng tiếng Nhật của Cán viên (`audio.voiceJp`, 2674 tệp trong `public/assets/audio/voice/jp/`, khoảng 85 MB, nén zip khoảng 76 MB) mặc định cũng được đưa vào gói đầy đủ; khi đổi công tắc `FULL_ZIP_JP_VOICE` trong `tools/package.mjs` thành `false`, gói đầy đủ (và gói cập nhật so sánh từ nó) sẽ không mang các tệp này: khi người chơi khởi động lần đầu, setup sẽ tải chúng như gói rút gọn, trước khi tải xong nếu chọn «日本語» sẽ phát tiếng Trung, và gói cập nhật cũng không xóa lồng tiếng Nhật mà người chơi đã có. Lồng tiếng Anh, Hàn và bản địa (`audio.voiceEn` / `audio.voiceKr` / `audio.voiceNative`) mặc định cũng được đưa vào gói đầy đủ (5712 tệp, khoảng 169 MB, nén zip khoảng 157 MB); công tắc là `FULL_ZIP_OPTIONAL_VOICE` (`tools/package.mjs`, mặc định `true`). Khi đổi thành `false`, gói đầy đủ không mang các tệp này, lúc khởi động lần đầu setup mới tải, trước khi tải xong câu nào thiếu sẽ phát tiếng Trung, và gói cập nhật cũng không xóa các bản lồng tiếng mà người chơi đã có.
- **Những gì không đóng gói vào**: mọi tệp trong `test/` trừ bộ trợ giúp tác giả kể trên, công cụ dành cho người bảo trì (dựng dữ liệu, golden, botbench, i18n, kiểm tra import, chính công cụ này, v.v.), `scripts/make-windows-bundle.mjs` (gói di động Windows, xem [WINDOWS.md](WINDOWS.md)), các tài liệu khác, ghi chú nghiên cứu và `docs/img/`, `handoff/`, `.github/`, `types/`, cấu hình lint / trình soạn thảo / Docker. So với kiểu đóng gói cả cây thư mục của bản 0.1.x (toàn bộ tệp được track cộng toàn bộ nội dung `public/assets`), gói đầy đủ của 0.2.0 giảm khoảng 640 tệp, giải nén nhỏ hơn khoảng 26 MB và zip nhỏ hơn khoảng 8 MB.
- **Kiểm tra trước khi đóng gói** (`--dry-run` cũng chạy toàn bộ): danh sách từ chối (`pv`, `review`, `.cache`, `.claude`, `.git`, `logs`, `.env`, `scripts/service.env.cmd`, `handoff`, `test` trừ bộ trợ giúp tác giả được phép chính xác, plugin riêng của chủ máy chủ, `plugins/_dist/` / `_moved/`, v.v.); mọi import tương đối của module được đóng gói và các npm script người chơi dùng (start / setup / doctor / launch / postinstall / vendor / assets) đều trỏ tới tệp bên trong gói; mọi tệp liệt kê trong `data/assets.json` và `data/local-assets.json` đều có mặt trong gói đầy đủ (thiếu thì chạy `node tools/fetch-assets.mjs` trước); không có hai đường dẫn chỉ khác nhau ở chữ hoa/thường; các tệp trong gói (quét cả tài nguyên nhị phân) không chứa đường dẫn thư mục cá nhân (`/Users/…`, `C:\Users\…`, `/home/…`) hay tên tài khoản máy đóng gói (đọc từ hệ thống lúc chạy; có thể thêm tên qua `SP_PACKAGE_SCAN_NAMES=a,b`); các tệp được theo dõi đưa vào gói không có thay đổi chưa commit (`data/assets.json` mới tạo lại phải commit trước). Bất kỳ trục trặc nào cũng liệt kê lý do và kết thúc với mã khác 0, không ghi tệp zip; lúc đóng gói chính thức còn đối chiếu lại tệp trong thư mục tạm khớp hoàn toàn với kế hoạch.
- **Script và liên kết tài liệu trong gói của người chơi**: `package.json` trong thư mục tạm chỉ giữ lại các script mà mọi `node <tệp>` đều trỏ tới tệp trong gói và có ít nhất một tệp như vậy (`start`, `dev`, `setup`, `doctor`, `launch`, `postinstall`, `vendor`, `assets`). Các script `test`, `golden`, dựng dữ liệu, lint, chính công cụ này, v.v. không được giữ lại để tránh việc người chơi chạy `npm test` khi không có tệp kiểm thử lại nhận kết quả «0 tests, thoát thành công». Trong `README.md`, `CHANGELOG.md`, `NOTICE.md`, `THIRD-PARTY-NOTICES.md`, `docs/PLAYING.md`, tài liệu này, tài liệu tham chiếu plugin và hướng dẫn tác giả, mọi liên kết tương đối trỏ tới tệp không có trong gói đều được đổi thành cùng đường dẫn đó trên tag GitHub của phiên bản tương ứng (số phiên bản bỏ `-dev` ở cuối rồi thêm `v`; ảnh dùng `raw`, còn lại dùng `blob`); `../../releases/latest` đổi thành địa chỉ Releases của repo. Trong kho mã nguồn các tệp này vẫn giữ liên kết tương đối.
- **MANIFEST.json**: Cả ba loại gói đều có ở thư mục gốc (ghi sau `npm ci`): kích thước và sha256 của mọi tệp trừ tài nguyên (`public/assets/`, `public/fonts/`, `data/assets.json`, `data/local-assets.json`, vốn do setup quản lý); cả ba gói cùng phiên bản có nội dung giống nhau. `npm run doctor` và kiểm tra khởi động của gói cập nhật (`server/update.js`) dùng nó để đối chiếu bản cài đặt.
- **Gói cập nhật** (từ 0.2.1, phát hành ở mọi phiên bản): Sau `--from` liệt kê **từng gói đầy đủ của các phiên bản cũ được hỗ trợ nâng cấp lần này** (tệp zip trên Releases, hoặc thư mục giải nén từ nó và chưa bị chỉnh sửa; ngăn cách bằng dấu phẩy hoặc viết nhiều `--from`), ví dụ khi phát hành 0.2.2 là `--from Stronghold-Protocol-v0.2.0.zip,Stronghold-Protocol-v0.2.1.zip`. Công cụ vẫn dựng thư mục tạm của gói đầy đủ như bình thường (`npm ci`, v.v.), so sánh từng tệp (kích thước + sha256) với từng bản cũ: tệp nào khác với bất kỳ bản cũ nào hoặc bản cũ chưa có đều được đưa vào, nên một gói cập nhật có thể phủ lên mọi phiên bản đã liệt kê; tệp mà bản cũ có nhưng bản mới không có được ghi vào mục `removed` của `UPDATE.json` (kèm sha256 ở từng bản cũ, phía người chơi chỉ xóa những tệp khớp hoàn toàn nội dung; tệp trùng tên chỉ khác hoa/thường và tên tệp cục bộ như `.env` không bị xóa, bản tóm tắt sẽ liệt kê). Bản cũ bắt buộc phải cũ hơn bản hiện tại, có kèm tài nguyên (không được là gói rút gọn hay gói cập nhật), mỗi bản chỉ truyền một lần; `--dry-run` chỉ đọc và kiểm tra các bản cũ. Trong gói cập nhật còn có `MANIFEST.json` của bản mới và `UPDATE.json` (các bản cũ áp dụng, số tệp, số byte, danh sách tệp và `removed`), cũng qua kiểm tra danh sách từ chối và thông tin cá nhân; bản tóm tắt liệt kê số tệp sửa / thêm / xóa so với từng bản cũ và số lượng từng loại tệp trong gói cập nhật. Khi phát hành hãy ghi rõ trong ghi chú Releases những phiên bản mà gói cập nhật áp dụng (tức danh sách ở `--from`). Bản 0.3.0 tối thiểu lấy gói đầy đủ 0.2.6 làm mốc nền; các module plugin mới, Schemas, công cụ tác giả, mẫu, SES / Acorn và thư viện frontend đều đi vào gói cập nhật dưới dạng tệp thêm mới hoặc thay đổi. Danh sách xóa lấy chuẩn theo phép so sánh thực tế với mốc nền, không viết tay dựa theo tên trang từng xuất hiện trong quá trình phát triển. `--keep-stage` giữ lại thư mục gói cập nhật và thư mục tạm của gói đầy đủ (`Stronghold-Protocol/` và `.full/` trong `<thư_mục>/Stronghold-Protocol-v<phiên_bản>-update/`).
- **Gói tài nguyên** (`--assets`, từ 0.3.0, tùy chọn): Bản mẫu dùng cho nút «Nhập gói tài nguyên» ở màn hình tiêu đề, chỉ chứa phần mỹ thuật mà phiên bản này có thể tiếp nhận khi nhập — các tệp được liệt kê trong `data/assets.json`, `data/local-assets.json`, `data/local-fx.json` (gồm cả phông chữ), chọn lọc theo các công tắc lồng tiếng và hiệu ứng chính thức trên máy đóng gói giống như gói đầy đủ; không chứa chính các tệp danh sách (trình duyệt đọc danh sách trên máy chủ), không chứa tệp dư thừa do trích xuất cục bộ không có trong danh sách, và không chứa bất kỳ mã nguồn nào. Trong zip chỉ có một thư mục `Stronghold-Protocol-v<phiên_bản>-assets/`, bên trong là `public/assets/…`, `public/fonts/…` và tệp hướng dẫn song ngữ Anh-Trung `README.txt` (nó là gì, ứng với danh sách của phiên bản nào, cách nhập; trên máy chủ phiên bản khác, các tệp đổi nội dung sẽ sai mã kiểm tra và không được nhận). Mọi đường dẫn đều mang tiền tố `public/`, khi nhập cả gói được nhận diện theo cùng một tiền tố; tệp hướng dẫn là tệp duy nhất bị «bỏ qua» trong kết quả nhập. Trước khi đóng gói chạy các kiểm tra giống gói đầy đủ: mọi tệp trong danh sách đều có mặt, không có đường dẫn chỉ khác hoa/thường, quét thông tin cá nhân (quét cả tài nguyên), `data/assets.json` đã được commit (`--allow-dirty` để bỏ qua mục này), bản dev cần thêm `--allow-dev`; `--dry-run [--list]` chỉ kiểm tra, không ghi tệp. Không chạy `npm ci` và cũng không có `MANIFEST.json`. Gói tài nguyên phải dùng chung bộ tài nguyên với gói đầy đủ phát hành: nếu sau khi đóng gói có trích xuất lại tài nguyên cục bộ (ví dụ hiệu ứng chính thức) thì phải đóng lại, tệp đã đổi sẽ không khớp mã kiểm tra trên máy chủ của người khác; phần trích xuất cục bộ (cảnh quan, hiệu ứng chính thức, v.v.) cũng chỉ có hiệu lực với máy chủ cung cấp cùng kết quả trích xuất (gói đầy đủ của phiên bản này), máy chủ tự trích xuất từ phiên bản client khác sẽ từ chối các tệp đó và vẫn nhập các tệp còn lại như thường. Gói tài nguyên của 0.3.0 có 30936 tệp, 990 MB, nén zip khoảng 711 MB. Gói tài nguyên **không đính kèm trên GitHub Release và không commit vào repo**: người bảo trì có thể tải lên dịch vụ lưu trữ đám mây để cung cấp riêng; trên Releases vẫn chỉ có gói đầy đủ, gói rút gọn và gói cập nhật.
- **Yêu cầu**: Kho mã nguồn đã tải đủ tài nguyên (gói đầy đủ) — trước khi đóng gói hãy chạy `node tools/fetch-assets.mjs` khi có mạng một lần để bổ sung các tài nguyên nằm trong kế hoạch manifest nhưng chưa có trên máy (manifest chỉ liệt kê các tệp có trên đĩa, công cụ đóng gói không tự thấy được mục nào đang thiếu; nếu `data/assets.json` thay đổi hãy commit trước); mạng truy cập được npm (`npm ci`); `zip` (hoặc `tar` dạng bsdtar có sẵn từ Windows 10); gói cập nhật còn cần gói đầy đủ của các phiên bản trước (công cụ tự đọc zip, không cần `unzip`; có thể tải lại trên Releases). `--out` mặc định là `stronghold-protocol-release` trong thư mục tạm hệ thống, không được nằm trong kho mã nguồn; `--force` ghi đè zip đã có, `--keep-stage` giữ lại thư mục phục vụ đóng gói để kiểm tra.

## 8. Plugin: Tệp chính sách cho chủ máy chủ (Từ 0.3.0)

Plugin được đặt trong `plugins/<id>/` (xem [PLUGINS.md](PLUGINS.md) §2). Chủ phòng bật/tắt trong bảng «Plugin» của phòng: plugin ngoại hình chỉ đổi hình ảnh và âm thanh, trận đấu vẫn là bản gốc; **plugin thay đổi lối chơi** (dữ liệu / DSL, cũng như script được bật tường minh) khiến phòng đó chơi theo một tổ hợp nội dung riêng, trang của từng Tiến sĩ sẽ tải về và kiểm tra từng byte, trận đấu được gắn nhãn «Phi chính thức» và mặc định không tính vào bảng tổng quan thống kê (PLUGINS.md §11).

Chủ máy chủ quyết định phòng được phép dùng những plugin nào: đặt một tệp tùy chọn `config.json` trong `plugins/` (giống như plugin riêng của máy chủ, nó không bị commit và không bị ghi đè khi cập nhật). Nếu không có tệp này và chưa bật thực thi script, giá trị mặc định sẽ như sau:

```json
{
  "rooms": "host",
  "default": [],
  "allow": ["*"],
  "classes": { "cosmetic": true, "content": true },
  "limits": { "maxSets": 4 },
  "allowIncompatible": false
}
```

| Trường | Ý nghĩa |
|---|---|
| `rooms` | `"host"`: chủ phòng tự chọn plugin (mặc định); `"fixed"`: mọi phòng đều cố định dùng các plugin trong `default`, chủ phòng không sửa được; `"off"`: phòng chỉ chơi bản gốc (plugin ngoại hình mà người chơi tự bật trong «Cài đặt» không bị ảnh hưởng, chúng không đi vào phòng) |
| `default` | Danh sách id plugin bật sẵn khi tạo phòng mới (mặc định không có: bản gốc) |
| `allow` | Các plugin phòng được phép dùng: `["*"]` là tất cả, hoặc liệt kê từng id |
| `classes` | Tắt một nhóm cụ thể: ví dụ `{ "content": false }` chỉ cho phép plugin ngoại hình; `classes` ghi đè mặc định theo từng mục: mặc định cho phép cosmetic/content; khi bật sandbox sẽ mặc định cho phép thêm script, chế độ trusted mặc định cho phép thêm trusted. Các loại khác không được liệt kê đều bị cấm. Nhóm `ui` chỉ để cá nhân tự bật, không đi vào tổ hợp của phòng |
| `limits.maxSets` | Trần số lượng tổ hợp nội dung «thay đổi lối chơi» chạy đồng thời (0–64, mặc định 4); khi vượt quá, chủ phòng sẽ thấy thông báo «Số lượng tổ hợp plugin chạy đồng thời trên máy chủ đã đạt giới hạn, vui lòng thử lại sau» |
| `allowIncompatible` | Plugin thay đổi lối chơi làm cho phiên bản game khác mặc định không thể bật; khi đặt `true`, sảnh sẽ cho phép qua (trong phòng sẽ có nhắc nhở) — nhưng hiện tại bản thân quá trình dựng tổ hợp nội dung vẫn sẽ từ chối loại plugin này nên tạm thời vẫn chưa bật được (việc cần làm ở DESIGN §32.6). Plugin ngoại hình chỉ nhắc nhở chứ không chặn |
| `allowDownloadHosts` | Các host bổ sung được phép khi cài đặt qua URL (mảng chuỗi, mặc định không có). Một mục là tên host (cổng bất kỳ) hoặc `host:cổng`, IPv6 viết `[địa_chỉ]` hoặc `[địa_chỉ]:cổng`. Không hỗ trợ ký tự đại diện (wildcard). Chỉ những host được chỉ danh mới được phép không phải địa chỉ công cộng hoặc dùng cổng khác 443. Bản thân tệp danh mục (catalog) không thể tự thêm vào danh sách này. Trường này không tham gia chính sách phòng; nếu viết sai hoặc tệp hỏng sẽ coi như không có host bổ sung, việc tải https công cộng không bị ảnh hưởng. Cũng có thể dùng biến môi trường `SP_PLUGIN_DOWNLOAD_ALLOW` (ngăn cách bằng dấu phẩy), có hiệu lực song song với danh sách trong tệp |

- Biến môi trường `SP_PLUGINS=off|host|fixed` được ưu tiên hơn `rooms` trong tệp, ví dụ `SP_PLUGINS=off npm start` để tạm thời ép mọi phòng chỉ chơi bản gốc.
- Sửa tệp không cần khởi động lại: ở thao tác tiếp theo của chủ phòng (kiểm tra tối đa mỗi giây một lần) sẽ áp dụng theo nội dung mới. Trường viết sai giữ nguyên mặc định và nhắc một lần trong nhật ký máy chủ (`[plugins] …`).
- Các phòng dùng plugin thay đổi lối chơi sẽ chạy trận đấu trong một tiến trình con riêng biệt (mỗi tổ hợp nội dung một tiến trình, các phòng cùng tổ hợp dùng chung): đo thực tế trên máy phát triển, tiến trình con khởi động mất khoảng 0.2 giây, sau khi nạp dữ liệu và mã trận đấu chiếm khoảng 117 MB RAM (RSS), giới hạn heap mỗi tiến trình là 768 MB, tối đa 4 tiến trình đồng thời, tự động kết thúc sau 10 phút nhàn rỗi. Khi tiến trình con bị treo (10 giây không có nhịp tim), sập hoặc tràn bộ nhớ, chỉ trận đấu của tổ hợp đó kết thúc, phòng quay về sảnh và báo lý do, máy chủ và các phòng khác không bị ảnh hưởng.
- `SP_MATCH_HOST=worker` chuyển sang dùng worker thread (chạy trong tiến trình máy chủ, không tạo tiến trình Node riêng). **Máy chủ công cộng không được dùng**: đo thực tế trên Node 22, khi cấp phát một lượng lớn bộ nhớ cùng lúc làm tràn bộ nhớ trong worker thread, **toàn bộ tiến trình máy chủ** sẽ thoát (`FATAL ERROR: … Allocation failed`, mã thoát 134), khiến các phòng bản gốc cũng bị ngắt kết nối theo; cùng tình huống đó tiến trình con chỉ làm chết tiến trình con. Mặc định là tiến trình con (DESIGN §32.6).
- Mục `content.sets` tại `http://localhost:3000/healthz` là số lượng tổ hợp nội dung thay đổi lối chơi đang hoạt động.
- Cài đặt qua URL ([PLUGINS.md](PLUGINS.md) §17) chỉ chấp nhận https công cộng cổng 443 và bắt buộc phải đối chiếu SHA-256 của tệp zip; máy chủ tải về kiểm tra trước rồi mới đưa vào `plugins/`, không thực thi bất kỳ mã nào trong gói. Mạng nội bộ, localhost, link-local và `.local` mặc định bị từ chối; chuyển hướng tới các địa chỉ này hoặc rời khỏi https cũng bị từ chối. Thời gian chờ tổng bao gồm cả phần thân phản hồi chứ không tính lại ở mỗi bước chuyển hướng. Nếu chủ máy chủ muốn mở khóa cho một host nào đó, hãy ghi vào `allowDownloadHosts` ở trên hoặc `SP_PLUGIN_DOWNLOAD_ALLOW`.
- Khi có người báo lỗi, dòng `content:` trong thông tin chẩn đoán ghi rõ nội dung phòng đang dùng (`MODDED cs=… plugins=…` nghĩa là có bật plugin thay đổi lối chơi), mẫu báo lỗi cũng sẽ hỏi «Có bật plugin hay không». Lỗi ở phòng có plugin hãy tìm tác giả plugin trước, và cố gắng tái hiện trên bản gốc.


### Bảng điều khiển kiểm thử (0.3.1)

Mở xưởng plugin từ localhost hoặc mạng LAN, dùng chính khóa trong cửa sổ khởi động, bấm «Bảng điều khiển kiểm thử» trên thanh trên cùng; cũng có thể truy cập
`/studio/console.html`. Nó kế thừa giới hạn truy cập của xưởng và công tắc tắt `SP_STUDIO=off`, không mở thêm cổng mới.
Kịch bản được xác thực trên máy chủ, trận đấu chạy trong trình duyệt, không tạo ván đấu, không ghi chiến tích và không sửa đổi phòng thường. Kịch bản chỉ lưu trong trình duyệt,
nếu cần lưu lâu dài hoặc chuyển đi hãy tải về tệp JSON. Hướng dẫn thao tác xem [Hướng dẫn plugin cho người mới](PLUGIN-GUIDE.md#测试控制台).

Hộp cát chiến đấu (battle sandbox) chỉ chạy một trận đánh, không tạo phòng. Phòng kiểm thử cho cả ván đấu hoàn chỉnh mặc định bị tắt.

Cách bật: biến môi trường `SP_TEST_MODE=1`, hoặc tham số khởi động `scripts/start.sh --test-mode 1` (`scripts\start-windows.bat` tương tự).
`--test-mode` không kèm giá trị tương đương `--test-mode 1`. Giá trị nhận `off` / `1` / `force`. `off` sẽ xóa biến kế thừa. `1` (cũng như `true` / `yes` / `on` / `local`) có hiệu lực trên địa chỉ localhost hoặc mạng LAN rõ ràng. Khi mặc định gắn vào `::` / `0.0.0.0`, hệ thống kiểm tra card mạng của máy: nếu toàn bộ địa chỉ không phải nội bộ đều là loopback, mạng riêng (gồm CGNAT `100.64.0.0/10`), link-local hoặc IPv6 ULA thì chấp nhận `1` theo dạng LAN ([ASSUMED] việc mở cổng trên router giống với ghi thẳng địa chỉ LAN, do chủ máy chủ tự chịu trách nhiệm). Nếu có bất kỳ địa chỉ công cộng nào, hoặc bản thân địa chỉ lắng nghe là công cộng, thì `1` không bật, script khởi động và nhật ký máy chủ sẽ giải thích bằng tiếng Trung: chỉ chơi cục bộ dùng `--host 127.0.0.1`, chơi LAN dùng `--host <IP_LAN>`, muốn bật trên địa chỉ lắng nghe công cộng thì dùng `--test-mode force` (hoặc `SP_TEST_MODE=force`). `force` trên địa chỉ công cộng vẫn sẽ cảnh báo. Nếu điền giá trị không nhận diện được (ví dụ `forced`), chế độ vẫn tắt và cảnh báo lúc khởi động.
Trường hợp đi qua reverse proxy công cộng chuyển về loopback cục bộ vẫn xử lý như triển khai công cộng: tiến trình chỉ nhìn địa chỉ lắng nghe của chính nó và các card mạng trên máy. Khi chưa biết địa chỉ (chưa bind) thì luôn tắt. Nếu không khai báo biến này tức là tắt, thông điệp chào mừng không có `testMode`, sảnh không hiện «Phòng kiểm thử» và mọi yêu cầu kiểm thử đều bị từ chối.
Khi máy chủ đã chạy sẵn, `--test-mode` không làm thay đổi trạng thái của nó, phải dừng rồi mới mở lại.

Ai dùng được: chỉ chủ phòng mới tạo được phòng kiểm thử, và cũng chỉ chủ phòng tại thời điểm đó mới ra lệnh kiểm thử được. Phòng kiểm thử đồng minh có thể có người khác vào, trước khi tham gia hoặc xem trận phải xác nhận cảnh báo «Kiểm thử», lối vào phòng gần đây và thẻ phòng vẫn giữ nhãn, nhưng lệnh vẫn chỉ chủ phòng mới gửi được. Phòng thường không thể chuyển thành phòng kiểm thử trước khi khai cuộc hay giữa trận. Ghế khán giả không thể gửi lệnh.

Các lệnh đi qua chính các thao tác của ván đấu (cộng vốn, nhận quân cờ và trang bị, mở vòng, làm mới cửa hàng, nâng cấp, treo thưởng, chọn chiến lược, đếm ngược chuẩn bị), không viết riêng một bộ quy tắc khác. Có thể sửa vốn, lấy quân cờ / trang bị / vật triệu hồi thuộc sở hữu có trong nội dung lên bài tay, sửa Sinh mệnh mục tiêu của bản thân, sửa máu bể Thủ lĩnh và Sinh mệnh đội, nhảy tới một vòng hoặc giai đoạn nào đó, chỉ định cửa hàng lần tới, tắt hoặc khôi phục bộ đếm giờ giai đoạn, đặt số người bổ sung cho Minh Ước để kích hoạt Minh Ước và cộng dồn tới số lớp chỉ định, đổi chiến lược, nâng 1 cấp Trung tâm Điều phối, thêm một lệnh treo thưởng, tự chọn cho mình một thẻ Cơ biến. Sai số lượng hoặc id sẽ bị từ chối chứ không âm thầm sửa thành giá trị hợp lệ. Id hoặc chuỗi quá dài cũng bị từ chối thẳng, không cắt ngắn và không ghi vào nhật ký đầu vào. Mỗi loại lệnh tối đa 8 lệnh trong 10 giây, lượt thử của khách phòng và khán giả cũng tính vào hạn mức, và đếm trước khi ghi nhật ký kiểm toán. Khi Sinh mệnh mục tiêu đã là 0, nhảy vòng sẽ loại người chơi theo đúng cách tổng kết; nếu trên sân không còn người chơi sống sót sẽ kết thúc ván đấu và không sang vòng mới. Bản thân việc gán sinh mệnh thành 0 không loại ngay lập tức, trận đánh kế tiếp vẫn sẽ đi vào tổng kết. Khi nhảy vào vòng Thủ lĩnh ẩn, nếu Sinh mệnh đội chưa được gộp thì sẽ gộp theo cách lúc bắt đầu quyết chiến.

Những gì được ghi lại: mọi lệnh gửi tới trận kiểm thử (kể cả bị từ chối) đều vào nhật ký `[test-audit ROOM]` (ai, lệnh gì, thời gian bộ lập lịch, thành công hay mã lỗi), bảng điều khiển trong trận có thể xem các bản ghi gần đây. Bảng tổng kết và phát lại mang nhãn «Kiểm thử» cùng số lần thực thi thành công. Kết quả kiểm thử và việc thoát giữa chừng đều không lưu vào lịch sử trận đấu cục bộ. Máy chủ không trao danh hiệu, cúp hay phần thưởng, thống kê, thành tựu, huy hiệu và Chứng nhận Phòng thủ cũng không tính; không có công tắc «Bao gồm trận kiểm thử». Nhãn do máy chủ tạo, không nhận thay đổi từ client.

Ngoài ra, nhật ký JSON `[test-input ROOM]` ghi cấu hình ban đầu, đầu vào nền tảng và các callback hẹn giờ thực sự đã kích hoạt. Callback bị lát cắt thời gian chia nhỏ còn ghi thêm số bước đã chạy, khi phát lại sẽ dừng ở đúng số bước này và không đọc đồng hồ thực nữa. Một trận tối đa 4096 dòng nhật ký; khi đầy trận đó bị đánh dấu không thể phát lại, nhật ký kết thúc bằng một bản ghi `capped` thay vì cắt cụt âm thầm. Giữ trọn vẹn nhật ký từ dòng `init` của cùng một ván, dùng `server/match/testReplay.js` cùng phiên bản và cùng tổ hợp nội dung để phát lại ngoại tuyến; đây không phải giao diện phía client. Nhật ký do logger có sẵn của máy chủ xuất ra, không mở tệp riêng. Phòng có thể tái sử dụng, phân biệt các ván bằng dòng `init`. Trận kiểm thử chạy trên bộ lập lịch thật vẫn dùng lát cắt 8 ms cho giai đoạn chuẩn bị của bot và trận đấu trên máy chủ, chỉ thời gian ảo mới không giới hạn.

Lệnh kiểm thử chỉ sửa ghế của chính chủ phòng trong phòng hiện tại, không chạm tới phòng khác, trạng thái riêng của người khác, tệp máy chủ hay script plugin. Hộp cát chiến đấu vẫn chỉ chạy trong trình duyệt, không ghi vào trận đấu của máy chủ. Cảnh quan 3D và hiệu ứng chính thức vẫn phụ thuộc tài nguyên cục bộ ở Mục 6.

## 9. Hộp cát script (Sandbox) và CSP (Từ 0.3.0)

`SP_PLUGIN_SCRIPTS=sandbox` bật thực thi hộp cát SES cho nhóm `script`, mặc định tắt; nhóm `trusted` tuân theo ngưỡng thực thi nguyên bản ở Mục 10 và không bao giờ
đi vào hộp cát này. Khi mở máy chủ bằng script khởi động cũng có thể không đặt biến môi trường mà truyền thẳng tham số: `scripts/start.sh --scripts sandbox`,
`scripts\start-windows.bat --scripts sandbox`; trên Windows nhấp đúp `scripts\start-windows-sandbox.bat` tương đương cách sau (tham số nhận
`off` / `sandbox` / `trusted` / `trusted-force`, `off` sẽ xóa biến môi trường kế thừa; khi máy chủ đã chạy thì tham số không có tác dụng, phải dừng trước). Công tắc này cho phép triển khai công cộng, yêu cầu lock hợp lệ và mọi tệp khớp từng byte, nhưng không yêu cầu trusted pin và không cần từng người đồng ý
(người bảo trì xác nhận ngày 2026-10-14). Phòng gắn nhãn «Script (Sandbox)»; cùng một SDK, bộ mô tả (descriptor) và ngân sách đã được nối thông, không hạ cấp thực thi. Trận đấu trên trình duyệt của mọi plugin thay đổi lối chơi đều chạy trong Worker riêng, bộ giám sát treo (watchdog) mặc định 2 giây.
Khi áp dụng script chưa cache lần đầu, bước thăm dò đăng ký mỗi plugin mặc định tối đa 5 giây, sảnh (gồm cả phòng bản gốc) có thể khựng nhẹ; `SP_SCRIPT_PROBE_MS` có thể đặt trong khoảng 500–60000 mili-giây, máy chậm có thể tăng lên. Cả thành công lẫn thất bại đều được cache, nếu tệp hoặc thiết lập thay đổi cần thăm dò lại.
Máy chủ lưu trữ cho script sandbox bắt buộc chạy tiến trình con, bỏ qua `SP_MATCH_HOST=worker`; `--permission` của Node 22 chỉ mở quyền đọc thư mục cài đặt, không có quyền ghi tệp,
tạo tiến trình con, tạo luồng hay native addon, nhận nội dung qua JSON IPC, giữ nguyên giới hạn bộ nhớ và bộ giám sát nhịp tim hiện có.

Mô hình phân quyền của Node 22 không phải ranh giới bảo mật chống mã độc, và không hạn chế mạng. Sau khi thoát khỏi SES/V8 vẫn có thể truy cập mạng nội bộ, thư mục cài đặt và các file descriptor đã mở;
symlink bên trong thư mục cài đặt trỏ ra ngoài có thể mở rộng phạm vi nhìn thấy, hoặc bị kiểm tra đường dẫn thật của quyền Node từ chối. `node_modules` bắt buộc phải được cài thật sự bên trong thư mục cài đặt, không liên kết tới thư mục ngoài, nếu không sandbox có thể không nạp được SES / Acorn. Nên chạy bằng user ít quyền, tốt nhất triển khai trong container có giới hạn truy cập ra ngoài / mạng nội bộ, bộ nhớ và CPU
[ASSUMED]. Đừng đánh đồng việc bật sandbox với việc có thể chạy an toàn plugin từ bất kỳ nguồn nào. Tài liệu chính thức xem tại
[Node 22 permissions](https://nodejs.org/docs/latest-v22.x/api/permissions.html).

Toàn trang mặc định gửi header CSP, bao phủ trang chủ, trang phát triển và `/studio/`; importmap được cho phép bằng SHA-256 chính xác của nội dung, trang không có `unsafe-eval`.
Phông chữ giữ lại tên miền Google Fonts, style cho phép `unsafe-inline`, ảnh cho phép `data/blob`, media cho phép `'self'` và `blob:` (video nền sảnh và
kiểm tra thời lượng nhạc nền sảnh do người chơi chọn trên máy, không thêm nguồn từ xa; reverse proxy không được chặn media `blob:`), WebSocket, kết nối cùng nguồn và blob Worker được giữ lại.
Pixi dùng bộ chuyển đổi uniform không thực thi động. Chủ máy chủ có thể đặt `SP_CSP=off` để tắt chính sách toàn trang [ASSUMED], hoặc đặt `SP_CF_ANALYTICS=1` để mở cho beacon Cloudflare Web Analytics (script từ `https://static.cloudflareinsights.com`, báo cáo về `https://cloudflareinsights.com`), đặt `SP_CSP_NONCE=1` để thêm một nonce ngẫu nhiên mới vào `script-src` của mỗi phản hồi nhằm giúp Cloudflare JavaScript Detections hoạt động (Cloudflare sao chép nonce trong response header vào script nó chèn); plugin giao diện `/p/` và
CSP riêng của Worker mô phỏng không tắt theo công tắc này. `connect-src` toàn trang chỉ giữ `'self'`, WebSocket cùng nguồn hiện có vẫn kết nối bình thường. Reverse proxy nên giữ nguyên response header CSP, không chồng thêm chính sách làm chặn importmap hoặc Worker.
Phản hồi của Worker cho phép riêng `unsafe-eval` để `evaluate` của SES sử dụng, và đặt `connect-src 'none'`.
Script trang web thuộc nhóm trusted được phân phối từ cùng nguồn `/cs/<cs16>/scripts/<id>/<entry>`, đối chiếu bộ mô tả và byte phản hồi trước rồi mới `import` nguyên bản;
không cần thêm `data:`, `blob:` hay `unsafe-eval` vào `script-src` của trang. Tổ hợp trộn lẫn `script` và `trusted` được xử lý toàn bộ theo diện `trusted`, cần từng người đồng ý.

CSP và sandbox đã có bài kiểm thử trình duyệt trên Chrome (`SP_E2E=1 node --test test/ui/sandbox.e2e.test.js` cùng các bộ kiểm thử nêu trong DESIGN §32.11);
Firefox và Safari chưa được kiểm thử chuyên biệt, nếu gặp lỗi vui lòng gửi phản hồi kèm phiên bản trình duyệt.

## 10. Trusted script plugins (Thực thi tin cậy nguyên bản, giao diện thử nghiệm)

Các script mặc định bị tắt. Sau khi rà soát từng tệp, hãy đóng gói plugin và đặt `SP_PLUGIN_SCRIPTS=trusted`.
Trong `plugins/config.json`, thêm `"trusted": { "<id>": "<SHA-256 của plugin.lock.json>" }`. Bản lock chính xác và mọi
tệp phải khớp hoàn toàn; sau khi chỉnh sửa phải đóng gói lại và ghim lại mã băm. Danh mục vẫn liệt kê các script bị vô hiệu hóa kèm lý do từ chối.

Bắt buộc gắn vào một IP loopback hoặc IP LAN riêng tường minh. Địa chỉ công cộng và wildcard listener (`0.0.0.0`, `::`) sẽ từ chối
mã trusted; `SP_PLUGIN_SCRIPTS=trusted-force` ghi đè quy tắc này một cách tường minh [tên ASSUMED]. Việc kiểm tra dùng địa chỉ
lắng nghe thực tế chứ không bao giờ dùng địa chỉ từ request. Nếu phía trước máy chủ có reverse proxy công cộng, vẫn phải đưa ra cùng quyết định triển khai công cộng
`trusted-force` ngay cả khi listener đang chạy trên địa chỉ loopback. Chính sách class/allow của phòng vẫn áp dụng như bình thường.
Mọi cách viết số của IPv6 zero, IPv4 0/8 và các dạng ánh xạ IPv4 tương đương đều bị từ chối;
địa chỉ thực tế trả về sau khi bind được kiểm tra lại một lần nữa, và mọi dịch vụ trusted bị từ chối sẽ bị tiêu diệt và thu hồi (reaped).

Cơ chế này thực thi mã bên thứ ba nguyên bản (native): nó có thể kiểm soát toàn bộ trang trò chơi của người chơi, còn mã phía máy chủ có thể truy cập
tệp và mạng thuộc tài khoản máy chủ. Nhãn từ vựng “sandboxable” không phải là cơ chế cách ly. Mọi người chơi đã ngồi vào ghế phải chấp thuận
mã băm nội dung hiện tại trước khi bắt đầu; một biểu ngữ màu đỏ sẽ luôn hiển thị. Khán giả không đồng ý chỉ nhận được dữ liệu/snapshot.
Vòng lặp vô tận trên trang web không bị chặn bởi ngân sách hành động của P3a. Chỉ sử dụng mã nguồn mà tất cả người tham gia đều tin tưởng.

Mã lối chơi luôn chạy trong tiến trình con của trận đấu, kể cả bot và `SP_VERIFY`; nó không bao giờ chạy trong máy chủ chính.
Các entry máy chủ trusted thử nghiệm dùng một tiến trình con riêng và kích hoạt khi khởi động. Muốn thay đổi/thu hồi các entry đó phải khởi động lại;
muốn thu hồi snapshot đã ghim của một trận đang diễn ra phải kết thúc trận đó. Quá thời gian kích hoạt/yêu cầu (5 s), lỗi khởi động
và tắt máy chủ đều dùng SIGKILL và đợi tiến trình con đó thoát. Giới hạn old-space heap 128 MB của nó không phải giới hạn tổng bộ nhớ hay
hộp cát tiến trình con. Phần mở rộng kiểm tra sức khỏe (health extensions) giới hạn ở 16 KiB JSON UTF-8 cho mỗi plugin.

Bước tổng hợp giữ nguyên giao diện đồng bộ C1: một lần thăm dò đăng ký chưa cache sẽ làm sảnh tạm dừng tối đa 5 s cho mỗi
plugin (`SP_SCRIPT_PROBE_MS`, 500–60000: tăng lên trên máy chậm, nơi việc khởi động engine và SES tốn nhiều thời gian hơn),
bao gồm cả phòng bản gốc — một lần cho mỗi phiên bản plugin và thiết lập, vì kết quả được lưu cache. Thăm dò dùng SIGKILL và cache kết quả thành công/thất bại theo plugin, lock, bộ mô tả nguồn và
thiết lập (256 kết quả gần nhất). Lệnh cục bộ tường minh `node tools/plugin.mjs test <id>` cấp phép thực thi
mà không cần kiểm tra chế độ máy chủ hay trusted-pin; nó không phải bằng chứng rằng các tệp đó khớp với mã ghim sản xuất (production pin).
Đầy đủ về SDK, ghim mã, chấp thuận và giới hạn xem tại:
[PLUGINS §13](PLUGINS.md#13-scripts-p3a).

`--permission` của Node 22 **không hạn chế mạng** (TCP/UDP/DNS/lắng nghe đều có thể khả dụng). Symlink bên trong thư mục gốc cài đặt trỏ ra ngoài cũng sẽ
mở rộng phạm vi đọc được: không đặt loại liên kết này trong thư mục cài đặt, bao gồm `node_modules` trỏ ra ngoài, `npm link` và các liên kết cấu hình/lưu trữ. Nên dùng container hoặc
network namespace để giới hạn truy cập ra ngoài và mạng nội bộ, đồng thời đặt hạn mức bộ nhớ/CPU ở cấp OS. Tiến trình cha đã kiểm tra lại hình dạng và độ dài đối với IPC như log, lỗi khởi động, khung gửi đi, phản hồi RPC
(DESIGN §32.11), nhưng Node giải mã IPC trước khi kiểm tra lại, nên không thể dựa vào đó để tuyên bố miễn nhiễm với bom bộ nhớ hay ngập lụt thông điệp.

## 11. Các phiên bản chính thức (Từ 0.3.2)

Ngoài «Giai đoạn 2 - Nửa sau» (`act2autochess`) hiện tại, máy chủ còn cung cấp ba phiên bản chính thức trước đó: Giai đoạn 2 - Nửa đầu (`act2autochess@V2_1`),
Giai đoạn 1 - Nửa sau (`act1autochess`) và Giai đoạn 1 - Nửa đầu (`act1autochess@V1_1`). Dữ liệu đi kèm sẵn trong gói phát hành và Docker image (`data/versions/`).
**Khi không thiết lập, cả bốn phiên bản đều được bật** (theo thứ tự bảng đăng ký, phiên bản mặc định vẫn là Giai đoạn 2 - Nửa sau), góc trên bên phải sảnh có nút «Phiên bản». `npm start`, `scripts/start.sh` và
`scripts/start-windows.bat` không cần thêm tham số. `SP_VERSIONS=act2autochess` (hoặc danh sách chỉ chứa Giai đoạn 2 - Nửa sau) thu hẹp về duy nhất phiên bản này và sảnh sẽ không hiện nút Phiên bản.
Trường phiên bản bị bỏ qua trong phòng và thông điệp vẫn mang nghĩa hằng số mã `act2autochess` (DESIGN §35.23.11).

| Biến môi trường | Tác dụng |
|---|---|
| `SP_VERSIONS` | Bật những phiên bản nào. Không đặt tương đương `all` (bật cả bốn). Cũng có thể viết `all`, hoặc danh sách id phiên bản cách nhau bởi dấu phẩy, ví dụ `SP_VERSIONS=act2autochess,act1autochess`. Id viết sai sẽ được nhắc trong log khởi động và bỏ qua. `SP_VERSIONS=act2autochess` chỉ mở Giai đoạn 2 - Nửa sau |
| `SP_VERSION_DEFAULT` | Phòng mới sẽ dùng phiên bản nào khi không chỉ định (mặc định Giai đoạn 2 - Nửa sau); nếu không nằm trong danh sách đã bật sẽ nhắc và chuyển sang dùng phiên bản đầu tiên được bật |
| `SP_MAX_VERSION_HOSTS` | Giới hạn số tiến trình con chạy trận đấu theo phiên bản (mặc định bằng số phiên bản không mặc định được bật; miễn còn phiên bản không mặc định thì tối thiểu là 1) |

- Nhật ký khởi động sẽ in ra một dòng các phiên bản thực sự được bật, ví dụ `[versions] enabled: act2autochess (第二期下半, default), act1autochess (第一期下半)`.
- Người chơi tự chọn phiên bản ở sảnh (trình duyệt ghi nhớ); phiên bản của phòng do chủ phòng khởi xướng chuyển đổi, cần tất cả người chơi thật trong phòng đồng ý mới có hiệu lực (nếu chỉ có một người thật thì có hiệu lực ngay).
- Trận đấu của phiên bản không mặc định chạy trong tiến trình con riêng biệt (mỗi phiên bản một tiến trình, các phòng cùng phiên bản dùng chung), tính tách biệt với tiến trình con của plugin. Tiến trình chỉ được khởi chạy khi trận đầu tiên của phiên bản đó khai cuộc,
  máy chủ nhàn rỗi sẽ không tự kéo thêm tiến trình. Sau khi nạp dữ liệu và mã trận đấu, mỗi tiến trình chiếm khoảng 100+ MB RAM [ASSUMED: ước tính theo mức ~117 MB đo được của tiến trình con plugin], tự động kết thúc sau 10 phút nhàn rỗi;
  khởi động nguội mất khoảng 0.2 giây đến vài giây. Khi máy mini eo hẹp RAM, dùng `SP_VERSIONS` để chỉ bật các phiên bản cần thiết, hoặc dùng `SP_MAX_VERSION_HOSTS` để giới hạn số tiến trình tồn tại đồng thời.
- Thử nghiệm bố trận AI của các phòng này luôn tính trên máy chủ (không giao cho trình duyệt chủ phòng), nên CPU cao hơn một chút so với phòng phiên bản mặc định.
- Lần đầu tiên người chơi vào một phiên bản nào đó, trình duyệt cần tải dữ liệu của phiên bản đó (khoảng 5 MB, sau đó lưu cache).
- `http://localhost:3000/healthz` khi bật phiên bản không mặc định sẽ có thêm mục `versions` (không đặt biến môi trường sẽ có): các phiên bản đã bật, phiên bản mặc định và số lượng tiến trình con phiên bản. Lúc nhàn rỗi `workers` là 0.
- Cũng có thể thiết lập trong `startServer({ versions: { enabled, default, maxHosts } })` (ưu tiên hơn biến môi trường).

## 12. Sức chứa & Tinh chỉnh (Hạn mức phía máy chủ)

Các hạn mức dưới đây mặc định được ghi cứng trong mã nguồn và đều có thể ghi đè bằng biến môi trường; tùy chọn truyền tường minh vào `startServer()` vẫn được ưu tiên cao hơn nên việc kiểm thử hoàn toàn chủ động.
Khi khởi động sẽ in một dòng nhật ký ghi rõ các giá trị thực sự có hiệu lực:

```
[http] limits: rooms 1000 (16/network), matches 8/network, sockets 2000 (64/network)
```

`0` mang ý nghĩa khác nhau ở hai nhóm hạn mức: với **hạn mức toàn cục** (`SP_MAX_ROOMS`, `SP_MAX_CONNECTIONS`), giá trị `0` nghĩa là từ chối toàn bộ; với **hạn mức theo mạng**
(ba biến có đuôi `_PER_ADDR`), giá trị `0` mới là không giới hạn.

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `SP_MAX_ROOMS` | 1000 | Trần số phòng toàn cục (`0` = từ chối toàn bộ). Khi đầy, tạo phòng mới trả về «Lỗi nội bộ máy chủ» |
| `SP_MAX_ROOMS_PER_ADDR` | 16 | Số phòng tồn tại đồng thời của một mạng client đơn lẻ (`0` = không giới hạn) |
| `SP_MAX_MATCHES_PER_ADDR` | 8 | Số trận đấu diễn ra đồng thời của một mạng client đơn lẻ (`0` = không giới hạn) |
| `SP_MAX_CONNECTIONS` | 2000 | Số kết nối WebSocket đồng thời (`0` = từ chối toàn bộ). Khi đầy toàn cục, kết nối mới bị trả về **503** ngay ở giai đoạn upgrade |
| `SP_MAX_CONNECTIONS_PER_ADDR` | 64 | Số kết nối đồng thời của một mạng client đơn lẻ (`0` = không giới hạn). Khi một mạng vượt hạn mức, bị trả về **429** ngay ở giai đoạn upgrade |
| `SP_MAX_ONLINE` | 0 | Trần số **người chơi đã xác thực** trực tuyến đồng thời (`0` = không giới hạn). Khi đầy chỉ từ chối phiên mới (người chơi thấy «Máy chủ đã đầy»), token kết nối lại vẫn cho qua bình thường (chỉ ở tầng số người trực tuyến này, xem hai điều kiện tiên quyết của «Kết nối lại không bị từ chối» bên dưới) |

Vài lưu ý vận hành:

- **503 / 429 chỉ mô tả hạn mức số lượng kết nối.** Đầy kết nối toàn cục là **503**, chỉ khi vượt ngưỡng kết nối của một mạng đơn lẻ mới là **429**; cả hai đều kết thúc ngay ở giai đoạn upgrade,
  socket căn bản chưa thiết lập được và cũng chưa đi vào giao thức game. Hai hạn mức còn lại không nằm ở tầng này, đừng nhầm lẫn khi kiểm tra: đầy **số người trực tuyến** (`SP_MAX_ONLINE`) là
  khung «Máy chủ đã đầy» chỉ trả về sau `hello` (người đang chơi kèm token không bị ảnh hưởng), còn đầy trần **số phòng** là gói tin báo lỗi bên trong game.
- Cách tính «theo mạng» đến từ `clientAddress()`: chỉ khi `TRUST_PROXY` cho phép mới tin tưởng `CF-Connecting-IP` / `X-Real-IP` /
  `X-Forwarded-For`, nếu không cả dải người chơi sau NAT / CGNAT sẽ dùng chung một hạn mức — khi kết nối trực tiếp tại nhà không qua reverse proxy, đừng bật `TRUST_PROXY=1`.
- Nhập giá trị không hợp lệ (không phải số nguyên, số âm) sẽ **cảnh báo và giữ mặc định**, tránh vì một lỗi chính tả mà âm thầm mất lớp bảo vệ.
- «Kết nối lại không bị từ chối» chỉ đúng ở tầng **số người trực tuyến**, hai điều kiện tiên quyết còn lại vẫn có hiệu lực: nếu trần **số kết nối** (`SP_MAX_CONNECTIONS`) đã đầy,
  kết nối mang theo token vẫn bị chặn bằng **503** ở giai đoạn upgrade; nếu phiên vẫn đang sống trên một socket khác, `noReplace` (hoặc `claimAt` cũ hơn)
  sẽ khiến `hello` này trả về «Phiên đang được sử dụng ở nơi khác» thay vì tiếp quản, và không lấy lại được danh tính cũ.
- Phòng chỉ trả lại hạn mức khi thực sự bị xóa khỏi sảnh (`disposeRoom`), người chơi rớt mạng chưa tính: thời gian ân hạn rớt mạng ở sảnh (`lobbyGraceMs`) và cửa sổ kết nối lại phiên trong trận đấu là hai đồng hồ độc lập.
  Đồng hồ trước quản lý thành viên rớt mạng trong phòng chưa khai cuộc, đồng hồ sau quản lý kết nối lại trong trận; không thể dùng thời hạn của cái này để suy ra cái kia hay thời điểm hủy toàn bộ phòng.
  Khi kiểm tra lỗi «rõ ràng chẳng còn ai mà vẫn không tạo được phòng», trước tiên hãy xem phòng đó còn tồn tại hay không và có đang chờ thành viên rớt mạng không.
