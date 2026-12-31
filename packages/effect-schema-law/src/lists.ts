export type Values = ReadonlyArray<unknown>

export const allOf = (conditions: ReadonlyArray<boolean>): boolean => conditions.every((condition) => condition)

export const anyOf = (conditions: ReadonlyArray<boolean>): boolean => conditions.some((condition) => condition)

export const isEmpty = (values: Values): boolean => values.length === 0

export const rangeOf = (length: number): ReadonlyArray<number> => Array.from({ length }, (_, index) => index)

export const present = <A>(value: A | undefined): ReadonlyArray<A> => value === undefined ? [] : [value]

export const cycled = <A>(values: ReadonlyArray<A>, index: number): A | undefined => values[index % values.length]

export const longest = (lists: ReadonlyArray<Values>): number => Math.max(1, ...lists.map((list) => list.length))

const isNegativeZero = (value: unknown): boolean => Object.is(value, -0)

export const distinct = <A>(values: ReadonlyArray<A>): ReadonlyArray<A> => [
  ...new Set(values.filter((value) => !isNegativeZero(value))),
  ...values.filter(isNegativeZero).slice(0, 1),
]
