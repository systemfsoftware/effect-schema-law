import { Effect, Schema as S } from 'effect'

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
      'Ban classes that declare their own _tag property. Extend TaggedClass or TaggedError from effect instead: the Data form, or the Schema form when the value is decoded or encoded.',
  },
  schema: [Options],
  messages: {
    forbidden: MESSAGE_FORBIDDEN,
  },
} as const
