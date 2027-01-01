import { dirname, resolve } from 'node:path'
import { type ParseResult, parseSync, type StaticExportEntry, type StaticImport, Visitor } from 'oxc-parser'

type Constant = number | bigint | string

type ReadSource = (filePath: string) => Promise<string>

interface Written {
  readonly constants: ReadonlyArray<Constant>
  readonly imports: ReadonlyArray<string>
}

const NOTHING_WRITTEN: Written = { constants: [], imports: [] }

const LONGEST_TEXT = 256

const CONSTANT_TYPES: ReadonlySet<string> = new Set(['number', 'bigint', 'string'])

const isConstant = (value: unknown): value is Constant => CONSTANT_TYPES.has(typeof value)

const CODE_ESCAPES = /\\(?:u\{([0-9a-f]+)\}|u([0-9a-f]{4})|x([0-9a-f]{2}))/gi

const CHARACTER_ESCAPES = /\\[^bBdDsSwWpPkc1-9]/g

const PATTERN_SYNTAX = /\\[\s\S]|\{\d+(?:,\d*)?\}|[\^$.*+?()[\]{}|]/g

const CONTROL_ESCAPES: ReadonlyMap<string, string> = new Map([
  ['\\n', '\n'],
  ['\\r', '\r'],
  ['\\t', '\t'],
  ['\\f', '\f'],
  ['\\v', '\v'],
  ['\\0', '\0'],
])

const unescaped = (escape: string): string => CONTROL_ESCAPES.get(escape) ?? escape.slice(1)

const charactersIn = (pattern: string): ReadonlyArray<string> => {
  const withoutCodes = pattern.replaceAll(CODE_ESCAPES, '')
  return [
    ...Array.from(
      pattern.matchAll(CODE_ESCAPES),
      ([, ...codes]) => String.fromCodePoint(Number.parseInt(codes.join(''), 16)),
    ),
    ...Array.from(withoutCodes.matchAll(CHARACTER_ESCAPES), ([escape]) => unescaped(escape)),
    ...Array.from(withoutCodes.replaceAll(PATTERN_SYNTAX, '')),
  ]
}

interface ModuleRequest {
  readonly specifier: string
  readonly isType: boolean
}

const requestOfImport = ({ entries, moduleRequest }: StaticImport): ModuleRequest => ({
  specifier: moduleRequest.value,
  isType: [entries.length > 0, entries.every((entry) => entry.isType)].every(Boolean),
})

const requestsOfExport = ({ isType, moduleRequest }: StaticExportEntry): ReadonlyArray<ModuleRequest> =>
  moduleRequest === null ? [] : [{ specifier: moduleRequest.value, isType }]

const moduleRequestsOf = ({ module }: ParseResult): ReadonlyArray<ModuleRequest> => [
  ...module.staticImports.map(requestOfImport),
  ...module.staticExports.flatMap(({ entries }) => entries).flatMap(requestsOfExport),
]

const writtenIn = (filePath: string, code: string): Written => {
  const parsed = parseSync(filePath, code)
  const constants: Array<Constant> = []
  new Visitor({
    Literal: (literal) => {
      constants.push(...('regex' in literal ? charactersIn(literal.regex.pattern) : [literal.value].filter(isConstant)))
    },
    TemplateElement: (element) => {
      constants.push(...[element.value.cooked].filter((text) => text !== null))
    },
  }).visit(parsed.program)
  const requests = moduleRequestsOf(parsed)
  const specifiers = new Set<Constant>(requests.map((request) => request.specifier))
  return {
    constants: constants.filter((constant) => !specifiers.has(constant)),
    imports: requests.filter((request) => !request.isType).map((request) => request.specifier),
  }
}

const filesImportedAs = (importer: string, specifier: string): ReadonlyArray<string> => {
  const path = resolve(dirname(importer), specifier)
  const withoutExtension = path.replace(/\.[jt]s$/, '')
  return withoutExtension === path ? [`${path}.ts`, resolve(path, 'index.ts')] : [`${withoutExtension}.ts`]
}

const isShortText = (constant: Constant): boolean => String(constant).length <= LONGEST_TEXT

export interface ReachableSource {
  readonly files: ReadonlySet<string>
  readonly constants: ReadonlyArray<Constant>
}

export const reachableSourceReader = (readSource: ReadSource): (filePath: string) => Promise<ReachableSource> => {
  const files = new Map<string, Promise<Written>>()

  const readWritten = async (filePath: string): Promise<Written> => {
    try {
      return writtenIn(filePath, await readSource(filePath))
    } catch {
      return NOTHING_WRITTEN
    }
  }

  const read = (filePath: string): Promise<Written> => {
    const written = files.get(filePath) ?? readWritten(filePath)
    files.set(filePath, written)
    return written
  }

  const importsOf = async (filePath: string): Promise<ReadonlyArray<string>> =>
    (await read(filePath)).imports
      .filter((specifier) => specifier.startsWith('.'))
      .flatMap((specifier) => filesImportedAs(filePath, specifier))

  const reachFrom = async (filePath: string, reached: Set<string>): Promise<void> => {
    if (reached.has(filePath)) return
    reached.add(filePath)
    await Promise.all((await importsOf(filePath)).map((imported) => reachFrom(imported, reached)))
  }

  return async (filePath) => {
    const reached = new Set<string>()
    await reachFrom(filePath, reached)
    const written = await Promise.all([...reached].sort().map(read))
    return {
      files: reached,
      constants: [...new Set(written.flatMap((file) => file.constants))].filter(isShortText),
    }
  }
}

const literalText = (constant: Constant): string =>
  typeof constant === 'bigint' ? `${constant}n` : literalTextOfValue(constant)

const literalTextOfValue = (constant: number | string): string =>
  typeof constant === 'number' ? String(constant) : JSON.stringify(constant)

export const constantsText = (constants: ReadonlyArray<Constant>): string =>
  `[${constants.map(literalText).join(', ')}]`
