## 2026-12-08

### Offline Android APK tooling

- The native v13 base can now be recreated from a checked-in template with tools/android/rebuild-base.mjs (Android SDK 35 + JDK 17), and the APK pipeline moved to tools/android/build-android.mjs with build-android.bat as the Windows launcher.
- Before: the extracted native base had to be restored by hand from another machine, and the old launcher/orchestrator scripts carried the build.

Kind: internal

Server cost: none
