export const TAG_NAME = '_tag' as const

export const DEFAULT_EXPECTED =
  'a class whose tag comes from Data.TaggedError or Data.TaggedClass, or from the S form when the value is decoded or encoded' as const

export const DEFAULT_FIX =
  "for an error: class MyError extends Data.TaggedError('MyError')<{ readonly reason: string }> {}, and for any other value: class MyClass extends Data.TaggedClass('MyClass')<{ readonly id: string }> {}" as const

export const ANONYMOUS_NAME = '<anonymous>' as const

export const nameFor = (className: string): string =>
  className === ANONYMOUS_NAME
    ? 'A hand-written _tag in an anonymous class'
    : `A hand-written _tag in class ${className}`

const OPTIONS_SCHEMA = {
  type: 'object',
  properties: {
    allow: { type: 'array', items: { type: 'string' } },
    expected: { type: 'string' },
    fix: { type: 'string' },
  },
  additionalProperties: true,
} as const

type SchemaValue<Schema> = Schema extends { readonly type: 'array'; readonly items: infer Items }
  ? Array<SchemaValue<Items>>
  : Schema extends { readonly type: 'string' } ? string
  : never

export type Options = {
  readonly [Key in keyof typeof OPTIONS_SCHEMA['properties']]: SchemaValue<(typeof OPTIONS_SCHEMA['properties'])[Key]>
}

const DEFAULTS: Options = {
  allow: [],
  expected: DEFAULT_EXPECTED,
  fix: DEFAULT_FIX,
}

const DEFAULTS_LIST: Options[] = [DEFAULTS]

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export const optionsOf = (raw: unknown): Options => {
  const record = isRecord(raw) ? raw : {}
  const allow = record['allow']
  const expected = record['expected']
  const fix = record['fix']
  return {
    allow: Array.isArray(allow) && allow.every((item) => typeof item === 'string') ? [...allow] : [...DEFAULTS.allow],
    expected: typeof expected === 'string' ? expected : DEFAULTS.expected,
    fix: typeof fix === 'string' ? fix : DEFAULTS.fix,
  }
}

export const MESSAGE_FORBIDDEN = '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.'

export const meta = {
  type: 'problem',
  docs: {
    description:
      'Ban classes that declare their own _tag property. Extend TaggedClass or TaggedError from effect instead: the Data form, or the Schema form when the value is decoded or encoded.',
  },
  schema: [OPTIONS_SCHEMA],
  defaultOptions: DEFAULTS_LIST,
  messages: {
    forbidden: MESSAGE_FORBIDDEN,
  },
} as const
