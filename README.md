# Stronghold Protocol: Alliance — Vietnamese Mod (`Stronghold-VN-Mod`)

Bản Việt hóa & mod dựa trên dự án mã nguồn mở gốc **[Stronghold-Protocol](https://github.com/sganggs/Stronghold-Protocol)** — bản làm lại phi thương mại chạy trên trình duyệt của chế độ chơi *卫戍协议：盟约 (Stronghold Protocol: Alliance)* trong Arknights.

![license](https://img.shields.io/badge/code%20license-GPL--3.0--or--later-blue)
![node](https://img.shields.io/badge/node-22%20%7C%2024-339933)

## Tuyên bố miễn trừ trách nhiệm

- Đây là dự án fan-made **phi thương mại**, không liên kết hay được ủy quyền bởi Hypergryph, Yostar hoặc các bên liên quan.
- Toàn bộ tài nguyên gốc của *Arknights* (tên nhân vật, hình ảnh, âm thanh, dữ liệu) thuộc bản quyền của chủ sở hữu gốc và **không** nằm trong giấy phép GPL-3.0 của mã nguồn. Xem chi tiết tại [NOTICE.md](NOTICE.md).

## Bắt đầu nhanh

Yêu cầu **Node.js 22 hoặc 24 (LTS)**.

```bash
git clone https://github.com/IX-Vyselotte/Stronghold-VN-Mod.git
cd Stronghold-VN-Mod
npm install
npm run setup
npm start
```

Hoặc chạy trực tiếp script khởi động (`scripts\start-windows.bat` trên Windows, `scripts/start.sh` trên macOS/Linux).  
Mở trình duyệt tại `http://localhost:3000/?lang=vi` để chơi với giao diện Tiếng Việt.

## Tài liệu & Đóng góp

- Dự án gốc: <https://github.com/sganggs/Stronghold-Protocol>
- Hướng dẫn phát triển & kiểm thử: [CONTRIBUTING.md](CONTRIBUTING.md)
- Quy chuẩn bản địa hóa (i18n): [docs/I18N.md](docs/I18N.md)
- Giấy phép mã nguồn: [LICENSE](LICENSE)
