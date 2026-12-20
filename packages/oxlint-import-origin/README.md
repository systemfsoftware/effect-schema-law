# @systemfsoftware/oxlint-import-origin

Internal import-origin resolver shared by oxlint plugins: given an ESTree expression and a scope lookup, answer what module and exported name the reference ultimately denotes. It also carries the purity and workspace helpers that schema-file lint rules need.

This package is private to the workspace and is bundled into `@systemfsoftware/oxlint-plugin-effect-schema`'s dist, so the published plugin has no separate runtime dependency on it.

## Install

Private workspace package. Add it to a workspace package with `workspace:^` if a plugin needs it; it is not published to npm.

## Resolving an import origin

```ts
import { resolveImportOrigin } from '@systemfsoftware/oxlint-import-origin'

const origin = resolveImportOrigin(expression, (node) => context.sourceCode.getScope(node))
// { source: 'effect', importedName: 'Schema', path: ['Struct'] } | null
```

The resolver follows:

- named, default, namespace, and string-named imports;
- module-scope `const`, `let`, and `var` aliases, including alias chains and comma sequences (`(0, Schema)` resolves to `Schema`);
- destructuring from a resolvable initializer, including renamed and computed literal keys (`const { make: m } = Workflow`);
- member access with identifier keys, statically foldable string keys, and `Symbol.for('…')`, with the first member taken off a namespace becoming `importedName`;
- `.bind`, `.call`, and `.apply` forwarding;
- TypeScript expression wrappers (`as`, `satisfies`, `!`, `<Type>`, instantiation).

Anything that cannot be determined from the visible scope resolves to `null`: object literals, functions, non-forwarding calls, parameters, shadowed bindings, unfoldable computed keys, and alias chains deeper than 64 levels. `null` means undetermined, not "not an import"; callers that need fail-closed behavior treat an unresolved module-local chain as reportable.

```ts
import { originFinalMember, originFirstMember, originMemberSequence } from '@systemfsoftware/oxlint-import-origin'

originMemberSequence(origin) // ['Schema', 'Struct'] or ['Struct'] for a namespace import
originFirstMember(origin) // 'Schema' or 'make'
originFinalMember(origin) // last path element, or importedName when the path is empty
```

## Purity and workspace helpers

The root export also provides:

- `IO_SOURCES`, `EFFECT_ROOT_IO_NAMES`, `EFFECT_ROOT_PURE_NAMES` — sets used to classify modules and Effect root exports.
- `isRelativeSchemaSpecifier(source)` — true for a relative specifier ending in `.schema.ts` or `.schema.js`.
- `isEffectBarrel(source)` and `effectModulePath(source, importedName)` — distinguish `effect` / `effect/<area>` barrels from concrete subpaths.
- `isImportMetaVitestTest(test)` and `isInsideConsequent(node, consequent)` — recognize `import.meta.vitest !== undefined` test guards and test whether a node lies inside the guard's consequent.

The `./workspace` subpath exports:

- `packageNameOf(source)` — the npm package name for a module specifier, or `null` for relative, absolute, URL, or malformed specifiers.
- `isPackageOfEnclosingWorkspace(source, filename)` — true when `source` names a package selected by the enclosing pnpm workspace's `packages` patterns. Workspace discovery results are cached per workspace directory.

## Support

Report bugs or open issues in the [effect-schema-law issue tracker](https://github.com/systemfsoftware/effect-schema-law/issues).

## License

[Apache-2.0](https://github.com/systemfsoftware/effect-schema-law/blob/main/LICENSE). Part of [systemfsoftware/effect-schema-law](https://github.com/systemfsoftware/effect-schema-law).
