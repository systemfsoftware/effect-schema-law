---
"@systemfsoftware/effect-schema-law": minor
"@systemfsoftware/effect-schema-vite": minor
---

An exported schema is tested once, not again inside every exported schema that holds it.

- `ruleOfSchemas` takes `testedElsewhere`, the schemas that have laws of their own. Their insides are left out of the schema under test. An optional field is still tried with its key missing.
- `inlineSchemaTests` fills it in with the package's exported schemas, so a package that exports a large union and several wrappers of it runs much less work.
- A fault the laws only find in a shared schema itself is now reported once, under that schema's name.
