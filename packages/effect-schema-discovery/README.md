# @systemfsoftware/effect-schema-discovery

Finds exported Effect Schema declarations in TypeScript source files. It is the discovery layer behind [`@systemfsoftware/effect-schema-vite`](https://github.com/systemfsoftware/effect-schema-law/tree/main/packages/effect-schema-vite) and can also be called directly.

## Install

```sh
pnpm add @systemfsoftware/effect-schema-discovery
```

The package is a runtime dependency for tools that discover schemas. It parses TypeScript with `oxc-parser` and uses the TypeScript type checker to verify candidates. It works best in a project that already has `effect` installed and resolvable from the files being scanned.

## Quick start

```ts
import { identityOf, quote } from '@systemfsoftware/effect-schema-discovery'
import { findExportedSchemas } from '@systemfsoftware/effect-schema-discovery'

const schemas = findExportedSchemas('src')

for (const schema of schemas) {
  console.log(identityOf(schema), quote(schema.name))
}
```

`findExportedSchemas('src')` walks the directory recursively and returns one `FoundSchema` per discovered export:

```ts
interface FoundSchema {
  readonly name: string
  readonly filePath: string
}
```

`filePath` is resolved from the directory passed to `findExportedSchemas`, and results follow the directory walk order, then declaration order within each module.

## What counts as an exported schema

Discovery runs two passes over each `.ts` module:

- **Syntactic pass.** It recognizes named `export const` and `export class` declarations that look like schemas: a class extending a `Schema.Class` or `Schema.TaggedClass` factory, or a const whose type annotation or initializer names the Schema vocabulary. Calls that consume a schema — `S.encodeSync`, `S.decodeSync`, `S.is`, `S.toJsonSchemaDocument`, and the other use combinators — are not schemas.
- **Type-checker pass.** For exports the syntactic pass does not recognize, it asks TypeScript whether the exported type is assignable to `Schema.Top` as resolved from that module's own `effect/Schema` import.

A schema whose decoded values are errors, such as a `Schema.TaggedError` class, is excluded: its decoded type is an error, not data, so it is not returned as a law target. Exports whose names start with `_` are skipped. Files are read only when their extension is `.ts`; `node_modules` and `.git` directories are skipped. A module that cannot be read or parsed is left out.

## API

| Export                     | Description                                                                                                                                                    |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `findExportedSchemas(dir)` | Walks `dir` and returns `FoundSchema[]` for every discovered exported schema. Returns an empty array when the directory cannot be read or contains no schemas. |
| `identityOf(schema)`       | Returns `` `${resolve(schema.filePath)}#${schema.name}` `` — a stable identity that distinguishes same-named schemas in different modules.                     |
| `quote(value)`             | Returns a single-quoted JavaScript string literal with backslashes and single quotes escaped, for generated suite source.                                      |
| `FoundSchema`              | `{ readonly name: string; readonly filePath: string }`.                                                                                                        |
| `SchemaIdentity`           | `` `${string}#${string}` ``.                                                                                                                                   |
| `QuotedText`               | `` `'${string}'` ``.                                                                                                                                           |

The module parses all candidate files for the type-checker pass as one TypeScript snapshot. If you only need the discovery result in a build tool, prefer `findExportedSchemas` and use `identityOf` / `quote` when emitting generated code.

## Support

Report bugs or open issues in the [effect-schema-law issue tracker](https://github.com/systemfsoftware/effect-schema-law/issues).

## License

[Apache-2.0](https://github.com/systemfsoftware/effect-schema-law/blob/main/LICENSE). Part of [systemfsoftware/effect-schema-law](https://github.com/systemfsoftware/effect-schema-law).
