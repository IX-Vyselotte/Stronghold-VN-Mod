# Thông báo bản quyền và sử dụng (NOTICE)

**Stronghold Protocol: Alliance (卫戍协议：盟约)** là **bản tái hiện phi thương mại do người hâm mộ thực hiện** của chế độ chơi giới hạn thời gian «卫戍协议：盟约» trong *Arknights*, **không có bất kỳ mối liên hệ nào** với Shanghai Hypergryph Network Technology Co., Ltd. (Hypergryph), Yostar hoặc các bên liên kết, đồng thời cũng không được các bên này ủy quyền hay chứng thực.

## 1. Giấy phép mã nguồn: GPL-3.0-or-later

Copyright (C) 2026 Stronghold-Protocol contributors

Mã nguồn và văn bản tài liệu do dự án tự biên soạn (`server/`, `shared/`, JS / CSS / HTML trong `public/`, `tools/`, `scripts/`, `test/`, `docs/`, v.v.) được phát hành theo **Giấy phép Công cộng GNU phiên bản 3 hoặc (tùy bạn chọn) bất kỳ phiên bản mới hơn nào** (GPL-3.0-or-later); xem toàn văn tại [LICENSE](LICENSE). Bạn có thể sử dụng, chỉnh sửa và phân phối lại phần mã nguồn này theo các điều khoản của giấy phép đó.

Ngoại lệ:

- `tools/local-extract/aklz4.py` có nguồn từ [isHarryh/Ark-Unpacker](https://github.com/isHarryh/Ark-Unpacker), giữ nguyên giấy phép BSD-3-Clause (xem `tools/local-extract/LICENSE-Ark-Unpacker.txt`).
- Các thư viện bên thứ ba cài đặt qua npm (PixiJS, pixi-spine, Preact, htm, three.js, ws, v.v.) và các phông chữ giữ nguyên giấy phép gốc tương ứng; xem [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

**Ghi nhận đóng góp bản dịch tiếng Anh**: Văn bản giao diện tiếng Anh `public/i18n/en.json` và bản dịch bổ sung cho văn bản trong game `tools/i18n/fallback-pr70.json` dựa trên bản dịch của **@YuriRestia** trong GitHub PR #70 (nhánh `en-translation`), được chủ sở hữu dự án quyết định (2026-10-05) giữ nguyên ghi công tác giả và phát hành cùng dự án theo GPL-3.0-or-later; các văn bản lấy từ ak-spa-database.pages.dev (không nêu rõ giấy phép) trong PR #70 không được sử dụng. Văn bản game tiếng Anh `data/i18n/en.json` là dữ liệu từ máy chủ tiếng Anh chính thức (xem Mục 2).

**Ghi nhận đóng góp tải trước tài nguyên (Asset preload credit)**: Tính năng «Cài đặt ▸ Tải trước tài nguyên» (`public/resource-sw.js`, `public/js/resources/`, `shared/resources.js`, `server/resources.js`) được xây dựng dựa trên mô-đun tải trước tài nguyên của [xinhai-ai/Stronghold-Protocol](https://github.com/xinhai-ai/Stronghold-Protocol) (`public/resource-sw.js`, `public/js/resources/`, `server/resources.js`, GPL-3.0-or-later); bản quyền thuộc về các cộng tác viên của dự án đó và được phát hành cùng dự án này theo GPL-3.0-or-later.
Phần tải trước tài nguyên (Settings ▸ Preload Assets) dựa trên trình tải trước của xinhai-ai/Stronghold-Protocol (GPL-3.0-or-later); bản quyền thuộc về các cộng tác viên của dự án đó và được phân phối theo cùng giấy phép.

**Quyền bổ sung (GPL-3.0 Mục 7)** — Additional permission under GNU GPL version 3 section 7:

> If you modify this Program, or any covered work, by linking or combining it with the Spine Runtimes (as shipped in
> pixi-spine, or a modified version of them), containing parts covered by the terms of the Spine Runtimes License
> Agreement, the licensors of this Program grant you additional permission to convey the resulting work.
> Corresponding Source for a non-source form of such a combination shall include the source code for the parts of
> the Spine Runtimes used as well as that of the covered work.

(Ý chính: cho phép kết hợp dự án này với Spine Runtimes trong pixi-spine rồi phân phối lại; bản thân Spine Runtimes vẫn chịu sự ràng buộc của giấy phép riêng.)

## 2. Nội dung không thuộc dự án và không chịu sự điều chỉnh của GPL

Toàn bộ **tên gọi, nhân vật, mỹ thuật, mô hình Spine, hình ảnh giao diện, âm nhạc, hiệu ứng âm thanh, văn bản và dữ liệu trò chơi** liên quan đến *Arknights* và «卫戍协议» đều thuộc bản quyền của Shanghai Hypergryph Network Technology Co., Ltd. và các bên được cấp phép (Yostar, v.v.). Cụ thể bao gồm:

- `public/assets/**` trong gói phát hành đầy đủ (bao gồm mô hình bàn cờ 3D, texture và hiệu ứng chiến đấu chính thức `public/assets/local/**` được trích xuất cục bộ từ client chính thức) và `public/fonts/**` (phông chữ thuộc về tác giả tương ứng);
- `data/*.json` và `data/i18n/*.json` (văn bản máy chủ tiếng Anh chính thức) được tạo từ bảng dữ liệu chính thức, cũng như `docs/research/*.json`, `test/fixtures/official-waves.json`, `public/dev/recordings/*.json` có chứa hoặc được suy xuất từ dữ liệu trò chơi;
- Ảnh chụp màn hình trò chơi trong `docs/img/`;
- Văn bản từ các trang cộng đồng như PRTS, BWIKI, NGA, Bahamut, v.v. được trích dẫn trong `docs/` (vẫn tuân theo giấy phép của nguồn gốc; văn bản wiki theo CC BY-NC-SA);
- `public/icons/result-alt.jpg`: Tranh minh họa do họa sĩ **3e46** vẽ (ủy thác ẩn danh, bài đăng gốc: https://x.com/Gan3E_CSL/status/2030836795823231164), được sử dụng với sự cho phép của họa sĩ (toàn bộ quyền thuộc về họa sĩ).

Những nội dung này **không nằm trong phạm vi cấp phép của GPL-3.0** và dự án này cũng không có quyền cấp bất kỳ quyền nào đối với chúng cho bất kỳ ai.

Hiệu ứng chiến đấu chính thức (0.3.0 «官方特效» / Official VFX): Hệ thống hạt, lưới (mesh), texture và hoạt ảnh của hiệu ứng được trích xuất cục bộ từ client chính thức của *Arknights* (`tools/local-extract`, có kèm một bản trong gói đầy đủ), cũng thuộc nhóm nội dung nêu trên và không chịu sự điều chỉnh của GPL; các shader dùng để phát chúng (`public/js/render/vfx/glsl.js`) là mã GLSL do dự án tự viết lại dựa trên phép tính của shader trong client chính thức — kho lưu trữ không chứa mã nguồn shader chính thức.

## 3. Chỉ dành cho mục đích phi thương mại

- Dự án này chỉ phục vụ cho **học tập, nghiên cứu và giải trí cá nhân phi thương mại**.
- Chủ sở hữu quyền đối với tài nguyên và dữ liệu trò chơi không cấp phép cho dự án này hay người dùng thực hiện bất kỳ hoạt động thương mại nào; do đó mọi thứ chứa hoặc phụ thuộc vào các tài nguyên này — bao gồm gói phát hành đầy đủ, máy chủ dựng lên, ảnh chụp màn hình, video quay lại và livestream, v.v. — đều **không được sử dụng để kiếm lợi dưới bất kỳ hình thức nào**. Bao gồm nhưng không giới hạn ở:
  - Bán hoặc phân phối có thu phí;
  - Mở máy chủ thu phí, phòng chơi thu phí hoặc gói hội viên;
  - Chèn quảng cáo;
  - Nhận tiền thưởng, tài trợ hoặc gọi vốn cộng đồng gắn với dự án này;
  - Đóng gói vào bất kỳ sản phẩm hoặc dịch vụ có thu phí nào.
- Khi phân phối lại gói đầy đủ, vui lòng giữ nguyên thông báo này, [LICENSE](LICENSE) và [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md), đồng thời ghi rõ tính chất phi chính thức và phi thương mại.
- Bản thân giấy phép GPL cho phép sử dụng **mã nguồn** cho mục đích thương mại; các hạn chế nêu trên áp dụng đối với tài nguyên và dữ liệu trò chơi không thuộc dự án này.

## 4. Thông báo từ chủ sở hữu quyền và gỡ bỏ nội dung

Nếu bạn là chủ sở hữu quyền liên quan và cho rằng bất kỳ nội dung nào của dự án là không phù hợp, vui lòng mở Issue tại kho lưu trữ này (hoặc liên hệ với chủ sở hữu kho lưu trữ qua GitHub); chúng tôi sẽ xóa nội dung liên quan, hoặc gỡ bỏ gói phát hành đầy đủ hay thậm chí toàn bộ kho lưu trữ trong thời gian sớm nhất.

## 5. Tuyên bố miễn trừ trách nhiệm

- Dự án này được cung cấp theo nguyên trạng («as-is»), **không kèm theo bất kỳ bảo đảm nào, dù rõ ràng hay ngụ ý** (xem Điều 15, 16 của LICENSE).
- Người dùng tự chịu mọi rủi ro khi sử dụng, vận hành hoặc công khai dự án này, bao gồm an toàn mạng, công cụ và dịch vụ chơi trực tuyến của bên thứ ba, cũng như quy định pháp luật tại địa phương.
- Dự án này không yêu cầu và cũng không bao giờ hỏi bất kỳ tài khoản trò chơi nào; tính năng trích xuất cục bộ tùy chọn chỉ đọc các tệp client đã được cài đặt trên máy của bạn.

---

**Tóm tắt (bản tiếng Anh).** Bản tái hiện phi chính thức, phi thương mại do người hâm mộ thực hiện; không liên kết với hay được Hypergryph hoặc Yostar chứng thực.
Mã nguồn riêng của dự án sử dụng giấy phép GPL-3.0-or-later (kèm quyền bổ sung cho phép liên kết với Spine Runtimes nêu trên). Toàn bộ tên gọi, mỹ thuật, mô hình, âm thanh và dữ liệu của *Arknights* — bao gồm mọi thứ trong `public/assets/` ở gói phát hành — thuộc bản quyền © Hypergryph / Yostar và các bên cấp phép, **không** nằm trong phạm vi GPL, và chỉ được sử dụng cho mục đích học tập và cá nhân phi thương mại: nghiêm cấm bán, phân phối thu phí, mở máy chủ thu phí, quảng cáo, quyên góp hay bất kỳ hình thức kiếm tiền nào khác. Chủ sở hữu quyền có thể yêu cầu gỡ bỏ thông qua GitHub Issue và nội dung sẽ được hạ xuống. Không có bất kỳ bảo đảm nào dưới mọi hình thức.
Các chuỗi giao diện tiếng Anh được khởi tạo từ GitHub PR #70 của @YuriRestia (được ghi công và phát hành cùng dự án theo GPL-3.0-or-later); văn bản trò chơi tiếng Anh (`data/i18n/en.json`) là dữ liệu chính thức từ client EN tương tự như `data/*.json`.
Tên tiếng Anh, kỹ năng, thiên phú và mô-đun của các Cán viên mà client EN chưa có (可露希尔, 予愿安洁莉娜, 凯尔希·思衡托, 机械师, 维伊, 谬因, 珊比, 克莱门莎; trong `tools/i18n/fallback-pr70.json`) tuân theo cách dùng từ của arknights.wiki.gg (https://arknights.wiki.gg/wiki/Operator/List#CN_Operators, CC BY-SA 4.0), kèm theo các chỉ số của bản tái hiện. Trang wiki chưa có tên tiếng Anh cho các mô-đun chỉ có ở máy chủ CN là 好时节 (Shu, GUA-Y) và “前路” (Ulpianus, CRU-Y), hoặc cho phần nâng cấp GUA-Y của thiên phú 天有四时 của Shu; các tên đó là cách diễn đạt riêng của fork này cho đến khi client EN bổ sung.
