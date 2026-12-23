export const MESSAGE = '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.' as const

export const nameFor = (combinator: string): string => `An unnamed checked schema inside ${combinator}`

export const CHECKED_ELEMENT_EXPECTED = 'a checked schema declared as a module-scope const and passed by name' as const

export const fixFor = (combinator: string): string =>
  `move the whole element to a const and pass its name, e.g. const Item = S.String.check(S.isMinLength(1)), then use Item inside ${combinator}(...)`

export const meta = {
  type: 'problem',
  docs: {
    description:
      'A checked schema node passed inline as a collection combinator element lives in a named module-scope declaration: the combinator receives the name.',
  },
  schema: [],
  messages: {
    anonymousCheckedElement: MESSAGE,
  },
} as const
