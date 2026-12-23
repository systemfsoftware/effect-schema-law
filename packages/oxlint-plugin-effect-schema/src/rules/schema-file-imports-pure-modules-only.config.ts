import {
  EFFECT_ROOT_PURE_NAMES,
  effectModulePath,
  isRelativeSchemaSpecifier,
} from '@systemfsoftware/oxlint-import-origin'

export const MESSAGE = '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.' as const

export const PURE_IMPORT_EXPECTED =
  'a pure effect module (Schema, Option, Effect, Match, ...), another *.schema.ts file, an @systemfsoftware/* package or a package of this pnpm workspace' as const

export const DYNAMIC_SOURCE = null

export const pureImportActualFor = (source: string | typeof DYNAMIC_SOURCE): string =>
  source === DYNAMIC_SOURCE ? 'a module path that is not a string literal' : `${source}, which is none of these`

export const barrelActualFor = (source: string, names: ReadonlyArray<string>): string =>
  `${names.join(', ')} from ${source}, not a pure module`

export const PURE_IMPORT_FIX =
  'make it type-only (import type, export type) if only the types are needed, otherwise move the code that needs it to another file' as const

export const RUNTIME_USE_NAME = 'This use of Runtime' as const

export const RUNTIME_USE_EXPECTED = 'only Runtime.errorExitCode and Runtime.errorReported' as const

export const RUNTIME_USE_FIX = 'delete it, or move the code that needs it to another file' as const

export const ALLOWED_EFFECT_MODULES: ReadonlySet<string> = new Set([
  ...EFFECT_ROOT_PURE_NAMES,
  'Effect',
  'Arbitrary',
  'SchemaAST',
  'SchemaGetter',
  'SchemaTransformation',
  'SchemaIssue',
  'SchemaParser',
  'encoding/Base64',
  'encoding/Base64Url',
  'encoding/Hex',
  'encoding/EncodingError',
])

export const RUNTIME_MODULE = 'effect/Runtime' as const

export const RUNTIME_ROOT_NAME = 'Runtime' as const

export const RUNTIME_ERROR_MARKERS: ReadonlySet<string> = new Set(['errorExitCode', 'errorReported'])

export const isAllowedEffectModule = (source: string, importedName: string | null): boolean =>
  ALLOWED_EFFECT_MODULES.has(effectModulePath(source, importedName) ?? '')

export const isAllowedImportSource = (source: string): boolean =>
  source === 'effect' ||
  isAllowedEffectModule(source, null) ||
  source.startsWith('@systemfsoftware/') ||
  isRelativeSchemaSpecifier(source)

export const meta = {
  type: 'problem',
  docs: {
    description:
      'A *.schema.ts file value-imports only pure modules: the pure effect facades, effect/Effect, the schema family, effect/encoding, effect/Arbitrary, Runtime.errorExitCode and Runtime.errorReported, other schema files, @systemfsoftware/* packages and packages of the enclosing pnpm workspace. Type-only imports and type positions are ignored; dynamic import(), require(), import = require() and re-exports are judged too.',
  },
  schema: [],
  messages: {
    nonPureImport: MESSAGE,
  },
} as const
