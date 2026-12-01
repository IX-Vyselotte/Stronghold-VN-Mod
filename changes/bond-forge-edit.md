## 2026-11-27

### Bond Forge can edit and delete the alliances it created

- A **created alliances** list now shows every bond made with this tool, from `data/custom-operators.json`. Each row has *Edit* and *Delete*; the filter box searches slug, name and id.
- *Edit* reloads the slug, all five language names/descriptions, classification, members and the compiled effect text into the same form. *Update* posts to `/edit`, keeps the stable `bondId` / `identifier` / `members` / `visibleMembers`, removes stale source strings and overlay files, and writes one backup. A slug change cannot silently create a second bond.
- *Delete* removes one bond by its stable id instead of deriving it from whatever text is currently in the form, and also removes its icon.
- Replacing an icon now writes it under a content-hashed filename and updates `data/assets.json`, so a new picture with the same format gets a new URL instead of the old cached one. The previous file is removed; a blank icon field means "keep the current icon", and *Edit* shows that icon again.
- Before: the only ways were to create a new bond (leaving the old one behind) or to edit raw JSON by hand.

Kind: player

Server cost: none (host-only tool; one backup and one data reload per edit or delete)
