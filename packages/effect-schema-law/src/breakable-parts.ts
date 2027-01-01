import { Match, Schema as S, SchemaAST } from 'effect'
import { codecItOnlyRechecks, onlyBuildsAClass, transforms } from './encodings.js'
import { allOf, anyOf } from './lists.js'
import { confusableMembersOf } from './union-members.js'

export type OwnCode = 'none' | 'choice' | 'check' | 'transformation'

export interface Trial {
  readonly source: S.Codec<unknown>
  readonly returnedAs: S.Codec<unknown>
  readonly ownCode: OwnCode
}

export interface BreakablePart {
  readonly path: string
  readonly schema: S.Codec<unknown>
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

const codecsOf = (ast: SchemaAST.Declaration): ReadonlyArray<SchemaAST.AST> => {
  const rechecked = codecItOnlyRechecks(ast)
  return rechecked.length > 0 ? rechecked : ast.typeParameters
}

const childrenOf = (ast: SchemaAST.AST, path: string): ReadonlyArray<Child> =>
  Match.value(ast).pipe(
    Match.tag('Suspend', ({ thunk }) => [childAt(path)(thunk())]),
    Match.tag('Union', ({ types }) => types.map(childAt(path))),
    Match.tag('Declaration', (declaration) => codecsOf(declaration).map(childAt(path))),
    Match.tag('Objects', (objects) => fieldsOf(objects, path)),
    Match.tag('Arrays', (arrays) => elementsOf(arrays, path)),
    Match.orElse((): ReadonlyArray<Child> => []),
  )

const choosesByValue = (ast: SchemaAST.AST): boolean => SchemaAST.isUnion(ast) && confusableMembersOf(ast).length > 0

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
  [SchemaAST.isUnion, SchemaAST.isDeclaration].some((isKind) => isKind(ast)) || ownCodeOf(ast) !== 'none'

interface Source {
  readonly ast: SchemaAST.AST
  readonly ownCode: OwnCode
}

const membersOf = (union: SchemaAST.Union, ownCode: OwnCode): ReadonlyArray<Source> => {
  const confusable = confusableMembersOf(union)
  return union.types.map((ast) => ({
    ast,
    ownCode: allOf([ownCode === 'choice', !confusable.includes(ast)]) ? 'none' : ownCode,
  }))
}

const sourcesOf = (ast: SchemaAST.AST): ReadonlyArray<Source> => {
  const ownCode = ownCodeOf(ast)
  return SchemaAST.isUnion(ast) ? membersOf(ast, ownCode) : [{ ast, ownCode }]
}

const trialsOf = (
  ast: SchemaAST.AST,
  placed: (codec: S.Codec<unknown>) => S.Codec<unknown>,
): ReadonlyArray<Trial> =>
  sourcesOf(ast).map((from) => {
    const source = codecOf(from.ast)
    return { source, returnedAs: placed(source), ownCode: from.ownCode }
  })

const partByItself = (path: string, ast: SchemaAST.AST): BreakablePart => ({
  path,
  schema: codecOf(ast),
  trials: trialsOf(ast, (codec) => codec),
  inputsFrom: (values) => values,
})

const partInField = (path: string, ast: SchemaAST.AST): BreakablePart => ({
  path,
  schema: S.Struct({ field: codecOf(ast) }),
  trials: trialsOf(ast, (codec) => S.Struct({ field: SchemaAST.isOptional(ast) ? S.optionalKey(codec) : codec })),
  inputsFrom: (values) => [
    ...values.map((field) => ({ field })),
    ...(SchemaAST.isOptional(ast) ? [{}] : []),
  ],
})

const partOf = ({ path, ast, keyCanBeMissing }: Child): BreakablePart =>
  keyCanBeMissing ? partInField(path, ast) : partByItself(path, ast)

const childrenTriedHere = ({ ast, path }: Child, elsewhere: ReadonlySet<SchemaAST.AST>): ReadonlyArray<Child> =>
  elsewhere.has(ast) ? [] : childrenOf(ast, path)

// Only a field can be tried with its key missing, so an optional one is tried here even when it is tested elsewhere.
const isTriedHere = (ast: SchemaAST.AST, elsewhere: ReadonlySet<SchemaAST.AST>): boolean =>
  allOf([canBreakAlone(ast), anyOf([!elsewhere.has(ast), SchemaAST.isOptional(ast)])])

const partsWithin = (
  child: Child,
  seen: Set<SchemaAST.AST>,
  elsewhere: ReadonlySet<SchemaAST.AST>,
): ReadonlyArray<BreakablePart> => {
  if (seen.has(child.ast)) return []
  seen.add(child.ast)
  return [
    ...childrenTriedHere(child, elsewhere).flatMap((next) => partsWithin(next, seen, elsewhere)),
    ...[child].filter(({ ast }) => isTriedHere(ast, elsewhere)).map(partOf),
  ]
}

export const partsInnermostFirst = (
  schema: S.Top,
  testedElsewhere: ReadonlyArray<S.Top>,
): ReadonlyArray<BreakablePart> => {
  const seen = new Set([schema.ast])
  const elsewhere = new Set(testedElsewhere.map(({ ast }) => ast))
  return childrenOf(schema.ast, '').flatMap((child) => partsWithin(child, seen, elsewhere))
}

export const wholeOf = (schema: S.Top): BreakablePart => partByItself('', schema.ast)
