# Bond Forge

Bond Forge (`public/tools/add-bond.html`) authors custom alliances through `/api/bond-forge`.
The Vietnamese combat and non-combat sentences are compiled by `public/tools/bond-effect-compiler.js`;
the resulting `customForgeEffects` payload is stored with the alliance and consumed by
`server/sim/content/bonds/custom.js`.

## Per-level combat scope

Each authored alliance level has its own **effect scope**:

- `members` applies the level's combat effects to operators that belong to that alliance.
- `field` applies the level's combat effects to every one of that player's operators currently deployed,
  whether or not they belong to the alliance. When another operator is deployed, the effect is applied then.

The scope is stored on each `customForgeEffects.tierEffects` entry. In cumulative mode, each reached level keeps its
own scope; in highest-level mode, only the selected highest level's scope and payload apply. Non-combat milestones and
summons keep their existing behavior. Records without a scope retain the original alliance-member behavior.

## Current effect description

Each level can provide a separate **Alliance effect description** for the in-battle `Current effect` panel. This text
is independent of the Vietnamese sentences used to compile the effect. It may use `{0}`, `{1}`, and later zero-based
placeholders for the numeric values the compiler extracted from that level's combat sentence. The battle UI resolves
those placeholders using the active tier's computed blackboard values and layer count. When no separate description
is supplied, the compiled combat / non-combat sentences remain the display fallback for older records and drafts.

The ordinary alliance description remains the text shown under `Alliance effect`; this new per-level description is
only for the live `Current effect` panel.

## Languages

Tool labels use `t()` with source strings in `public/i18n/<lang>.json`. Game-data names in the dropdowns are localized
through the active data overlay. Authored combat sentences and the optional live descriptions are content written by
the Bond Forge author; they are not automatically machine-translated.
