/**
 * Generating codec laws for every schema a package exports.
 *
 * Each scenario writes a fixture source tree into a temp directory, then
 * generates that package's law suite and reads the emitted body: which
 * schemas earned a law pair and which module each law binds.
 */
import { Gherkin, Given, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { it } from '@systemfsoftware/effect-gherkin-spec'
import { afterAll } from '@systemfsoftware/vitest'
import { Effect } from 'effect'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseSync } from 'oxc-parser'
import { createServer } from 'vite'
import { startVitest } from 'vitest/node'

import { RECURSION_BUDGET_RUNTIME_SPECIFIER } from '@systemfsoftware/effect-schema-recursion-budget'
import { generateSchemaLaws, inlineSchemaTests, LAW_FILE_BASENAME } from '@systemfsoftware/effect-schema-vite'

const LAW_PKG = '@systemfsoftware/effect-schema-law'
const SHARDS_DIRECTORY = 'schema-laws.generated'

const Feature = makeFeature({ it })
const MIXED_DECLARATIONS = [
  `export const StructConst = Schema.Struct({ x: Schema.String })`,
  `export const PipedFromMember = S.String.pipe(S.pattern(/x/))`,
  `export const PipedFromCall = Schema.Struct({ x: Schema.String }).pipe(Schema.filter(ok))`,
  `export class DataClass extends Schema.Class<DataClass>('DataClass')({ x: Schema.String }) {}`,
  `export class TaggedData extends S.TaggedClass<TaggedData>()('TaggedData', {}) {}`,
  `export class Boom extends S.TaggedError<Boom>()('Boom', { cause: S.Unknown }) {}`,
  `export class Unrelated extends Array {}`,
  `const Unexported = Schema.Struct({ x: Schema.String })`,
].join('\n')

const MONEY = `export const Money = S.String.pipe(S.brand('Money'))\n`

const makePackage = (prefix: string, files: Record<string, string>): string => {
  const root = mkdtempSync(join(tmpdir(), prefix))
  mkdirSync(join(root, 'src'), { recursive: true })
  for (const [relativePath, contents] of Object.entries(files)) {
    const full = join(root, 'src', relativePath)
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, contents)
  }
  return root
}

const lawSuiteFor = (root: string): string =>
  generateSchemaLaws(join(root, 'src', LAW_FILE_BASENAME), join(root, 'src'))

/**
 * Title of every emitted law pair, mapped to the module specifier its bound
 * schema is imported from. Two schemas sharing a name must appear as two
 * entries binding two modules — collapsing to one entry is the namesake bug.
 */
const lawsIn = (code: string): ReadonlyMap<string, string> => {
  const moduleOfLocal = new Map(
    [...code.matchAll(/import \{ \w+ as (\w+) \} from '([^']+)'/g)].map(([, local, module]) => [
      local ?? '',
      module ?? '',
    ]),
  )
  return new Map(
    [...code.matchAll(/ruleOfSchemas\('([^']+)', (\w+)\)/g)].map(([, title, local]) => [
      title ?? '',
      moduleOfLocal.get(local ?? '') ?? '',
    ]),
  )
}

const NESTED = makePackage('schema-laws-', { 'nested/schemas.ts': MIXED_DECLARATIONS })

const NESTED_LAW_BINDINGS = {
  StructConst: './nested/schemas',
  PipedFromMember: './nested/schemas',
  PipedFromCall: './nested/schemas',
  DataClass: './nested/schemas',
  TaggedData: './nested/schemas',
}

const recursionLawsIn = (code: string): ReadonlyMap<string, string> => {
  const moduleOfLocal = new Map(
    [...code.matchAll(/import \{ \w+ as (\w+) \} from '([^']+)'/g)].map(([, local, module]) => [
      local ?? '',
      module ?? '',
    ]),
  )
  return new Map(
    [...code.matchAll(/recursionLaws\('([^']+)', (\w+)\)/g)].map(([, title, local]) => [
      title ?? '',
      moduleOfLocal.get(local ?? '') ?? '',
    ]),
  )
}

/**
 * The title literals the suite hands `ruleOfSchemas`, apostrophes and all: the plain capture stops at an
 * escaped quote, so it drops the pair a folder named `pat's-money` earns. Sorted, because the walk order of
 * the two schema files is not part of the contract.
 */
const titlesIn = (code: string): ReadonlyArray<string> =>
  [...code.matchAll(/ruleOfSchemas\('((?:[^'\\]|\\.)*)', /g)].map(([, title]) => title ?? '').sort()

/** The law calls the suite declares, in the order it declares them. */
const callsIn = (code: string): ReadonlyArray<string> =>
  [...code.matchAll(/\b(ruleOfSchemas|recursionLaws)\(/g)].map(([, called]) => called ?? '')

/** The module specifiers the suite imports, in the order it imports them. */
const importsIn = (code: string): ReadonlyArray<string> =>
  [...code.matchAll(/from '([^']+)'/g)].map(([, specifier]) => specifier ?? '')

/** The budget-hook call the transform spliced in, with the formatter's whitespace collapsed. */
const hookCallIn = (code: string): string | undefined =>
  /toCodecArbitrary: __esRecursionBudget\(\(\) => RecursiveExpr, \{[\s\S]*?\}\)/.exec(code)?.[0]?.replace(/\s+/g, ' ')

/** The specifier of the import that binds the injected budget-hook alias. */
const hookImportSpecifierIn = (code: string): string | undefined =>
  /import \{ budgetToArbitrary as __esRecursionBudget \} from "([^"]+)";/.exec(code)?.[1]

const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const drivenByPlugin = async (
  root: string,
): Promise<{ readonly code: string; readonly runtime: string | null; readonly exportedSchemas: readonly string[] }> => {
  const server = await createServer({
    root,
    configFile: false,
    logLevel: 'silent',
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true },
    plugins: [inlineSchemaTests()],
  })
  try {
    const transformed = await server.transformRequest('/src/recursive.schema.ts')
    const resolved = await server.pluginContainer.resolveId(RECURSION_BUDGET_RUNTIME_SPECIFIER)
    const loaded = await server.ssrLoadModule('/src/recursive.schema.ts')
    return {
      code: transformed?.code ?? '',
      runtime: resolved?.id ?? null,
      exportedSchemas: Object.keys(loaded),
    }
  } finally {
    await server.close()
  }
}

const RECURSIVE_SCHEMA = `
import { Schema } from 'effect'

type Codec = Schema.Codec<unknown, unknown>

const Lit = Schema.TaggedStruct('Lit', { value: Schema.Finite })
const Id = Schema.TaggedStruct('Id', { name: Schema.String })

export const RecursiveExpr: Codec = Schema.suspend(
  (): Codec =>
    Schema.Union([
      Lit,
      Id,
      Schema.Struct({ _tag: Schema.Literal('Binary'), left: RecursiveExpr, right: RecursiveExpr }),
      Schema.Struct({ _tag: Schema.Literal('Member'), object: RecursiveExpr, property: RecursiveExpr }),
      Schema.Struct({
        _tag: Schema.Literal('Conditional'),
        test: RecursiveExpr,
        consequent: RecursiveExpr,
        alternate: RecursiveExpr
      }),
      Schema.Struct({ _tag: Schema.Literal('Call'), callee: RecursiveExpr, args: Schema.Array(RecursiveExpr) })
    ])
).annotate({
  identifier: 'RecursiveExpr',
  recursionBudget: { maxDepth: 6, depthSize: 'medium' }
})
`

const makeRuntimePackage = (files: Record<string, string>): string => {
  const tempRoot = join(PACKAGE_ROOT, 'temp')
  mkdirSync(tempRoot, { recursive: true })
  const root = mkdtempSync(join(tempRoot, 'law-suite-'))
  mkdirSync(join(root, 'src'), { recursive: true })
  for (const [relativePath, contents] of Object.entries(files)) {
    writeFileSync(join(root, 'src', relativePath), contents)
  }
  writeFileSync(join(root, 'src', LAW_FILE_BASENAME), 'export {}\n')
  return root
}

const schemaNamed = (name: string): string =>
  `import { Schema } from 'effect'\n\nexport const ${name} = Schema.Struct({ x: Schema.String })\n`

/** One real Vitest run of the package's law file, its module cache kept on disk between runs. */
const lawRunOf = async (root: string): Promise<{ readonly state: string; readonly titles: readonly string[] }> => {
  const exitCode = process.exitCode
  const vitest = await startVitest(
    'test',
    [],
    {
      root,
      config: false,
      watch: false,
      reporters: [],
      include: [`src/${LAW_FILE_BASENAME}`],
      fsModuleCache: true,
      fsModuleCachePath: join(root, '.vitest-cache'),
    },
    { plugins: [inlineSchemaTests()] },
  )
  try {
    const modules = vitest.state.getTestModules()
    return {
      state: modules.map((module) => module.state()).join(','),
      titles: modules.flatMap((module) => [...module.children.allTests()].map((test) => test.fullName)).sort(),
    }
  } finally {
    await vitest.close()
    process.exitCode = exitCode
  }
}

const renamedBetweenRuns = async (root: string) => {
  const first = await lawRunOf(root)
  writeFileSync(join(root, 'src', 'renamed.schema.ts'), schemaNamed('Second'))
  const second = await lawRunOf(root)
  return { first, second }
}

interface ShardedModule {
  readonly file: string
  readonly project: string
  readonly state: string
}

interface ShardedRun {
  readonly modules: readonly ShardedModule[]
  readonly ok: boolean
  readonly titles: readonly string[]
}

interface ShardedRunOptions {
  readonly cliProject?: string
  readonly inheritedProject?: boolean
  readonly project?: string
  readonly projects?: boolean
  readonly related?: string | string[]
  readonly rootInclude?: readonly string[]
}

const projectConfigOf = (options: ShardedRunOptions) => {
  if (options.inheritedProject === true) {
    return {
      include: [...(options.rootInclude ?? [])],
      projects: [
        { extends: true, test: { name: 'test' } },
        { extends: true, test: { name: 'integration', include: ['tests/**/*.integration.test.ts'] } },
      ],
    }
  }
  if (options.projects === false) return { include: [] }
  return {
    projects: [
      { extends: true, test: { name: 'test', include: [] } },
      { extends: true, test: { name: 'integration', include: ['tests/**/*.integration.test.ts'] } },
    ],
  }
}

const shardedRunOf = async (
  root: string,
  shards: number,
  options: ShardedRunOptions = {},
): Promise<ShardedRun> => {
  const exitCode = process.exitCode
  const cliProject = options.cliProject
  const related = options.related
  const pluginOptions = options.project === undefined ? { shards } : { project: options.project, shards }
  const vitest = await startVitest(
    'test',
    [],
    {
      root,
      config: false,
      watch: false,
      reporters: [],
      fsModuleCache: true,
      fsModuleCachePath: join(root, '.vitest-cache'),
      ...projectConfigOf(options),
      ...(cliProject === undefined ? {} : { project: cliProject }),
      ...(related === undefined ? {} : { related }),
    },
    { plugins: [inlineSchemaTests(pluginOptions)] },
  )
  try {
    const modules = vitest.state.getTestModules()
    return {
      ok: modules.every((module) => module.ok()),
      modules: modules.map((module) => ({
        file: module.relativeModuleId,
        project: module.project.name,
        state: module.state(),
      })),
      titles: modules.flatMap((module) => [...module.children.allTests()].map((test) => test.fullName)).sort(),
    }
  } finally {
    await vitest.close()
    process.exitCode = exitCode
  }
}

const shardFilesIn = (root: string): ReadonlyMap<string, string> => {
  const directory = join(root, SHARDS_DIRECTORY)
  return new Map(
    readdirSync(directory)
      .filter((name) => name.endsWith('.test.ts'))
      .sort()
      .map((name) => [name, readFileSync(join(directory, name), 'utf8')]),
  )
}

const failedShardedRunOf = async (root: string, project: string): Promise<string> => {
  const exitCode = process.exitCode
  try {
    await shardedRunOf(root, 2, { cliProject: 'test', project })
    return 'started without an error'
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  } finally {
    process.exitCode = exitCode
  }
}

const SHARDED_SCHEMAS = Array.from({ length: 14 }, (_, index) => `Schema${String(index).padStart(2, '0')}`)
const SHARDED_FILES = Object.fromEntries(
  SHARDED_SCHEMAS.map((name, index) => [
    `schema-${String(index).padStart(2, '0')}.schema.ts`,
    schemaNamed(name),
  ]),
)
const SHARDED_A = makeRuntimePackage(SHARDED_FILES)
const SHARDED_B = makeRuntimePackage(Object.fromEntries(Object.entries(SHARDED_FILES).reverse()))
const SHARDED_FEW = makeRuntimePackage({
  'a.schema.ts': schemaNamed('Alpha'),
  'b.schema.ts': schemaNamed('Beta'),
  'c.schema.ts': schemaNamed('Gamma'),
  'd.schema.ts': schemaNamed('Delta'),
  'e.schema.ts': schemaNamed('Epsilon'),
})
const SHARDED_EMPTY = makeRuntimePackage({ 'helpers.ts': 'export const ok = true\n' })
mkdirSync(join(SHARDED_EMPTY, SHARDS_DIRECTORY), { recursive: true })
writeFileSync(join(SHARDED_EMPTY, SHARDS_DIRECTORY, '.gitignore'), '# keep\n')
writeFileSync(join(SHARDED_EMPTY, SHARDS_DIRECTORY, 'shard-00.test.ts'), 'export {}\n')
mkdirSync(join(SHARDED_EMPTY, 'tests'), { recursive: true })
writeFileSync(
  join(SHARDED_EMPTY, 'tests', 'stub.integration.test.ts'),
  "import { expect, test } from 'vitest'\n\ntest('stub', () => { expect(1).toBe(1) })\n",
)
const SHARDED_UNKNOWN_PROJECT = makeRuntimePackage({ 'a.schema.ts': schemaNamed('Alpha') })
const SHARDED_ROOT = makeRuntimePackage({
  'a.schema.ts': schemaNamed('Alpha'),
  'b.schema.ts': schemaNamed('Beta'),
})
rmSync(join(SHARDED_ROOT, 'src', LAW_FILE_BASENAME))
const SINGLE_RUNTIME = makeRuntimePackage({ 'money.schema.ts': schemaNamed('Money') })
const SHARDED_PROJECTS = makeRuntimePackage({
  'a.schema.ts': schemaNamed('Alpha'),
  'b.schema.ts': schemaNamed('Beta'),
})
mkdirSync(join(SHARDED_PROJECTS, 'tests'), { recursive: true })
writeFileSync(
  join(SHARDED_PROJECTS, 'tests', 'isolated.integration.test.ts'),
  "import { expect, test } from 'vitest'\n\ntest('integration owns itself', () => { expect(1).toBe(1) })\n",
)
const SHARDED_RELATED = makeRuntimePackage(SHARDED_FILES)
const SHARDED_DUPLICATES = makeRuntimePackage({
  'one.schema.ts': schemaNamed('Same'),
  'two.schema.ts': schemaNamed('Same'),
})
const SHARDED_STALE_FILES = {
  'alpha.schema.ts': schemaNamed('Alpha'),
  'beta.schema.ts': schemaNamed('Beta'),
  'gamma.schema.ts': schemaNamed('Gamma'),
  'delta.schema.ts': schemaNamed('Delta'),
}
const TRACKED_ROOTS: string[] = []
const trackedRuntimePackage = (files: Record<string, string>): string => {
  const root = makeRuntimePackage(files)
  TRACKED_ROOTS.push(root)
  return root
}

const shardedRenamedBetweenRuns = async (root: string) => {
  const first = await shardedRunOf(root, 3, { cliProject: 'test', project: 'test' })
  const firstFiles = [...shardFilesIn(root).keys()]
  rmSync(join(root, 'src', 'beta.schema.ts'))
  rmSync(join(root, 'src', 'gamma.schema.ts'))
  writeFileSync(join(root, 'src', 'alpha.schema.ts'), schemaNamed('Epsilon'))
  const second = await shardedRunOf(root, 3, { cliProject: 'test', project: 'test' })
  return { first, firstFiles, second, secondFiles: [...shardFilesIn(root).keys()] }
}

const RENAMED = makeRuntimePackage({ 'renamed.schema.ts': schemaNamed('First') })

const RECURSIVE_RUNTIME = makeRuntimePackage({ 'recursive.schema.ts': RECURSIVE_SCHEMA })

const TYPED_BY_INFERENCE = `
import { Effect, Schema, SchemaIssue } from 'effect'

const isFiniteNumber = (u: unknown): u is number => typeof u === 'number' && Number.isFinite(u)

const boxOf = <A extends Schema.Top>(item: A) => Schema.Struct({ item })

export const CurriedDeclaration = Schema.declareConstructor<number>()(
  [],
  () => (u, ast, options) =>
    isFiniteNumber(u) ? Effect.succeed(u) : Effect.fail(new SchemaIssue.InvalidType(ast, u, options)),
)

export const HelperBuilt = boxOf(Schema.String)

const anything = () => Schema.Any

export const AnyPayload = anything()

export const StructConst = Schema.Struct({ x: Schema.String })

export const isStructConst = Schema.is(StructConst)

export class Boom extends Schema.TaggedErrorClass<Boom>()('Boom', { message: Schema.String }) {}

export class Rejected extends Schema.TaggedError<Rejected>()('Rejected', { issue: Schema.String }) {}

export const Untyped: any = StructConst

export const count = 3
`

const INFERRED = makeRuntimePackage({ 'inferred.schema.ts': TYPED_BY_INFERENCE })

const NAMESAKES = makePackage('schema-laws-namesake-', {
  'first/money.schema.ts': MONEY,
  'second/money.schema.ts': MONEY,
})

const BARE = makePackage('schema-laws-empty-', { 'helpers.ts': `export const ok = (x: string) => x.length > 0\n` })

const BARRELLED = makePackage('schema-laws-barrel-', {
  'money/money.schema.ts': MONEY,
  'money/index.ts': `export { Money } from './money.schema.js'\n`,
})
const QUOTED = makePackage('schema-laws-quote-', {
  "pat's-money/money.schema.ts": MONEY,
  'plain-money/money.schema.ts': MONEY,
})

const SINGLE = makePackage('schema-laws-single-', {
  'money.schema.ts': MONEY,
})

afterAll(() => {
  for (
    const root of [
      NESTED,
      NAMESAKES,
      BARE,
      BARRELLED,
      QUOTED,
      SINGLE,
      RECURSIVE_RUNTIME,
      INFERRED,
      RENAMED,
      SHARDED_A,
      SHARDED_B,
      SHARDED_FEW,
      SHARDED_EMPTY,
      SHARDED_UNKNOWN_PROJECT,
      SHARDED_ROOT,
      SHARDED_PROJECTS,
      SHARDED_RELATED,
      SHARDED_DUPLICATES,
      SINGLE_RUNTIME,
      ...TRACKED_ROOTS,
    ]
  ) {
    rmSync(root, { recursive: true, force: true })
  }
})
Feature('Generating codec laws for every schema a package exports').body(({ scenario }) => {
  scenario(
    'A package of five data schemas and one tagged error earns a law pair per data schema and none for the error',
    Gherkin.Do.pipe(
      Given('a package declaring five data schemas, a tagged error, an unrelated class, and an unexported schema')(
        'pkg',
        () => Effect.succeed(NESTED),
      ),
      When('the plugin generates that package\u2019s law suite')('code', (s) => Effect.sync(() => lawSuiteFor(s.pkg))),
      Then('the five data schemas each carry a law pair bound to a module that exists, and the error carries none')(
        (s, expect) => {
          const lawFileDir = join(s.pkg, 'src')
          const resolved = Object.fromEntries(
            [...lawsIn(s.code)].map(([title, module]) => [
              title,
              existsSync(`${resolve(lawFileDir, module)}.ts`) ? 'imports resolve' : 'imports broken',
            ]),
          )
          return expect(resolved).toEqual({
            StructConst: 'imports resolve',
            PipedFromMember: 'imports resolve',
            PipedFromCall: 'imports resolve',
            DataClass: 'imports resolve',
            TaggedData: 'imports resolve',
          })
        },
      ),
    ),
  )

  scenario(
    'A schema whose type is only inferred earns a law pair, however its initializer is spelled',
    Gherkin.Do.pipe(
      Given(
        'a package exporting an unannotated curried declaration, a schema built by a local helper, a helper-built schema of any value, a struct, a type guard, two tagged errors, an any-typed value and a number',
      )('pkg', () => Effect.succeed(INFERRED)),
      When('the plugin generates that package’s law suite')('code', (s) => Effect.sync(() => lawSuiteFor(s.pkg))),
      Then(
        'the four schemas each carry a law pair, and the guard, the errors, the any-typed value and the number none',
      )(
        (s, expect) =>
          expect(Object.fromEntries(lawsIn(s.code))).toEqual({
            CurriedDeclaration: './inferred.schema',
            HelperBuilt: './inferred.schema',
            AnyPayload: './inferred.schema',
            StructConst: './inferred.schema',
          }),
      ),
    ),
  )

  scenario(
    'Schemas kept in a nested folder are bound by a path relative to the law file, not to the package root',
    Gherkin.Do.pipe(
      Given('a package whose schemas all live one folder below its source root')('pkg', () => Effect.succeed(NESTED)),
      When('the plugin generates that package\u2019s law suite')('code', (s) => Effect.sync(() => lawSuiteFor(s.pkg))),
      Then('the law binds the nested module by the path leading down to it from the law file')((s, expect) =>
        expect(lawsIn(s.code).get('StructConst')).toBe('./nested/schemas')
      ),
    ),
  )

  scenario(
    'Two modules exporting the same schema name each earn their own law pair on their own module',
    Gherkin.Do.pipe(
      Given('a package where two modules both export a schema named Money')('pkg', () => Effect.succeed(NAMESAKES)),
      When('the plugin generates that package\u2019s law suite')('code', (s) => Effect.sync(() => lawSuiteFor(s.pkg))),
      Then('each namesake is titled by the module that declares it and bound to that module alone')((s, expect) =>
        expect(Object.fromEntries(lawsIn(s.code))).toEqual({
          'Money (./first/money.schema)': './first/money.schema',
          'Money (./second/money.schema)': './second/money.schema',
        })
      ),
    ),
  )

  scenario(
    'A schema kept in a folder whose name carries an apostrophe still yields a suite that parses',
    Gherkin.Do.pipe(
      Given('a package where one of two namesake schemas sits in a folder named after Pat\u2019s money')(
        'pkg',
        () => Effect.succeed(QUOTED),
      ),
      When('the plugin generates that package\u2019s law suite')('code', (s) => Effect.sync(() => lawSuiteFor(s.pkg))),
      Then('the generated suite parses and its title keeps the apostrophe in the folder name')((s, expect) =>
        expect({ parseErrors: parseSync(LAW_FILE_BASENAME, s.code).errors, titles: titlesIn(s.code) }).toEqual({
          parseErrors: [],
          titles: [String.raw`Money (./pat\'s-money/money.schema)`, 'Money (./plain-money/money.schema)'],
        })
      ),
    ),
  )

  scenario(
    'A package that exports no schemas at all earns an empty law suite',
    Gherkin.Do.pipe(
      Given('a package whose source folder holds no schema at all')('pkg', () => Effect.succeed(BARE)),
      When('the plugin generates that package’s law suite')('code', (s) => Effect.sync(() => lawSuiteFor(s.pkg))),
      Then('the law suite is an empty module')((s, expect) => expect(s.code).toBe('// no schemas found\nexport {}\n')),
    ),
  )

  scenario(
    'The generated suite carries a law call for round-trips and one for generation',
    Gherkin.Do.pipe(
      Given('a package with a single schema')('pkg', () => Effect.succeed(SINGLE)),
      When('the plugin generates that package’s law suite')('code', (s) => Effect.sync(() => lawSuiteFor(s.pkg))),
      Then('the suite calls both law kinds, importing them from the law package and nothing from vitest')((s, expect) =>
        expect({ calls: callsIn(s.code), imports: importsIn(s.code) }).toEqual({
          calls: ['ruleOfSchemas', 'recursionLaws'],
          imports: [LAW_PKG, './money.schema'],
        })
      ),
    ),
  )

  scenario(
    'Every exported schema earns a generation-law call beside its round-trip pair',
    Gherkin.Do.pipe(
      Given('a package whose schemas all live one folder below its source root')('pkg', () => Effect.succeed(NESTED)),
      When('the plugin generates that package’s law suite')('code', (s) => Effect.sync(() => lawSuiteFor(s.pkg))),
      Then('each schema is passed to both law calls under one title and one module binding')((s, expect) =>
        expect({
          roundTrips: Object.fromEntries(lawsIn(s.code)),
          generation: Object.fromEntries(recursionLawsIn(s.code)),
        }).toEqual({ roundTrips: NESTED_LAW_BINDINGS, generation: NESTED_LAW_BINDINGS })
      ),
    ),
  )

  scenario(
    'Registering the one plugin materializes a declared generation budget, not only the laws',
    { live: 'the plugin is driven through a real Vite development server over real files on disk' },
    Gherkin.Do.pipe(
      Given('a package whose recursive schema declares its generation budget')(
        'pkg',
        () => Effect.succeed(RECURSIVE_RUNTIME),
      ),
      When('that plugin drives the schema module through Vite')(
        'driven',
        (s) => Effect.promise(() => drivenByPlugin(s.pkg)),
      ),
      Then('the plugin honors the budget, resolving its hook on disk and exporting the schema')((s, expect) =>
        expect({
          hookCall: hookCallIn(s.driven.code),
          hookImportSpecifier: hookImportSpecifierIn(s.driven.code),
          runtime: s.driven.runtime,
          runtimeContents: readFileSync(s.driven.runtime ?? '', 'utf8'),
          exportedSchemas: s.driven.exportedSchemas,
        }).toMatchObject({
          hookCall: 'toCodecArbitrary: __esRecursionBudget(() => RecursiveExpr, { maxDepth: 6, depthSize: "medium" })',
          hookImportSpecifier: expect.stringMatching(/recursion-budget-runtime\.[a-z]+$/),
          runtime: expect.stringMatching(/recursion-budget-runtime\.(ts|mjs)$/),
          runtimeContents: expect.stringMatching(/export const budgetToArbitrary/),
          exportedSchemas: ['RecursiveExpr'],
        })
      ),
    ),
  )

  scenario(
    'A sharded run writes one real non-empty file per shard and covers every export once',
    { live: 'real Vitest runs execute generated shard files on disk with the module cache enabled' },
    Gherkin.Do.pipe(
      Given('two packages exporting the same fourteen schemas with their files written in opposite order')(
        'pkgs',
        () => Effect.succeed({ first: SHARDED_A, second: SHARDED_B }),
      ),
      When('both packages run their laws as three shards')(
        'runs',
        (s) =>
          Effect.promise(async () => {
            const first = await shardedRunOf(s.pkgs.first, 3, { cliProject: 'test', project: 'test' })
            const second = await shardedRunOf(s.pkgs.second, 3, { cliProject: 'test', project: 'test' })
            return {
              files: { first: shardFilesIn(s.pkgs.first), second: shardFilesIn(s.pkgs.second) },
              first,
              marker: readFileSync(join(s.pkgs.first, SHARDS_DIRECTORY, '.gitignore'), 'utf8'),
              second,
            }
          }),
      ),
      Then(
        'each shard is non-empty, every export appears once, both runs pass, and opposite file orders produce the same files',
      )((s, expect) => {
        const first = [...s.runs.files.first]
        const second = [...s.runs.files.second]
        const perShard = first.map(([name, code]) => ({
          calls: callsIn(code),
          errors: parseSync(name, code).errors,
          titles: titlesIn(code),
        }))
        const allTitles = perShard.flatMap((shard) => shard.titles)
        return expect({
          contentsEqual: first.every(([name, code]) => code === s.runs.files.second.get(name)),
          executedFiles: s.runs.first.modules.map((module) => module.file).sort().join(','),
          executedModuleCount: s.runs.first.modules.length,
          executedTitlesCover: SHARDED_SCHEMAS.every((name) =>
            s.runs.first.titles.some((title) => title.includes(name))
          ),
          fileNamesEqual: first.map(([name]) => name).join(',') === second.map(([name]) => name).join(','),
          firstOk: s.runs.first.ok,
          lawCallCount: perShard.reduce((total, shard) => total + shard.calls.length, 0),
          lawKinds: [...new Set(perShard.flatMap((shard) => shard.calls))].sort(),
          marker: s.runs.marker,
          nonEmpty: perShard.every((shard) => shard.titles.length > 0),
          parseErrors: perShard.flatMap((shard) => shard.errors),
          secondOk: s.runs.second.ok,
          shardCount: first.length,
          testsIdentical: JSON.stringify(s.runs.first.titles) === JSON.stringify(s.runs.second.titles),
          titlesCoverOnce: allTitles.length === new Set(allTitles).size &&
            [...allTitles].sort().join(',') === [...SHARDED_SCHEMAS].sort().join(','),
        }).toEqual({
          contentsEqual: true,
          executedFiles:
            'schema-laws.generated/shard-00.test.ts,schema-laws.generated/shard-01.test.ts,schema-laws.generated/shard-02.test.ts',
          executedModuleCount: 3,
          executedTitlesCover: true,
          fileNamesEqual: true,
          firstOk: true,
          lawCallCount: SHARDED_SCHEMAS.length * 2,
          lawKinds: ['recursionLaws', 'ruleOfSchemas'],
          marker: '*\n',
          nonEmpty: true,
          parseErrors: [],
          secondOk: true,
          shardCount: 3,
          testsIdentical: true,
          titlesCoverOnce: true,
        })
      }),
    ),
  )

  scenario(
    'A package with fewer exports than requested shards gets no empty shard and its old law file stays untouched',
    { live: 'real Vitest runs execute the generated shard files on disk' },
    Gherkin.Do.pipe(
      Given('a package exporting five schemas and carrying an existing monolithic law file')(
        'pkg',
        () => Effect.succeed(SHARDED_FEW),
      ),
      When('the package runs its laws as sixteen shards')(
        'result',
        (s) =>
          Effect.promise(async () => {
            const run = await shardedRunOf(s.pkg, 16, { cliProject: 'test', project: 'test' })
            return {
              files: shardFilesIn(s.pkg),
              legacy: readFileSync(join(s.pkg, 'src', LAW_FILE_BASENAME), 'utf8'),
              run,
            }
          }),
      ),
      Then('only non-empty shards exist, both run, and the old law file is untouched')((s, expect) =>
        expect({
          executedFiles: s.result.run.modules.map((module) => module.file).sort().join(','),
          executedModuleCount: s.result.run.modules.length,
          executedTitlesCover: ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon'].every((name) =>
            s.result.run.titles.some((title) => title.includes(name))
          ),
          legacy: s.result.legacy,
          nonEmpty: [...s.result.files.values()].every((code) => titlesIn(code).length > 0),
          ok: s.result.run.ok,
          shardNames: [...s.result.files.keys()],
        }).toEqual({
          executedFiles: [
            'schema-laws.generated/shard-00.test.ts',
            'schema-laws.generated/shard-01.test.ts',
            'schema-laws.generated/shard-02.test.ts',
            'schema-laws.generated/shard-03.test.ts',
            'schema-laws.generated/shard-04.test.ts',
          ].join(','),
          executedModuleCount: 5,
          executedTitlesCover: true,
          legacy: 'export {}\n',
          nonEmpty: true,
          ok: true,
          shardNames: [
            'shard-00.test.ts',
            'shard-01.test.ts',
            'shard-02.test.ts',
            'shard-03.test.ts',
            'shard-04.test.ts',
          ],
        })
      ),
    ),
  )

  scenario(
    'Generated shards stay in the selected project while integration tests run in their own project',
    { live: 'real Vitest runs execute the configured projects and generated shard files on disk' },
    Gherkin.Do.pipe(
      Given('a package with two schemas and an integration test file under tests/')(
        'pkg',
        () => Effect.succeed(SHARDED_PROJECTS),
      ),
      When('Vitest runs both configured projects with the shard project selected')(
        'run',
        (s) =>
          Effect.promise(() =>
            shardedRunOf(s.pkg, 2, {
              inheritedProject: true,
              project: 'test',
              rootInclude: ['src/**/*.property.test.ts', 'tests/**/*.unit.test.ts'],
            })
          ),
      ),
      Then('every generated shard runs under the test project and only the integration test runs under integration')(
        (s, expect) => {
          const generated = s.run.modules.filter((module) => module.file.includes(SHARDS_DIRECTORY))
          const integration = s.run.modules.filter((module) => module.project === 'integration')
          return expect({
            generatedProjects: [...new Set(generated.map((module) => module.project))].sort(),
            generatedShards: generated.map((module) => module.file).sort(),
            integrationProjects: [...new Set(integration.map((module) => module.project))].sort(),
            integrationTests: integration.map((module) => module.file).sort(),
            ok: s.run.ok,
            testProjectFiles: s.run.modules
              .filter((module) => module.project === 'test')
              .map((module) => module.file)
              .sort(),
          }).toEqual({
            generatedProjects: ['test'],
            generatedShards: [
              `${SHARDS_DIRECTORY}/shard-00.test.ts`,
              `${SHARDS_DIRECTORY}/shard-01.test.ts`,
            ],
            integrationProjects: ['integration'],
            integrationTests: ['tests/isolated.integration.test.ts'],
            ok: true,
            testProjectFiles: [
              `${SHARDS_DIRECTORY}/shard-00.test.ts`,
              `${SHARDS_DIRECTORY}/shard-01.test.ts`,
            ],
          })
        },
      ),
    ),
  )

  scenario(
    'A related-file run selects the generated shard that imports the changed schema',
    { live: 'real Vitest runs with related-file selection over generated shard files on disk' },
    Gherkin.Do.pipe(
      Given('a package whose fourteen schemas are split across three shards')(
        'pkg',
        () => Effect.succeed(SHARDED_RELATED),
      ),
      When('Vitest runs only files related to one schema source')(
        'result',
        (s) =>
          Effect.promise(async () => {
            const run = await shardedRunOf(s.pkg, 3, {
              cliProject: 'test',
              project: 'test',
              related: ['src/schema-00.schema.ts'],
            })
            return { files: shardFilesIn(s.pkg), run }
          }),
      ),
      Then('only the shard importing that schema runs')((s, expect) => {
        const expectedShard = [...s.result.files]
          .filter(([, code]) => titlesIn(code).includes('Schema00'))
          .map(([name]) => `${SHARDS_DIRECTORY}/${name}`)
        return expect({
          expectedCount: expectedShard.length,
          expectedShard,
          files: s.result.run.modules.map((module) => module.file).sort(),
          ok: s.result.run.ok,
        }).toEqual({ expectedCount: 1, expectedShard, files: expectedShard, ok: true })
      }),
    ),
  )

  scenario(
    'Duplicate exported names land in separate shards with their module-qualified labels',
    { live: 'real Vitest runs execute generated shards for duplicate schema names on disk' },
    Gherkin.Do.pipe(
      Given('a package with two schema modules exporting the same name')(
        'pkg',
        () => Effect.succeed(SHARDED_DUPLICATES),
      ),
      When('the package runs its laws as two shards')(
        'result',
        (s) =>
          Effect.promise(async () => {
            const run = await shardedRunOf(s.pkg, 2, { cliProject: 'test', project: 'test' })
            return { files: shardFilesIn(s.pkg), run }
          }),
      ),
      Then('each same-named schema keeps a distinct module-qualified label in its own shard')((s, expect) =>
        expect({
          labels: [...s.result.files.values()].flatMap((code) => titlesIn(code)).sort(),
          moduleCount: s.result.run.modules.length,
          ok: s.result.run.ok,
        }).toEqual({
          labels: ['Same (./one.schema)', 'Same (./two.schema)'],
          moduleCount: 2,
          ok: true,
        })
      ),
    ),
  )

  scenario(
    'A schema rename between sharded runs drops obsolete shard files and fresh laws replace stale ones',
    { live: 'two real Vitest runs execute generated shards on disk with the module cache enabled' },
    Gherkin.Do.pipe(
      Given('a package with four schemas running as three shards')(
        'pkg',
        () => Effect.sync(() => trackedRuntimePackage(SHARDED_STALE_FILES)),
      ),
      When('two schema files are removed and a surviving schema is renamed before a second run')(
        'runs',
        (s) => Effect.promise(() => shardedRenamedBetweenRuns(s.pkg)),
      ),
      Then('the second run removes the obsolete third shard and reports only the surviving fresh laws')(
        (s, expect) => {
          const fresh = ['Delta', 'Epsilon'].every((name) => s.runs.second.titles.some((title) => title.includes(name)))
          const stale = s.runs.second.titles.filter((title) =>
            title.includes('Alpha') || title.includes('Beta') || title.includes('Gamma')
          )
          return expect({
            firstFiles: s.runs.firstFiles.length,
            firstOk: s.runs.first.ok,
            firstTitlesPrimed: ['Alpha', 'Beta', 'Gamma', 'Delta'].every((name) =>
              s.runs.first.titles.some((title) => title.includes(name))
            ),
            freshTitles: fresh,
            secondFiles: s.runs.secondFiles,
            secondOk: s.runs.second.ok,
            staleTitles: stale,
          }).toEqual({
            firstFiles: 3,
            firstOk: true,
            firstTitlesPrimed: true,
            freshTitles: true,
            secondFiles: ['shard-00.test.ts', 'shard-01.test.ts'],
            secondOk: true,
            staleTitles: [],
          })
        },
      ),
    ),
  )

  scenario(
    'Default single-file mode runs the law file and creates no generated shard directory',
    { live: 'real Vitest runs the transformed law file on disk' },
    Gherkin.Do.pipe(
      Given('a package exporting one schema with no shard option configured')(
        'pkg',
        () => Effect.succeed(SINGLE_RUNTIME),
      ),
      When('Vitest runs its single law file')(
        'result',
        (s) =>
          Effect.promise(async () => {
            const run = await lawRunOf(s.pkg)
            return {
              legacy: readFileSync(join(s.pkg, 'src', LAW_FILE_BASENAME), 'utf8'),
              run,
              shardDir: existsSync(join(s.pkg, SHARDS_DIRECTORY)),
            }
          }),
      ),
      Then('the law file runs as before and no generated shard directory is created')((s, expect) =>
        expect({
          hasMoneyLaw: s.result.run.titles.some((title) => title.includes('Money')),
          legacy: s.result.legacy,
          shardDir: s.result.shardDir,
          state: s.result.run.state,
        }).toEqual({
          hasMoneyLaw: true,
          legacy: 'export {}\n',
          shardDir: false,
          state: 'passed',
        })
      ),
    ),
  )

  scenario(
    'A sharded package with no exports removes stale shard files and preserves its ignore marker',
    { live: 'real Vitest runs the shard config hook over an existing generated directory' },
    Gherkin.Do.pipe(
      Given('a package with no schemas, a stale shard file, a custom ignore marker and an integration test')(
        'pkg',
        () => Effect.succeed(SHARDED_EMPTY),
      ),
      When('the package runs with sharding enabled')(
        'result',
        (s) =>
          Effect.promise(async () => {
            const run = await shardedRunOf(s.pkg, 3, { project: 'test' })
            return {
              directories: readdirSync(join(s.pkg, SHARDS_DIRECTORY)).sort(),
              marker: readFileSync(join(s.pkg, SHARDS_DIRECTORY, '.gitignore'), 'utf8'),
              run,
            }
          }),
      ),
      Then('only the preserved ignore marker remains and no generated shard runs')((s, expect) =>
        expect({
          generatedShards: s.result.run.modules.filter((module) => module.file.includes(SHARDS_DIRECTORY)),
          integrationRan: s.result.run.titles.some((title) => title.includes('stub')),
          marker: s.result.marker,
          ok: s.result.run.ok,
          remainingFiles: s.result.directories,
        }).toEqual({
          generatedShards: [],
          integrationRan: true,
          marker: '# keep\n',
          ok: true,
          remainingFiles: ['.gitignore'],
        })
      ),
    ),
  )

  scenario(
    'Sharding without projects appends generated shards to the root test include',
    { live: 'real Vitest runs with a single-project config' },
    Gherkin.Do.pipe(
      Given('a package with two schemas and no configured projects')(
        'pkg',
        () => Effect.succeed(SHARDED_ROOT),
      ),
      When('Vitest runs with sharding enabled and no project option')(
        'result',
        (s) => Effect.promise(() => shardedRunOf(s.pkg, 2, { projects: false }).then((run) => ({ run }))),
      ),
      Then('both generated shards run under the root project')((s, expect) =>
        expect({
          files: s.result.run.modules.map((module) => module.file).sort(),
          ok: s.result.run.ok,
          projects: [...new Set(s.result.run.modules.map((module) => module.project))],
        }).toEqual({
          files: [`${SHARDS_DIRECTORY}/shard-00.test.ts`, `${SHARDS_DIRECTORY}/shard-01.test.ts`],
          ok: true,
          projects: [''],
        })
      ),
    ),
  )

  scenario(
    'An unknown project name fails with a clear configuration error',
    { live: 'real Vitest config resolution against a multi-project config' },
    Gherkin.Do.pipe(
      Given('a package with schemas and configured projects')('pkg', () => Effect.succeed(SHARDED_UNKNOWN_PROJECT)),
      When('Vitest starts with a shard project name that is not configured')(
        'error',
        (s) => Effect.promise(() => failedShardedRunOf(s.pkg, 'missing')),
      ),
      Then('startup fails naming the missing project')((s, expect) =>
        expect(s.error).toContain('inlineSchemaTests: project "missing" was not found in test.projects')
      ),
    ),
  )

  scenario(
    'Renaming a schema between two runs gives the second run laws for the new name, not the stale suite',
    { live: 'the law file runs twice through real Vitest with its file-system module cache on disk' },
    Gherkin.Do.pipe(
      Given('a package exporting one schema named First, with Vitest caching transformed modules on disk')(
        'pkg',
        () => Effect.succeed(RENAMED),
      ),
      When('its law file runs, the schema is renamed to Second, and the law file runs again')(
        'runs',
        (s) => Effect.promise(() => renamedBetweenRuns(s.pkg)),
      ),
      Then('both runs pass, and the laws of the second run are titled for Second alone')((s, expect) =>
        expect({
          firstState: s.runs.first.state,
          secondState: s.runs.second.state,
          staleTitles: s.runs.second.titles.filter((title) => title.includes('First')),
          freshTitles: s.runs.second.titles.some((title) => title.includes('Second')),
        }).toEqual({ firstState: 'passed', secondState: 'passed', staleTitles: [], freshTitles: true })
      ),
    ),
  )
})
