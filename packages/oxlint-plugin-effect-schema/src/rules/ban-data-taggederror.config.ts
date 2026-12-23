export const NAME = 'Data.TaggedError' as const

export const EXPECTED = "S.TaggedError, with S imported as import { Schema as S } from 'effect'" as const

export const fixFor = (className: string, tag: string): string =>
  `in a *.schema.ts file, class ${className} extends S.TaggedError<${className}>()('${tag}', { reason: S.String }) { override get message(): string { return this.reason } }`

export const DEFAULT_TAG = 'MyError' as const

export const MESSAGE_NO_DATA_TAGGED_ERROR =
  '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.'

export const meta = {
  type: 'suggestion',
  docs: {
    description: 'Ban Data.TaggedError in favor of S.TaggedError or Schema.TaggedError',
  },
  schema: [],
  messages: {
    noDataTaggedError: MESSAGE_NO_DATA_TAGGED_ERROR,
  },
} as const
