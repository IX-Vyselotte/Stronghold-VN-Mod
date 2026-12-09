## 2026-12-09

### Attribute blocks no longer lock the effect choice to the trigger

- In the Add Operator tool, the effect dropdown of an attribute block now always offers all four effect types (combat stats, alliance layers, sold reward, bonus funds), and both sold rewards are always available. Changing the trigger no longer resets the chosen effect or discards entered stat/layer values [src: `public/tools/add-operator.js` attributeBlockElement/collectAttributeBlocks, `shared/attribute-blocks.js` ATTRIBUTE_EFFECT_TYPES].
- A combination the trigger cannot compile (for example stats on sell, or funds at rest-phase end) stays selectable and previewable, shows an inline hint listing the effects that trigger supports, and is refused at save time by the compiler as before [src: `shared/attribute-blocks.js` effectSupportedByTrigger/compileGarrisonBlocks].
- Before: picking some triggers reduced the effect dropdown to a single option and silently replaced the previous choice. Now: the choice is free, unsupported combinations are explained in place, and only combinations with no battle handler are refused when saving.

Kind: player

Server cost: none (UI only; compile acceptance unchanged)
