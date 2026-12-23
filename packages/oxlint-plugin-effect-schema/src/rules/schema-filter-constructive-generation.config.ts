export const MESSAGE = '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.' as const

export const CHECK_SITE_NAME = 'A filter without a generator hint' as const

export const EXPORTED_NAME = 'An exported filter without a generator hint' as const

export const MISSING_EXPECTED =
  'arbitraryConstraint in the filter annotations, or a S.declare schema with toCodecArbitrary' as const

export const MISSING_ACTUAL = 'neither, so generation draws random values and discards the ones that fail' as const

export const MISSING_FIX =
  "S.makeFilter(predicate, { arbitraryConstraint: { minLength: 1 } }). Other keys: maxLength, minimum, maximum, patterns, number: 'integer', uniqueBy. If none fits the predicate, use S.declare(guard, { toCodecArbitrary: ... })" as const

export const RESIDUAL_NAME = 'A struct filter without a generator hint' as const

export const RESIDUAL_EXPECTED =
  'arbitrary: { residual: true }, or arbitraryConstraint with minProperties or maxProperties' as const

export const RESIDUAL_ACTUAL =
  'neither, so generation draws random structs and stops with an error when too many fail' as const

export const RESIDUAL_FIX =
  'S.makeFilter(predicate, { arbitrary: { residual: true } }) if most random structs pass, otherwise S.declare(guard, { toCodecArbitrary: ... })' as const

export const meta = {
  type: 'problem',
  docs: {
    description:
      'An Effect Schema filter consumed by check or exported from a module carries constructive-generation metadata: arbitraryConstraint (or a node toCodecArbitrary override on a Schema.declare receiver). A struct-level filter declares arbitrary: { residual: true } or a minProperties / maxProperties constraint. A filter without them generates by discarding.',
  },
  schema: [],
  messages: {
    filterDiscards: MESSAGE,
    filterResidualUndeclared: MESSAGE,
  },
} as const
