/** The submodule a namespace import binds the schema vocabulary from. */
export const SCHEMA_MODULE_SOURCE = 'effect/Schema' as const

export const SCHEMA_FILE_SUFFIX = '.schema.ts' as const

/** A workflow file: one stem segment with no periods, then `.workflow.ts`. */
export const WORKFLOW_FILE_BASENAME = /^[^.]+\.workflow\.ts$/

export const isRuntimeCodeFile = (filename: string): boolean =>
  /(?:^|[\\/])src[\\/]/u.test(filename) || filename.endsWith('.test.ts')

export const MESSAGE = '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.' as const

/** `foo.service.ts` and `foo.test.ts` both belong beside `foo.schema.ts`. */
const schemaFileFor = (basename: string): string => `${basename.replace(/\..*$/u, '')}${SCHEMA_FILE_SUFFIX}`

const labelOf = (name: string): string => name === 'default' ? 'the default export' : name

export const nameFor = (name: string): string => `Declaring schema ${labelOf(name)} in this file`

export const EXPECTED =
  'module-scope schemas only in *.schema.ts files or in the <stem>.workflow.ts that owns them' as const

/**
 * The claim is scoped to what a single file can decide: a schema construction
 * reached from the imported vocabulary by a resolvable path within this file,
 * in a module-scope position that runs at import, must live in a sanctioned
 * file.
 */
export const actualFor = (name: string, basename: string): string =>
  `${labelOf(name)} is declared at module scope in ${basename}`

export const fixFor = (name: string, basename: string): string =>
  `move ${labelOf(name)} to ${
    schemaFileFor(basename)
  } (or the workflow that owns it) and import it. For a schema only tests use, move it to a *.fixture.ts or *.model.ts file under tests/`

export const unresolvedNameFor = (name: string): string => `An unreadable schema expression in ${labelOf(name)}`

/**
 * The one reported can't-decide, requiring positive evidence: a module-scope
 * member or call chain whose BASE positively resolves to the Schema
 * vocabulary — the `Schema` namespace, an alias of it, or a value the
 * classifier already labels `vocabulary` (a spread copy, an `Object.assign`
 * result, a coalesce with a vocabulary arm) — and whose member, key, or
 * intermediate hop alone could not be determined. There a schema IS being
 * produced; only the path cannot be named, which is the shape a smuggling
 * route needs. The message claims exactly this and nothing else.
 */
export const UNRESOLVED_EXPECTED = 'a Schema member written literally, e.g. S.Struct({ ... })' as const

export const UNRESOLVED_ACTUAL =
  'a Schema member reached through a computed key or an indirect step, so it may declare a schema here' as const

export const unresolvedFixFor = (name: string, basename: string): string =>
  `write the member literally (S.String, not S[key]), or move ${labelOf(name)} to ${schemaFileFor(basename)}`

/**
 * The rule's boundary, stated as a non-decision rather than silence: a value
 * whose relationship to the vocabulary cannot be established in this file —
 * a chain rooted in a binding of no vocabulary connection, a curried factory,
 * a call into another module, a parameter, or a value laundered out of the
 * file's resolvable reach — is whole-program dataflow a single-file lint rule
 * cannot decide. That surface is LEFT TO REVIEW, not claimed: the message
 * above never asserts it covers a chain whose base did not positively resolve
 * to the Schema vocabulary. Irresolution is not evidence; a report fires only
 * on a vocabulary base that is known.
 */

export const meta = {
  type: 'problem',
  docs: {
    description:
      'Module-scope Effect Schema declarations live only in *.schema.ts files (any stem, several per file) or in the <stem>.workflow.ts file that owns them.',
  },
  schema: [],
  messages: {
    schemaOutsideSchemaFile: MESSAGE,
    unresolvedSchemaChain: MESSAGE,
  },
} as const
