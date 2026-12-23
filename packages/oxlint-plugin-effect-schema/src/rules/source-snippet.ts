import type { Context, ESTree } from '@oxlint/plugins'

const MAX_SNIPPET = 60

/** The source of `node` on one line, cut to fit a one-line report. */
export const snippetOf = (context: Context, node: ESTree.Node): string => {
  const text = context.sourceCode.getText(node).replace(/\s+/gu, ' ').replace(/[;,]$/u, '')
  return text.length > MAX_SNIPPET ? `${text.slice(0, MAX_SNIPPET)}…` : text
}
