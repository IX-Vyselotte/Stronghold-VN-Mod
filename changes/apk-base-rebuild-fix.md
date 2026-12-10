## 2026-12-09

### APK base rebuild works across drives and via the launcher flag

- `rebuild-base.mjs` now falls back to copying the staged base when the target (`SP_APK_BASE`) is on a different drive than the repo work dir, where the rename it used failed with EXDEV; the suggested recovery (`node tools/android/rebuild-base.mjs`) therefore recreates the pointed-to base instead of dying cross-drive.
- `build-android.bat /rebuild-base` no longer stops at its own preflight: the launcher passes `--rebuild-base` to `preflight.mjs`, which downgrades a missing base/boot.js to a warning (the build recreates it first), and the launcher's failure messages now name the target APK and state that an existing file there is a previous build, not a new one. Without the flag, a missing base still fails preflight as before.
- Restored the machine-local base at the `SP_APK_BASE` target on this host; no APK, base or keystore is committed (all stay under ignored `.cache/android/`, `apk-output/*.apk`, or outside the repo), and no game data or golden files changed.

Kind: internal

Server cost: none (local build tooling only)
