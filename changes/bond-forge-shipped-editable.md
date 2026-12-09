## 2026-12-09

### Bond Forge can edit shipped forge-editable alliances

- Ave Mujica now appears in the Bond Forge created-alliances list and opens in the Edit form under its existing id, so its name, description, thresholds, classification and members can be changed there.
- It can also be deleted there, with the same permission as a tool-made alliance; the deletion is tombstoned so a data rebuild does not regenerate it.
- Its core numbers live in the ordinary effect-text area: the per-level combat sentences (Stage Tension step/caps, Unmasked, stack gains) and the per-tier interpolation descriptions arrive filled and editable there, and saving compiles them back onto the bond blackboard the sim reads, so the next battle uses the new numbers instead of only the display text changing.
- Editing a shipped forge-editable bond keeps its bespoke effect payload and can never delete it; the first edit writes the catalogue snapshot that data rebuilds merge over the generated record.
- Before: the shipped Ave Mujica alliance was invisible in the Bond Forge and could not be loaded for editing at all.

Kind: internal

Server cost: none (host-only tool; edits write the same overlay and backup files as editing a created alliance)
