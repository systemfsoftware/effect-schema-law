# @systemfsoftware/effect-schema-vite

## 6.1.0

### Minor Changes

- An exported schema is tested once, not again inside every exported schema that holds it.

  - `ruleOfSchemas` takes `testedElsewhere`, the schemas that have laws of their own. Their insides are left out of the schema under test. An optional field is still tried with its key missing.
  - `inlineSchemaTests` fills it in with the package's exported schemas, so a package that exports a large union and several wrappers of it runs much less work.
  - A fault the laws only find in a shared schema itself is now reported once, under that schema's name.

## 6.0.0

### Major Changes

- The round-trip laws try a fixed set of edge values on every part of a schema instead of random draws, so a suite that passes today can fail.

  - Each run tries the same values: the full range of each type, the limits a schema declares, the constants in the codec's code, and every value when there are at most 4,096.
  - A union that returns a value as another member fails. `S.Union([{ id }, { id, name }])` used to pass while it dropped `name`.
  - A failure names the part of the schema that broke.
  - `runs` now adds random draws to the round-trip laws. Before, it set their number.
  - `ruleOfSchemas` takes a `constants` option. The Vite plugin fills it from the schema's source.
  - The plugin's peer range on `@systemfsoftware/effect-schema-law` follows the current major. It still asked for version 6.

### Patch Changes

- Updated dependencies:
  - @systemfsoftware/effect-schema-law@8.0.0

## 5.0.0

### Major Changes

- Require Node.js 26 or later. The packages now declare `engines.node` as `>=26.0.0`, the line the workspace tests on.

### Patch Changes

- Updated dependencies:
  - @systemfsoftware/effect-schema-discovery@3.0.0
  - @systemfsoftware/effect-schema-law@7.0.0
  - @systemfsoftware/effect-schema-recursion-budget@3.0.0

## 4.0.2

### Patch Changes

- The peer range on `@systemfsoftware/effect-schema-law` is declared with the `workspace:` protocol. The published range is
  unchanged.

## 4.0.1

### Patch Changes

- Every diagnostic now says what is wrong, what was found, and how to fix it.

  - A failing law shows the input together with the encoded and decoded values, the schema's own issue text, the side that threw, or the union variants that were never generated. Before, it showed only the input, or a random seed.
  - Lint messages name the offending code and give a fix that compiles. The `ban-data-taggederror` fix did not compile before. Longer guidance moved to the plugin README.
  - Configuration errors list the available project names and show a correct example.

  Rule names, message IDs, law titles and rule options are unchanged. No rule or law reports more or less than before.

## 4.0.0

### Major Changes

- Updates the oxlint toolchain (oxlint ~1.98.0, oxlint-tsgolint 7.1.2000) paired with @effect/tsgo 0.79.0 whose bundled artifacts support them, and bumps TypeScript from 7.0.2 to 7.1.2. The packed `devDependencies` ranges move with the catalog; the public API is unchanged.

  `inlineSchemaTests` now requires an options object with a mandatory `shards` integer (at least 2) and always writes generated `schema-laws.generated/shard-NN.test.ts` files. The single-file mode, `generateSchemaLaws`, and `LAW_FILE_BASENAME` are removed.

## 3.2.1

### Patch Changes

- Accept compatible `@systemfsoftware/effect-schema-law` 6.2.3+ and Vitest 5.1.0+ peers instead of pinning the provider's current patch versions.

## 3.2.0

### Minor Changes

- `inlineSchemaTests` accepts `shards` (an integer of at least 2) and `project` to write deterministic, hash-bucketed `schema-laws.generated/shard-NN.test.ts` files instead of rewriting one `schema-laws.test.ts`. Every discovered schema appears in exactly one shard, no empty shard is produced when fewer schemas exist than requested shards, and obsolete shards are removed.

## 3.1.14

### Patch Changes

- Updates dependency ranges: fast-check 5.0.1, oxc-parser 0.163.0, oxlint 1.97.0 and @effect/tsgo 0.78.0. The public API is unchanged.

  Updates each package README with install, quick start, API, and configuration details, and expands npm keywords for discoverability.

  Schema laws now run through Effect's native `Arbitrary` property checker, and `fast-check` is no longer a dependency.

  Moves to its own repository. Shared `@systemfsoftware` tooling installs from npm by caret range; the packed API is unchanged.

## 3.1.13

### Patch Changes

- The generated schema law suite is no longer replayed from Vitest's file-system module cache, so renaming or removing a schema no longer fails the next run with a stale import.
