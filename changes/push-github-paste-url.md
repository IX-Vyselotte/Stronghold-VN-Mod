## 2026-12-09

### push-github.bat accepts a pasted repo URL

- Double-clicking `push-github.bat` now opens a standard Windows text box where the GitHub HTTPS URL can be pasted with Ctrl+V, checked and corrected before confirming, instead of having to type it at the console prompt, which does not reliably accept a paste. The script does not read the clipboard on its own: a URL only enters when the user pastes it into the box. Leaving the box empty (or cancelling) keeps the existing remote flow, and passing arguments such as `--url ... --yes` skips the box unchanged.
- The console URL prompts in `tools/push-github.mjs` now say the URL can be pasted (Ctrl+V / right-click) and checked before pressing Enter.

Kind: internal

Server cost: none (local tooling only)
