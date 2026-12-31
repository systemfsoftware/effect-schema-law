import { Predicate, Schema as S, SchemaAST } from 'effect'
import { present, type Values } from './lists.js'
import { lengthsBeside } from './primitive-values.js'

type Limits = S.Annotations.ToArbitrary.FilterConstraint<unknown>

type Check = SchemaAST.Check<unknown>

const checksWithin = (check: Check): ReadonlyArray<Check> => check._tag === 'FilterGroup' ? check.checks : []

const limitsOfCheck = (check: Check): ReadonlyArray<Limits> => [
  ...present(check.annotations?.['arbitraryConstraint']),
  ...checksWithin(check).flatMap(limitsOfCheck),
]

export const limitsOf = (ast: SchemaAST.AST): ReadonlyArray<Limits> => (ast.checks ?? []).flatMap(limitsOfCheck)

export const orderedLimitsOf = (ast: SchemaAST.AST): Values =>
  limitsOf(ast).flatMap(({ minimum, maximum }) => [minimum, maximum])

export const lengthLimitsOf = (ast: SchemaAST.AST): ReadonlyArray<number> =>
  lengthsBeside(
    limitsOf(ast).flatMap(({ minLength, maxLength }) => [minLength, maxLength]).filter(Predicate.isNumber),
  )

export type Accepts = (value: unknown) => boolean

export const acceptsOf = (ast: SchemaAST.AST): Accepts => S.is(S.make<S.Top>(ast))

export const checkedBy = (ast: SchemaAST.AST): Accepts => ast.checks === undefined ? () => true : acceptsOf(ast)
