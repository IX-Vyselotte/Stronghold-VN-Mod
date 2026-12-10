# Operator Forge — adding an operator from the wiki

The in-game launcher is **Settings → Add Operator** (`public/js/ui/settings.js`). It opens
`/tools/add-operator.html?lang=<current language>`, a standalone browser page served by the game server. Passing the
language avoids a first paint in Chinese while the new page waits for its pack index; the option chips themselves are
game texts and are redrawn when the locale overlays finish loading (see [Language and live data](#language-and-live-data)).

## What it does

1. Searches `arknights.wiki.gg` through the MediaWiki API (`action=query&list=search`, `origin=*`), so names with
   parentheses, slashes, hyphens, superscripts, etc. work without URL hacks. Redirects are followed; the page's
   `filename` field is mapped to the official `char_*` id.
2. Reads the official `Kengxxiao/ArknightsGameData` tables and calls the same `buildChess()` / `buildTokens()`
   helpers as `tools/build-data.mjs`. The generated pair is therefore identical in shape to a pool chess:
   - normal: `phase=1`, max E1 level, `skillLevel=7`, no module;
   - golden: `phase=2`, max E2 level, `skillLevel=10` (M3), module at its maximum level;
   - the skill keeps its official `prefabId` / blackboard. A forge-added operator gets the corresponding **existing
     common skill effect** (Attack Up, Quick Attack, Healing Up, Defense Up, Attack Speed Up, Charge Cost) automatically
     through `server/sim/content/prefab.js`; no effect id has to be chosen in the form;
   - the attack and skill-windup timings (`attackAnim` / `beginAnim`) are stamped from the merged manifest after the
     art is downloaded, so a forged operator animates with the same timing as a shipped one (docs/DATA.md §2.3);
   - tier and the three option groups are exactly the ones selected in the form: **阵营** (origin bonds: Yan,
     Victoria, Laterano…, `bondType: SEASON`), **效果** (board-count effect bonds: Aid, Resilient, Investor…,
      `bondType: REGULAR`) and **驻守 / Thuộc tính** (garrisons). 阵营 / 效果 are filtered against `data/bonds.json`
      plus the Bond Forge overlay, 驻守 against `data/garrisons.json` plus the forge overlay; unknown ids are
      rejected instead of invented and multiple selections are allowed. Ticked garrison records and authored
      Vietnamese effect sentences now arrive in **one** `garrisonSpec` field; see
      [FORGE_THUOC_TINH.md](FORGE_THUOC_TINH.md) for syntax, validation and the shipped-record field mapping.
      The engine still stores 阵营 + 效果 together in the chess's single `bondIds` array.
3. Downloads only that operator's avatar, portrait, skill icons, sub-profession icon and Spine front/back models
   into `public/assets`, normalizes the atlases and patches `data/assets.json`. Optionally (see
   [Battle voices](#battle-voices)) it also retrieves that operator's real voice buttons from `arknights.wiki.gg`
   and appends them to the same manifest's `audio.voice*` trees.
4. Writes both records to `data/chess.json` (and tokens to `data/tokens.json`), appends membership to
   `data/bonds.json` / `data/garrisons.json`, and persists everything in `data/custom-operators.json`. A later
   `npm run build-data` re-merges that overlay, so the operator is not lost on rebuild.
5. Creates `{ zh: text }` display entries in **all five** interface packs (`en`, `vi`, `ja`, `ko`, `zh-TW`), plus a
   path-keyed game-text overlay in the same format as `data/i18n/<lang>.json` for each pack. They are persisted in
   `data/custom-i18n.json` (see [Display translation](#display-translation)). The game continues to read the Chinese
   source strings for the simulation; the overlays only change what is displayed.
6. Reloads the server's data snapshot, bumps a data generation and tells connected pages to reload. The Lobby reads
   that snapshot through a live `getData()` getter (§37.116), so the reload also reaches the `GameData` / `SharedPool`
   of the **next** match; closing over the boot object previously left the shop stale while Loadout looked correct.
   A page outside a match reloads at once; one with a match on screen waits for that match (settlement included) to
   end. **Then start a new match**: a match opened before Apply keeps its own data snapshot, so refreshing its shop
   can never add the operator. No economy config change is needed: a forge record is a visible `PRESET` chess, so
   `GameData.visibleChess` admits it and `poolCopies()` gives it the tier's copies (and the same co-op / large-room
   multiplier), with no `custom` or rarity filter. Every shop slot is a copy-weighted draw over the unbanned pool with
   `maxTier: shop.level`, so its odds equal an un-overridden shipped chess of that tier; a tier-2 addition still needs
   shop level 2+, and a three-card roll can miss it.

   For pre-match bans, an added operator **with** a ban-capable Tộc/Hệ bond uses the official "all bonds disabled"
   subset rule exactly like shipped operators. An added operator whose bond list is empty or contains only a weight-0
   active bond (normally 协防干员 / `emptyShip`) could never satisfy that rule; `drawDisabledBonds()` instead gives it
   the shipped same-tier roster's observed ban share under that match's disabled set. The probability comes from the
   same ban draw, not a tuned number, and a derived RNG leaves the match's setup stream unchanged (§37.115).

A timestamped backup of every touched JSON file is written under
`.cache/operator-forge/backups/<timestamp>/` before applying or editing. An edit takes **one** backup for the whole
removal + rebuild: the chess id embeds the tier, so changing tier replaces both records, their tokens, memberships,
assets and translations instead of mutating the tier field alone. Editing a **shipped** operator (`data/chess.json`)
takes the other path: `POST /edit` with `shipped: true, chessId` saves a **full replacement snapshot** in
`data/custom-operators.json → shippedReplacements[<baseId>]` and writes that whole pair into the generated tables. It
keeps every id (`chessId`, `baseId`, `goldenId`, `charId`, `identifier`), mirrors the new bond/garrison `members` /
`owners`, and **never** creates a custom operator entry or a second chess id. The first pre-edit snapshot is kept in a
separate `shippedOriginals[<baseId>]` collection and is not overwritten by later edits; `POST /revert` deletes the
replacement, restores that original and its memberships, then clears the saved original. `/preview` is a read-only plan
with `before` / `after` and membership diffs; `/edit` and `/revert` replan from the files as they stand before the
single write. `tools/build-data.mjs` re-applies saved replacements after rebuilding the official tables, so a rebuild
cannot silently restore the shipped tier/bonds/garrisons. The shipped plan carries `shipped: true`, so the token from
that preview is accepted by `/edit` and refused by `/apply`; the browser keeps the disabled skill/module selects as
loaded and re-ticks bonds from `after.normal.bonds` instead of expecting the added-operator DTO's flat `bonds` array.

## HTTP API

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/operator-forge/meta` | GET | tiers, valid `tribes` / `systems` / `garrisons` (plus the combined `bonds`, including Bond Forge bonds) ids, already-added operators, shipped operators, `i18n` counts and `dataGeneration` |
| `/api/operator-forge/search?q=` | GET | wiki page titles |
| `/api/operator-forge/preview` | POST | resolve + build + translate + download; or `{shipped: true, chessId, …}` for a read-only shipped-edit plan. Returns a preview, `translations`, a 15-minute token |
| `/api/operator-forge/apply` | POST | commit with `{token}` (or the same options) and reload data |
| `/api/operator-forge/edit` | POST | `{charId, ...options}` (or `{token, charId}`): replace a forge-added operator's pair; or `{shipped: true, chessId, ...options}` / `{token, shipped: true}`: save a shipped replacement record. Both reload data |
| `/api/operator-forge/revert` | POST | `{chessId}` (or `baseId` / `goldenId` / `charId`): remove a shipped replacement, restore its saved original and reload data |
| `/api/operator-forge/delete` | POST | `{charId}` (or `baseId` / `goldenId`): remove a forge-added operator and reload data |
| `/api/operator-forge/apk/devices` | GET | connected ADB serials, states and model labels for the install target |
| `/api/operator-forge/apk` | POST | `{install, serial}`: export the current tree, optionally install on that exact device (local/private only) |
| `/api/operator-forge/apk/status` | GET | poll the single export job: phase progress, elapsed time, measured ETA, log tail |
| `/api/operator-forge/apk/download` | GET | stream the signed APK from the pipeline result |

`preview` / direct `apply` accept either the legacy `bonds: [...]` array or the split `tribes: [...]` +
`systems: [...]` arrays; both become the engine's single `bondIds` list. Ticked garrisons and authored text share one
`garrisonSpec: { picked, text, alliances, allianceLines, alliance, label }`; the legacy flat
`garrisons` / `garrisonText` / `garrisonAlliance` / `garrisonLabel` keys are still normalised into that
same object. `allianceLines` has one id array per authored line, so a paste spanning several alliances
is compiled line by line rather than flattened into one guessed set. `shared/garrison-effect-compiler.js`
parses each recognised line into a real garrison record using only the author's numbers and the authoritative alliance
ids; unrecognised lines are returned as errors with a reason instead of guessed mechanics. The generated ids are
`garrison_x_bf_<charId>_NN`, one per rule (`01`, `02`, …), and are appended to the operator's `garrisonIds`.

The **Vietnamese-only translation panel** is now the sole authored-Attribute input and sits before the
self-selected shipped garrison chips; the old free-text and typed-label boxes are gone. The author pastes
Vietnamese sentences written like the shipped Attribute translations and presses *Translate*, without
filling in an alliance id, handler, rate or layer count. `translateGarrisonText()` resolves each name
against the already-loaded `/meta.bonds` options, compiles every line separately and shows the exact record
shape; an ambiguous name is reported with all candidates, and the alliance dropdown below the box can
disambiguate it before translating again. The panel uses the localized label to match the author's sentence
but keeps the authoritative source name in the canonical Chinese `desc`. *Use in garrison* confirms that
selection; Preview/Apply read the same textarea, so there is no second field to keep in sync. The
supported shipped-style patterns (`<When obtained> … Tầng cho Liên minh [X]`, `+N% ATK và HP`,
`Cứ mỗi M Tầng … Đặc vụ này nhận +N% ATK` / `+N ASPD`), the consumed variables (funds / refreshes /
layers / kills), the Forge-only HP-lost and kill counters with optional out-of-combat expiry
(`[ASSUMED] user OK 2026-11-28`), the older Forge grammar still readable, the rejection rules and the
shipped-record alternative are in [FORGE_THUOC_TINH.md](FORGE_THUOC_TINH.md). An
omitted / empty bond selection keeps the wiki-inferred bonds on add and preview; an **edit** sends `bonds: []`
explicitly to clear them, and `moduleId: 'none'` to remove a module (`""` still means "infer"). `voices: true` enables the optional wiki voice pass
([Battle voices](#battle-voices)); it defaults to false. `voiceLang` (`all` / `cn` / `jp` / `en` / `kr` / `native`)
and `voiceVariety: true` refine that pass; the CLI mirrors them with `--voice-lang <lang>` and `--voice-variety`,
alongside `--tribes` / `--systems` and `--voices`.

The page's **已添加干员** section lists every operator in `data/custom-operators.json` (from `/meta.entries`).
The pre-provided presets in that catalogue [src: `data/custom-operators.json:3-10`] stay listed here for editing and
deletion, but the Operator Loadout hides them by their exact ids (`public/js/ui/loadoutModel.js`); operators added with
this page are unaffected. **删除** calls `/delete`, which removes every generated tier pair, its tokens, bond/garrison memberships, its asset
manifest entry/files and its per-operator game-text overlay (the aggregate `data/i18n/forge.<lang>.json` is rebuilt
from the operators that remain), while keeping a timestamped backup under `.cache/operator-forge/backups/`. Unused flat
translation keys are harmless and are left in place in case a Chinese string is shared with another operator. **编辑**
loads an entry back into the same form (tier, skill, module, bonds, garrisons, authored garrison text and voice choices)
and **更新** calls `/edit`; the pair is regenerated in place of the old one, the new display strings are merged into
all five `public/i18n/<lang>.json` packs, the voice choice is persisted on the entry, and unused retrieved Ogg files are
removed. Authored garrison records are persisted separately in `custom.garrisonRecords`; an edit reuses only this
operator's own generated ids, so a different operator's record is never overwritten. `/delete` removes both the
membership and its full authored record. Flat translations shared with other operators are kept. Like apply, an edit
or delete bumps the generation and reloads connected pages; start a new match with the updated roster.

The separate **官方干员（保留原 ID）** section lists the shipped pairs from `data/chess.json` (`/meta.shipped`,
keyed by `chessId`, not `charId`: the same `charId` can exist at two tiers). Rows with an active replacement carry
`updated: true` and show a localized **已更新** pill plus **撤销更新**. **编辑** pre-fills only the editable fields —
tier, bonds and the shared `Thuộc tính` spec; wiki name, skill, module and voice controls are disabled and stay untouched.
`/meta.shipped` carries only the pair's garrison ids, so the Vietnamese sentences of an authored Attribute are read back
from the matching `garrison_x_bf_<charId>_NN` records in `data/garrisons.json`; those generated ids are not re-ticked as
source records, and clearing the textarea removes the old effects instead of silently keeping them. **更新** calls
`{shipped: true, chessId, …}` to replace the full pair; `POST /preview` with the same body shows the full before/after
and the bond/garrison membership diffs first. Prices, sell prices, `shopSortId` and the normal/E1 status come from
`data/config.json`'s `economy` tables for the new tier; a conflicting sort id is moved to a free one. Picked `_a`
garrisons follow the elite `_b` variant when it exists; authored records keep both forms as owners. Nothing is added to
`custom.entries` / `custom.chess`, and shipped art, skill and voice files are never touched. The replacement snapshot,
the full authored records it introduced and the first original snapshot live under `shippedReplacements` /
`shippedOriginals` in `data/custom-operators.json`; **撤销更新** calls `/revert` and restores that original. Each list
(added operators, shipped operators, added alliances in Bond Forge) has a localized **收起 / 展开列表** button; the
collapsed state is UI-only and survives filtering and language redraws.

By default write endpoints accept only loopback/private clients (LAN parties), using the server's `TRUST_PROXY` rule
so a forwarded header cannot spoof a local address. For an internet-facing server set `OPERATOR_FORGE_TOKEN`;
requests must then send it as `x-forge-token` or in the JSON body.

## Bond Forge

The adjacent [Bond Forge](BOND_FORGE.md) authors custom alliances that can be selected here. It stores an independent
effect scope and live description for every alliance tier; the scope can target alliance members or all deployed
operators, and the live description resolves its placeholders from the active tier and layer count. Both forge pages
share the five language packs and localized game-data labels.

## Battle voices

Voice retrieval is **off by default** because it downloads many Ogg files. Tick *Retrieve battle voice lines from
arknights.wiki.gg* in the forge page (or pass `voices: true` to `/preview` / a direct `/apply`, or `--voices` to the
CLI) to opt in. The option is copied into the preview token, so previewing with it and applying with that token keeps
the same voice set. The adjacent *Voice language* selector chooses which dub is downloaded: `all` keeps the original
four dubs and the operator's own-language dub; picking CN / JP / EN / KR / native downloads that tree only, plus the
Chinese tree whenever one is available so `audio.js` still has its per-line fallback. The player's normal Settings
dub pick is unchanged — this selector controls which files the forge installs, not a forced playback language. The
choice (`voices`, `voiceLang`, `voiceVariety`) is stored on the `/meta` entry; an edit pre-ticks the old state (entries
from before it was stored are detected from their retrieved `wiki-<token>.ogg` lines) and reruns or removes that voice
pass. Shipped voice lines are never deleted.

The source is `https://arknights.wiki.gg`. `tools/operator-forge-voice.mjs` asks the MediaWiki API for the rendered
`<Operator>/Dialogue` page (`action=parse&prop=text`): the raw wikitext does not contain the audio URLs, while the
rendered page has one real `<source src="…ogg">` per voice button. The page's row label is mapped to the slot
`public/js/audio.js` actually asks for — `Depart` → `start`, `Begin Operation` → `faceEnemy`,
`Selecting Operator 1/2` → `select`, `Deployment 1/2` → `place`, `In Battle 1…4` → `skill1…skill4`, the three result
rows → `resultFour` / `resultThree` / `resultTwo`, and `Operation Failure` → `resultLose`. By default, prep-only rows
such as `Appointed as Assistant`, `Trust Tap` and `Talk` are excluded: the client never plays those slots. The names of
the slots come from the official `charword_table.json` `placeType` fields; the row labels and files come from the
wiki's dialogue tables and [Character voices](https://arknights.wiki.gg/wiki/Character_voices) page.

*Use every wiki dialogue line for battle voices* is an opt-in deviation from those official triggers. [ASSUMED: non-battle wiki rows reused in the slots a match actually plays — user OK 2026-11-25] When it is on, every
parsed wiki row is appended to `start`, `faceEnemy`, `select`, `place`, `skill1…skill4` and the four result slots,
after the row's own official trigger line. The client draws one line at random per event (`audio.js` `voiceLine`), so
a repeated skill or deployment no longer says the same sentence; no extra weight, cap or interval is invented. The
rows and their files come from the same rendered wiki page [src: docs/OPERATOR_FORGE.md §Battle voices,
public/js/audio.js:2689, public/js/screens/game.js:766]. Turning it off keeps the official placeType mapping.

One stable local filename (`audio/voice/<cn|jp|en|kr|native>/<charId>/wiki-<token>.ogg`) is used for every dub of a
row. The token is the source filename's numeric suffix when available, otherwise its sanitized stem (letters, digits,
periods, underscores and hyphens), as produced by `tools/operator-forge-voice.mjs` `lineToken` / `safeName`. For example,
Mr. Nothing's Nankinese lines retain `Mr._Nothing-017-CN-Nankinese`. Detection, edit/delete cleanup and manifest checks
accept both forms. The shared token lets the runtime's per-line fallback find the same Chinese line when one dub is missing. The four player-selectable
dubs fill `audio.voice`, `audio.voiceJp`, `audio.voiceEn` and `audio.voiceKr`; an extra native button fills
`audio.voiceNative` and sets `audio.voiceNativeLangType[charId]` from the wiki label (`IT`/`ITA` → `ITA`, `DE`/`GER`
→ `GER`, `RU`/`RUS` → `RUS`, `FR`/`FRE` → `FRE`, `ES`/`SPA` → `SPA`, `SIC`/`CN-Sichuanese` → `CN_TOPOLECT`). Those
CUSTOM values are the official `voiceLangTypeDict` values; no language code, file name or trigger is invented.
Some pages (Iana, Ash) say the operator *only has English dialogues* and use suffixless `Name-###.ogg` files: those
unlabeled rows go to `audio.voiceEn`, not a guessed JP tree. Such an operator has no Chinese per-line fallback; the
client still lists, previews, selects and preloads its only dub.

A dialogue page that does not exist (the Stronghold Protocol variants do not have one), a network error, or a missing
dub is a soft miss: the forge applies normally, the operator simply lacks that voice, and `/preview` lists the miss in
its `warnings` and `voice` summary. Existing official voice lines are kept first; retrieved lines are appended only
once, so rerunning the forge does not duplicate them. `/delete` removes only the retrieved `wiki-<token>.ogg`
lines and their files; an operator that already had shipped voice lines keeps them. All downloaded Ogg files live
under the ignored `public/assets/` directory; none are committed.

The fork's APK export is a reusable, toolchain-backed pipeline rather than an Android Gradle project: after `/apply`,
`POST /api/operator-forge/apk` runs `tools/android/build-apk.mjs`, which stages the current web tree and generated
`/local/` server, overlays the extracted native v13 base, packs/aligns/signs with the installed debug key, verifies the
result and optionally runs `adb install -r`. `GET /apk/devices` lists connected devices from `adb devices -l`; the page
shows the selected model/serial, asks for confirmation, and the server re-validates that exact serial against a fresh
list before installing. `GET /apk/status` polls the single job's phase, elapsed time, measured ETA and completed steps,
and `GET /apk/download` streams the cached artifact. An unchanged input fingerprint reuses the last signed APK instead
of repacking the art. The shipped APK still hides this tool (the staging step omits `public/tools/` and removes the
Settings link), so the export controls exist only on the desktop/server page. Tool paths come from the repository or
`SP_*` environment variables; see `tools/android/README.md`.

## Display translation

**Incomplete source exports.** Forge APIs load on their first request. A missing dependency in the Operator Forge
returns HTTP 503 with `FORGE_UNAVAILABLE` and a diagnostic instead of preventing the game server from starting.
Normal game requests do not import the Forge's build tools. An installed module that fails with another error still
follows the existing error path. Restore the complete tool dependencies and restart the server to enable that API.

Shipped operators use two layers (docs/I18N.md §1–2): UI labels come from `public/i18n/<lang>.json` through `t()`,
while operator names, traits, skills, talents and modules come from the path-keyed game-data overlay
`data/i18n/<lang>.json` applied by `public/js/data.js`. Forge-added operators get both layers in every interface
language (`FORGE_LANGS = en, vi, ja, ko, zh-TW`) via `tools/operator-forge-i18n.mjs` and `buildTranslations()` in
`tools/operator-forge.mjs`:

1. `displayStrings()` walks the generated records, tokens, skill/module options and character names, collecting
   every string containing Han characters. Ids, numbers, statuses and config are never translated. The script check
   uses Unicode Han, so Hangul in a Korean translation is not mistaken for source Chinese.
2. **English** uses the official EN client export: `ArknightsAssets/ArknightsGamedata/en/gamedata` tables are cached
   under `.cache/operator-forge/en-gamedata/` and the *same* `buildOperatorRecords()` runs over them, so each Chinese
   string pairs with the official English string at the identical field. Strings absent from the EN client (or an
   operator missing from it) fall back to automatic translation. Existing `en.json` entries are kept for strings that
   already have a shipped translation.
3. **Vietnamese** has no official client export, so the remaining strings are translated automatically. Before
   translation, game markup (`<@ba.vup>…</>`, `<$ba.stun>`, `</>`, `{0}`, escaped `\n`) and a small glossary taken
   from the shipped VI dictionary (攻击力 → ATK, 干员 → Đặc vụ, 盟约 → Liên minh, 技力 → SP, …) are replaced with
   protected ASCII tokens and restored afterwards. Proper names (operator / skill / module) use the official
   English name, matching the shipped VI dictionary's convention. Empty or mangled results are retried per string,
   then fall back to the English text rather than showing a broken string. **Japanese, Korean and Traditional
   Chinese** use that same glossary-constrained path, keyed by the canonical Chinese label; Japanese and zh-TW
   translations may legitimately contain Han characters.
4. `buildForgeDataOverlay()` walks the generated chess/token/garrison records with the same paths and `descRaw` /
   `desc` twin rules as `tools/build-i18n.mjs`, stamps each replacement with a `shared/i18nData.js` hash and collects
   record-level names for `data.localeName()`. `/preview` returns the flat entries as
   `translations: { en, vi, ja, ko, zh-TW, stats }`, so the forge page resolves every preview name and compiled
   Attribute label with the selected pack instead of falling back to English.
5. `/apply` merges the flat entries into all five `public/i18n/<lang>.json` packs (with backup), stores the
   per-operator entries and overlays in `data/custom-i18n.json`, and regenerates all five `data/i18n/forge.<lang>.json`
   overlays. `/edit` replaces the same per-operator overlay with the rebuilt pair (stale ids disappear from the
   aggregate); `/delete` drops it. The server exposes these as the built-in packs' secondary data overlay
   (`dataOverlayUrl`), so `data.get()` / `data.lookup()` and the detail panel show the localized record fields even
   though no `t()` call wraps them. `tools/i18n.mjs` re-merges the flat overlay on every catalog write and
   `npm run build-data` re-merges the records; neither rewrites `forge.<lang>.json`.
6. An authored Garrison / Attribute sentence is Vietnamese source text, not a string to machine translate. Its Chinese
   `desc` / `descRaw` are kept for the sim handler, while the author's exact line is entered in the VI dictionary
   before the translation pass and becomes a path-keyed overlay for the generated garrison record. The other four
   dictionaries are keyed by the same canonical label; `buildAuthoredTranslations()` returns **only** those authored
   labels, so a shipped-operator preview never copies the whole interface pack into `custom-i18n.json`. The overlay's
   source hash comes from the canonical Chinese string, so a stale translation falls back with the shipped machinery.
   `npm run forge:i18n` rebuilds all five overlays and packs from `data/custom-operators.json` plus the persisted
   dictionaries; it never edits gameplay fields.

No source game data string is replaced: the engine still reads the official Chinese text, so balance / description
parsing is unaffected. The hash check makes a stale overlay leaf fall back to Chinese rather than show a mismatched
translation after a data rebuild.

## Language and live data

The `/meta` option lists are the raw Chinese source texts from `data/bonds.json` and `data/garrisons.json`. The tool
resolves each label through the last preview dictionary, then the localized game text, then the UI pack (`t()`), then
the source string; `public/tools/forge-labels.js` holds that chain as a DOM-free helper. Bond names come from the
localized `bonds` record, garrison labels from its localized `desc` (the Chinese `/meta` `name` is a desc line). The
chips are redrawn on a language switch and whenever one of those two data files finishes loading, and the setting's
link carries the current language so the new tab does not boot in Chinese while its pack index is still pending. The
page also has its own language selector: changing it loads and remembers the pack (`switchLang`), then redraws the tier,
skill and module options, the preview dictionary and the compiled preview in that language instead of leaving English
labels behind. The Attribute panel shows the author's exact Vietnamese line in VI and resolves the canonical record
label through the selected dictionary elsewhere; a shipped-operator preview requests those five dictionaries with
`withI18n: true`, and `/edit` reuses them. The Bond Forge link next to the selector keeps the same choice.

Apply/edit/delete writes bump `dataGeneration` (also exposed by `/healthz`) and send one `sys.data.changed` frame. The
client's `ui/buildGuard.js` reloads outside a match; during a match the existing connection banner says the page will
refresh after it and offers an immediate 刷新页面 button. The reload also replaces the object behind the Lobby's live
`getData()` getter, so the shop pool of the **next** match is built from the new roster (§37.116); before that fix the
page showed the operator while the server shop kept the boot snapshot. A running match still plays with the data it
booted with — start a new one to get the added operator. Preview tokens from before a write are dropped, and the edit
and delete paths write the same canonical manifest hash as apply.

## Limitations

- The wiki supplies identity/art hints; engine data (stats, skill blackboard, module effects) comes from the official
  tables. Page titles whose official `char_*` id is absent from `character_table.json` (e.g. `Amiya (Guard)` →
  `char_1001_amiya2`, a variant not present in the season data) are rejected instead of silently using the base
  operator's skills.
- Module type icons are not shipped as standalone files; the UI falls back to the module's type text.
- Automatic translation is glossary-constrained machine translation, not a human review: generic wording may be less
   polished than the shipped entries. English is official where the EN client data has the operator; `vi`, `ja`, `ko`
   and `zh-TW` (and the English fallback) need internet access on first use (the EN tables are cached afterwards;
   translation itself always needs network). An authored Attribute sentence is the exception: its Vietnamese text is
   the player's exact source and is never machine translated.
- All five interface packs receive forge display entries, so `ja`, `ko` and `zh-TW` do not fall back to the Chinese
   source strings for a forge-added operator. `npm run forge:i18n` rebuilds those overlays from the persisted
   dictionaries without changing gameplay data.

