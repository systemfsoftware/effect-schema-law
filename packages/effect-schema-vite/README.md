# @systemfsoftware/effect-schema-vite

Vite plugin that discovers exported Effect Schema declarations and rewrites a Vitest law suite for them using [`@systemfsoftware/effect-schema-law`](https://github.com/systemfsoftware/effect-schema-law/tree/main/packages/effect-schema-law).

## Install

```sh
pnpm add -D @systemfsoftware/effect-schema-vite @systemfsoftware/effect-schema-law effect vite vitest
```

The plugin is configured in `vitest.config.ts`; `vite` and `vitest` are peer dependencies. It composes the recursion-budget transform, so a recursive schema can declare `recursionBudget` without registering a second plugin.

## Quick start

```ts
// vitest.config.ts
import { inlineSchemaTests } from '@systemfsoftware/effect-schema-vite'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [inlineSchemaTests({ shards: 16 })],
})
```

`shards` is required and must be an integer of at least 2. During Vitest configuration, `inlineSchemaTests` discovers exported Effect schemas under `src/` and writes real `schema-laws.generated/shard-NN.test.ts` files with imports and calls for `@systemfsoftware/effect-schema-law`:

```ts
// An exported schema the plugin discovers
// src/email.schema.ts
import { Schema as S } from 'effect'

export const Email = S.String.pipe(S.brand('Email'))
```

Each generated shard registers `ruleOfSchemas(...)` and `recursionLaws(...)` for its assigned schemas. It passes `ruleOfSchemas` the numbers, strings and pattern characters written in the schema's file and in the files that file reaches through relative imports, so the laws try the values a codec is most likely to break at. It also passes the exported schemas in those files, so a schema that several others hold is tested once, under its own name. Vitest then runs those property tests like any other test files. The generated bodies import each schema under a unique local alias, so schemas with the same exported name in different modules keep their own laws.

## Projects

When `test.projects` is configured, pass the project name that should run the generated shards:

```ts
export default defineConfig({
  plugins: [inlineSchemaTests({ shards: 16, project: 'unit' })],
  test: {
    projects: [
      { test: { name: 'unit', include: [] } },
      { test: { name: 'integration', include: ['tests/**/*.integration.test.ts'] } },
    ],
  },
})
```

The plugin writes `<source-parent>/schema-laws.generated/shard-NN.test.ts` during Vitest configuration (in the package root when `dir` is `src`, or in the root when `dir` is `.`), adds that directory's test glob to the selected project (or the root config when no projects are configured), and writes a `.gitignore` inside the generated directory. Schemas are assigned by a stable hash of their root-relative module path and export name, so runs with the same schemas produce the same partition regardless of file walk order. Requested shard count is capped at the number of discovered schemas, so no empty shard file is produced. Each shard is an ordinary test file with real imports, which keeps Vitest's related-file selection and mutation tooling working.

The plugin does not rewrite or require `src/schema-laws.test.ts`; delete the old placeholder if your package has one. `project` is required when `test.projects` is configured and names the project that should run the generated shards.

## What the plugin does

- Walks the configured source directory recursively and finds exported schema declarations using `@systemfsoftware/effect-schema-discovery`.
- Writes real `shard-NN.test.ts` files into `schema-laws.generated/` from the `config` hook. Real paths keep Vitest's related-test discovery working.
- Keeps generated shards out of Vitest's file-system module cache, so adding or renaming a schema cannot replay a stale generated suite.
- Removes obsolete shard files when the discovered schema set shrinks.
- Composes the recursion-budget transform, so `recursionBudget` annotations materialize the `toCodecArbitrary` hook they declare.
- Leaves non-law modules alone, except for the recursion-budget transform when a module declares a `recursionBudget` annotation.

If no exported schemas are found, the rewritten suite is an empty module (`// no schemas found`).

## Options

```ts
export default defineConfig({
  plugins: [
    inlineSchemaTests({
      dir: 'packages/app/src',
      runs: { Email: 250 },
      shards: 16,
    }),
  ],
})
```

| Option    | Type                               | Default    | Description                                                                                                                              |
| --------- | ---------------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `dir`     | `string`                           | `'src'`    | Source directory to scan, resolved relative to the Vite root. `.ts` files are walked recursively; `node_modules` and `.git` are skipped. |
| `project` | `string`                           | —          | Name of the configured Vitest project that should run the generated shards. Required when `test.projects` is configured.                 |
| `runs`    | `Readonly<Record<string, number>>` | —          | Random draws to add for each schema whose exported name matches a key. Passed to `ruleOfSchemas` as `runs`.                              |
| `shards`  | `number`                           | _required_ | Shard count, an integer of at least 2. The plugin always generates `schema-laws.generated/shard-NN.test.ts`.                             |

## API

| Export                     | Signature                                                                                     | What it does                          |
| -------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------- |
| `inlineSchemaTests`        | `(options: InlineSchemaTestsOptions) => Plugin`                                               | Vite/Vitest plugin factory.           |
| `InlineSchemaTestsOptions` | `{ dir?: string; runs?: Readonly<Record<string, number>>; shards: number; project?: string }` | Plugin options; `shards` is required. |

The plugin requires Vite `>5.0.0`. Schema discovery follows the same rules as [`@systemfsoftware/effect-schema-discovery`](https://github.com/systemfsoftware/effect-schema-law/tree/main/packages/effect-schema-discovery): schemas whose decoded values are errors, such as `TaggedError` classes, are not returned.

## Support

Report bugs or open issues in the [effect-schema-law issue tracker](https://github.com/systemfsoftware/effect-schema-law/issues).

## License

[Apache-2.0](https://github.com/systemfsoftware/effect-schema-law/blob/main/LICENSE). Part of [systemfsoftware/effect-schema-law](https://github.com/systemfsoftware/effect-schema-law).
