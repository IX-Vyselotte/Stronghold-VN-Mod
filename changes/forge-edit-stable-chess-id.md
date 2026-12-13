## 2026-12-13

### Operator Forge: editing an operator at the same tier keeps its card ids

- Updating an added operator without changing its tier now keeps the same normal/elite card ids (and their numbers) instead of assigning fresh ones, so the updated operator is still found everywhere the previous record was referenced — shop, loadout and saved settings included. Changing the tier still replaces the pair, as before.
- The art manifest hash is now recomputed after an edit, exactly as after a fresh add.

Kind: player

Server cost: none
