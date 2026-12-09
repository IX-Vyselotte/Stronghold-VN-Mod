## 2026-12-09

### Timed alliance sub-effects show a countdown on the bond disc

- Ave Mujica's Unmasked state (the timed sub-effect after 60 Stage Tension) now shows its remaining seconds as a small badge on the alliance disc in battle, and in the alliance popup, with the same optional switch as the selected-unit timer readout; a watched teammate's disc shows their timer [src: `shared/bondTimers.js` aveMujicaUnmasked, `server/sim/content/bonds/timers.js` bondTimerView, `public/js/ui/components.js` BondDisc timerSec]. While Fever runs, each Ave Mujica member's music-note gauge now drains with the remaining Fever time instead of only pulsing [src: `server/sim/fever.js` view leftFrac, `public/js/render/units.js` _updateFever].
- Before: the Unmasked buff was invisible except for its start flash, and a running Fever showed no remaining time. Now: both countdown visibly, and a Bond Forge timed sub-effect gets the same readout automatically from its live buff — no per-alliance wiring [src: `server/sim/content/bonds/timers.js` derived bondforge rows]. Nothing about the effects themselves changed: the timer rows are display-only snapshot metadata the golden canon excludes [src: `server/sim/battle/events.js` snapshot].

Kind: player

Server cost: none (display-only snapshot rows emitted only while a timed bond buff is active, a few rows per frame at most; the battle runner republishes whole-second maxima change-only)
