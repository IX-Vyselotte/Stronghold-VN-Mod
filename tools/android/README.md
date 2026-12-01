# Reusable offline APK export

`build-apk.mjs` is the single entry point used both from a terminal and by the Operator Forge's
`POST /api/operator-forge/apk` endpoint. It stages the current checkout, overlays the native WebView shell, then packs,
aligns, signs, verifies and optionally installs the APK.

```bash
node tools/android/build-apk.mjs                                # export only (full)
node tools/android/build-apk.mjs --install --serial <adb-id>     # export + adb install -r to an explicit device
node tools/android/build-apk.mjs --lite                          # smaller APK: JP voice + CN fallback
node tools/android/build-apk.mjs --restage                       # force a full restage (uses hard links for art)
```

On Windows, run `update-apk-data.bat` from the repository root (or double-click it) to build the small offline APK as
`Stronghold-Protocol-Offline-Lite-VN.apk` from the current `data/` tree. Add `/full` to build the original
`Stronghold-Protocol-Offline-Full-VN.apk` instead. It calls the same `build-apk.mjs`, so the fingerprint, signing,
verification and timestamped exports stay authoritative; the old APK is replaced only after a successful build. Drag
an APK onto the file (or pass its path as the last argument) to overwrite that file instead. `/install /serial <adb-id>`
installs with `adb install -r` on that explicit device; without `/install` nothing is installed.

`--lite` stages the same tree but leaves out the English, Korean and own-language voice banks. The APK already forces
Japanese, and a missing line falls back to Chinese at play time, so the game runs unchanged [src:
tools/package.mjs:163-173; public/js/audio.js:412-439]. It uses its own `out/stronghold-offline-lite-*.apk`,
`last-build-lite.json` and `latest-lite.apk`, so it cannot reuse or overwrite a full build's signed artifact.

`adb devices -l` lists the allowed serials. The browser and CLI both require an explicit serial for install; the server
re-checks it against a fresh `adb devices -l` before starting, so a stale or unauthorized choice cannot reach
`adb install -r`.

## Toolchain (installed once, resolved every run)

- Node.js ≥ 22 (the repo's own requirement).
- JDK 17 with `javac` and `java`: `JAVA_HOME` wins; on the porting machine `D:\Java\jdk-17.0.21.1+2` is the fallback.
- Android SDK build-tools 35.0.0 (`zipalign`, `lib/apksigner.jar`) and platform-tools (`adb`): `SP_ANDROID_SDK` or
  `ANDROID_HOME`, then `SP_ANDROID_BUILD_TOOLS`, `SP_ADB` can override individual executables. The porting machine's
  default is `C:\Android\Sdk`. `adb-devices.cjs` shares the same resolution and parses `adb devices -l` without a shell.
- The debug keystore matching the installed app: `SP_APK_KEYSTORE`, default `.cache/android/debug.keystore` (alias
  `androiddebugkey`, password `android`). A different key breaks `adb install -r` with a signature mismatch.
- The extracted native v13 base: `SP_APK_BASE`, default `.cache/android/apk-base-v13`. Its `assets/` directory is
  replaced; `AndroidManifest.xml`, DEX files and `resources.arsc` come from this base. versionCode 13 / versionName
  `0.1.3-local` must stay compatible with the installed package.

All generated trees and APKs live in the ignored `.cache/android/` directory: `apk-build/`, `classes/`, `out/`,
`stage-manifest.json`, `stage-crc.tsv`, `build-timings.json` and `last-build.json`. For a direct download, the last
signed APK is also hard-linked as `Stronghold-Protocol-Offline-Full-VN.apk` at the repository root; `/*.apk` is
ignored. The lite build writes `stronghold-offline-lite-final.apk` and `last-build-lite.json` beside them and the
launcher copies it to `Stronghold-Protocol-Offline-Lite-VN.apk`. No game art, extracted base or APK is committed.
`paths.cjs` fails fast with the missing path when a tool is
not installed. The old `apk-package/` copy and the unsigned/aligned intermediates are not kept.

## Progress, target device and caching

`build-apk.mjs` prints one `[apk] event {…}` line per phase. `server/forge-apk.js` turns it into the Forge job's
`progress` object (phase label, percent, elapsed time, measured ETA and completed steps). The first export of a new
input tree measures each phase into `build-timings.json`; a phase with no measurement shows “calculating” rather than a
fake ETA. The Forge page lists connected ADB devices, asks for confirmation, then polls that phase object while it
runs. `GET /api/operator-forge/apk/devices` refreshes the list; the chosen serial is validated server-side again at
`POST /apk`.

An unchanged source fingerprint reuses the last signed APK and its recorded SHA-256, so an export that only changes
the target device does not repack 1.4 GB of art. Use `--restage` when a generated staged file was hand-edited and must
be discarded. One job at a time is enforced by `server/forge-apk.js`; downloads are confined to `.cache/android/*.apk`
and come from the pipeline's own result file.

## What is APK-only

- `build-android-local.cjs` omits `public/tools/` and removes the Operator Forge link from the staged Settings page;
  the export button is never shipped inside the APK.
- It writes a static `packs/index.json` so the offline WebView's language menu discovers `vi` (the PC build hardcoded it;
  this client discovers languages from that index).
- It forces Japanese voice for every operator: the staged settings default, sanitized saved profile, per-operator picks
  and `voiceLangFor()` all resolve to `jp`. The desktop/server build is unchanged.
- Fixed `SOURCE_DATE_EPOCH`/`SP_APK_STAMP` and fixed ZIP entry times make repeated exports byte-identical for the same
  input tree.

## Measured export (2026-11-26)

A fresh export with the old packer took 775.2 s. With direct base + staged-assets packing, STORED media, hard-linked
game art, parallel file prefetch and removed intermediates, the same full export took **254.3 s**; an unchanged export
took **38.0 s** by reusing the signed APK and its hash. The signed APK was 1,418,844,214 bytes and the generated cache
held 2,779.3 MB (down from 5,837.4 MB). See `measurement-2026-11-26-speedup.json` for every phase time.
[src: tools/android/measurement-2026-11-26-speedup.json]
