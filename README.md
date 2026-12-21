# effect-schema-law

A monorepo of five npm packages for Effect Schema users that turns **The Rule of Schemas** into generated Vitest property tests.

## Why this exists

Effect's Schema documentation states [The Rule of Schemas](https://effect.website/docs/v3/schema/introduction#the-rule-of-schemas) in prose:

> As a general rule, schemas should be defined such that encode + decode return the original value.

A schema whose encoder and decoder disagree still compiles, and its ordinary tests can pass; the disagreement shows up only when the original and round-tripped values fail to match, not when encoded and decoded values are compared to each other. Because the rule is one sentence in Effect's documentation, it is easy to skip in practice. This repository makes it enforceable automatically: it discovers exported Effect schemas in a TypeScript project and generates the Vitest property tests that hold each schema to it.

## Quick start

Install as devDependencies:

```sh
pnpm add -D @systemfsoftware/effect-schema-vite @systemfsoftware/effect-schema-law effect vite vitest
```

Configure Vitest with the Vite plugin:

```ts
// vitest.config.ts
import { inlineSchemaTests } from '@systemfsoftware/effect-schema-vite'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [inlineSchemaTests()],
})
```

Create the law suite file (the plugin rewrites its contents during Vite transform):

```ts
// src/schema-laws.test.ts
export {}
```

With those three pieces in place, `inlineSchemaTests()` scans `src/` (configurable with the `dir` option) for exported Effect Schema declarations and rewrites `src/schema-laws.test.ts` with `ruleOfSchemas(...)` and `recursionLaws(...)` calls for every schema it finds. Vitest then runs those generated laws as ordinary tests. For larger packages, pass `shards: 16` to generate deterministic `schema-laws.generated/shard-NN.test.ts` files instead; see the [plugin README](packages/effect-schema-vite/README.md#sharded-suites). The same plugin materializes `recursionBudget` annotations for recursive schemas, so no second plugin is needed.

An exported schema the plugin discovers:

```ts
import { Schema as S } from 'effect'

export const Email = S.String.pipe(S.brand('Email'))
```

## What gets checked

`ruleOfSchemas(name, schema)` registers codec laws:

- **Round-trip identity** -- `decode(encode(x))` is equivalent to `x`.
- **Encode stability** -- re-encoding the decoded value is equivalent to the original encoded form.
- **One-way schemas** -- a schema may forbid a direction with `SchemaGetter.forbidden`. A value the codec refuses to encode has no round trip, so the law holds for that value; a value that encodes must still round-trip; any failure that is not a `Forbidden` schema issue refutes as before.
- **Determinism laws** -- when the registration sample observes an encode refusal, `∀i_<name>Dec_->Deterministic` is added: inputs drawn from `Schema.toEncoded(schema)` must decode deterministically, and a decoded value must be one the encode law accepts. When it observes a decode refusal, `∀x_<name>Enc_->Deterministic` is added: encoding `x` twice must yield equivalent outcomes and values.
- **Never a silent pass** -- a law whose draws never evaluate an instance ends skipped with a reason, never passed. A refutation is raised before the skip decision.

`recursionLaws(label, schema)` registers generation laws for a recursive union and registers nothing for a schema with no recursion cycle:

- **Nesting inside the declared ceiling** -- every generated value stays within the budget the schema declares (a schema that declares none is held to the fixed per-suspension ceiling).
- **Deep values stay reachable** -- a sample of generated values keeps a floor of deeply nested values; registered only when the declaration asks for more depth than stock derivation reaches.
- **Every member stays inhabited** -- each member of the cycle is reachable from generation.

A recursive schema declares its budget in stock Effect vocabulary with a `recursionBudget` annotation (for example `{ maxDepth: 6, depthSize: 'medium' }`) on the `Schema.suspend` union. A `recursionBudget` annotation that nothing materialized fails the suite by name rather than quietly generating stock values.

Tests are ordinary Vitest tests; inputs are drawn through Effect's native `Arbitrary` runner. No other test runner or property-testing engine is required.

## Packages

| Package                                                                                                | What it does                                                                                  |
| ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| [`@systemfsoftware/effect-schema-law`](packages/effect-schema-law/README.md)                           | `ruleOfSchemas` and `recursionLaws`: schema codec laws and generation laws as Vitest tests.   |
| [`@systemfsoftware/effect-schema-vite`](packages/effect-schema-vite/README.md)                         | Vite plugin that discovers exported schemas and generates their law suite.                    |
| [`@systemfsoftware/effect-schema-discovery`](packages/effect-schema-discovery/README.md)               | AST and type-checker discovery of exported Effect `Schema` declarations.                      |
| [`@systemfsoftware/effect-schema-recursion-budget`](packages/effect-schema-recursion-budget/README.md) | `recursionBudget` annotation transform and runtime for recursive `Schema.suspend` unions.     |
| [`@systemfsoftware/oxlint-plugin-effect-schema`](packages/oxlint-plugin-effect-schema/README.md)       | Oxlint rules for Effect Schema declarations: tagged errors, schema file shape and generation. |

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Support

Report bugs or open issues in the [issue tracker](https://github.com/systemfsoftware/effect-schema-law/issues).

## License

[Apache-2.0](LICENSE)
