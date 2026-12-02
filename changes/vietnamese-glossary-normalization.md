## 2026-12-02

### Normalize Vietnamese translation terminology and fix corrupted skill tags

- Standardized Vietnamese UI and skill descriptions in `public/i18n/vi.json` against the project glossary:
  - Unified `干员` to **Cán Viên** / **cán viên** (replacing machine-translated variants such as *Đặc vụ*, *Nhà điều hành*, *Người điều hành*, *Toán tử*, *Người vận hành*, and *Nhà khai thác*).
  - Standardized class, damage, and stat terms: `重装` → **Hộ Vệ**, `特种` → **Đặc Chủng**, `医疗` → **Y Tế**, `隐秘核心` → **Lõi Ẩn**, `真实伤害` → **Sát Thương Chuẩn**, `法术伤害` → **Sát Thương Phép**, `生命` → **Máu**, and `天赋` → **Thiên Phú**.
- Fixed 5 entries with leftover Chinese characters (`层数`, `阶数`, `盟约`) so 0 CJK characters remain in Vietnamese values.
- Repaired 40+ skill and talent descriptions affected by machine-translation corruption (`Zz` / `P0Zz` artifacts, unbalanced `<@ba.*>` / `<$ba.*>` rich-text tags, `|| |` duplicate-line artifacts, and mismatched numbers).

Kind: player

Server cost: none
