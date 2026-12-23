export const MESSAGE = '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.' as const

export const nameFor = (name: string): string => `Recursive union ${name} with this many S.suspend members`

export const EXPECTED = 'one S.suspend on the recursive cycle, with a recursionBudget' as const

export const actualFor = (count: number): string =>
  `${count} members wrapped in S.suspend, and building the generator gets much slower with each one`

export const fixFor = (name: string): string =>
  `unwrap the members so they refer to ${name} directly, and suspend once: const ${name} = S.suspend(() => S.Union([...])).annotate({ recursionBudget: { maxDepth: 6, depthSize: 'small' } })`

export const unbudgetedNameFor = (name: string): string => `Recursive schema ${name} without a recursionBudget`

export const UNBUDGETED_EXPECTED = 'recursionBudget in the annotations of the S.suspend call' as const

export const UNBUDGETED_ACTUAL = 'none, so generated values stay shallow and deep nesting is never tested' as const

export const unbudgetedFixFor = (name: string): string =>
  `const ${name} = S.suspend(...).annotate({ recursionBudget: { maxDepth: 6, depthSize: 'small' } })`

export const SUSPEND_BUDGET_THRESHOLD = 6 as const

export const SUSPEND_MEMBER = 'suspend' as const

export const UNION_MEMBER = 'Union' as const

export const ANNOTATE_MEMBER = 'annotate' as const

export const ANNOTATION_MEMBER = 'toCodecArbitrary' as const

export const BUDGET_MEMBER = 'recursionBudget' as const

export const meta = {
  type: 'problem',
  docs: {
    description:
      'A recursive Effect Schema union derives superlinearly when six or more suspend-wrapped members sit on its cycle, and stops at the stock ceiling when its recursion point declares no generation budget; both shapes are reported.',
  },
  schema: [],
  messages: {
    recursiveUnionBudget: MESSAGE,
    unbudgetedRecursionUnion: MESSAGE,
  },
} as const
