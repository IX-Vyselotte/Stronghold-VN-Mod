## 2026-11-24

### Translated text for Operator Forge operators

- Operators added with Operator Forge now show translated names, traits, skills, talents and modules in English and Vietnamese, like the shipped operators.
- Before: only the buttons and labels around the forge were localized; the operator's own game text stayed Chinese.

Kind: player

Server cost:

| Measure | Typical | Worst case |
|---|---|---|
| Bandwidth out / in, per player | 0 / 0 MB/s (0 / 0 GB/day) during matches [src: no protocol code changed] | 0 / 0 MB/s (0 / 0 GB/day) [src: same] |
| Bandwidth out / in, per room (4 players) | 0 / 0 MB/s (0 / 0 GB/day) [src: no WebSocket sends added] | 0 / 0 MB/s (0 / 0 GB/day) [src: same] |
| Bandwidth out / in, 300 players | 0 / 0 MB/s (0 / 0 GB/day) [src: per player × 300] | 0 / 0 MB/s (0 / 0 GB/day) [src: same] |
| Server CPU | 0.1 % of one core, only on a host apply/delete [unverified] | 1 % while a pack scan rereads the language files [unverified] |
| Memory | 1 MB for the overlay in the pack registry [unverified] | 4 MB for one added operator's overlay [unverified] |
| Disk | 0 MB/day when the tool is unused [src: server/operator-forge.js writes only on apply/delete] | ~20 KB per language per applied operator (generated overlay) [unverified] |
| Bot budget | 0 ms/round [src: no bot code changed] | 0 ms/round [src: same] |

- Cap: one generated overlay file per language, rewritten only by a host apply/delete [src: tools/operator-forge.mjs].
- Switching to English or Vietnamese fetches one extra static overlay file (~1–20 KB for the operators added so far) [unverified]; matches send no extra WebSocket traffic [src: no protocol code changed].
- Estimated (not measured with the dev traffic meter): the generated files are host-only work and idle during matches.

News:

- point: Operators added with Operator Forge now show translated names, traits and skills in English and Vietnamese
  zh: 通过干员工坊添加的干员现在会在英文和越南语中显示翻译后的姓名、特质与技能
  ja: オペレーターフォージで追加したオペレーターは、英語とベトナム語で名前・特性・スキルが表示されます
  ko: 오퍼레이터 포지로 추가한 오퍼레이터는 영어와 베트남어로 이름, 특성, 기술이 표시됩니다
  zh-TW: 透過干員工坊新增的干員現在會以英文與越南語顯示翻譯後的姓名、特質與技能
