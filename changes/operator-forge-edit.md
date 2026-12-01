## 2026-11-27

### Operator Forge can edit an added operator

- The added-operator list now has *Edit* beside *Delete*. It loads the tier, skill, module, bonds, garrisons and voice options back into the same form; *Update* saves them through `/edit`.
- Changing tier regenerates the whole generated pair — chess ids, tokens, bond/garrison memberships, asset references, translations, display dictionaries and research — in one atomic write with one backup. Voice options are now stored on the entry, so a later edit does not silently drop the retrieved wiki voice lines.
- Before: the only way to change an added operator was to delete it and add it again, which lost its choices and its retrieved voice files.

### Shipped operators can be edited without duplicating an id

- A new **官方干员（保留原 ID）** section lists the operators shipped in `data/chess.json`. **编辑** loads tier, bonds and the shared `Thuộc tính` field; wiki name, skill, module and voice controls stay disabled because shipped art and kit are not regenerated.
- `POST /edit` with `{ shipped: true, chessId, … }` patches the original pair in place: `tier`, `price`, `sellPrice`, `shopSortId`, `status`, `bonds` and `garrisonIds` for both forms. `baseId` / `goldenId` / `charId` / `identifier` are preserved; no custom entry and no second chess id are made. Bond and garrison `members` / `owners` are mirrored, research rows and the Vietnamese overlay are updated, and one backup is taken for the single write.
- `POST /preview` with the same body is a read-only plan (`before`, `after`, diffs and the compiled effects) and `/apply` refuses shipped tokens. Before: editing a shipped operator was impossible; after an add with the same identity it would have produced a duplicate card.

Kind: internal

Server cost: none (host-only tool; one backup and one data reload per edit)
