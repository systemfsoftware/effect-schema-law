import { Effect, Schema as S } from 'effect'

export const TAG_NAME = '_tag' as const

export const DEFAULT_EXPECTED = 'a class whose tag comes from S.TaggedClass or S.TaggedError' as const

export const DEFAULT_FIX =
  "in a *.schema.ts file, class MyClass extends S.TaggedClass<MyClass>()('MyClass', { ... }) {}, or for an error: class MyError extends S.TaggedError<MyError>()('MyError', { reason: S.String }) { override get message(): string { return this.reason } }" as const

export const ANONYMOUS_NAME = '<anonymous>' as const

export const nameFor = (className: string): string =>
  className === ANONYMOUS_NAME
    ? 'A hand-written _tag in an anonymous class'
    : `A hand-written _tag in class ${className}`

export const Options = S.Struct({
  allow: S.Array(S.String).pipe(
    S.withDecodingDefaultType(Effect.succeed([])),
  ),
  expected: S.String.pipe(
    S.withDecodingDefaultType(Effect.succeed(DEFAULT_EXPECTED)),
  ),
  fix: S.String.pipe(
    S.withDecodingDefaultType(Effect.succeed(DEFAULT_FIX)),
  ),
})

export type OptionsType = S.Schema.Type<typeof Options>

export const MESSAGE_FORBIDDEN = '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.'

export const meta = {
  type: 'problem',
  docs: {
    description:
      'Ban classes that declare their own _tag property. Use TaggedClass or TaggedError from effect instead.',
  },
  schema: [Options],
  messages: {
    forbidden: MESSAGE_FORBIDDEN,
  },
} as const
