# @systemfsoftware/oxlint-plugin-effect-schema

## 7.0.0

### Major Changes

- Remove `ban-data-taggederror` and `no-manual-tag-member`. `Data.TaggedError`, `Data.TaggedEnum` and plain types with a `_tag` are now accepted: a value that nothing decodes or encodes needs no schema. A config that names either rule must drop it. `no-manual-tag-property` now suggests `Data.TaggedError` or `Data.TaggedClass` first.

## 6.3.0

### Minor Changes

- Every diagnostic now says what is wrong, what was found, and how to fix it.

  - A failing law shows the input together with the encoded and decoded values, the schema's own issue text, the side that threw, or the union variants that were never generated. Before, it showed only the input, or a random seed.
  - Lint messages name the offending code and give a fix that compiles. The `ban-data-taggederror` fix did not compile before. Longer guidance moved to the plugin README.
  - Configuration errors list the available project names and show a correct example.

  Rule names, message IDs, law titles and rule options are unchanged. No rule or law reports more or less than before.

## 6.2.3

### Patch Changes

- Updates the oxlint toolchain (oxlint ~1.98.0, oxlint-tsgolint 7.1.2000) paired with @effect/tsgo 0.79.0 whose bundled artifacts support them, and bumps TypeScript from 7.0.2 to 7.1.2. The packed `devDependencies` ranges move with the catalog; the public API is unchanged.

## 6.2.2

### Patch Changes

- Updates each package README with install, quick start, API, and configuration details, and expands npm keywords for discoverability.

  Moves into the effect-schema-law repository. The plugin's rules and generated API are unchanged.
