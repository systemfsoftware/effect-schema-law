# @systemfsoftware/oxlint-plugin-effect-schema

Oxlint rules for Effect Schema declarations: where schemas and their supporting types live, what a `*.schema.ts` file may export and import, and how tagged errors and recursive unions are declared.

## Install

```sh
pnpm add -D @systemfsoftware/oxlint-plugin-effect-schema oxlint
```

`effect` and `typescript` (`>=5.0.0`) are peer dependencies. The plugin is also part of the shared `@systemfsoftware/oxlint-config-dmmf` preset, which registers it and spreads `configs.recommended.rules`.

## Quick start

Register the plugin and enable its recommended rule set in `oxlint.config.ts`:

```ts
import effectSchema from '@systemfsoftware/oxlint-plugin-effect-schema'
import { defineConfig } from 'oxlint'

export default defineConfig({
  jsPlugins: [import.meta.resolve('@systemfsoftware/oxlint-plugin-effect-schema')],
  rules: {
    ...effectSchema.configs.recommended.rules,
  },
})
```

`configs.recommended` sets all ten rules to `error`.

## Rules

| Rule                                    | What it enforces                                                                                                                                                                                                                                                                                                                                                                                                       |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ban-data-taggederror`                  | Use `Schema.TaggedError`, never `Data.TaggedError`.                                                                                                                                                                                                                                                                                                                                                                    |
| `no-manual-tag-member`                  | Type aliases, interfaces, and type literals must not declare a `_tag` property signature; derive the tag from `TaggedStruct` or `TaggedError` with `Schema.Type`, or inherit it from a tag carrier.                                                                                                                                                                                                                    |
| `no-manual-tag-property`                | A class must not declare its own `_tag`; use `TaggedClass` or `TaggedError`. Supports `allow`, `expected`, and `fix` options.                                                                                                                                                                                                                                                                                          |
| `schema-checked-element-named`          | A checked schema node passed inline as a collection combinator element must be a named module-scope declaration; pass the name to the combinator.                                                                                                                                                                                                                                                                      |
| `schema-declaration-location`           | Module-scope schema declarations belong in `*.schema.ts` (any stem, several per file) or in the owning `<stem>.workflow.ts`. Also reports a member or call chain on a base known to be the Schema vocabulary when its key or intermediate hop cannot be resolved statically.                                                                                                                                           |
| `schema-file-exports-schemas-only`      | A `*.schema.ts` exports only its own schemas, the type vocabulary they are built from, runtime type-identity symbols (`Symbol.for('…')`), and operations whose declared parameter or return type names one of those same-file types. Exported codec consts, re-exports, unannotated operations, and functions returning `Effect`, `Stream`, or `Layer` are reported.                                                   |
| `schema-file-imports-pure-modules-only` | A `*.schema.ts` value-imports only pure modules: pure `effect/*` facades, the schema family, `effect/Effect`, `effect/encoding`, `effect/Arbitrary`, `Runtime.errorExitCode` and `Runtime.errorReported`, sibling `*.schema.ts` files, `@systemfsoftware/*` packages, and packages of the enclosing pnpm workspace. Type-only imports are free; dynamic `import()` and `require()` are judged too.                     |
| `schema-filter-constructive-generation` | A filter consumed by `check`, or exported, carries constructive-generation metadata: `arbitraryConstraint` (or a `toCodecArbitrary` override on a `Schema.declare` receiver). A `Struct`, `Record`, `TaggedStruct`, or `TaggedRecord` filter declares `arbitraryConstraint` with `minProperties` / `maxProperties`, or `arbitrary: { residual: true }`, in its annotations. A sparse or undeclared filter is reported. |
| `schema-recursive-union-budget`         | A recursive union whose cycle carries six or more `Schema.suspend` members, or a recursion point that declares neither `recursionBudget` nor a `toCodecArbitrary` derivation, is reported. Hoist to one `Schema.suspend` at the recursion point and declare the ceiling with `recursionBudget`.                                                                                                                        |
| `tagged-error-requires-message`         | Every production class extending `Schema.TaggedError` declares a message — a `message` getter on the class or a `message` field in its schema fields. Test files, `tests/`, `__tests__/`, and `__fixtures__/` are exempt.                                                                                                                                                                                              |

## Reading a report

Every report is one line: `<what> is forbidden. Expected: <the accepted form>. Actual: <what the rule found>. Fix: <the replacement>.` In the `Fix`, `S` stands for `import { Schema as S } from 'effect'`, and names such as `MyType` stand for your own.

### Replacing a hand-written `_tag`

Before you follow the fix of `no-manual-tag-member`, check that the union is needed:

- If no consumer tells the variants apart, keep one variant and delete the rest.
- If every place that builds a variant already knows which one it is, call those operations by name and delete the union.
- If the union stays and its fields can be encoded, derive each type from an `S.TaggedStruct` in a `*.schema.ts` file or in the `*.workflow.ts` that owns it.
- If a field cannot be encoded, such as an `Effect` or a `Stream`, inherit the tag from a constant:

```ts
const PingTag = { _tag: 'Ping' } as const
type PingTag = typeof PingTag

interface Ping extends PingTag {
  readonly run: Effect.Effect<void>
}
```

### Modules a `*.schema.ts` file may import

`schema-file-imports-pure-modules-only` accepts these names from `effect`, and the matching `effect/<Name>` modules: `Array`, `BigInt`, `Boolean`, `Cause`, `Chunk`, `Data`, `Duration`, `Equal`, `Exit`, `Filter`, `flow`, `Function`, `Hash`, `HashMap`, `HashSet`, `identity`, `Iterable`, `Match`, `Number`, `Option`, `Order`, `Ordering`, `pipe`, `Pipeable`, `PlatformError`, `Predicate`, `Record`, `Result`, `Schema`, `String`, `Struct`, `Tuple`, `Effect`, `Arbitrary`, `SchemaAST`, `SchemaGetter`, `SchemaTransformation`, `SchemaIssue` and `SchemaParser`. It also accepts `effect/encoding/Base64`, `Base64Url`, `Hex` and `EncodingError`. From `Runtime`, only `errorExitCode` and `errorReported` are accepted.

### Why recursive unions need one `S.suspend`

The generator walks the non-recursive members again for every `S.suspend` on the cycle. Building it took 8 ms with four suspended members, 222 ms with six and 52.6 s with eight, so `schema-recursive-union-budget` reports six or more.

## Configuration

Rules are named `@systemfsoftware/oxlint-plugin-effect-schema/<rule>`. To enable a rule individually, set that name explicitly; to customize `no-manual-tag-property`, pass its options:

```ts
export default defineConfig({
  jsPlugins: [import.meta.resolve('@systemfsoftware/oxlint-plugin-effect-schema')],
  rules: {
    '@systemfsoftware/oxlint-plugin-effect-schema/no-manual-tag-property': [
      'error',
      {
        allow: ['LegacyAction'],
        expected: 'Schema.TaggedClass or Schema.TaggedError',
        fix: 'Use a tagged schema class',
      },
    ],
  },
})
```

`allow` is a list of class names exempted from `no-manual-tag-property`, matched case-insensitively. `expected` and `fix` replace the corresponding parts of the diagnostic message.

## Support

Report bugs or open issues in the [effect-schema-law issue tracker](https://github.com/systemfsoftware/effect-schema-law/issues).

## License

[Apache-2.0](https://github.com/systemfsoftware/effect-schema-law/blob/main/LICENSE). Part of [systemfsoftware/effect-schema-law](https://github.com/systemfsoftware/effect-schema-law).
