# Offline Android APK export

`build-android.mjs` is the single entry point used both from a terminal and by the Operator Forge's
`POST /api/operator-forge/apk` endpoint. It recreates the native base when missing, stages the current
checkout, packs, aligns, signs, verifies and optionally installs the APK. On Windows, `build-android.bat`
at the repository root is the double-click/drag-and-drop launcher: it only overwrites the target APK after
a successful build.

```bash
node tools/android/build-android.mjs                    # export only (full, the default)
node tools/android/build-android.mjs --lite             # lite: JP + CN voice only (smaller; drops EN/KR/native lines)
node tools/android/build-android.mjs --install --serial <adb-id>
node tools/android/build-android.mjs --rebuild-base     # force-recreate the native v13 base first
node tools/android/build-android.mjs --restage          # force a full restage (uses hard links for art)
node tools/android/rebuild-base.mjs                     # recreate .cache/android/apk-base-v13 only
```

```bat
build-android.bat                                       # asks FULL or LITE first, writes apk-output\Stronghold-Protocol-Offline-*.apk
build-android.bat /full                                 # full (outfits + every voice tree)
build-android.bat /lite                                 # lite (no outfits, JP+CN voice only)
build-android.bat /install /serial <adb-id>
build-android.bat /rebuild-base                         # recreate the native base, then build
build-android.bat C:\path\to\target.apk                 # drag-and-drop: overwrite this exact path instead
```

Without `/lite` or `/full`, `build-android.bat` (and a direct terminal run of `build-android.mjs`)
asks FULL or LITE first and builds nothing until answered (bare Enter = FULL); both non-interactive
paths (Forge spawn, piped stdin) skip the prompt. The default full variant keeps every voice tree
(CN/JP/EN/KR/native topolect) and the outfit art, so no line can go silent —
e.g. EN-only wiki lines for forge-added operators have no Chinese fallback. `--lite` (opt-in) stages the
same tree but leaves out the English, Korean and own-language voice banks and the outfit art under
`public/assets/outfit/` (default portraits remain); the APK forces Japanese for
operators and a missing line falls back to Chinese at play time [src: tools/package.mjs:163-173;
public/js/audio.js:412-439]. Each variant writes its own
intermediates and result (`out/stronghold-offline[-lite]-final.apk`, `last-build[-lite].json`) under
`.cache/android/`, overwritten in place — no timestamped or `latest` copies are duplicated under `exports/`.

## Native base v13 (recreated, not restored)

The native shell is an extracted-APK-shaped tree at `.cache/android/apk-base-v13/` (or `SP_APK_BASE`):
`AndroidManifest.xml`, `classes.dex`, `resources.arsc` and `assets/local/boot.js`. Its `assets/` and
`META-INF/` are replaced by the staged tree while packing, so only the manifest/DEX/resources persist.

`rebuild-base.mjs` recreates that tree from the checked-in template in `base-template/` (a stamp file
beside the base records the template hash, so `build-android.mjs` rebuilds it automatically when the
template or rebuild script changes) with
**Android SDK build-tools 35.0.0** (`aapt2` link + `d8`) and the JDK resolved from `JAVA_HOME` first
(JDK 17; the porting host fallback is `D:\Java\jdk-17.0.21.1+2`) — never the bare `java` on `PATH`.
The wrapper is a plain `Activity` (no AndroidX/Gradle): it serves the staged game from `assets/` under
the virtual origin `https://stronghold.local/` via `shouldInterceptRequest` and loads
`index.html?local`, which boots the in-page server. Known limitation: streamed responses cannot answer
Range requests, so seeking large media may fail.

Defaults: package `vn.stronghold.protocol.offline` (a self-chosen placeholder — pass
`--package`/`SP_APK_APPLICATION_ID` with the original applicationId if one exists; changing it after a
first install makes a new app), versionCode `13`, versionName `0.1.3-local`, minSdk `24`, targetSdk `35`,
no permissions (in particular no `INTERNET`), WebView debugging enabled. Rebuilding over an existing
base requires `--force` and keeps the old tree as a timestamped sibling backup. The base is machine-local:
never commit it or any extracted game files.

`assets/local/boot.js` comes from `base-template/local-boot.js`. Staging rewrites two contract strings in
it (the exact `setSimData` import from `./sim/simdata.js` and the `FALLBACK_DATA_FILES` declaration);
`rebuild-base.mjs` fails if either is missing. At runtime it fetches every `data/*.json`, injects them with
`setSimData`, starts the staged `Lobby`/`Network` server in-page and installs a loopback `WebSocket`
between the client net and that server.

## Toolchain (installed once, resolved every run)

- Node.js ≥ 22.
- JDK 17 with `javac`/`java`/`jar`: `JAVA_HOME` wins; on the porting machine `D:\Java\jdk-17.0.21.1+2` is the fallback.
- Android SDK build-tools 35.0.0 (`aapt2`, `lib/d8.jar`, `zipalign`, `lib/apksigner.jar`), platform 35
  (`platforms/android-35/android.jar`) and platform-tools (`adb`): `SP_ANDROID_SDK` or `ANDROID_HOME`,
  then `SP_ANDROID_BUILD_TOOLS`, `SP_ANDROID_PLATFORM_JAR`, `SP_ADB` can override individual pieces.
  The porting machine's default is `C:\Android\Sdk`.
- The debug keystore matching the installed app: `SP_APK_KEYSTORE`, default `.cache/android/debug.keystore`
  (alias `androiddebugkey`, password `android`). Reuse the existing key so `adb install -r` keeps working;
  preflight's `--create-keystore` is only for fresh installs when the file is missing.

`node tools/android/preflight.mjs` (also run by `build-android.bat` before every build) checks Node,
JDK, SDK tools (including `aapt2`/`d8.jar`/platform jar for base rebuilds), the keystore, the native base
and its `assets/local/boot.js`, plus the repo inputs (`public/`, `data/`, `shared/`, `server/sim/`,
`public/assets/`). Every failure names the exact missing path and the fix. With `--rebuild-base`
(which `build-android.bat /rebuild-base` passes through) a missing base/boot.js is only a warning,
because the build recreates the base before packing instead of the launcher stopping here.

## Progress, caching and what is APK-only

`build-android.mjs` prints one `[apk] event {…}` line per phase (including `base` when the native base is
recreated); `server/forge-apk.js` turns it into the Forge job's progress object. An unchanged source
fingerprint reuses the last signed APK and its recorded SHA-256, so repeat exports skip the repack. The
final APK's badging (package/versionCode/versionName) is verified with `aapt2` before the result is written.

Staging (`build-android-local.cjs`) omits `public/tools/` — the Operator/Bond Forge pages are never
packaged — and removes the Forge link from the staged Settings page. It also writes a static
`packs/index.json` so the offline language menu discovers `vi`, forces Japanese voice for every operator,
strips web-font CDN links, and generates the browser-ified in-page server under `assets/local/` (with its
`node:*` shims). Fixed `SOURCE_DATE_EPOCH`/`SP_APK_STAMP` and fixed ZIP entry times keep repeated exports
byte-identical for the same input tree. All generated trees and APKs live in the ignored
`.cache/android/` directory: `apk-build/`, `apk-base-v13/`, `rebuild-base/` (transient), `classes/`,
`out/`, `stage-manifest.json`, `stage-crc.tsv`, `build-timings.json` and `last-build.json` /
`last-build-lite.json`. The signed artifact is copied to the launcher's target path only after a
successful build, overwriting the same filename in place each time (no timestamped backup copies).
`/*.apk` at the repository root and `/apk-output/*.apk` stay ignored.
