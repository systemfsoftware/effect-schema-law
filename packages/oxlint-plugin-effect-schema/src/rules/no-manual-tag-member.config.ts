export const TAG_NAME = '_tag' as const

export const EXPECTED_TAGGED_ERROR = 'a tag that comes from S.TaggedError' as const

export const EXPECTED_TAGGED_STRUCT = 'a tag that comes from S.TaggedStruct' as const

export const errorFixFor = (tag: string): string =>
  `in a *.schema.ts file, class ${tag} extends S.TaggedError<${tag}>()('${tag}', { reason: S.String }) { override get message(): string { return this.reason } }`

export const structFixFor = (tag: string): string =>
  `in a *.schema.ts file, const ${tag}Schema = S.TaggedStruct('${tag}', { ... }) and type ${tag} = typeof ${tag}Schema.Type. If a field cannot be encoded (an Effect, a Stream): const ${tag}Tag = { _tag: '${tag}' } as const; type ${tag}Tag = typeof ${tag}Tag; interface ${tag} extends ${tag}Tag { ... }`

export const DEFAULT_TAG = 'MyVariant' as const

export const nameFor = (ancestor: string | null): string => `A hand-written _tag in ${ancestor ?? 'an anonymous type'}`

export const MESSAGE_FORBIDDEN = '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.'

export const meta = {
  type: 'problem',
  docs: {
    description:
      'Ban hand-written _tag property signatures in type positions. Use S.TaggedStruct or S.TaggedError and derive the type with S.Schema.Type instead.',
  },
  schema: [],
  messages: {
    forbidden: MESSAGE_FORBIDDEN,
  },
} as const
