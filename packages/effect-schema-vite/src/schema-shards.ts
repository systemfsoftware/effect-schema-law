import type { FoundSchema } from '@systemfsoftware/effect-schema-discovery'
import { quote } from '@systemfsoftware/effect-schema-discovery'
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { dirname, relative, sep } from 'node:path'
import { LawSuiteSource } from './LawSuiteSource.schema.js'
import { constantsText, type ReachableSource } from './source-constants.js'

export const GENERATED_DIRECTORY_NAME = 'schema-laws.generated' as const
export const GENERATED_DIRECTORY_IGNORE = '*\n' as const
export const SHARD_FILE_NAME = /^shard-\d+\.test\.ts$/

export const shardFileName = (index: number): string => `shard-${String(index).padStart(2, '0')}.test.ts`

export const formatSpecifier = (baseDir: string, filePath: string): string => {
  const rel = relative(baseDir, filePath).replace(/\.ts$/, '')
  return rel.startsWith('.') ? rel : `./${rel}`
}

const incrementCount = (counts: Map<string, number>, name: string): void => {
  const prev = counts.get(name)
  counts.set(name, prev !== undefined ? prev + 1 : 1)
}

export const buildNameCounts = (schemas: readonly FoundSchema[]): ReadonlyMap<string, number> => {
  const counts = new Map<string, number>()
  for (const s of schemas) incrementCount(counts, s.name)
  return counts
}

export const schemaLabelOf = (s: FoundSchema, count: number, specifier: string): string => {
  if (count > 1) return `${s.name} (${specifier})`
  return s.name
}

export const budgetOf = (
  runs: Readonly<Record<string, number>> | undefined,
  name: string,
): number | undefined => runs?.[name]

const runsTextOf = (budget: number | undefined): string => budget === undefined ? '' : `, runs: ${String(budget)}`

const optionsTextOf = (file: number, budget: number | undefined): string =>
  `, { constants: constants_${file}, testedElsewhere: testedElsewhere_${file}${runsTextOf(budget)} }`

const posixRelative = (baseDir: string, filePath: string): string => relative(baseDir, filePath).split(sep).join('/')

export const shardIdentityOf = (rootDir: string, schema: FoundSchema): string =>
  `${posixRelative(rootDir, schema.filePath)}\0${schema.name}`

const hashIdentity = (identity: string): string => createHash('sha256').update(identity).digest('hex')

interface RankedSchema {
  readonly digest: string
  readonly identity: string
  readonly schema: FoundSchema
}

const compareRanked = (left: RankedSchema, right: RankedSchema): number => {
  const digestOrder = Buffer.compare(Buffer.from(left.digest), Buffer.from(right.digest))
  return digestOrder === 0
    ? Buffer.compare(Buffer.from(left.identity), Buffer.from(right.identity))
    : digestOrder
}

export const partitionSchemas = (
  schemas: readonly FoundSchema[],
  rootDir: string,
  shardCount: number,
): ReadonlyArray<ReadonlyArray<FoundSchema>> => {
  const bucketsCount = Math.min(shardCount, schemas.length)
  const ranked: RankedSchema[] = schemas
    .map((schema) => {
      const identity = shardIdentityOf(rootDir, schema)
      return { digest: hashIdentity(identity), identity, schema }
    })
    .sort(compareRanked)

  const buckets = Array.from({ length: bucketsCount }, (): FoundSchema[] => [])
  ranked.forEach((entry, index) => {
    buckets[index % bucketsCount]?.push(entry.schema)
  })
  return buckets
}

interface ShardSuite {
  readonly shardPath: string
  readonly srcDir: string
  /** The schemas this shard tests. */
  readonly bucket: readonly FoundSchema[]
  /** The schemas all shards test between them. */
  readonly schemas: readonly FoundSchema[]
  readonly nameCount: ReadonlyMap<string, number>
  readonly sources: ReadonlyMap<string, ReachableSource>
  readonly runs: Readonly<Record<string, number>> | undefined
}

const NOTHING_REACHED: ReachableSource = { files: new Set(), constants: [] }

export const renderShardSuite = (
  { shardPath, srcDir, bucket, schemas, nameCount, sources, runs }: ShardSuite,
): LawSuiteSource => {
  const files = [...new Set(bucket.map((schema) => schema.filePath))]
    .map((filePath) => ({ filePath, reached: sources.get(filePath) ?? NOTHING_REACHED }))
  const filePaths = files.map(({ filePath }) => filePath)
  // A schema can only hold schemas its file reaches, and those files load with it anyway.
  const reachedSchemas = files.map(({ reached }) => schemas.filter((schema) => reached.files.has(schema.filePath)))
  const locals = new Map(
    [...new Set([...bucket, ...reachedSchemas.flat()])].map((schema, i) => [schema, `schema_${i}`]),
  )
  const localOf = (schema: FoundSchema): string => locals.get(schema) ?? ''
  const importBaseDir = dirname(shardPath)
  return LawSuiteSource.make([
    `import { recursionLaws, ruleOfSchemas } from '@systemfsoftware/effect-schema-law'`,
    ...[...locals].map(([schema, local]) =>
      `import { ${schema.name} as ${local} } from ${quote(formatSpecifier(importBaseDir, schema.filePath))}`
    ),
    '',
    ...files.map(({ reached }, file) => `const constants_${file} = ${constantsText(reached.constants)}`),
    ...reachedSchemas.map((held, file) => `const testedElsewhere_${file} = [${held.map(localOf).join(', ')}]`),
    ...bucket.map((schema) => {
      const label = schemaLabelOf(
        schema,
        nameCount.get(schema.name) ?? 0,
        formatSpecifier(srcDir, schema.filePath),
      )
      const options = optionsTextOf(filePaths.indexOf(schema.filePath), budgetOf(runs, schema.name))
      return `ruleOfSchemas(${quote(label)}, ${localOf(schema)}${options})\nrecursionLaws(${quote(label)}, ${
        localOf(schema)
      })`
    }),
  ].join('\n'))
}
