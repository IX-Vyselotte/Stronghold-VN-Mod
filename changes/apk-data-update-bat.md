## 2026-11-27

### Windows launcher refreshes the offline APK data

- `update-apk-data.bat` stages the current `data/` tree through the existing `tools/android/build-apk.mjs` pipeline and replaces the already-present `Stronghold-Protocol-Offline-Full-VN.apk` only after the signed build succeeds.
- The launcher keeps the pipeline's fingerprint, signing, verification and timestamped exports authoritative. A failed build leaves the old APK untouched, and an APK path passed as the first argument (drag-and-drop included) is used instead of the default root file. It does not install; the `--install --serial` path is unchanged.

Kind: internal

Server cost:

| Measure | Typical | Worst case |
|---|---|---|
| Bandwidth out / in, per player | 0 / 0 MB/s (0 / 0 GB/day) [unverified] [estimated: local authoring launcher, no server route added] | 0 / 0 MB/s (0 / 0 GB/day) [unverified] [estimated: same] |
| Bandwidth out / in, per room (4 players) | 0 / 0 MB/s (0 / 0 GB/day) [unverified] [estimated: no match traffic changed] | 0 / 0 MB/s (0 / 0 GB/day) [unverified] [estimated: same] |
| Bandwidth out / in, 300 players | 0 / 0 MB/s (0 / 0 GB/day) [unverified] [estimated: no new per-player traffic] | 0 / 0 MB/s (0 / 0 GB/day) [unverified] [estimated: same] |
| Server CPU | 0 % of one core [unverified] [estimated: no server code changed] | 0 % of one core [unverified] [estimated: same] |
| Memory | 0 MB [unverified] [estimated: local build process only] | 0 MB [unverified] [estimated: same] |
| Disk | 0 MB/day on the server [unverified] [estimated: local .cache/android files only] | 0 MB/day on the server [unverified] [estimated: same] |
| Bot | 0 ms/round [unverified] [estimated: no simulation code changed] | 0 ms/round [unverified] [estimated: same] |

Cap: one local build at a time through the existing pipeline; no new server writes or match work.
