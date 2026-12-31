# @systemfsoftware/effect-schema-recursion-budget

## 3.0.0

### Major Changes

- Require Node.js 26 or later. The packages now declare `engines.node` as `>=26.0.0`, the line the workspace tests on.

## 2.0.14

### Patch Changes

- Every diagnostic now says what is wrong, what was found, and how to fix it.

  - A failing law shows the input together with the encoded and decoded values, the schema's own issue text, the side that threw, or the union variants that were never generated. Before, it showed only the input, or a random seed.
  - Lint messages name the offending code and give a fix that compiles. The `ban-data-taggederror` fix did not compile before. Longer guidance moved to the plugin README.
  - Configuration errors list the available project names and show a correct example.

  Rule names, message IDs, law titles and rule options are unchanged. No rule or law reports more or less than before.

## 2.0.13

### Patch Changes

- Updates the oxlint toolchain (oxlint ~1.98.0, oxlint-tsgolint 7.1.2000) paired with @effect/tsgo 0.79.0 whose bundled artifacts support them, and bumps TypeScript from 7.0.2 to 7.1.2. The packed `devDependencies` ranges move with the catalog; the public API is unchanged.

## 2.0.12

### Patch Changes

- Updates dependency ranges: fast-check 5.0.1, oxc-parser 0.163.0, oxlint 1.97.0 and @effect/tsgo 0.78.0. The public API is unchanged.

  Updates each package README with install, quick start, API, and configuration details, and expands npm keywords for discoverability.

  Schema laws now run through Effect's native `Arbitrary` property checker, and `fast-check` is no longer a dependency.

  Moves to its own repository. Shared `@systemfsoftware` tooling installs from npm by caret range; the packed API is unchanged.

## 2.0.11

### Patch Changes

- Rebuilt against `@systemfsoftware/tsconfig` with `effect/Stdio` allowed in its Effect presets; the exported API is unchanged.
