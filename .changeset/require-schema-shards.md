---
"@systemfsoftware/effect-schema-vite": major
---

`inlineSchemaTests` now requires an options object with a mandatory `shards` integer (at least 2) and always writes generated `schema-laws.generated/shard-NN.test.ts` files. The single-file mode, `generateSchemaLaws`, and `LAW_FILE_BASENAME` are removed.
