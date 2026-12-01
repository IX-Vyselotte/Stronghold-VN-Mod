## 2026-11-25

### Operator Forge can choose the installed dub

- The forge page now has a *Voice language* selector beside the battle-voice option: all (as before), CN, JP, EN, KR or
  the operator's own-language dub. Choosing one downloads only that tree, plus CN when the wiki page has CN lines so
  the client's per-line fallback still works. All files and the preview token carry the choice; the player's own
  Settings voice pick is untouched.
- Before: enabling voices downloaded every dub the wiki offered, with no way to choose one for a newly added operator.

### Optional wiki-wide voice variety

- *Use every wiki dialogue line for battle voices* appends each parsed wiki row to the slots a match actually plays,
  after the row's official trigger line. A repeated skill, deployment or selection now draws from many lines instead
  of always saying one sentence; the official mapping remains the default when the box is off.
- [ASSUMED: reusing non-battle wiki rows in played slots is an approved variety option, not an official placeType rule — user OK 2026-11-25]. No rate, cap, weight or interval is invented: the client keeps its existing equal-chance draw [src: public/js/audio.js:428-440].

Kind: player

Server cost:

| Measure | Typical | Worst case |
|---|---|---|
| Bandwidth out / in, per player | +0 / 0 MB/s (+0 / 0 GB/day) [src: server/operator-forge.js:172-195 passes the two options to an offline preview write] | +0.02 / 0 MB/s (+0.2 / 0 GB/day) [unverified] |
| Bandwidth out / in, per room (a solo room seats one human) | +0 / 0 MB/s [src: the forge page is a standalone tool, not a match message] | +0.02 / 0 MB/s [unverified] |
| Bandwidth out / in, 300 players | +0 / 0 MB/s [src: no WebSocket field is added] | +6 / 0 MB/s (estimated worst × 300) [unverified] |
| Server CPU | <0.1 % of one core [unverified] | <0.5 % of one core [unverified] |
| Memory | <0.1 MB [unverified] | 1 MB [unverified] |
| Disk | 0 MB/day [src: files are written only by an explicit /preview or /apply, not per round] | 0 MB/day |
| Bot budget | 0 ms/round [src: no bot code changed] | 0 ms/round |

- Cap: one wiki dialogue page per preview, one Ogg line playing at a time [src: public/js/audio.js:2290-2308], and a
  download bounded by the parsed rows times the selected trees [src: tools/operator-forge-voice.mjs:208-270]. No new
  timer, periodic send or per-round work.
- The Ogg worst case is one extra stream on the same static-file path already used by forge voices; variety changes
  which file is chosen, not how many play at once. CPU, memory and the stream rate are estimates; the dev traffic
  meter was not run for this tool-only option.

News:

- highlight: Operator Forge now lets you pick the dub to install and optionally use every wiki line for battle voices
  zh: 干员工坊现在可选择安装的配音，并可让战斗语音使用维基全部台词
  ja: オペレーターフォージでインストールするボイス言語を選び、Wiki の全セリフを戦闘ボイスに使えます
  ko: 오퍼레이터 포지에서 설치할 음성을 선택하고 위키의 모든 대사를 전투 음성으로 쓸 수 있습니다
  zh-TW: 幹員工坊現在可選擇安裝的配音，並可讓戰鬥語音使用維基全部台詞
- point: Choose CN / JP / EN / KR / native when adding an operator; the Chinese per-line fallback is kept
  zh: 添加干员时可选中文 / 日语 / 英语 / 韩语 / 本土语言，并保留中文逐句回退
  ja: 干員追加時に中国語 / 日本語 / 英語 / 韓国語 / 現地語を選べ、中国語の行単位フォールバックも残ります
  ko: 추가할 때 중국어 / 일본어 / 영어 / 한국어 / 현지어를 고를 수 있고 중국어 줄 단위 대체도 유지됩니다
  zh-TW: 新增幹員時可選中文 / 日語 / 英語 / 韓語 / 本土語言，並保留中文逐句回退
- point: The optional variety gives repeated battle events different lines instead of one sentence
  zh: 可选的多样化让重复的战斗事件播放不同台词，而不再只有一句
  ja: 任意の多様化で、繰り返す戦闘イベントが同じ一文ではなく別のセリフを話します
  ko: 선택형 다변화로 반복되는 전투 이벤트가 같은 한 문장 대신 다양한 대사를 재생합니다
  zh-TW: 可選的多樣化讓重複的戰鬥事件播放不同台詞，而不再只有一句
