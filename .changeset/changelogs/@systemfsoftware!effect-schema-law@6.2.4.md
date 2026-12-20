# @systemfsoftware/effect-schema-law@6.2.4

Updates dependency ranges: fast-check 5.0.1, oxc-parser 0.163.0, oxlint 1.97.0 and @effect/tsgo 0.78.0. The public API is unchanged.

Updates each package README with install, quick start, API, and configuration details, and expands npm keywords for discoverability.

Schema laws now run through Effect's native `Arbitrary` property checker, and `fast-check` is no longer a dependency.

Documents the Rule of Schemas and the generated law suite in the README.

Moves to its own repository. Shared `@systemfsoftware` tooling installs from npm by caret range; the packed API is unchanged.
