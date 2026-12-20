@repos/constitution/WORKING.md

# effect-schema-law

Property-law testing for Effect Schema: generated codec laws, the Vite law plugin, source discovery and recursion budgets.

Extracted from the `systemfsoftware/systemfsoftware` monorepo.

## Packages

| Package                                           | Version | Distributed |
| ------------------------------------------------- | ------- | ----------- |
| `@systemfsoftware/effect-schema-law`              | 6.2.3   | npm         |
| `@systemfsoftware/effect-schema-vite`             | 3.1.13  | npm         |
| `@systemfsoftware/effect-schema-discovery`        | 2.1.5   | npm         |
| `@systemfsoftware/effect-schema-recursion-budget` | 2.0.11  | npm         |
| `@systemfsoftware/oxlint-plugin-effect-schema`    | 6.2.1   | npm         |

## Dependencies on the systemfsoftware monorepo

`@systemfsoftware` packages come from npm like any other dependency: manifests name caret ranges and `pnpm-lock.yaml` holds the exact versions. Take newer ones with `pnpm update '@systemfsoftware/*'`. `flake.nix` pins the monorepo at a full commit (input `core`) only for its nixpkgs.

Local setup:

```bash
nix develop --accept-flake-config --command pnpm install
```

## Gate

- `pnpm check:local` before delivery: dprint, gritlint conventions, build, lint, typecheck, type tests, API reports, attw
  and the tests at the local conformance profile.
- CI (`.github/workflows/ci.yml`) calls the monorepo's reusable checks at a pinned commit. A pull request runs dprint,
  gritlint conventions and the affected static tasks (build, lint, typecheck, test:types, api:check, attw); a Mergify queue draft
  (`mergify/merge-queue/*`) and a push to main run `pnpm check:ci`, adding the whole test suite. `nix.yml` builds the
  flake outputs on main only.
- Never start a local mutation run; mutation runs in CI only.
- Version bumps: every change to a publishable package's packed output advances its version at least a patch.

## Conventions

- Run `pnpm --filter <pkg> <cmd>` from the root; never `cd` into packages, never `npx`.
- Repo-wide convention rules: `pnpm lint:conventions` (gritlint, configured in `gritlint.json`).
- Commits: `type(scope): subject` (commitlint).
- Tooling scripts are TypeScript run by the toolchain already in the workspace; no synchronous IO in new scripts.

## Routing

| Doc                                                                         | Trigger                                                                      |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `repos/constitution/CODING_STANDARDS.md` and `repos/constitution/REVIEW.md` | you plan, write, review or propose a test                                    |
| `repos/constitution/GRADERS.md`                                             | you build or change a check (a lint rule, CI job, hook, threshold or rubric) |
