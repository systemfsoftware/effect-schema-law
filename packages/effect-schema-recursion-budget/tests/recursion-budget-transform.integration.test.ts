import { Gherkin, Given, it, makeFeature, Then, When } from '@systemfsoftware/effect-gherkin-spec'
import { Effect, Schema, SchemaAST } from 'effect'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

import { recursionBudgetTransform } from '@systemfsoftware/effect-schema-recursion-budget'

const Feature = makeFeature({ it })

const RUNTIME_SPECIFIER = '@systemfsoftware/effect-schema-recursion-budget/runtime'

const MODULE_ID = '/repo/pkg/src/expr.schema.ts'

const ANNOTATED = `import { Schema as S } from 'effect'

export const Lit = S.TaggedStruct('Lit', { value: S.Finite })
export const Expr = S.suspend((): S.Schema<unknown> => S.Union([Lit])).annotate({
  identifier: 'Expr',
  recursionBudget: { maxDepth: 6, depthSize: 'small' },
})
`

const HAND_WRITTEN = `import { Schema as S } from 'effect'

export const Expr = S.suspend((): S.Schema<unknown> => S.Union([S.String])).annotate({
  recursionBudget: { maxDepth: 6, depthSize: 'small' },
  toCodecArbitrary: () => Schema.link<unknown>()(S.String, { decode: SchemaGetter.transform((x: unknown) => x), encode: SchemaGetter.transform((x: unknown) => x) }),

})
`

const NOTHING_TO_MATERIALIZE = `import { Schema as S } from 'effect'

export const Plain = S.String
export const UnionBudget = S.Union([S.String]).annotate({
  recursionBudget: { maxDepth: 6, depthSize: 'small' },
})
`

const MALFORMED_BUDGET = `import { Schema as S } from 'effect'

export const Leaf = S.Struct({ kind: S.Literal('Leaf'), value: S.Finite })
export type Leaf = S.Schema.Type<typeof Leaf>

export interface Wrap {
  readonly kind: 'Wrap'
  readonly inner: Bad
}

export type Bad = Leaf | Wrap

export const Wrap: S.Schema<Wrap> = S.Struct({
  kind: S.Literal('Wrap'),
  inner: S.suspend((): S.Schema<Bad> => Bad),
})

export const Bad: S.Schema<Bad> = S.suspend((): S.Schema<Bad> => S.Union([Leaf, Wrap])).annotate({
  recursionBudget: { maxDepth: 'six', depthSize: 'small' },
})
`

interface Loaded {
  readonly loaded: Readonly<Record<string, unknown>>
}

interface Refused {
  readonly failure: string
}

type LoadOutcome = Loaded | Refused

const TEMPORARY_DIRECTORY = fileURLToPath(new URL('./__tmp__', import.meta.url))

const failureMessageOf = (error: unknown): string =>
  error instanceof Error ? error.message : 'a non-error value was thrown'

const importModuleOf = (specifier: string): Promise<Readonly<Record<string, unknown>>> => import(specifier)

const loadFromSource = (source: string, name: string): Effect.Effect<LoadOutcome> =>
  Effect.acquireUseRelease(
    Effect.tryPromise({
      try: async () => {
        await mkdir(TEMPORARY_DIRECTORY, { recursive: true })
        const directory = await mkdtemp(join(TEMPORARY_DIRECTORY, `${name}-`))
        await writeFile(join(directory, `${name}.ts`), source)
        return directory
      },
      catch: failureMessageOf,
    }).pipe(Effect.orDie),
    (directory) =>
      Effect.match(
        Effect.tryPromise({
          try: () => importModuleOf(`./__tmp__/${basename(directory)}/${name}.js`),
          catch: failureMessageOf,
        }),
        {
          onFailure: (failure): LoadOutcome => ({ failure }),
          onSuccess: (loaded): LoadOutcome => ({ loaded }),
        },
      ),
    (directory) => Effect.promise(() => rm(directory, { recursive: true, force: true })),
  )

const processed = (source: string, moduleId: string = MODULE_ID): string | undefined =>
  recursionBudgetTransform().transform(source, moduleId)

const transformedByVite = (source: string, name: string): Effect.Effect<string> =>
  Effect.acquireUseRelease(
    Effect.tryPromise({
      try: async () => {
        await mkdir(TEMPORARY_DIRECTORY, { recursive: true })
        const directory = await mkdtemp(join(TEMPORARY_DIRECTORY, `${name}-`))
        await writeFile(join(directory, 'schema.ts'), source)
        return directory
      },
      catch: failureMessageOf,
    }).pipe(Effect.orDie),
    (directory) =>
      Effect.tryPromise({
        try: async () => {
          const server = await createServer({
            root: directory,
            configFile: false,
            logLevel: 'silent',
            optimizeDeps: { noDiscovery: true, include: [] },
            server: { middlewareMode: true },
            plugins: [recursionBudgetTransform()],
          })
          try {
            const transformed = await server.transformRequest('/schema.ts')
            return transformed?.code ?? ''
          } finally {
            await server.close()
          }
        },
        catch: failureMessageOf,
      }).pipe(Effect.orDie),
    (directory) => Effect.promise(() => rm(directory, { recursive: true, force: true })),
  )

const injectedRuntimeCallsOf = (code: string): ReadonlyArray<string> =>
  [...code.matchAll(/__esRecursionBudget\(/g)].map(([call]) => call)

const materializedOf = (code: string | undefined): string => {
  if (code === undefined) throw new Error('the pipeline materialized no hook for the declared budget')
  return code
}

const failureOf = (outcome: LoadOutcome): string => 'failure' in outcome ? outcome.failure : 'the module loaded'

const exportsOf = (outcome: LoadOutcome, name: string): Schema.Top => {
  if ('failure' in outcome) throw new Error(`the module was refused: ${outcome.failure}`)
  const value = outcome.loaded[name]
  if (!Schema.isSchema(value)) throw new Error(`the loaded module exports no schema named ${name}`)
  return value
}

const loadedHookOf = (outcome: LoadOutcome, name: string): SchemaAST.Link => {
  const hook = SchemaAST.resolve(exportsOf(outcome, name).ast)?.['toCodecArbitrary']
  if (typeof hook !== 'function') {
    throw new Error(`the loaded module's ${name} carries no toCodecArbitrary hook`)
  }
  return (hook as () => SchemaAST.Link)()
}

const injectedSpecifierOf = (code: string | undefined): string => {
  const match = /__esRecursionBudget \} from ['"]([^'"]+)['"]/.exec(code ?? '')
  if (match?.[1] === undefined) throw new Error('the processed module carries no runtime import')
  return match[1]
}

const injectedHookOf = (code: string | undefined): string => {
  const match = /toCodecArbitrary: __esRecursionBudget\(\(\) => Expr, \{ maxDepth: 6, depthSize: 'small' \}\)/.exec(
    code ?? '',
  )
  if (match === null) throw new Error('the processed module carries no generation hook for the declared budget')
  return match[0]
}

Feature('Declaring a generation budget on a recursive schema').body(({ scenario }) => {
  scenario(
    'A recursive schema that declares its budget gains a generation hook',
    Gherkin.Do.pipe(
      Given('a schema module that declares a generation budget at its recursion point')(
        'source',
        () => Effect.succeed(ANNOTATED),
      ),
      When('the schema-laws pipeline processes that module')('code', (s) => Effect.sync(() => processed(s.source))),
      Then(
        'the processed module carries a generation hook bound to the schema declaration and imports the runtime module that builds it',
      )((s, expect) =>
        expect({
          hook: injectedHookOf(s.code),
          runtime: injectedSpecifierOf(s.code),
        }).toEqual({
          hook: `toCodecArbitrary: __esRecursionBudget(() => Expr, { maxDepth: 6, depthSize: 'small' })`,
          runtime: RUNTIME_SPECIFIER,
        })
      ),
    ),
  )

  scenario(
    'A hand-written derivation is never overwritten',
    { live: 'the plugin transform runs inside a real Vite server' },
    Gherkin.Do.pipe(
      Given('a schema module that declares both a budget and its own generation hook')(
        'source',
        () => Effect.succeed(HAND_WRITTEN),
      ),
      When('the schema-laws pipeline processes that module')(
        'code',
        (s) => transformedByVite(s.source, 'hand-written'),
      ),
      Then('the module reaches the runner exactly as it was written')((s, expect) =>
        expect(injectedRuntimeCallsOf(s.code)).toEqual([])
      ),
    ),
  )

  scenario(
    'Modules with nothing to materialize pass through untouched',
    { live: 'the plugin transform runs inside a real Vite server' },
    Gherkin.Do.pipe(
      Given('one module with no declared budget and one whose budget sits on a plain union')(
        'source',
        () => Effect.succeed(NOTHING_TO_MATERIALIZE),
      ),
      When('the schema-laws pipeline processes that module')(
        'code',
        (s) => transformedByVite(s.source, 'nothing-to-materialize'),
      ),
      Then('no hook is injected anywhere in it')((s, expect) => expect(injectedRuntimeCallsOf(s.code)).toEqual([])),
    ),
  )

  scenario(
    'A leading toolchain directive stays at the top of the module',
    { live: 'the plugin transform runs inside a real Vite server' },
    Gherkin.Do.pipe(
      Given('a schema module opening with a reference directive and declaring a budget')(
        'source',
        () => Effect.succeed(`/// <reference types="vitest/import-meta" />\n${ANNOTATED}`),
      ),
      When('the schema-laws pipeline processes that module')(
        'code',
        (s) => transformedByVite(s.source, 'leading-directive'),
      ),
      Then('the directive is still the first line of the module and the runtime import is inserted below it')((
        s,
        expect,
      ) =>
        expect({
          firstLine: s.code.split('\n')[0],
          runtime: injectedSpecifierOf(s.code),
        }).toEqual({
          firstLine: '/// <reference types="vitest/import-meta" />',
          runtime: expect.stringMatching(/\/@fs\/.*\/recursion-budget-runtime\.(ts|mjs)$/),
        })
      ),
    ),
  )

  scenario(
    'A consumer pipeline resolves the imported runtime module',
    { live: 'the processed module is loaded from a real file on disk by the module loader' },
    Gherkin.Do.pipe(
      Given('a schema module that declares a generation budget at its recursion point')(
        'source',
        () => Effect.succeed(ANNOTATED),
      ),
      When('the schema-laws pipeline processes that module')('code', (s) => Effect.sync(() => processed(s.source))),
      When('the processed module is loaded from the file the pipeline wrote')(
        'outcome',
        (s) => loadFromSource(materializedOf(s.code), 'consumer-pipeline'),
      ),
      Then(
        'the generated hook is imported from the runtime module the package ships and binds generation to the recursive union',
      )((s, expect) => {
        const hook = loadedHookOf(s.outcome, 'Expr')
        return expect({
          importFrom: injectedSpecifierOf(s.code),
          boundTo: hook.to._tag,
        }).toEqual({ importFrom: RUNTIME_SPECIFIER, boundTo: 'Union' })
      }),
    ),
  )

  scenario(
    'A malformed budget refuses the module when it loads',
    { live: 'the schema module is loaded from a real file on disk by the module loader' },
    Gherkin.Do.pipe(
      Given('a schema module whose declared ceiling is not a whole number')(
        'source',
        () => Effect.succeed(MALFORMED_BUDGET),
      ),
      When('that module is loaded')('outcome', (s) => loadFromSource(s.source, 'malformed-budget')),
      Then('the load fails naming the recursion budget')((s, expect) =>
        expect(failureOf(s.outcome)).toContain('recursionBudget: expected')
      ),
    ),
  )
})
