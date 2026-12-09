## 2026-12-08

### Safe project-size cleanup and APK preflight

- Adds `tools/project-size.mjs` (npm run size:scan, or `cleanup-safe.bat`): scans the checkout and reports directory sizes, report-only zones and duplicate APK groups. It deletes nothing by default; removal needs `--apply` and only ever touches regenerable artifacts (the APK staging tree and intermediates, older timestamped APK exports with the newest per variant kept, old build zips, log files and test output).
- Code, data, i18n, runtime art, Forge backups, gamedata snapshots, `node_modules` and the kept APK copies (root APK, `latest*.apk`, the signed final APK) are classified and never removed; an unknown path is kept by default.
- Deletes nothing on the current checkout beyond what the scan lists: the dangerous `cleanup.ps1` "Plan A" behaviour (deleting every APK and every Forge backup) is replaced by a wrapper around the scanner, `clean.bat` delegates to `cleanup-safe.bat`, and `cleanup-project-size.bat` now delegates instead of aborting when an APK copy is missing.
- Adds `tools/android/preflight.mjs`, run by `update-apk-data.bat` before every build: it checks Node, the JDK, the Android SDK build-tools, adb (only with `/install`), the debug keystore, the native APK base and its boot file, and the repo inputs, naming the exact missing path and the fix for each failure. `/preflight` runs only the checks; `/create-keystore` creates a missing default debug keystore (a new key cannot upgrade-install over an app signed with a different one).

Kind: internal

Server cost: none (tooling only)
