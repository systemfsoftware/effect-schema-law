export const TAG_ERROR_MEMBER = 'TaggedError' as const

export const MESSAGE_MEMBER = 'message' as const

export const nameFor = (className: string | null): string =>
  className === null ? 'An error class without a message' : `Error class ${className} without a message`

export const EXPECTED = 'a message getter on the class, or a message field in its schema' as const

export const ACTUAL = 'neither, so a thrown error does not say what failed' as const

export const FIX =
  "in the class body, override get message(): string { return 'what failed and why' }, or in the schema fields, message: S.String" as const

export const MESSAGE_MISSING =
  '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.' as const

export const EXEMPT_TREE_SEGMENT = /(?:^|[\\/])(?:tests|__tests__|__fixtures__)[\\/]/u

export const isExemptFile = (filename: string): boolean =>
  filename.endsWith('.test.ts') || EXEMPT_TREE_SEGMENT.test(filename)

export const meta = {
  type: 'problem',
  docs: {
    description:
      'A class extending Schema.TaggedError must declare a message: a `message` getter on the class or a `message` field in its schema fields.',
  },
  schema: [],
  messages: {
    missingMessage: MESSAGE_MISSING,
  },
} as const
