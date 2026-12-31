---
"@systemfsoftware/effect-schema-law": major
"@systemfsoftware/effect-schema-vite": major
---

The round-trip laws try a fixed set of edge values on every part of a schema instead of random draws, so a suite that passes today can fail.

- Each run tries the same values: the full range of each type, the limits a schema declares, the constants in the codec's code, and every value when there are at most 4,096.
- A union that returns a value as another member fails. `S.Union([{ id }, { id, name }])` used to pass while it dropped `name`.
- A failure names the part of the schema that broke.
- `runs` now adds random draws to the round-trip laws. Before, it set their number.
- `ruleOfSchemas` takes a `constants` option. The Vite plugin fills it from the schema's source.
- The plugin's peer range on `@systemfsoftware/effect-schema-law` follows the current major. It still asked for version 6.
