# @systemfsoftware/effect-schema-vite@4.0.0

Updates the oxlint toolchain (oxlint ~1.98.0, oxlint-tsgolint 7.1.2000) paired with @effect/tsgo 0.79.0 whose bundled artifacts support them, and bumps TypeScript from 7.0.2 to 7.1.2. The packed `devDependencies` ranges move with the catalog; the public API is unchanged.

`inlineSchemaTests` now requires an options object with a mandatory `shards` integer (at least 2) and always writes generated `schema-laws.generated/shard-NN.test.ts` files. The single-file mode, `generateSchemaLaws`, and `LAW_FILE_BASENAME` are removed.
