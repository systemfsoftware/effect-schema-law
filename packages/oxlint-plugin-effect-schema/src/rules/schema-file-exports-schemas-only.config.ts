/** Any stem, then `.schema.ts` — the schema-file pattern `schema-declaration-location` keys on. */
export const SCHEMA_FILE_SUFFIX = '.schema.ts' as const

export const MESSAGE = '{{name}} is forbidden. Expected: {{expected}}. Actual: {{actual}}. Fix: {{fix}}.' as const

export const exportNameFor = (name: string | null): string => name === null ? 'This export' : `Export ${name}`

export const DEFAULT_EXPORT_NAME = 'default' as const

const subjectOf = (name: string | null): string => name === null || name === DEFAULT_EXPORT_NAME ? 'it' : name

const constNameOf = (name: string | null): string => name === null || name === DEFAULT_EXPORT_NAME ? 'operation' : name

export const CODEC_EXPORT_EXPECTED = 'only the schema here, with callers building the codec from it' as const

export const CODEC_EXPORT_ACTUAL = 'a value built by encoding, decoding or deriving from a schema' as const

export const codecFixFor = (name: string | null): string =>
  `delete ${subjectOf(name)} and build it where it is used, e.g. S.decodeUnknownSync(MySchema)(input)`

export const NON_SCHEMA_EXPORT_EXPECTED =
  'a schema, a type, a Symbol.for(...) type id, or a function or value typed with a type declared in this file' as const

export const NON_SCHEMA_EXPORT_ACTUAL = 'a value that is not a schema and names no type declared in this file' as const

export const nonSchemaFixFor = (name: string | null): string =>
  `move ${
    subjectOf(name)
  } to the module that uses it. If it works on a type this file declares, name that type in its annotation, e.g. (self: MyType) => MyType`

export const MISSING_ANNOTATION_EXPORT_EXPECTED =
  'written parameter and return types that name a type declared in this file' as const

export const MISSING_ANNOTATION_EXPORT_ACTUAL = 'no type annotation' as const

export const missingAnnotationFixFor = (name: string | null): string =>
  `export const ${constNameOf(name)}: (self: MyType) => MyType = (self) => { ... }, where this file declares MyType`

export const EFFECT_CARRIER_EXPORT_EXPECTED = 'functions that return plain data' as const

export const EFFECT_CARRIER_EXPORT_ACTUAL = 'a declared return type of Effect, Stream or Layer' as const

export const effectCarrierFixFor = (name: string | null): string =>
  `move ${subjectOf(name)} to the *.service.ts, *.handle.ts or *.workflow.ts file that runs it`

export const reexportNameFor = (origin: string): string => `Re-export of ${origin}`

export const REEXPORT_EXPECTED = 'only exports of what this file declares' as const

export const REEXPORT_ACTUAL = 'an export of something declared in another module' as const

export const REEXPORT_FIX = 'delete the re-export and import from the module that declares it' as const

export const meta = {
  type: 'problem',
  docs: {
    description:
      'A *.schema.ts file may export only the schema declarations it holds (a module-scope class extending a Schema factory, or a module-scope const initialized to a Schema.* combinator), the type vocabulary those schemas are built from (type aliases, interfaces, enums, type-only namespaces), the type-identity symbols that name a type at runtime (a const initialized to Symbol.for(<literal>) or Symbol(<literal>)), and operations homed by a same-file type: a function, or a const whose declarator type annotation is a function type or a type literal of call signatures (the `dual` shape pipeable operations wear), whose declared parameter or return type annotation names one of those same-file types, and whose return type names no Effect, Stream or Layer carrier. A const whose declarator annotation names one of those same-file types is data of that type and is admitted the same way, while an annotation rooted at a foreign type or naming a carrier still refuses. A same-file read follows the annotation through a union or intersection member, a type predicate target, a type parameter extends constraint, and a readonly array element; a union or intersection member that is an Effect, Stream or Layer carrier still refuses. An operation that declares no annotation — a function with none, or a call-initialized const with none — is refused — annotations are how the operation names the type it serves. A function returning an Effect carrier is refused — that live computation belongs to a handle, service or workflow. A function over bare primitives only is refused with a fix that names branding the value. An exported const that applies a schema through a use combinator (S.encodeSync, S.decodeSync, S.decodeUnknownSync, Arbitrary.schema, ...) is a codec built in the wrong home — the schema file declares the schema and the caller applies it — and every re-export form is banned, because the schema file is a declaration locus, not a re-routing hub.',
  },
  schema: [],
  messages: {
    codecExport: MESSAGE,
    nonSchemaExport: MESSAGE,
    missingAnnotationExport: MESSAGE,
    effectCarrierExport: MESSAGE,
    reexportFromSchemaFile: MESSAGE,
  },
} as const
