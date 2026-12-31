# @systemfsoftware/effect-schema-law

## 7.0.0

### Major Changes

- Require Node.js 26 or later. The packages now declare `engines.node` as `>=26.0.0`, the line the workspace tests on.

## 6.3.1

### Patch Changes

- Releases are versioned by pnpm from this version on. The published code is unchanged.

## 6.3.0

### Minor Changes

- Every diagnostic now says what is wrong, what was found, and how to fix it.

  - A failing law shows the input together with the encoded and decoded values, the schema's own issue text, the side that threw, or the union variants that were never generated. Before, it showed only the input, or a random seed.
  - Lint messages name the offending code and give a fix that compiles. The `ban-data-taggederror` fix did not compile before. Longer guidance moved to the plugin README.
  - Configuration errors list the available project names and show a correct example.

  Rule names, message IDs, law titles and rule options are unchanged. No rule or law reports more or less than before.

  A schema that refuses every sampled value in one direction no longer runs round-trip laws. It keeps the law for its working direction, and one skipped entry, `∀x_<name>_=x (not run: all 33 sampled values refused)`, reports the missing round trip. Two-way schemas and schemas that refuse only some values are unchanged.

## 6.2.5

### Patch Changes

- Updates the oxlint toolchain (oxlint ~1.98.0, oxlint-tsgolint 7.1.2000) paired with @effect/tsgo 0.79.0 whose bundled artifacts support them, and bumps TypeScript from 7.0.2 to 7.1.2. The packed `devDependencies` ranges move with the catalog; the public API is unchanged.

## 6.2.4

### Patch Changes

- Updates dependency ranges: fast-check 5.0.1, oxc-parser 0.163.0, oxlint 1.97.0 and @effect/tsgo 0.78.0. The public API is unchanged.

  Updates each package README with install, quick start, API, and configuration details, and expands npm keywords for discoverability.

  Schema laws now run through Effect's native `Arbitrary` property checker, and `fast-check` is no longer a dependency.

  Documents the Rule of Schemas and the generated law suite in the README.

  Moves to its own repository. Shared `@systemfsoftware` tooling installs from npm by caret range; the packed API is unchanged.

## 6.2.3

### Patch Changes

- Rebuilt against `@systemfsoftware/tsconfig` with `effect/Stdio` allowed in its Effect presets; the exported API is unchanged.
