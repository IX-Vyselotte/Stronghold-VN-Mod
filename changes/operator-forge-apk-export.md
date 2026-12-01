## 2026-11-26

### Operator Forge can export and install the APK, with a visible target and progress

- The tool page can now export the current data and art set as the offline APK, install it with `adb`, show the result and download the signed file again later.
- Before: APK packaging was a one-off local script with hard-coded temp paths and no server endpoint or browser controls.
- The same pipeline is available as `node tools/android/build-apk.mjs`; tool paths come from the repository or `SP_*` environment variables, and only one export job runs at a time.
- The page now lists connected ADB devices, shows the exact model/serial that will receive the install, asks for confirmation, and lets the user export only when no device is chosen. The server re-validates that serial against a fresh `adb devices -l` before installing, so a stale or hand-edited choice cannot reach `adb install -r`.
- The old silent wait is replaced by phase events from the packer (`stage`, `compile`, `pack`, `align`, `verify`, `sign`, `verify-sign`, `verify-align`, `install`) with elapsed time, completed steps and an ETA derived from recorded phase timings. A phase with no measurement says “calculating” instead of inventing an estimate.
- Export is faster: the native base is packed directly with the staged assets (no 1.4 GB `apk-package/` copy), already-compressed media is stored instead of deflated at level 6, game art is hard-linked on restage, `ApkPacker` prefetches files in parallel while preserving deterministic entry order, and an unchanged input fingerprint reuses the signed APK and its recorded hash. Unsigned/aligned intermediates are removed after verification.
- The signed artifact is hard-linked at the repository root as `Stronghold-Protocol-Offline-Full-VN.apk` for direct download; `/*.apk` is ignored so the game art inside it is never committed.

Kind: internal

Server cost:

| Measure | Typical | Worst case |
|---|---|---|
| Bandwidth out / in, per player | 0 / 0 MB/s (0 / 0 GB/day) in normal play [src: server/operator-forge.js] | ~213.8 / ~0 MB/s for ~6.3 s per explicit APK download (1,418,844,214 bytes out, estimated from the measured loopback stream in `measurement-2026-11-26.json`) [src: tools/android/measurement-2026-11-26-speedup.json] |
| Bandwidth out / in, per room (4 players) | 0 / 0 MB/s (0 / 0 GB/day) [src: server/operator-forge.js] | 4 × ~213.8 / ~0 MB/s for ~6.3 s if all four download [src: tools/android/measurement-2026-11-26-speedup.json] |
| Bandwidth out / in, 300 players | 0 / 0 MB/s (0 / 0 GB/day) [src: server/operator-forge.js] | 300 × ~213.8 / ~0 MB/s requested, up to ~340,000 GB/hour if sustained, host-limited [src: tools/android/measurement-2026-11-26-speedup.json] |
| Server CPU | 0 % of one core in normal play [src: server/forge-apk.js] | ~97.7 % average, ~400 % peak across 4 logical cores during one explicit fresh export (older measurement; the new prefetch uses up to 8 readers) [src: tools/android/measurement-2026-11-26.json; tools/android/measurement-2026-11-26-speedup.json] |
| Memory | 0 MB beyond the server process in normal play [src: server/forge-apk.js] | ~500 MB peak working set estimated across Node, up to 8 Java readers and `zipalign` (old measurement 452 MB) [src: tools/android/measurement-2026-11-26.json] |
| Disk | 0 MB/day in normal play [src: server/forge-apk.js] | 2,779.3 MB generated per explicit fresh export, 0 MB extra for an unchanged reuse (was 5,837.4 MB) [src: tools/android/measurement-2026-11-26-speedup.json] |
| Bot budget | 0 ms/round [src: server/forge-apk.js] | 0 ms/round [src: server/forge-apk.js] |

- Cap: one running export job, at most 8 retained job records, an allowlisted serial re-checked on every install request, download path confined to `.cache/android/*.apk`, and write routes gated to local/private clients [src: server/forge-apk.js; server/operator-forge.js].
- Measured with one full `node tools/android/build-apk.mjs` run (254.3 s, down from 775.2 s) and one unchanged rerun (38.0 s), plus one loopback stream of the cached APK through `createReadStream` [src: tools/android/measurement-2026-11-26-speedup.json].
