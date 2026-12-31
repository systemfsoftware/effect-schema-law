import { Match, Schema as S, SchemaAST } from 'effect'
import { allOf, anyOf, present } from './lists.js'

export interface Trial {
  readonly source: S.Codec<unknown>
  readonly returnedAs: S.Codec<unknown>
}

export type OwnCode = 'none' | 'check' | 'transformation'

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

const checkCodeOf = (ast: SchemaAST.AST): OwnCode => ast.checks === undefined ? 'none' : 'check'

const ownCodeOf = (ast: SchemaAST.AST): OwnCode => transforms(ast) ? 'transformation' : checkCodeOf(ast)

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
