---
"@systemfsoftware/oxlint-plugin-effect-schema": patch
---

The plugin no longer depends on Effect at runtime: its `effect` peer dependency is gone, `no-manual-tag-property` declares a plain JSON Schema literal, and the built plugin loads without `effect` in its dependency graph. Rule findings are unchanged. Schema validation is stricter: `null` is no longer accepted for an optional `no-manual-tag-property` option.
