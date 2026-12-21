import { findExportedSchemas, type FoundSchema, quote } from '@systemfsoftware/effect-schema-discovery'
import {
  RECURSION_BUDGET_RUNTIME_SPECIFIER,
  recursionBudgetTransform,
} from '@systemfsoftware/effect-schema-recursion-budget'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ConfigEnv, Plugin, ResolvedConfig } from 'vite'
import { configDefaults } from 'vitest/config'
import type { CacheKeyIdGeneratorContext, VitestPluginContext } from 'vitest/node'
import { LawSuiteSource } from './LawSuiteSource.schema.js'
import {
  budgetOf,
  buildNameCounts,
  formatSpecifier,
  GENERATED_DIRECTORY_IGNORE,
  GENERATED_DIRECTORY_NAME,
  optionsTextOf,
  partitionSchemas,
  renderShardSuite,
  schemaLabelOf,
  SHARD_FILE_NAME,
  shardFileName,
} from './schema-shards.js'

/** @since 0.1.0 */
export type InlineSchemaTestsOptions =
  | {
    dir?: string
    project?: never
    runs?: Readonly<Record<string, number>>
    shards?: undefined
  }
  | {
    dir?: string
    project?: string
    runs?: Readonly<Record<string, number>>
    shards: number
  }

export const LAW_FILE_BASENAME = 'schema-laws.test.ts' as const

export const generateSchemaLaws = (
  lawFilePath: string,
  srcDir: string,
  runs?: Readonly<Record<string, number>>,
): LawSuiteSource => {
  const schemas = findExportedSchemas(srcDir)
  if (schemas.length === 0) return LawSuiteSource.make('// no schemas found\nexport {}\n')

  const baseDir = dirname(lawFilePath)
  const nameCount = buildNameCounts(schemas)

  return LawSuiteSource.make([
    `import { recursionLaws, ruleOfSchemas } from '@systemfsoftware/effect-schema-law'`,
    schemas.map((s, i) => `import { ${s.name} as schema_${i} } from ${quote(formatSpecifier(baseDir, s.filePath))}`)
      .join('\n'),
    '',
    schemas
      .map((s, i) => {
        const spec = formatSpecifier(baseDir, s.filePath)
        const count = nameCount.get(s.name) ?? 0
        const label = schemaLabelOf(s, count, spec)
        const options = optionsTextOf(budgetOf(runs, s.name))
        return `ruleOfSchemas(${quote(label)}, schema_${i}${options})\nrecursionLaws(${quote(label)}, schema_${i})`
      })
      .join('\n'),
  ].join('\n'))
}

const isLawTarget = (lawFile: string | undefined): boolean => {
  if (lawFile === undefined) return false
  return lawFile.endsWith(`/${LAW_FILE_BASENAME}`)
}

const targetLawFile = (id: string): string | undefined => {
  const [lawFile] = id.split('?')
  if (isLawTarget(lawFile)) return lawFile
  return undefined
}

const normalizedPathOf = (id: string): string => {
  const [filePath] = id.split('?')
  return (filePath ?? '').replaceAll('\\', '/')
}

const isGeneratedShard = (id: string): boolean => {
  const normalized = normalizedPathOf(id)
  return normalized.includes(`${GENERATED_DIRECTORY_NAME}/`) && SHARD_FILE_NAME.test(basename(normalized))
}

const isUncacheableLawFile = (id: string): boolean => targetLawFile(id) !== undefined || isGeneratedShard(id)

const lawFileCacheKey = ({ id }: Pick<CacheKeyIdGeneratorContext, 'id'>): false | undefined =>
  isUncacheableLawFile(id) ? false : undefined

const defaultDir = (dir: string | undefined): string => {
  if (dir !== undefined) return dir
  return 'src'
}

const resolveTargetDir = (options: InlineSchemaTestsOptions | undefined): string => {
  if (options !== undefined) return defaultDir(options.dir)
  return 'src'
}

const isValidShardCount = (shards: number): boolean => Number.isInteger(shards) && shards >= 2

const assertShardCount = (shards: number): number => {
  if (isValidShardCount(shards)) return shards
  throw new Error('inlineSchemaTests: `shards` must be an integer of at least 2')
}

const resolveShardCount = (shards: number | undefined): number | undefined =>
  shards === undefined ? undefined : assertShardCount(shards)

const generatedDirectoryFor = (targetDir: string, rootDir: string): string =>
  targetDir === rootDir ? join(targetDir, GENERATED_DIRECTORY_NAME) : join(dirname(targetDir), GENERATED_DIRECTORY_NAME)

const generatedGlobFor = (rootDir: string, generatedDir: string): string => {
  const rel = relative(rootDir, generatedDir).split(sep).join('/')
  return rel.length === 0 ? '**/*.test.ts' : `${rel}/**/*.test.ts`
}

interface InlineTestConfig {
  include?: string[]
  name?: unknown
  projects?: readonly unknown[]
  root?: string
}

interface InlineProjectConfig {
  extends?: unknown
  test?: InlineTestConfig
}

interface InlineTestContainer {
  root?: string
  test?: InlineTestConfig
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

const isInlineProject = (value: unknown): value is InlineProjectConfig => isObject(value) && isObject(value['test'])

const projectNameOf = (project: InlineProjectConfig): unknown => project.test?.name

const matchingInlineProject = (entry: unknown, projectName: string): boolean =>
  isInlineProject(entry) && projectNameOf(entry) === projectName

const requireProject = (projects: readonly unknown[], projectName: string): InlineProjectConfig => {
  const project = projects.find((entry) => matchingInlineProject(entry, projectName))
  if (!isInlineProject(project)) {
    throw new Error(`inlineSchemaTests: project "${projectName}" was not found in test.projects`)
  }
  return project
}

const testOf = (container: InlineTestContainer): InlineTestConfig => {
  if (container.test !== undefined) return container.test
  container.test = {}
  return container.test
}

const appendUnique = (include: readonly string[], glob: string): string[] =>
  include.includes(glob) ? [...include] : [...include, glob]

const appendGlob = (include: readonly string[] | undefined, glob: string): string[] =>
  include === undefined ? [...configDefaults.include, glob] : appendUnique(include, glob)

const projectIncludeOf = (project: InlineProjectConfig): readonly string[] | undefined => project.test?.include

const rootIncludeOf = (cfg: InlineTestContainer): readonly string[] | undefined => cfg.test?.include

const inheritedProjectIncludeOf = (
  cfg: InlineTestContainer,
  project: InlineProjectConfig,
): readonly string[] | undefined => {
  if (project.extends === true) return rootIncludeOf(cfg)
  return undefined
}

const inheritedIncludeOf = (cfg: InlineTestContainer, project: InlineProjectConfig): readonly string[] | undefined =>
  projectIncludeOf(project) ?? inheritedProjectIncludeOf(cfg, project)

const projectsOf = (cfg: InlineTestContainer): readonly unknown[] | undefined => cfg.test?.projects

const appendProjectInclude = (cfg: InlineTestContainer, projectName: string, glob: string): void => {
  const projects = projectsOf(cfg)
  if (!Array.isArray(projects)) {
    throw new Error('inlineSchemaTests: `project` requires a config with test.projects')
  }
  const project = requireProject(projects, projectName)
  testOf(project).include = appendGlob(inheritedIncludeOf(cfg, project), glob)
}

const appendRootInclude = (cfg: InlineTestContainer, projectsConfigured: boolean, glob: string): void => {
  if (projectsConfigured) {
    throw new Error('inlineSchemaTests: `project` is required when `test.projects` is configured')
  }
  testOf(cfg).include = appendGlob(rootIncludeOf(cfg), glob)
}

const appendGeneratedInclude = (
  cfg: InlineTestContainer,
  projectName: string | undefined,
  glob: string,
): void => {
  if (projectName !== undefined) {
    appendProjectInclude(cfg, projectName, glob)
    return
  }
  appendRootInclude(cfg, Array.isArray(projectsOf(cfg)), glob)
}

const readOrUndefined = async (filePath: string): Promise<string | undefined> => {
  try {
    return await readFile(filePath, 'utf8')
  } catch {
    return undefined
  }
}

const writeIfChanged = async (filePath: string, content: string): Promise<void> => {
  if ((await readOrUndefined(filePath)) === content) return
  await writeFile(filePath, content)
}

const ensureIgnoreMarker = async (generatedDir: string): Promise<void> => {
  const markerPath = join(generatedDir, '.gitignore')
  if ((await readOrUndefined(markerPath)) !== undefined) return
  await writeFile(markerPath, GENERATED_DIRECTORY_IGNORE)
}

const desiredShardFiles = (
  generatedDir: string,
  targetDir: string,
  schemas: readonly FoundSchema[],
  rootDir: string,
  shardCount: number,
  runs: Readonly<Record<string, number>> | undefined,
): ReadonlyMap<string, string> => {
  const nameCount = buildNameCounts(schemas)
  const buckets = partitionSchemas(schemas, rootDir, shardCount)
  return new Map(
    buckets.map((bucket, index) => {
      const filename = shardFileName(index)
      const shardPath = join(generatedDir, filename)
      return [filename, renderShardSuite(shardPath, targetDir, bucket, nameCount, runs)] as const
    }),
  )
}

const writeDesiredShards = async (
  generatedDir: string,
  desired: ReadonlyMap<string, string>,
): Promise<void> => {
  await Promise.all(
    [...desired].map(([filename, content]) => writeIfChanged(join(generatedDir, filename), content)),
  )
}

const isStaleShard = (entry: string, desired: ReadonlyMap<string, string>): boolean =>
  SHARD_FILE_NAME.test(entry) && !desired.has(entry)

const removeStaleShards = async (
  generatedDir: string,
  desired: ReadonlyMap<string, string>,
): Promise<void> => {
  const existing = await readdir(generatedDir)
  const stale = existing.filter((entry) => isStaleShard(entry, desired))
  await Promise.all(stale.map((entry) => rm(join(generatedDir, entry), { force: true })))
}

const materializeShards = async (
  generatedDir: string,
  targetDir: string,
  rootDir: string,
  shardCount: number,
  runs: Readonly<Record<string, number>> | undefined,
): Promise<void> => {
  await mkdir(generatedDir, { recursive: true })
  await ensureIgnoreMarker(generatedDir)
  const schemas = findExportedSchemas(targetDir)
  const desired = desiredShardFiles(generatedDir, targetDir, schemas, rootDir, shardCount, runs)
  await writeDesiredShards(generatedDir, desired)
  await removeStaleShards(generatedDir, desired)
}

const testRootOf = (cfg: InlineTestContainer): string | undefined => cfg.test?.root

const baseRootOf = (cfgRoot: string | undefined): string => resolve(cfgRoot ?? process.cwd())

const resolveUnder = (base: string, child: string | undefined): string =>
  child === undefined ? base : resolve(base, child)

const rootOf = (cfg: InlineTestContainer): string => resolveUnder(baseRootOf(cfg.root), testRootOf(cfg))

const isVitestServe = (env: ConfigEnv): boolean => env.command === 'serve' && env.mode === 'test'

const isShardedVitestProcess = (shardCount: number | undefined): shardCount is number =>
  shardCount !== undefined && process.env['VITEST'] === 'true'

const isVitestTestRun = (
  shardCount: number | undefined,
  env: ConfigEnv,
): shardCount is number => isShardedVitestProcess(shardCount) && isVitestServe(env)

const legacyLawTargetOf = (id: string, sharded: boolean): string | undefined => sharded ? undefined : targetLawFile(id)

export const inlineSchemaTests = (options?: InlineSchemaTestsOptions): Plugin => {
  const resolved = options ?? {}
  const runBudgets = resolved.runs
  const projectName = resolved.project
  const shardCount = resolveShardCount(resolved.shards)
  const sharded = shardCount !== undefined
  const budgets = recursionBudgetTransform()
  let config: ResolvedConfig

  return {
    name: '@systemfsoftware/schema-laws',
    enforce: 'pre',

    resolveId(source: string): string | null {
      if (source !== RECURSION_BUDGET_RUNTIME_SPECIFIER) return null
      return fileURLToPath(import.meta.resolve(RECURSION_BUDGET_RUNTIME_SPECIFIER))
    },

    async config(cfg, env) {
      if (!isVitestTestRun(shardCount, env)) return
      const root = rootOf(cfg)
      const targetDir = resolve(root, resolveTargetDir(options))
      const generatedDir = generatedDirectoryFor(targetDir, root)
      await materializeShards(generatedDir, targetDir, root, shardCount, runBudgets)
      appendGeneratedInclude(cfg, projectName, generatedGlobFor(root, generatedDir))
    },

    configResolved(c) {
      config = c
    },

    configureVitest(context: VitestPluginContext) {
      context.defineCacheKeyGenerator(lawFileCacheKey)
    },

    transform(code, id) {
      const lawFile = legacyLawTargetOf(id, sharded)
      if (lawFile === undefined) return budgets.transform(code, id)
      return generateSchemaLaws(lawFile, resolve(config.root, resolveTargetDir(options)), runBudgets)
    },
  }
}
