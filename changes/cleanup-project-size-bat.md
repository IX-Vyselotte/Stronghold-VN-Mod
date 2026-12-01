## 2026-11-29

### Project size cleanup script

- Adds `cleanup-project-size.bat`, a Windows script that removes redundant APK exports, the stale offline zip and the regenerable APK staging cache after checking that the three current APK copies share a SHA-256 hash.
- The current APK, the native APK base and every Operator Forge backup are kept; `/dry` previews the deletions.

Kind: internal

Server cost: none (tooling only)
