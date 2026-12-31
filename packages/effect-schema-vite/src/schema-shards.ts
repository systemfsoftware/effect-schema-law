import type { FoundSchema } from '@systemfsoftware/effect-schema-discovery'
import { quote } from '@systemfsoftware/effect-schema-discovery'
import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { dirname, relative, sep } from 'node:path'
import { LawSuiteSource } from './LawSuiteSource.schema.js'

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

export const optionsTextOf = (constantsName: string, budget: number | undefined): string =>
  budget === undefined
    ? `, { constants: ${constantsName} }`
    : `, { constants: ${constantsName}, runs: ${String(budget)} }`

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

export const renderShardSuite = (
  shardPath: string,
  srcDir: string,
  schemas: readonly FoundSchema[],
  nameCount: ReadonlyMap<string, number>,
  constantsTextOf: (filePath: string) => string,
  runs?: Readonly<Record<string, number>>,
): LawSuiteSource => {
  const filePaths = [...new Set(schemas.map((schema) => schema.filePath))]
  const importBaseDir = dirname(shardPath)
  const labelBaseDir = srcDir
  return LawSuiteSource.make([
    `import { recursionLaws, ruleOfSchemas } from '@systemfsoftware/effect-schema-law'`,
    schemas
      .map((s, i) => `import { ${s.name} as schema_${i} } from ${quote(formatSpecifier(importBaseDir, s.filePath))}`)
      .join('\n'),
    '',
    ...filePaths.map((filePath, index) => `const constants_${index} = ${constantsTextOf(filePath)}`),
    schemas
      .map((s, i) => {
        const count = nameCount.get(s.name) ?? 0
        const label = schemaLabelOf(s, count, formatSpecifier(labelBaseDir, s.filePath))
        const options = optionsTextOf(`constants_${filePaths.indexOf(s.filePath)}`, budgetOf(runs, s.name))
        return `ruleOfSchemas(${quote(label)}, schema_${i}${options})\nrecursionLaws(${quote(label)}, schema_${i})`
      })
      .join('\n'),
  ].join('\n'))
}
