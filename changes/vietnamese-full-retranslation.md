## 2026-12-03

### Complete Vietnamese re-translation and game-data overlay rebuild

- Re-translated all Vietnamese UI strings (`public/i18n/vi.json`) and dictionary entries (`tools/i18n/vi-pc.json`) from the Chinese/English sources against the project glossary:
  - Standardized all core Arknights and Stronghold Protocol terms (`Cán Viên`, `Tiến Sĩ`, `Lý Trí`, `Nguyên Thạch`, `Tinh Nhuệ`, `Kỹ Năng`, `Thiên Phú`, `Đặc Tính`, `Mô-đun`, `Công`, `Giáp`, `Máu`, `Kháng Phép`, `Tốc Đánh`, `Sát Thương Vật Lý`, `Sát Thương Phép`, `Sát Thương Chuẩn`, and all 70 subclass names).
  - Kept official English names for operators, skills, modules, outfits, and avatars, while deriving plain-text twins directly from rich-text translations.
- Rebuilt `data/i18n/vi.json` (`node tools/build-i18n.mjs --lang vi --dict tools/i18n/vi-pc.json --offline`), raising game-data translation coverage from 69.4% to 99.9% (26,401 / 26,417 texts).

Kind: player

Server cost: none
