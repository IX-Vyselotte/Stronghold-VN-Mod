## 2026-12-13

### Operator Forge: adding an operator no longer applies a stale preview or carries the last operator's options

- After a preview, editing the name, tier, bonds, Attribute blocks or voice choices drops the preview immediately; Apply stays disabled until the new operator is previewed again. The server also refuses a token whose form has changed since the preview (409, nothing written), so the operator in the form is the one that gets added.
- A successful add now clears the whole form — name, tier, skill/module picks, bonds, Attribute blocks, voice choices and the preview panel — so the next operator starts clean instead of inheriting the previous one's settings.
- If the saved data cannot be reloaded by the running server, or the stored catalogue and the game records disagree, the page now says so in red instead of reporting success while the operator never reaches the shop.

Kind: player

Server cost: none
