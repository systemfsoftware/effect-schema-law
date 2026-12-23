# @systemfsoftware/effect-schema-recursion-budget

Gives a recursive Effect Schema union its own generation budget as data, in stock Effect vocabulary.

A recursive union needs one `Schema.suspend` at the recursion point, and a `recursionBudget` annotation states the ceiling and shape of the values the generator may draw:

```ts
import { Schema as S } from 'effect'

const Lit = S.TaggedStruct('Lit', { value: S.Finite })

export interface Wrap {
  readonly _tag: 'Wrap'
  readonly inner: Expr
}
export type Expr = S.Schema.Type<typeof Lit> | Wrap

export const Wrap: S.Schema<Wrap> = S.Struct({
  _tag: S.Literal('Wrap'),
  inner: S.suspend((): S.Schema<Expr> => Expr),
})

export const Expr: S.Schema<Expr> = S.suspend((): S.Schema<Expr> => S.Union([Lit, Wrap])).annotate({
  recursionBudget: { maxDepth: 6, depthSize: 'medium' },
})
```

One `Schema.suspend` at the recursion point, members referencing the union binding directly, and a `recursionBudget` annotation stating `maxDepth` (a whole number at least 1) and `depthSize` (`'small' | 'medium' | 'large'`). Decode, encode, and equivalence are untouched — the budget governs generation only.

## Install

```sh
pnpm add -D @systemfsoftware/effect-schema-recursion-budget
```

`effect` is a peer dependency — you bring your own, so one copy of it derives your application's values.

## Quick start

The package's Vite plugin materializes the annotation:

```ts
// vitest.config.ts
import { recursionBudgetTransform } from '@systemfsoftware/effect-schema-recursion-budget'
import { defineConfig } from 'vitest/config'

export default defineConfig({ plugins: [recursionBudgetTransform()] })
```

Then pass the recursive schema to `recursionLaws` from [`@systemfsoftware/effect-schema-law`](https://github.com/systemfsoftware/effect-schema-law/tree/main/packages/effect-schema-law) so its generation laws check the declared ceiling.

If you already use [`@systemfsoftware/effect-schema-vite`](https://github.com/systemfsoftware/effect-schema-law/tree/main/packages/effect-schema-vite), `inlineSchemaTests({ shards })` composes this transform; you do not need to register it separately.

## What materializes the budget

`recursionBudgetTransform` is a Vite plugin with `enforce: 'pre'`. A module that carries a `recursionBudget` annotation is parsed and rewritten to inject:

- a `toCodecArbitrary` hook that honors the budget, with the terminal branch being every member the cycle cannot reach and the recursive branch derived lazily per generated value;
- an import of `@systemfsoftware/effect-schema-recursion-budget/runtime`, which implements the hook.

A hand-written `toCodecArbitrary` in the same annotation wins — the transform never overwrites a declaration. It only parses `.ts` modules that mention `recursionBudget`; virtual modules and files under `/node_modules/` are skipped.

A declared budget that nothing materialized fails loudly rather than silently generating stock values: `recursionLaws` from `@systemfsoftware/effect-schema-law` reports `Budget_RequiresTransform` with the two causes to check: the plugin is not registered, or the schema is not written as `const X = Schema.suspend(...).annotate({ recursionBudget: ... })` in a `.ts` file. A malformed budget — a non-integer or sub-1 `maxDepth`, or a `depthSize` outside the three literals — refuses the module at load with `recursionBudget: expected …`. An annotation on a suspension that does not wrap a `Schema.Union`, or whose members all reach the cycle, refuses derivation with a named error.

## API

| Export                               | Description                                                                                                    |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `recursionBudgetTransform()`         | Returns `{ name, enforce: 'pre', transform }` for the Vite plugin.                                             |
| `RecursionBudgetPlugin`              | The plugin object type returned by `recursionBudgetTransform`.                                                 |
| `RECURSION_BUDGET_RUNTIME_SPECIFIER` | The runtime subpath the transform injects: `'@systemfsoftware/effect-schema-recursion-budget/runtime'`.        |
| `budgetToArbitrary`                  | Runtime-only helper exported from `/runtime` that builds the derivation hook for a `getSelf` thunk and budget. |
| `RecursionBudget`                    | Runtime-only type: `{ maxDepth: number; depthSize: 'small' \| 'medium' \| 'large' }`.                          |

## Support

Report bugs or open issues in the [effect-schema-law issue tracker](https://github.com/systemfsoftware/effect-schema-law/issues).

## License

[Apache-2.0](https://github.com/systemfsoftware/effect-schema-law/blob/main/LICENSE). Part of [systemfsoftware/effect-schema-law](https://github.com/systemfsoftware/effect-schema-law).
