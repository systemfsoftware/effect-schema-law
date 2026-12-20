# effect-schema-law

Property-law testing for [Effect](https://effect.website) `Schema`. The packages turn a schema's codec laws and recursive generation rules into ordinary Vitest property tests, discover exported schemas automatically, and let a recursive union declare its own generation budget.

## Quick start

```sh
pnpm add -D @systemfsoftware/effect-schema-vite @systemfsoftware/effect-schema-law effect vite vitest
```

```ts
// vitest.config.ts
import { inlineSchemaTests } from '@systemfsoftware/effect-schema-vite'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [inlineSchemaTests()],
})
```

`inlineSchemaTests` scans `src/` for exported schemas and rewrites `src/schema-laws.test.ts` with the codec-law and generation-law property tests for each one.

## Packages

| Package                                                                                                | What it is                                                                                  |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| [`@systemfsoftware/effect-schema-law`](packages/effect-schema-law/README.md)                           | `ruleOfSchemas` and `recursionLaws`: schema codec laws and generation laws as Vitest tests. |
| [`@systemfsoftware/effect-schema-vite`](packages/effect-schema-vite/README.md)                         | Vite plugin that discovers exported schemas and generates their law suite.                  |
| [`@systemfsoftware/effect-schema-discovery`](packages/effect-schema-discovery/README.md)               | AST and type-checker discovery of exported Effect `Schema` declarations.                    |
| [`@systemfsoftware/effect-schema-recursion-budget`](packages/effect-schema-recursion-budget/README.md) | `recursionBudget` annotation transform and runtime for recursive `Schema.suspend` unions.   |

## Contributing

Development setup and workflow are in [CONTRIBUTING.md](CONTRIBUTING.md).

## Support

Report bugs and ask questions in the [issue tracker](https://github.com/systemfsoftware/effect-schema-law/issues).

## License

[Apache-2.0](LICENSE)
