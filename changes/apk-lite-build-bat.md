## 2026-11-29

### Windows launcher builds a smaller offline APK by default

- `update-apk-data.bat` now produces `Stronghold-Protocol-Offline-Lite-VN.apk`: the same signed, verified WebView package without the English, Korean and own-language voice banks. Japanese lines remain and any missing line falls back to Chinese, so play on Android is unchanged.
- `/full` keeps the previous full APK name and contents; an APK path argument (drag-and-drop included) still chooses the exact output file. `/install /serial <adb-id>` installs that build with `adb install -r`.
- The lite export has its own intermediates, result file and download name, so it cannot reuse or overwrite a full build's signed artifact.

Kind: internal

Server cost: none (local build tooling only)
