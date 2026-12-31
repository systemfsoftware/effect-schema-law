import { Effect, Exit, Match, Option, Predicate, Schema as S, SchemaAST } from 'effect'
import * as Arbitrary from 'effect/Arbitrary'
import { canBreakAlone, isDeclaredByHand, type OwnCode } from './breakable-parts.js'
import { everyValueOf } from './every-value.js'
import { anyOf, cycled, distinct, isEmpty, longest, present, rangeOf, type Values } from './lists.js'
import {
  besideBigInt,
  besideNumber,
  BIGINTS,
  type LawConstants,
  LENGTHS,
  NUMBERS,
  type Seeds,
  seedsOf,
  seedsOfAChoice,
  textOfLength,
} from './primitive-values.js'
import { type Accepts, acceptsOf, checkedBy, lengthLimitsOf, orderedLimitsOf } from './schema-limits.js'

const FEW_VALUES = 8

const LONGEST_NESTED = 9

const MANY_ENTRIES = 17

const SAMPLE = { count: 100, seed: 0, size: 10 } as const

type ValuesOf = (ast: SchemaAST.AST) => Values

interface Making {
  readonly seeds: Seeds
  readonly lengths: ReadonlyArray<number>
  readonly valuesOf: ValuesOf
  readonly insideOf: ValuesOf
}

const isShort = (length: number): boolean => length <= LONGEST_NESTED

const successOf = <A>(exit: Exit.Exit<A, unknown>): ReadonlyArray<A> => Exit.isSuccess(exit) ? [exit.value] : []

const sampleOf = (ast: SchemaAST.AST): Values =>
  successOf(
    Effect.runSyncExit(
      Effect.suspend(() => Arbitrary.sampleEffect(Arbitrary.schema(S.make<S.Top>(ast)), SAMPLE)),
    ),
  ).flat()

const cycledWithDriftPerPass = (values: Values, index: number, position: number): unknown => {
  const passes = Math.floor(index / values.length)
  return cycled(values, index + position + (passes >> (position % 16)))
}

const interleaved = (lists: ReadonlyArray<Values>): Values =>
  rangeOf(longest(lists)).flatMap((index) => lists.flatMap((list) => list.slice(index, index + 1)))

const allDifferent = (elements: Values, length: number): Values =>
  rangeOf(length).map((index) => cycled(elements, index))

const allEqual = (elements: Values, length: number): Values => rangeOf(length).map(() => elements[0])

const isNested = (elements: Values): boolean => elements.some(Predicate.isObjectOrArray)

const variedLengths = (elements: Values, lengths: ReadonlyArray<number>): ReadonlyArray<number> =>
  isNested(elements) ? lengths.filter(isShort) : lengths

const greatest = (lengths: ReadonlyArray<number>): ReadonlyArray<number> =>
  isEmpty(lengths) ? [] : [Math.max(...lengths)]

const filledLists = (elements: Values, lengths: ReadonlyArray<number>): ReadonlyArray<Values> => {
  const several = lengths.filter((length) => length > 1)
  const varied = variedLengths(elements, several)
  const notVaried = several.filter((length) => !varied.includes(length))
  return [
    ...elements.map((element) => [element]),
    ...varied.map((length) => allDifferent(elements, length)),
    ...[...varied, ...greatest(notVaried)].map((length) => allEqual(elements, length)),
  ]
}

const listsOf = (elements: Values, lengths: ReadonlyArray<number>): ReadonlyArray<Values> => [
  [],
  ...(isEmpty(elements) ? [] : filledLists(elements, lengths)),
]

type Entry = readonly [name: PropertyKey, value: unknown]

interface Field {
  readonly name: PropertyKey
  readonly optional: boolean
  readonly values: Values
}

const propertyKeyOf = (value: unknown): PropertyKey => Predicate.isSymbol(value) ? value : String(value)

const filledRecords = (names: ReadonlyArray<PropertyKey>, values: Values): ReadonlyArray<ReadonlyArray<Entry>> => {
  const entriesAt = (index: number): ReadonlyArray<Entry> =>
    present(cycled(names, index)).map((name) => [name, cycled(values, index)])
  return [
    [],
    ...rangeOf(longest([names, values])).map(entriesAt),
    rangeOf(MANY_ENTRIES).flatMap(entriesAt),
  ]
}

const recordsOf = ({ parameter, type }: SchemaAST.IndexSignature, making: Making) => {
  const names = making.valuesOf(parameter).map(propertyKeyOf)
  const values = making.insideOf(type)
  return [names, values].some(isEmpty) ? [[]] : filledRecords(names, values)
}

const NOTHING_LEFT_OUT: ReadonlySet<PropertyKey> = new Set()

const namesOf = (fields: ReadonlyArray<Field>): ReadonlySet<PropertyKey> => new Set(fields.map((field) => field.name))

const structsWith = (
  fields: ReadonlyArray<Field>,
  records: ReadonlyArray<ReadonlyArray<ReadonlyArray<Entry>>>,
): Values => {
  const optional = fields.filter((field) => field.optional)
  const structAt = (index: number, leftOut: ReadonlySet<PropertyKey>): unknown =>
    Object.fromEntries<unknown>([
      ...records.flatMap((entries) => present(cycled(entries, index)).flat()),
      ...fields
        .map(({ name, values }, position): Entry => [name, cycledWithDriftPerPass(values, index, position)])
        .filter(([name]) => !leftOut.has(name)),
    ])
  const someLeftOut = distinct([
    ...optional.map((field) => namesOf([field])),
    ...optional.map((field) => namesOf(optional.filter((other) => other !== field))),
    namesOf(optional),
  ]).filter((names) => names.size > 0)
  return [
    ...rangeOf(longest([...fields.map((field) => field.values), ...records])).map((index) =>
      structAt(index, NOTHING_LEFT_OUT)
    ),
    ...someLeftOut.map((names) => structAt(0, names)),
  ]
}

const structsOf = (ast: SchemaAST.Objects, making: Making): Values => {
  const fields = ast.propertySignatures.map(({ name, type }): Field => ({
    name,
    optional: SchemaAST.isOptional(type),
    values: making.insideOf(type),
  }))
  const usable = fields.filter((field) => !isEmpty(field.values))
  const unusable = fields.filter((field) => isEmpty(field.values))
  return unusable.every((field) => field.optional)
    ? structsWith(usable, ast.indexSignatures.map((signature) => recordsOf(signature, making)))
    : []
}

interface ArrayShape {
  readonly required: ReadonlyArray<Values>
  readonly optional: ReadonlyArray<Values>
  readonly lists: ReadonlyArray<Values>
  readonly tail: ReadonlyArray<Values>
}

const mixedAt = (index: number, lists: ReadonlyArray<Values>): Values =>
  lists.map((values, position) => cycledWithDriftPerPass(values, index, position))

const usableOptional = (optional: ReadonlyArray<Values>): ReadonlyArray<Values> =>
  optional.some(isEmpty) ? [] : optional

const arraysWith = ({ required, optional, lists, tail }: ArrayShape): Values => {
  const leading = [...required, ...optional]
  return [
    ...rangeOf(longest([...leading, ...tail, lists])).map((index) => [
      ...mixedAt(index, leading),
      ...present(cycled(lists, index)).flat(),
      ...mixedAt(index, tail),
    ]),
    ...rangeOf(optional.length).map((extra) => mixedAt(0, [...required, ...optional.slice(0, extra)])),
  ]
}

const arraysOf = (ast: SchemaAST.Arrays, making: Making): Values => {
  const required = ast.elements.filter((element) => !SchemaAST.isOptional(element)).map(making.insideOf)
  const optional = ast.elements.filter(SchemaAST.isOptional).map(making.insideOf)
  const lengths = distinct([...making.lengths, ...lengthLimitsOf(ast)])
  const lists = ast.rest.slice(0, 1).flatMap((head) => listsOf(making.insideOf(head), lengths))
  const tail = ast.rest.slice(1).map(making.insideOf)
  return [...required, ...tail].some(isEmpty)
    ? []
    : arraysWith({ required, optional: usableOptional(optional), lists: distinct([...lists, []]), tail })
}

const MAX_TIMESTAMP = 8.64e15

const isTimestamp = (value: number): boolean => Math.abs(Math.trunc(value)) <= MAX_TIMESTAMP

const timesBeside = (limit: unknown): ReadonlyArray<number> =>
  Predicate.isDate(limit) ? besideNumber(limit.getTime()) : []

const datesOf = (ast: SchemaAST.Declaration, { seeds }: Making): Values =>
  distinct([...orderedLimitsOf(ast).flatMap(timesBeside), ...seeds.numbers, ...NUMBERS, MAX_TIMESTAMP])
    .filter(Number.isInteger)
    .filter(isTimestamp)
    .map((time) => new Date(time))

const BYTES = rangeOf(256)

const byteArraysOf = (ast: SchemaAST.Declaration, { lengths }: Making): Values =>
  listsOf(BYTES, distinct([...lengths, ...lengthLimitsOf(ast)]))
    .map((bytes) => Uint8Array.from(bytes.filter(Predicate.isNumber)))

const annotationOf = (ast: SchemaAST.Declaration, key: string): unknown => ast.annotations?.[key]

type MakesLink = (input: unknown) => SchemaAST.Link

const makesLink = (annotation: unknown): annotation is MakesLink => Predicate.isFunction(annotation)

const linkOf = (ast: SchemaAST.Declaration): ReadonlyArray<SchemaAST.Link> => {
  const typeParameters = ast.typeParameters.map((parameter) => S.make<S.Top>(SchemaAST.toType(parameter)))
  return [
    ...[annotationOf(ast, 'toCodecArbitrary')].filter(makesLink).map((link) => () =>
      link({ typeParameters, constraint: undefined })
    ),
    ...[annotationOf(ast, 'toCodec')].filter(makesLink).map((link) => () => link(typeParameters)),
  ].slice(0, 1).map((link) => link())
}

const valuesThrough = (ast: SchemaAST.Declaration, { to, transformation }: SchemaAST.Link, making: Making): Values => {
  if (transformation._tag !== 'Transformation') return []
  const from = SchemaAST.toType(to)
  const decode = S.decodeUnknownExit(
    S.make<S.Codec<unknown>>(SchemaAST.decodeTo(from, SchemaAST.toType(ast), transformation)),
  )
  return making.valuesOf(from).flatMap((value) => successOf(decode(value)))
}

const linkedOf = (ast: SchemaAST.Declaration, making: Making): Values =>
  linkOf(ast).flatMap((link) => valuesThrough(ast, link, making))

const representationOf = (ast: SchemaAST.Declaration): unknown => {
  const representation = annotationOf(ast, 'representation')
  return Predicate.hasProperty(representation, 'id') ? representation.id : undefined
}

const declaredOf = (ast: SchemaAST.Declaration, making: Making): Values =>
  Match.value(representationOf(ast)).pipe(
    Match.when('effect/schema/Date', () => datesOf(ast, making)),
    Match.when('effect/schema/Uint8Array', () => byteArraysOf(ast, making)),
    Match.orElse(() => linkedOf(ast, making)),
  )

const candidatesOf = (ast: SchemaAST.AST, making: Making): Values =>
  Match.value(ast).pipe(
    Match.tag('Number', (): Values =>
      distinct([
        ...orderedLimitsOf(ast).filter(Predicate.isNumber).flatMap(besideNumber),
        ...NUMBERS,
        ...making.seeds.numbers,
      ])),
    Match.tag('BigInt', (): Values =>
      distinct([
        ...orderedLimitsOf(ast).filter(Predicate.isBigInt).flatMap(besideBigInt),
        ...BIGINTS,
        ...making.seeds.bigints,
      ])),
    Match.tag('String', (): Values => distinct([...lengthLimitsOf(ast).map(textOfLength), ...making.seeds.strings])),
    Match.tag('Union', ({ types }) => interleaved(types.map(making.valuesOf))),
    Match.tag('Objects', (objects) => structsOf(objects, making)),
    Match.tag('Arrays', (arrays) => arraysOf(arrays, making)),
    Match.tag('Declaration', (declaration) => declaredOf(declaration, making)),
    Match.orElse((): Values => []),
  )

const takesExactlyOneMember = (ast: SchemaAST.AST): boolean =>
  Match.value(ast).pipe(
    Match.tag('Union', ({ options }) => options?.mode === 'oneOf'),
    Match.orElse(() => false),
  )

const acceptedBy = (ast: SchemaAST.AST): Accepts =>
  anyOf([SchemaAST.isDeclaration(ast), takesExactlyOneMember(ast)]) ? acceptsOf(ast) : checkedBy(ast)

const fixedOf = (ast: SchemaAST.AST, making: Making): Values => {
  const accepted = candidatesOf(ast, making).filter(acceptedBy(ast))
  return anyOf([isDeclaredByHand(ast), accepted.length < FEW_VALUES])
    ? [...accepted, ...sampleOf(ast)]
    : accepted
}

const memberCountOf = (ast: SchemaAST.AST): number => SchemaAST.isUnion(ast) ? ast.types.length : 0

const fewOf = (ast: SchemaAST.AST, values: Values): Values => values.slice(0, Math.max(FEW_VALUES, memberCountOf(ast)))

const fewOfTestedAlone = (ast: SchemaAST.AST, values: Values): Values =>
  canBreakAlone(ast) ? fewOf(ast, values) : values

const isPrimitive = (ast: SchemaAST.AST): boolean =>
  anyOf([SchemaAST.isString(ast), SchemaAST.isNumber(ast), SchemaAST.isBigInt(ast)])

const fewOfStructuresTestedAlone = (ast: SchemaAST.AST, values: Values): Values =>
  isPrimitive(ast) ? values : fewOfTestedAlone(ast, values)

const generatorOf = (
  seeds: Seeds,
  lengths: ReadonlyArray<number>,
  takenInside: (ast: SchemaAST.AST, values: Values) => Values,
): ValuesOf => {
  const known = new Map<SchemaAST.AST, Values>()
  const valuesOf: ValuesOf = (ast) => {
    const found = known.get(ast) ?? Option.getOrElse(everyValueOf(ast), () => fixedOf(ast, making))
    known.set(ast, found)
    return found
  }
  const making: Making = { seeds, lengths, valuesOf, insideOf: (ast) => takenInside(ast, valuesOf(ast)) }
  return valuesOf
}

export const fixedValuesOf = (constants: LawConstants) => {
  const seeds = seedsOf(constants)
  const shortLengths = LENGTHS.filter(isShort)
  const generators = {
    none: generatorOf(seedsOf([]), shortLengths, fewOf),
    choice: generatorOf(seedsOfAChoice(constants), shortLengths, fewOfStructuresTestedAlone),
    check: generatorOf(seeds, shortLengths, fewOfTestedAlone),
    transformation: generatorOf(seeds, distinct([...LENGTHS, ...seeds.lengths]), (_, values) => values),
  } satisfies Record<OwnCode, ValuesOf>
  return <A>(schema: S.Schema<A>, ownCode: OwnCode): ReadonlyArray<A> =>
    generators[ownCode](schema.ast).filter(S.is(schema))
}
