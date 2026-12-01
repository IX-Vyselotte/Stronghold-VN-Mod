## 2026-11-29

### Shipped-operator preview and update no longer fail

- Previewing a shipped operator no longer throws `Cannot read properties of undefined (reading 'map')`: the read-only plan has no skill/module option lists, so the browser keeps those disabled selects as loaded instead of trying to map them.
- The preview's planned bonds are now read from `after.normal.bonds`, so reviewing a shipped edit no longer clears the bond chips that were selected in the form.
- A shipped plan is marked `shipped: true` before it is stored behind a preview token. **Update** can use that token without being rejected with `that preview is not for a shipped operator`, while `/apply` still refuses shipped plans.

Kind: player

Server cost: none (host-only tool; the same single backup and data reload per edit)
