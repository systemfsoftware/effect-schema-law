import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { Schema as S } from 'effect'
import { ANONYMOUS_NAME, meta, nameFor, Options, type OptionsType, TAG_NAME } from './no-manual-tag-property.config.js'
import { snippetOf } from './source-snippet.js'

export type MessageIds = 'forbidden'

const isTagPropertyKey = (node: ESTree.Node): boolean => {
  if (node.type === 'Identifier') return node.name === TAG_NAME
  if (node.type === 'Literal') return node.value === TAG_NAME
  return false
}

const isTagParameter = (param: ESTree.Node): boolean => param.type === 'Identifier' && param.name === TAG_NAME

const isTagAssignmentPattern = (param: ESTree.Node): boolean =>
  param.type === 'AssignmentPattern' &&
  param.left.type === 'Identifier' &&
  param.left.name === TAG_NAME

interface TagDeclaration {
  readonly key: ESTree.Node
  readonly declaration: ESTree.Node
}

const findTagPropertyInClass = (cls: ESTree.Class): TagDeclaration | null => {
  for (const el of cls.body.body) {
    if (
      el.type === 'PropertyDefinition' &&
      !el.computed &&
      isTagPropertyKey(el.key)
    ) {
      return { key: el.key, declaration: el }
    }

    if (el.type === 'MethodDefinition') {
      for (const p of el.value.params) {
        if (p.type !== 'TSParameterProperty') continue
        if (isTagParameter(p.parameter) || isTagAssignmentPattern(p.parameter)) {
          return { key: p, declaration: p }
        }
      }
    }
  }
  return null
}

const getClassName = (node: ESTree.Class): string => node.id?.type === 'Identifier' ? node.id.name : ANONYMOUS_NAME

export const noManualTagProperty = defineRule({
  meta,
  create(context: Context) {
    const options: OptionsType = S.decodeUnknownSync(Options)(context.options[0] ?? {})
    const allow = new Set(options.allow.map((s) => s.toLowerCase()))

    const checkClass = (node: ESTree.Class) => {
      const tag = findTagPropertyInClass(node)
      if (tag === null) return
      const className = getClassName(node)
      if (allow.has(className.toLowerCase())) return

      context.report({
        node: tag.key,
        messageId: 'forbidden',
        data: {
          name: nameFor(className),
          expected: options.expected,
          actual: snippetOf(context, tag.declaration),
          fix: options.fix,
        },
      })
    }

    return {
      ClassDeclaration(node: ESTree.Class) {
        checkClass(node)
      },
      ClassExpression(node: ESTree.Class) {
        checkClass(node)
      },
    }
  },
})
