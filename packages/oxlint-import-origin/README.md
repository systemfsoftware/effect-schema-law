# @systemfsoftware/oxlint-import-origin

The import-origin resolver for oxlint rules: given an ESTree node and a scope-lookup closure, answer "what module and exported name does this reference ultimately denote?" — shadow-correct through aliases, destructures, computed member keys, `.bind`/`.call`/`.apply` forwarding, and TS wrappers.

Not a plugin. One module (`ImportOrigin.ts`), consumed at build time by `oxlint-plugin-effect-schema`. It is a workspace devDependency and is bundled into the plugin's dist, so the published plugin stays standalone with no inter-plugin dependency.

## License

Apache-2.0. Part of [effect-schema-law](https://github.com/systemfsoftware/effect-schema-law/tree/main/packages/oxlint-import-origin#readme).
