---
"@systemfsoftware/effect-schema-vite": minor
---

`inlineSchemaTests` accepts `shards` (an integer of at least 2) and `project` to write deterministic, hash-bucketed `schema-laws.generated/shard-NN.test.ts` files instead of rewriting one `schema-laws.test.ts`. Every discovered schema appears in exactly one shard, no empty shard is produced when fewer schemas exist than requested shards, and obsolete shards are removed.
