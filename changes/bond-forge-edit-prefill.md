## 2026-11-29

### Bond Forge Edit really reloads the authored effect

- Clicking **Edit** now refills the stored slug, names/descriptions, activation thresholds, classification, members, summon token and both combat / non-combat effect boxes. The compiled preview is rebuilt from those restored sentences, so updating means changing the existing text instead of typing the bond again.
- Bonds saved before `levelTexts` existed still refill from the `source` line on each stored compiled effect, so old alliances are editable too.
- Before: rebuilding the level rows copied the previous form's textareas back into the draft cache while loading, which erased the effect text just read from `/entry`; Cancel/Reset could resurrect it later. The redraw now only captures on real user edits and language switches.

Kind: player

Server cost: none (host-only tool; one backup and one data reload per edit)
