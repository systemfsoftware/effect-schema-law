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
  plugins: [inlineSchemaTests()],
})
```

Create the law suite file with a placeholder export:

```ts
// src/schema-laws.test.ts
export {}
```

During a Vite transform, `inlineSchemaTests()` discovers exported Effect schemas under `src/` and rewrites `src/schema-laws.test.ts` with imports and calls for `@systemfsoftware/effect-schema-law`:

```ts
// An exported schema the plugin discovers
// src/email.schema.ts
import { Schema as S } from 'effect'

export const Email = S.String.pipe(S.brand('Email'))
```

The generated suite registers `ruleOfSchemas(...)` and `recursionLaws(...)` for every discovered schema. Vitest then runs those property tests like any other test file. The generated body imports each schema under a unique local alias, so schemas with the same exported name in different modules keep their own laws.

## What the plugin does

- Walks the configured source directory recursively and finds exported schema declarations using `@systemfsoftware/effect-schema-discovery`.
- Rewrites `schema-laws.test.ts` inside that directory instead of creating a virtual module, so Vitest's related-test discovery can follow the generated imports.
- Keeps the rewritten law file out of Vitest's file-system module cache, so adding or renaming a schema cannot replay a stale generated suite.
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
    }),
  ],
})
```

| Option | Type                               | Default | Description                                                                                                                              |
| ------ | ---------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `dir`  | `string`                           | `'src'` | Source directory to scan, resolved relative to the Vite root. `.ts` files are walked recursively; `node_modules` and `.git` are skipped. |
| `runs` | `Readonly<Record<string, number>>` | —       | Per-schema draw override passed to `ruleOfSchemas` for schemas whose exported name matches a key.                                        |

The law file itself must exist at `<dir>/schema-laws.test.ts`. Its filename is exported as `LAW_FILE_BASENAME`.

## API

| Export                     | Signature                                                   | What it does                                                           |
| -------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------- |
| `inlineSchemaTests`        | `(options?: InlineSchemaTestsOptions) => Plugin`            | Vite/Vitest plugin factory.                                            |
| `generateSchemaLaws`       | `(lawFilePath, srcDir, runs?) => LawSuiteSource`            | Builds the generated suite source for a law file and source directory. |
| `LAW_FILE_BASENAME`        | `'schema-laws.test.ts'`                                     | The law file basename the plugin rewrites.                             |
| `InlineSchemaTestsOptions` | `{ dir?: string; runs?: Readonly<Record<string, number>> }` | Plugin options.                                                        |

The plugin requires Vite `>5.0.0`. Schema discovery follows the same rules as [`@systemfsoftware/effect-schema-discovery`](https://github.com/systemfsoftware/effect-schema-law/tree/main/packages/effect-schema-discovery): schemas whose decoded values are errors, such as `TaggedError` classes, are not returned.

## Support

Report bugs or open issues in the [effect-schema-law issue tracker](https://github.com/systemfsoftware/effect-schema-law/issues).

## License

[Apache-2.0](https://github.com/systemfsoftware/effect-schema-law/blob/main/LICENSE). Part of [systemfsoftware/effect-schema-law](https://github.com/systemfsoftware/effect-schema-law).
