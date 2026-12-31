import { Match, Schema as S, SchemaAST } from 'effect'
import { allOf, anyOf, present } from './lists.js'

export interface Trial {
  readonly source: S.Codec<unknown>
  readonly returnedAs: S.Codec<unknown>
}

export type OwnCode = 'none' | 'choice' | 'check' | 'transformation'

export interface BreakablePart {
  readonly path: string
  readonly schema: S.Codec<unknown>
  readonly ownCode: OwnCode
  readonly trials: ReadonlyArray<Trial>
  readonly inputsFrom: (values: ReadonlyArray<unknown>) => ReadonlyArray<unknown>
}

interface Child {
  readonly path: string
  readonly ast: SchemaAST.AST
  readonly keyCanBeMissing: boolean
}

const codecOf = (ast: SchemaAST.AST): S.Codec<unknown> => S.make<S.Codec<unknown>>(ast)

const childAt = (path: string) => (ast: SchemaAST.AST): Child => ({ path, ast, keyCanBeMissing: false })

const fieldsOf = (ast: SchemaAST.Objects, path: string): ReadonlyArray<Child> => [
  ...ast.propertySignatures.map(({ name, type }) => ({
    path: `${path}.${String(name)}`,
    ast: type,
    keyCanBeMissing: true,
  })),
  ...ast.indexSignatures.map(({ type }) => type).map(childAt(`${path}[key]`)),
]

const elementsOf = (ast: SchemaAST.Arrays, path: string): ReadonlyArray<Child> => [
  ...ast.elements.map((type, index) => ({
    path: `${path}[${index}]`,
    ast: type,
    keyCanBeMissing: SchemaAST.isOptional(type),
  })),
  ...ast.rest.map(childAt(`${path}[]`)),
]

const childrenOf = (ast: SchemaAST.AST, path: string): ReadonlyArray<Child> =>
  Match.value(ast).pipe(
    Match.tag('Suspend', ({ thunk }) => [childAt(path)(thunk())]),
    Match.tag('Union', ({ types }) => types.map(childAt(path))),
    Match.tag('Declaration', ({ typeParameters }) => typeParameters.map(childAt(path))),
    Match.tag('Objects', (objects) => fieldsOf(objects, path)),
    Match.tag('Arrays', (arrays) => elementsOf(arrays, path)),
    Match.orElse((): ReadonlyArray<Child> => []),
  )

export const wrapsItsParameter = (ast: SchemaAST.Declaration): boolean =>
  present(ast.typeParameters[0]).some((parameter) => ast.encoding?.[0].to === parameter)

const onlyBuildsAClass = (ast: SchemaAST.AST): boolean =>
  Match.value(ast).pipe(
    Match.tag('Declaration', (declaration) => allOf([ast.encoding?.length === 1, wrapsItsParameter(declaration)])),
    Match.orElse(() => false),
  )

const transforms = (ast: SchemaAST.AST): boolean => allOf([ast.encoding !== undefined, !onlyBuildsAClass(ast)])

type Accepted = 'anything' | 'string' | 'number' | 'bigint' | 'boolean' | 'symbol' | 'null' | 'undefined' | 'object'

interface Member {
  readonly accepts: Accepted
  readonly literals: ReadonlyMap<PropertyKey, SchemaAST.LiteralValue>
}

const ITSELF: unique symbol = Symbol('itself')

const memberAccepting = (accepts: Accepted, literals: Member['literals'] = new Map()): Member => ({ accepts, literals })

const alwaysHoldsALiteral = (type: SchemaAST.AST): type is SchemaAST.Literal =>
  allOf([SchemaAST.isLiteral(type), !SchemaAST.isOptional(type), !transforms(type)])

const literalFieldsOf = (ast: SchemaAST.Objects): Member['literals'] =>
  new Map(
    ast.propertySignatures.flatMap(({ name, type }) =>
      [type].filter(alwaysHoldsALiteral).map(({ literal }) => [name, literal] as const)
    ),
  )

const literalAccepted = (literal: SchemaAST.LiteralValue): Accepted =>
  Match.value(literal).pipe(
    Match.when(Match.string, (): Accepted => 'string'),
    Match.when(Match.number, (): Accepted => 'number'),
    Match.when(Match.bigint, (): Accepted => 'bigint'),
    Match.when(Match.boolean, (): Accepted => 'boolean'),
    Match.exhaustive,
  )

const hasFields = (ast: SchemaAST.Objects): boolean => ast.propertySignatures.length + ast.indexSignatures.length > 0

const classMember = (ast: SchemaAST.Declaration): Member => {
  const [fields] = [ast].filter(onlyBuildsAClass).flatMap(({ typeParameters }) => typeParameters)
  return fields === undefined ? memberAccepting('anything') : memberOf(fields)
}

const untransformedMember = (ast: SchemaAST.AST): Member =>
  Match.value(ast).pipe(
    Match.tag('String', 'TemplateLiteral', () => memberAccepting('string')),
    Match.tag('Number', () => memberAccepting('number')),
    Match.tag('BigInt', () => memberAccepting('bigint')),
    Match.tag('Boolean', () => memberAccepting('boolean')),
    Match.tag('Symbol', 'UniqueSymbol', () => memberAccepting('symbol')),
    Match.tag('Null', () => memberAccepting('null')),
    Match.tag('Undefined', 'Void', () => memberAccepting('undefined')),
    Match.tag('Literal', ({ literal }) => memberAccepting(literalAccepted(literal), new Map([[ITSELF, literal]]))),
    Match.tag('Arrays', () => memberAccepting('object')),
    Match.tag('Objects', (objects) =>
      memberAccepting(hasFields(objects) ? 'object' : 'anything', literalFieldsOf(objects))),
    Match.tag('Declaration', classMember),
    Match.orElse(() =>
      memberAccepting('anything')
    ),
  )

const memberOf = (ast: SchemaAST.AST): Member =>
  transforms(ast) ? memberAccepting('anything') : untransformedMember(ast)

const acceptOtherTypes = (left: Member, right: Member): boolean =>
  allOf([left.accepts !== right.accepts, left.accepts !== 'anything', right.accepts !== 'anything'])

const holdOtherLiterals = (left: Member, right: Member): boolean =>
  [...left.literals].some(([name, literal]) => allOf([right.literals.has(name), right.literals.get(name) !== literal]))

const neverAcceptTheSameValue = (left: Member, right: Member): boolean =>
  anyOf([acceptOtherTypes(left, right), holdOtherLiterals(left, right)])

const everyPairIsApart = ({ types }: SchemaAST.Union): boolean => {
  const members = types.map(memberOf)
  return members.every((left, index) => members.slice(index + 1).every((right) => neverAcceptTheSameValue(left, right)))
}

const choosesByValue = (ast: SchemaAST.AST): boolean => SchemaAST.isUnion(ast) && !everyPairIsApart(ast)

const hasOwnEquivalence = (ast: SchemaAST.AST): boolean => ast.annotations?.['toEquivalence'] !== undefined

export const isDeclaredByHand = (ast: SchemaAST.AST): boolean => SchemaAST.isDeclaration(ast) && !onlyBuildsAClass(ast)

const isChecked = (ast: SchemaAST.AST): boolean =>
  anyOf([
    ast.checks !== undefined,
    isDeclaredByHand(ast),
    allOf([!SchemaAST.isDeclaration(ast), hasOwnEquivalence(ast)]),
  ])

const uncheckedCodeOf = (ast: SchemaAST.AST): OwnCode => choosesByValue(ast) ? 'choice' : 'none'

const untransformedCodeOf = (ast: SchemaAST.AST): OwnCode => isChecked(ast) ? 'check' : uncheckedCodeOf(ast)

const ownCodeOf = (ast: SchemaAST.AST): OwnCode => transforms(ast) ? 'transformation' : untransformedCodeOf(ast)

export const canBreakAlone = (ast: SchemaAST.AST): boolean =>
  anyOf([ownCodeOf(ast) !== 'none', SchemaAST.isUnion(ast), SchemaAST.isDeclaration(ast)])

const trialsOf = (
  ast: SchemaAST.AST,
  placed: (codec: S.Codec<unknown>) => S.Codec<unknown>,
): ReadonlyArray<Trial> =>
  (SchemaAST.isUnion(ast) ? ast.types : [ast]).map(codecOf).map((source) => ({ source, returnedAs: placed(source) }))

const partByItself = (path: string, ast: SchemaAST.AST): BreakablePart => ({
  path,
  schema: codecOf(ast),
  ownCode: ownCodeOf(ast),
  trials: trialsOf(ast, (codec) => codec),
  inputsFrom: (values) => values,
})

const partInField = (path: string, ast: SchemaAST.AST): BreakablePart => ({
  path,
  schema: S.Struct({ field: codecOf(ast) }),
  ownCode: ownCodeOf(ast),
  trials: trialsOf(ast, (codec) => S.Struct({ field: SchemaAST.isOptional(ast) ? S.optionalKey(codec) : codec })),
  inputsFrom: (values) => [
    ...values.map((field) => ({ field })),
    ...(SchemaAST.isOptional(ast) ? [{}] : []),
  ],
})

const partOf = ({ path, ast, keyCanBeMissing }: Child): BreakablePart =>
  keyCanBeMissing ? partInField(path, ast) : partByItself(path, ast)

const partsWithin = (child: Child, seen: Set<SchemaAST.AST>): ReadonlyArray<BreakablePart> => {
  if (seen.has(child.ast)) return []
  seen.add(child.ast)
  return [
    ...childrenOf(child.ast, child.path).flatMap((next) => partsWithin(next, seen)),
    ...[child].filter(({ ast }) => canBreakAlone(ast)).map(partOf),
  ]
}

export const partsInnermostFirst = (schema: S.Top): ReadonlyArray<BreakablePart> => {
  const seen = new Set([schema.ast])
  return childrenOf(schema.ast, '').flatMap((child) => partsWithin(child, seen))
}

export const wholeOf = (schema: S.Top): BreakablePart => partByItself('', schema.ast)
