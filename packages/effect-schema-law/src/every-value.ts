import { Match, Option, Predicate, SchemaAST } from 'effect'
import { allOf, anyOf, rangeOf, type Values } from './lists.js'
import { checkedBy, limitsOf } from './schema-limits.js'

const EVERY_VALUE_LIMIT = 4096

const isFew = (total: number): boolean => allOf([total > 0, total <= EVERY_VALUE_LIMIT])

const rowsOf = (lists: ReadonlyArray<Values>): ReadonlyArray<Values> =>
  lists.reduce<ReadonlyArray<Values>>(
    (rows, list) => rows.flatMap((row) => list.map((value) => [...row, value])),
    [[]],
  )

const everyRow = (lists: ReadonlyArray<Values>): Option.Option<ReadonlyArray<Values>> =>
  Option.some(lists).pipe(
    Option.filter(() => isFew(lists.reduce((product, list) => product * list.length, 1))),
    Option.map(rowsOf),
  )

const ABSENT: unique symbol = Symbol('absent')

const everyField = ({ type }: SchemaAST.PropertySignature): Option.Option<Values> =>
  everyValueOf(type).pipe(
    Option.map((values) => SchemaAST.isOptional(type) ? [...values, ABSENT] : values),
  )

const everyStruct = (ast: SchemaAST.Objects): Option.Option<Values> => {
  const structOf = (row: Values): unknown =>
    Object.fromEntries(
      ast.propertySignatures.map(({ name }, index) => [name, row[index]] as const).filter(([, value]) =>
        value !== ABSENT
      ),
    )
  return Option.all(ast.propertySignatures.map(everyField)).pipe(
    Option.filter(() => ast.indexSignatures.length === 0),
    Option.flatMap(everyRow),
    Option.map((rows) => rows.map(structOf)),
  )
}

const hasFixedLength = (ast: SchemaAST.Arrays): boolean =>
  !anyOf([ast.rest.length > 0, ast.elements.some(SchemaAST.isOptional)])

const everyTuple = (ast: SchemaAST.Arrays): Option.Option<Values> =>
  Option.all(ast.elements.map(everyValueOf)).pipe(Option.filter(() => hasFixedLength(ast)), Option.flatMap(everyRow))

const everyMember = (ast: SchemaAST.Union): Option.Option<Values> =>
  Option.map(Option.all(ast.types.map(everyValueOf)), (members) => members.flat())

const everyInteger = (ast: SchemaAST.Number): Option.Option<Values> => {
  const limits = limitsOf(ast)
  const first = Math.ceil(Math.max(...limits.map(({ minimum }) => minimum).filter(Predicate.isNumber)))
  const last = Math.floor(Math.min(...limits.map(({ maximum }) => maximum).filter(Predicate.isNumber)))
  return Option.some(last - first + 1).pipe(
    Option.filter((total) => allOf([isFew(total), limits.some(({ number }) => number === 'integer')])),
    Option.map((total) => rangeOf(total).map((index) => first + index)),
  )
}

const everyUnchecked = (ast: SchemaAST.AST): Option.Option<Values> =>
  Match.value(ast).pipe(
    Match.tag('Boolean', () => Option.some<Values>([true, false])),
    Match.tag('Null', () => Option.some<Values>([null])),
    Match.tag('Undefined', 'Void', () => Option.some<Values>([undefined])),
    Match.tag('Literal', ({ literal }) => Option.some<Values>([literal])),
    Match.tag('UniqueSymbol', ({ symbol }) => Option.some<Values>([symbol])),
    Match.tag('Enum', ({ enums }) => Option.some<Values>(enums.map(([, value]) => value))),
    Match.tag('Number', everyInteger),
    Match.tag('Union', everyMember),
    Match.tag('Objects', everyStruct),
    Match.tag('Arrays', everyTuple),
    Match.orElse(() => Option.none<Values>()),
  )

export const everyValueOf = (ast: SchemaAST.AST): Option.Option<Values> =>
  everyUnchecked(ast).pipe(
    Option.filter((values) => isFew(values.length)),
    Option.map((values) => values.filter(checkedBy(ast))),
  )
