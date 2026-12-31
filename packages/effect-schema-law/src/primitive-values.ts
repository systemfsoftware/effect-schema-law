import { Predicate } from 'effect'
import { allOf, distinct, rangeOf } from './lists.js'

export type LawConstants = ReadonlyArray<number | bigint | string>

const LONGEST = 4096

const POWERS_OF_TWO = rangeOf(54).map((exponent) => 2 ** exponent)

const POWERS_OF_TEN = rangeOf(23).map((exponent) => 10 ** exponent)

export const besideNumber = (value: number): ReadonlyArray<number> => [value - 1, value, value + 1]

export const NUMBERS: ReadonlyArray<number> = distinct([
  0,
  -0,
  ...[...POWERS_OF_TWO, ...POWERS_OF_TEN].flatMap(besideNumber).flatMap((value) => [value, -value]),
  ...rangeOf(20).flatMap((step) => {
    const fraction = 2 ** -(step + 1)
    return [fraction, -fraction, 1 + fraction, 10 ** -(step + 1), 2 ** step / 3]
  }),
  NaN,
  Infinity,
  -Infinity,
  Number.EPSILON,
  Number.MIN_VALUE,
  Number.MAX_VALUE,
  -Number.MAX_VALUE,
])

export const besideBigInt = (value: bigint): ReadonlyArray<bigint> => [value - 1n, value, value + 1n]

export const BIGINTS: ReadonlyArray<bigint> = distinct(
  rangeOf(129).flatMap((exponent) => besideBigInt(2n ** BigInt(exponent)).flatMap((value) => [value, -value])),
)

export const LENGTHS: ReadonlyArray<number> = distinct(
  rangeOf(11).flatMap((exponent) => besideNumber(2 ** exponent)),
)

const BASIC_PLANE = rangeOf(0x10000).map((code) => String.fromCharCode(code))

const BASIC_PLANE_TEXT = BASIC_PLANE.join('')

const GENERAL_CATEGORIES = 'Lu Ll Lt Lm Lo Mn Mc Me Nd Nl No Pc Pd Ps Pe Pi Pf Po Sm Sc Sk So Zs Zl Zp Cc Cf Cs Co Cn'
  .split(' ')

const firstBeyondAscii = (category: string): ReadonlyArray<string> =>
  BASIC_PLANE_TEXT.match(new RegExp(`(?![\\0-\\x7f])\\p{${category}}`, 'u')) ?? []

const CHARACTERS: ReadonlyArray<string> = distinct([
  ...BASIC_PLANE.slice(0, 128),
  ...BASIC_PLANE.filter((character) => /\s/.test(character)),
  ...GENERAL_CATEGORIES.flatMap(firstBeyondAscii),
  '\u{10000}',
  '\u{10ffff}',
])

const placed = (text: string): ReadonlyArray<string> => [
  text,
  `${text}a`,
  `a${text}`,
  `a${text}b`,
  `${text}${text}`,
  `${text}a${text}`,
]

export const textOfLength = (length: number): string => 'a'.repeat(length)

export const STRINGS: ReadonlyArray<string> = distinct([
  '',
  ...CHARACTERS.flatMap(placed),
  ...Object.getOwnPropertyNames(Object.prototype),
  ...LENGTHS.map(textOfLength),
])

const SINGLE_CHARACTERS: ReadonlyArray<string> = distinct(['', ...CHARACTERS, ...LENGTHS.map(textOfLength)])

const isLength = (value: number): boolean => allOf([Number.isInteger(value), value >= 0, value <= LONGEST])

export const lengthsBeside = (values: ReadonlyArray<number>): ReadonlyArray<number> =>
  distinct(values.flatMap(besideNumber).filter(isLength))

const isNumeral = (text: string): boolean => allOf([text.trim() !== '', !Number.isNaN(Number(text))])

export interface Seeds {
  readonly numbers: ReadonlyArray<number>
  readonly bigints: ReadonlyArray<bigint>
  readonly strings: ReadonlyArray<string>
  readonly lengths: ReadonlyArray<number>
}

const asWrittenOrBegun = (text: string): ReadonlyArray<string> => [text, `${text}a`]

const seedsWith = (base: ReadonlyArray<string>, around: (text: string) => ReadonlyArray<string>) =>
(
  constants: LawConstants,
): Seeds => {
  const numbers = constants.filter(Predicate.isNumber)
  const bigints = constants.filter(Predicate.isBigInt)
  const strings = constants.filter(Predicate.isString)
  const written = [...numbers, ...bigints.map(Number), ...strings.filter(isNumeral).map(Number)]
  const integers = [...bigints, ...numbers.filter(Number.isInteger).map((value) => BigInt(value))]
  const lengths = lengthsBeside(written)
  return {
    numbers: written.flatMap((value) => [...besideNumber(value), -value, value + 0.5]),
    bigints: integers.flatMap((value) => [...besideBigInt(value), -value]),
    strings: distinct([...base, ...strings.flatMap(around), ...numbers.map(String), ...lengths.map(textOfLength)]),
    lengths,
  }
}

export const seedsOf = seedsWith(STRINGS, placed)

export const seedsOfAChoice = seedsWith(SINGLE_CHARACTERS, asWrittenOrBegun)
