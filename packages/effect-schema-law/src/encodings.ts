import { Match, SchemaAST } from 'effect'
import { allOf, present } from './lists.js'

export const wrapsItsParameter = (ast: SchemaAST.Declaration): boolean =>
  present(ast.typeParameters[0]).some((parameter) => ast.encoding?.[0].to === parameter)

const changesNothing = ({ transformation }: SchemaAST.Link): boolean =>
  Match.value(transformation).pipe(
    Match.tag('Transformation', ({ decode, encode }) =>
      [decode, encode].every((getter) => getter._tag === 'Passthrough')),
    Match.orElse(() =>
      false
    ),
  )

const buildsAnInstance = (ast: SchemaAST.Declaration): boolean => {
  const links = ast.encoding ?? []
  return allOf([links.length === 1, !links.some(changesNothing), wrapsItsParameter(ast)])
}

export const onlyBuildsAClass = (ast: SchemaAST.AST): boolean =>
  Match.value(ast).pipe(
    Match.tag('Declaration', buildsAnInstance),
    Match.orElse(() => false),
  )

export const isEncoded = (ast: SchemaAST.AST): boolean => allOf([ast.encoding !== undefined, !onlyBuildsAClass(ast)])

export const codecItOnlyRechecks = (ast: SchemaAST.AST): ReadonlyArray<SchemaAST.AST> => {
  const [link, ...others] = ast.encoding ?? []
  return Match.value(ast).pipe(
    Match.tag('Declaration', ({ typeParameters }) =>
      present(link)
        .filter(changesNothing)
        .map(({ to }) => to)
        .filter((to) => allOf([others.length === 0, SchemaAST.toType(to) === typeParameters[0]]))),
    Match.orElse((): ReadonlyArray<SchemaAST.AST> => []),
  )
}

export const transforms = (ast: SchemaAST.AST): boolean =>
  allOf([isEncoded(ast), codecItOnlyRechecks(ast).length === 0])
