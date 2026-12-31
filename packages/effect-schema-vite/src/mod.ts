import { findExportedSchemas, type FoundSchema } from '@systemfsoftware/effect-schema-discovery'
import {
  RECURSION_BUDGET_RUNTIME_SPECIFIER,
  recursionBudgetTransform,
} from '@systemfsoftware/effect-schema-recursion-budget'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ConfigEnv, Plugin } from 'vite'
import { configDefaults } from 'vitest/config'
import type { CacheKeyIdGeneratorContext, VitestPluginContext } from 'vitest/node'
import {
  buildNameCounts,
  GENERATED_DIRECTORY_IGNORE,
  GENERATED_DIRECTORY_NAME,
  partitionSchemas,
  renderShardSuite,
  SHARD_FILE_NAME,
  shardFileName,
} from './schema-shards.js'
import { constantsText, reachableConstantsReader } from './source-constants.js'

/**
 * Options for {@link inlineSchemaTests}.
 *
 * @since 0.1.0
 */
export type InlineSchemaTestsOptions = {
  dir?: string
  project?: string
  runs?: Readonly<Record<string, number>>
  /** Number of generated shard files. Must be an integer of at least 2. */
  shards: number
}

const normalizedPathOf = (id: string): string => {
  const [filePath] = id.split('?')
  return (filePath ?? '').replaceAll('\\', '/')
}

const isGeneratedShard = (id: string): boolean => {
  const normalized = normalizedPathOf(id)
  return normalized.includes(`${GENERATED_DIRECTORY_NAME}/`) && SHARD_FILE_NAME.test(basename(normalized))
}

const lawFileCacheKey = ({ id }: Pick<CacheKeyIdGeneratorContext, 'id'>): false | undefined =>
  isGeneratedShard(id) ? false : undefined

const defaultDir = (dir: string | undefined): string => {
  if (dir !== undefined) return dir
  return 'src'
}

const isValidShardCount = (shards: number): boolean => Number.isInteger(shards) && shards >= 2

const assertShardCount = (shards: number): number => {
  if (isValidShardCount(shards)) return shards
  throw new Error(
    `inlineSchemaTests: \`shards\` must be an integer of at least 2 (received ${
      String(shards)
    }). Example: inlineSchemaTests({ shards: 16 })`,
  )
}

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

const isString = (value: unknown): value is string => typeof value === 'string'

const projectNamesIn = (projects: readonly unknown[]): string => {
  const names = projects.filter(isInlineProject).map(projectNameOf).filter(isString)
  return names.length === 0 ? 'none' : names.join(', ')
}

const requireProject = (projects: readonly unknown[], projectName: string): InlineProjectConfig => {
  const project = projects.find((entry) => matchingInlineProject(entry, projectName))
  if (!isInlineProject(project)) {
    throw new Error(
      `inlineSchemaTests: project "${projectName}" was not found in test.projects. Named inline projects: ${
        projectNamesIn(projects)
      }. Set \`project\` to one of them`,
    )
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
    throw new Error(
      `inlineSchemaTests: \`project\` is "${projectName}", but the Vitest config has no test.projects array. Remove \`project\`, or add test: { projects: [{ test: { name: '${projectName}' } }] }`,
    )
  }
  const project = requireProject(projects, projectName)
  testOf(project).include = appendGlob(inheritedIncludeOf(cfg, project), glob)
}

const appendRootInclude = (cfg: InlineTestContainer, projectsConfigured: boolean, glob: string): void => {
  if (projectsConfigured) {
    throw new Error(
      "inlineSchemaTests: `project` is required because the Vitest config sets test.projects. Name the project that runs the generated tests, e.g. inlineSchemaTests({ shards: 16, project: 'unit' })",
    )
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

const constantsTextReader = async (schemas: readonly FoundSchema[]): Promise<(filePath: string) => string> => {
  const constantsReachedFrom = reachableConstantsReader((filePath) => readFile(filePath, 'utf8'))
  const filePaths = [...new Set(schemas.map((schema) => schema.filePath))]
  const texts = new Map(
    await Promise.all(
      filePaths.map(async (filePath) => [filePath, constantsText(await constantsReachedFrom(filePath))] as const),
    ),
  )
  return (filePath) => texts.get(filePath) ?? '[]'
}

const desiredShardFiles = (
  generatedDir: string,
  targetDir: string,
  schemas: readonly FoundSchema[],
  constantsTextOf: (filePath: string) => string,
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
      return [filename, renderShardSuite(shardPath, targetDir, bucket, nameCount, constantsTextOf, runs)] as const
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
  const constantsTextOf = await constantsTextReader(schemas)
  const desired = desiredShardFiles(generatedDir, targetDir, schemas, constantsTextOf, rootDir, shardCount, runs)
  await writeDesiredShards(generatedDir, desired)
  await removeStaleShards(generatedDir, desired)
}

const testRootOf = (cfg: InlineTestContainer): string | undefined => cfg.test?.root

const baseRootOf = (cfgRoot: string | undefined): string => resolve(cfgRoot ?? process.cwd())

const resolveUnder = (base: string, child: string | undefined): string =>
  child === undefined ? base : resolve(base, child)

const rootOf = (cfg: InlineTestContainer): string => resolveUnder(baseRootOf(cfg.root), testRootOf(cfg))

const isVitestServe = (env: ConfigEnv): boolean => env.command === 'serve' && env.mode === 'test'

const isVitestTestRun = (env: ConfigEnv): boolean => process.env['VITEST'] === 'true' && isVitestServe(env)

export const inlineSchemaTests = (options: InlineSchemaTestsOptions): Plugin => {
  if (!isObject(options)) {
    throw new Error(
      'inlineSchemaTests: expected an options object with `shards`. Example: inlineSchemaTests({ shards: 16 })',
    )
  }
  const runBudgets = options.runs
  const projectName = options.project
  const shardCount = assertShardCount(options.shards)
  const budgets = recursionBudgetTransform()

  return {
    name: '@systemfsoftware/schema-laws',
    enforce: 'pre',

    resolveId(source: string): string | null {
      if (source !== RECURSION_BUDGET_RUNTIME_SPECIFIER) return null
      return fileURLToPath(import.meta.resolve(RECURSION_BUDGET_RUNTIME_SPECIFIER))
    },

    async config(cfg, env) {
      if (!isVitestTestRun(env)) return
      const root = rootOf(cfg)
      const targetDir = resolve(root, defaultDir(options.dir))
      const generatedDir = generatedDirectoryFor(targetDir, root)
      await materializeShards(generatedDir, targetDir, root, shardCount, runBudgets)
      appendGeneratedInclude(cfg, projectName, generatedGlobFor(root, generatedDir))
    },

    configureVitest(context: VitestPluginContext) {
      context.defineCacheKeyGenerator(lawFileCacheKey)
    },

    transform(code, id) {
      return budgets.transform(code, id)
    },
  }
}
