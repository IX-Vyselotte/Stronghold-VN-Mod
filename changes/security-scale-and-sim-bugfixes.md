## 2026-12-03

### Security, server scaling, simulation, and tooling bugfixes

- Added CSRF/DNS-rebinding guards (`Origin`/`Host`, `X-SP-Forge: 1`, `timingSafeEqual`), serialized Forge writes, and randomized temp file names in `server/forge-guard.js`, `server/operator-forge.js`, `server/bond-forge.js`, `public/tools/add-operator.js`, `public/tools/add-bond.js`, and `tools/*-forge*.mjs`.
- Fixed proxy IP spoofing in `server/net.js`, added `g.unitStats` and room-broadcast actions to `HEAVY_TYPES`, used `conn.close()` on `SERVER_FULL`, and maintained an integer `onlineCount`.
- Serialized `room.join`/`room.spectate`/`onHello` on the target room queue in `server/lobby.js`, added `setSkins` to `MatchProxy`, guarded `setLock` mid-match, and keyed `lockTries` by `limitKey + room.code`.
- Cleared demoted client `bossReported` and reset `lpReported` in `server/match/match/bossRounds.js`; armed PREP deadline and preserved `avatar` on AI takeover in `server/aiTakeover.js`; reduced `planMerges` in `server/matchmaker.js` from O(R^3).
- Moved sim ID counters onto `Battle`, replaced `localeCompare` in `server/ai/playbook.js`, fixed `_downState` cost multiplier, buff replace `onRemove`, dead-enemy `after` callbacks, unit array compaction, and `op-aglna2` idle scans.
- Fixed `setContent` loading race in `public/js/data.js`, capped `images` cache in `public/js/assets.js`, detached browser listeners in `public/js/net.js`, fixed garrison regex backtracking, destroyed oversized Studio bodies, capped `PeerLink.outbox` and validated `PeerRelay` inputs, and fixed Windows cleanup/APK batch scripts.

Kind: internal

Server cost: none
