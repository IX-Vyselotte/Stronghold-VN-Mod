## 2026-12-08

### New APK launcher and incremental character/alliance data update

- Adds `build-offline-apk.bat` as the Windows launcher for creating the offline APK. It replaces `update-apk-data.bat` and keeps the same behaviour: preflight first, then the existing signed pipeline, lite by default with a full variant, optional install to an explicit device serial, and the signed result replaces the target APK only after a successful build.
- The launcher captures its own directory before shifting arguments, so it also works when invoked from a terminal with options instead of only by double-click.
- Removes `update-apk-data.bat`; references in `tools/android/README.md` and the launcher test now name the new file.
- Adds `tools/android/update-char-alliance-data.mjs` for character and alliance data updates. It hashes only the watched character and alliance data files against the state saved by its last successful run, stops without touching the APK when nothing changed, and delegates changed data to the existing pipeline, whose staging step copies only changed files. State is saved only after a successful build.
- The Forge tools for adding characters and alliances stay out of the APK, as before: the staging step omits them.

Kind: internal

Server cost: none (tooling only)
