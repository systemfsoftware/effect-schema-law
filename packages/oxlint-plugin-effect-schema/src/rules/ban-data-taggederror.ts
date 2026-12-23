import { defineRule } from '@oxlint/plugins'
import type { Context, ESTree } from '@oxlint/plugins'
import { DEFAULT_TAG, EXPECTED, fixFor, meta, NAME } from './ban-data-taggederror.config.js'
import { snippetOf } from './source-snippet.js'

export type Options = []

export type MessageIds = 'noDataTaggedError'

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/u

const tagOf = (node: ESTree.Node): string => {
  const argument = node.type === 'CallExpression' ? node.arguments[0] : undefined
  return argument?.type === 'Literal' && typeof argument.value === 'string' ? argument.value : DEFAULT_TAG
}

/** The class or const the error is bound to, else its tag when that can name a class. */
const classNameOf = (node: ESTree.Node, tag: string): string => {
  const parent = node.parent
  if (parent?.type === 'ClassDeclaration' && parent.id !== null) return parent.id.name
  if (parent?.type === 'VariableDeclarator' && parent.id.type === 'Identifier') return parent.id.name
  return IDENTIFIER.test(tag) ? tag : DEFAULT_TAG
}

export const banDataTaggedError = defineRule({
  meta,
  create(context: Context) {
    // Scope: a `.tst.ts` file is a type-test fixture that must contain no runtime
    // values — its rejection probes (e.g. a non-Schema `Data.TaggedError` value used
    // to prove a Schema constructor rejects it) are the point of the file, not
    // authoring drift. The boundary is a property of what a type-test file *is*.
    if (context.filename.endsWith('.tst.ts')) return {}

    let dataImportSource: string | null = null
    let dataLocalName: string | null = null
    let hasLocalDataVariable = false

    const reportViolation = (node: ESTree.Node) => {
      const tag = tagOf(node)
      context.report({
        node,
        messageId: 'noDataTaggedError',
        data: {
          name: NAME,
          expected: EXPECTED,
          actual: snippetOf(context, node),
          fix: fixFor(classNameOf(node, tag), tag),
        },
      })
    }

    const isDataTaggedError = (node: ESTree.Node): boolean => {
      if (node.type !== 'MemberExpression') {
        return false
      }

      const { object, property } = node

      if (
        object.type === 'Identifier' &&
        (object.name === 'Data' || object.name === dataLocalName) &&
        property.type === 'Identifier' &&
        property.name === 'TaggedError'
      ) {
        return true
      }

      return false
    }

    const isEffectData = (): boolean => {
      if (hasLocalDataVariable) {
        return false
      }
      return dataImportSource === 'effect' || dataImportSource === null
    }

    return {
      ImportDeclaration(node: ESTree.ImportDeclaration) {
        const source: string = node.source.value

        for (const s of node.specifiers) {
          if (
            s.type === 'ImportSpecifier' &&
            s.imported.type === 'Identifier' &&
            s.imported.name === 'Data'
          ) {
            dataImportSource = source
            dataLocalName = s.local.name
            break
          }
        }
      },

      VariableDeclaration(node: ESTree.VariableDeclaration) {
        for (const decl of node.declarations) {
          if (
            decl.id.type === 'Identifier' &&
            decl.id.name === 'Data'
          ) {
            hasLocalDataVariable = true
            break
          }
        }
      },

      CallExpression(node: ESTree.CallExpression) {
        if (!isEffectData()) {
          return
        }

        const parent = node.parent

        // Skip if handled by ClassDeclaration (pattern: class X extends Data.TaggedError('N') {})
        if (parent && parent.type === 'ClassDeclaration') {
          return
        }

        const { callee } = node

        if (isDataTaggedError(callee)) {
          reportViolation(node)
        }
      },

      ClassDeclaration(node: ESTree.Class) {
        if (!isEffectData()) {
          return
        }

        if (!node.superClass) {
          return
        }

        // Handle: extends Data.TaggedError('N') or extends Data.TaggedError('N')<Type>
        if (node.superClass.type === 'CallExpression') {
          if (isDataTaggedError(node.superClass.callee)) {
            reportViolation(node.superClass)
          }
        }
      },

      MemberExpression(node: ESTree.MemberExpression) {
        if (!isDataTaggedError(node)) {
          return
        }

        if (!isEffectData()) {
          return
        }

        const parent = node.parent

        if (parent && parent.type === 'CallExpression' && parent.callee === node) {
          return
        }

        if (parent && parent.type === 'MemberExpression') {
          return
        }

        reportViolation(node)
      },
    }
  },
})
