## 2026-12-08

### Matsukiri shows in the operator roster again

- Matsukiri (added through the Operator Forge and assigned to the Higashi alliance) was missing from the Operator Loadout roster even though its record is visible and its Higashi membership was saved correctly: it sat on the shipped-preset hide list, and that list alone decides which cards the roster draws [src: `public/js/ui/loadoutModel.js` isRemovedLoadoutPreset/isLoadoutSlot]. It is now a regular loadout slot, so it appears in the roster and in the Higashi bond filter like Kazema and the other Higashi operators, and the server accepts its loadout entry [src: `shared/protocol.js` checkLoadout].
- Before: a Higashi operator created with the tool vanished from the character list while still existing in the shop data. Now: it is listed, filterable by the Higashi alliance, and its name and alliance link come through the same forge overlays as every other operator [src: `data/chess.json` chess_char_4_32_a, `data/bonds.json` bond_x_bf_higashi_one].

Kind: player

Server cost: none (client roster filter only)
