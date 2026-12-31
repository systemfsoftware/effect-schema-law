import { Match, SchemaAST } from 'effect'
import { isEncoded, onlyBuildsAClass } from './encodings.js'
import { allOf, anyOf } from './lists.js'

type Kind =
  | 'anything'
  | 'string'
  | 'number'
  | 'bigint'
  | 'boolean'
  | 'symbol'
  | 'null'
  | 'undefined'
  | 'object'
  | 'array'

const kindOfLiteral = (literal: SchemaAST.LiteralValue): Kind =>
  Match.value(literal).pipe(
    Match.when(Match.string, (): Kind => 'string'),
    Match.when(Match.number, (): Kind => 'number'),
    Match.when(Match.bigint, (): Kind => 'bigint'),
    Match.when(Match.boolean, (): Kind => 'boolean'),
    Match.exhaustive,
  )

const hasFields = (ast: SchemaAST.Objects): boolean => ast.propertySignatures.length + ast.indexSignatures.length > 0

const kindOf = (ast: SchemaAST.AST): Kind =>
  Match.value(ast).pipe(
    Match.tag('String', 'TemplateLiteral', (): Kind => 'string'),
    Match.tag('Number', (): Kind => 'number'),
    Match.tag('BigInt', (): Kind => 'bigint'),
    Match.tag('Boolean', (): Kind => 'boolean'),
    Match.tag('Symbol', 'UniqueSymbol', (): Kind => 'symbol'),
    Match.tag('Null', (): Kind => 'null'),
    Match.tag('Undefined', 'Void', (): Kind => 'undefined'),
    Match.tag('Literal', ({ literal }) => kindOfLiteral(literal)),
    Match.tag('Arrays', (): Kind => 'array'),
    Match.tag('Objects', (objects): Kind => hasFields(objects) ? 'object' : 'anything'),
    Match.orElse((): Kind => 'anything'),
  )

const haveOtherKinds = (left: SchemaAST.AST, right: SchemaAST.AST): boolean => {
  const kinds = [kindOf(left), kindOf(right)]
  return allOf([kinds[0] !== kinds[1], !kinds.includes('anything')])
}

const areOtherLiterals = (left: SchemaAST.AST, right: SchemaAST.AST): boolean =>
  [left].filter(SchemaAST.isLiteral).some(({ literal }) =>
    [right].filter(SchemaAST.isLiteral).some((other) => other.literal !== literal)
  )

const isRequired = (type: SchemaAST.AST): boolean => !anyOf([SchemaAST.isOptional(type), isEncoded(type)])

const requiredOf = (ast: SchemaAST.Objects): ReadonlyArray<SchemaAST.PropertySignature> =>
  ast.propertySignatures.filter(({ type }) => isRequired(type))

const neverHolds = (ast: SchemaAST.Objects, name: PropertyKey): boolean =>
  allOf([ast.indexSignatures.length === 0, !ast.propertySignatures.some((field) => field.name === name)])

const requiresWhatTheOtherLacks = (left: SchemaAST.Objects, right: SchemaAST.Objects): boolean =>
  requiredOf(left).some(({ name }) => neverHolds(right, name))

const requireOtherValues = (left: SchemaAST.Objects, right: SchemaAST.Objects): boolean =>
  requiredOf(left).some(({ name, type }) =>
    requiredOf(right).some((field) => field.name === name && neverAcceptTheSameValue(type, field.type))
  )

const areOtherStructs = (left: SchemaAST.AST, right: SchemaAST.AST): boolean =>
  [left].filter(SchemaAST.isObjects).some((one) =>
    [right].filter(SchemaAST.isObjects).some((other) =>
      anyOf([
        allOf([requiresWhatTheOtherLacks(one, other), requiresWhatTheOtherLacks(other, one)]),
        requireOtherValues(one, other),
      ])
    )
  )

const startWithOtherItems = (left: SchemaAST.AST, right: SchemaAST.AST): boolean =>
  [left].filter(SchemaAST.isArrays).some((one) =>
    [right].filter(SchemaAST.isArrays).some((other) =>
      one.elements.some((item, index) =>
        other.elements.slice(index, index + 1).some((otherItem) =>
          [item, otherItem].every(isRequired) && neverAcceptTheSameValue(item, otherItem)
        )
      )
    )
  )

const fieldsOfAClass = (ast: SchemaAST.AST): SchemaAST.AST =>
  [ast].filter(SchemaAST.isDeclaration).filter(onlyBuildsAClass).flatMap(({ typeParameters }) => typeParameters)[0] ??
    ast

const areApart = (left: SchemaAST.AST, right: SchemaAST.AST): boolean =>
  ![left, right].some(isEncoded) &&
  [haveOtherKinds, areOtherLiterals, areOtherStructs, startWithOtherItems].some((differ) =>
    differ(fieldsOfAClass(left), fieldsOfAClass(right))
  )

const membersWithin = (ast: SchemaAST.AST): ReadonlyArray<SchemaAST.AST> => {
  const nested = [ast].filter(SchemaAST.isUnion).filter((union) => !isEncoded(union)).flatMap(({ types }) => types)
  return nested.length > 0 ? nested.flatMap(membersWithin) : [ast]
}

const neverAcceptTheSameValue = (left: SchemaAST.AST, right: SchemaAST.AST): boolean =>
  membersWithin(left).every((one) => membersWithin(right).every((other) => areApart(one, other)))

const canBeConfused = (left: SchemaAST.AST, right: SchemaAST.AST): boolean =>
  membersWithin(left).some((one) =>
    membersWithin(right).filter((other) => other !== one).some((other) => !areApart(one, other))
  )

export const confusableMembersOf = ({ types }: SchemaAST.Union): ReadonlyArray<SchemaAST.AST> =>
  types.filter((member, index) => types.some((other, at) => at !== index && canBeConfused(member, other)))
