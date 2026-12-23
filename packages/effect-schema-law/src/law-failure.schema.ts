import { Schema } from 'effect'

/** The labelled values a law saw, in the order they are printed. */
const Observed = Schema.Array(Schema.Tuple([Schema.String, Schema.String]))

type Observed = typeof Observed.Type

interface Advice {
  readonly finding: string
  readonly expected: string
  readonly fix: string
}

const linesOf = (observed: Observed): ReadonlyArray<string> =>
  observed.map(([label, text]) => `  ${label}: ${text.replaceAll('\n', '\n    ')}`)

const reportOf = (law: string, advice: Advice, observed: Observed): string =>
  [
    `${law}: ${advice.finding}`,
    ...linesOf([...observed, ['expected', advice.expected], ['fix', advice.fix]]),
  ].join('\n')

export const LawBreachKind = Schema.Literals([
  'RoundTripChanged',
  'ReencodeChanged',
  'EncodeIssue',
  'DecodeIssue',
  'EqualityChanged',
  'DecodeUnstable',
  'EncodeUnstable',
  'NestingTooDeep',
  'NestingTooShallow',
  'VariantMissing',
  'DepthMeasureWrong',
  'RelationFalse',
])

export type LawBreachKind = typeof LawBreachKind.Type

const BREACH_ADVICE: Readonly<Record<LawBreachKind, Advice>> = {
  RoundTripChanged: {
    finding: 'decoding the encoded value returned a different value',
    expected: 'decoded equals input',
    fix:
      "make decode undo encode. If decode normalizes on purpose, accept only normalized values on the Type side, e.g. S.decodeTo(S.String.check(S.isTrimmed()), ...). If one direction is unsupported, use SchemaGetter.forbidden(() => 'reason') for it",
  },
  ReencodeChanged: {
    finding: 'encoding the decoded value gave a different encoded value',
    expected: 're-encoded equals encoded',
    fix:
      'make encode return the same output for equal values: remove clocks, counters, randomness and shared state from it',
  },
  EncodeIssue: {
    finding: 'encode failed on a value the schema accepts',
    expected: 'encode succeeds for every value of the Type side',
    fix:
      "handle this input in encode, or add a check on the Type side that rejects it. If encoding is unsupported, use SchemaGetter.forbidden(() => 'reason')",
  },
  DecodeIssue: {
    finding: 'decode rejected a value that encode produced',
    expected: 'decode accepts everything encode produces',
    fix: 'make encode produce a value that decode and the Encoded side accept, or make decode accept this one',
  },
  EqualityChanged: {
    finding: 'two values compare differently after the round trip',
    expected: 'the pair is equal after the round trip exactly when it was equal before',
    fix: "make the schema's equivalence symmetric and transitive",
  },
  DecodeUnstable: {
    finding: 'decoding the same input twice gave different results',
    expected: 'both results are equal',
    fix: 'remove clocks, counters, randomness and shared state from decode',
  },
  EncodeUnstable: {
    finding: 'encoding the same input twice gave different results',
    expected: 'both results are equal',
    fix: 'remove clocks, counters, randomness and shared state from encode',
  },
  NestingTooDeep: {
    finding: 'a generated value nests deeper than the recursion budget allows',
    expected: 'depth is at most the allowed depth',
    fix:
      'let each member add one object level per recursive step. If the schema overrides toCodecArbitrary, stop recursing at maxDepth',
  },
  NestingTooShallow: {
    finding: 'no generated value reached the depth the recursion budget asks for',
    expected: 'at least one value reaches the target depth',
    fix: 'loosen the checks that reject nested values, or set recursionBudget.maxDepth to 2 or less',
  },
  VariantMissing: {
    finding: 'some variants of the recursive union were never generated',
    expected: 'every variant appears at least once',
    fix:
      'loosen the checks on the missing variants, or give them a toCodecArbitrary. Delete a variant that no value can satisfy',
  },
  DepthMeasureWrong: {
    finding: 'the nesting depth of a generated value was measured wrongly',
    expected: 'wrapping a value in one object adds 1 to its depth',
    fix: 'nothing in your schema: report this output at https://github.com/systemfsoftware/effect-schema-law/issues',
  },
  RelationFalse: {
    finding: 'the property is false for this input',
    expected: 'the property holds for every input',
    fix: 'change the code under test so the property holds for this input',
  },
}

export class LawRefuted extends Schema.TaggedError<LawRefuted>()('LawRefuted', {
  law: Schema.String,
  kind: LawBreachKind,
  observed: Observed,
}) {
  override get message(): string {
    return reportOf(this.law, BREACH_ADVICE[this.kind], this.observed)
  }
}

export const LawDrawFailureKind = Schema.Literals(['NoGenerator', 'Exhausted'])

export type LawDrawFailureKind = typeof LawDrawFailureKind.Type

const DRAW_ADVICE: Readonly<Record<LawDrawFailureKind, Advice>> = {
  NoGenerator: {
    finding: 'no generator can be derived from this schema',
    expected: 'a schema that Arbitrary.schema(schema) accepts',
    fix:
      'give each declaration without a generator one: S.declare(isUrl, { toCodecArbitrary: () => S.link<URL>()(Source, { decode, encode }) })',
  },
  Exhausted: {
    finding: "the schema's checks rejected too many generated values",
    expected: 'most generated values pass the checks',
    fix:
      'tell the generator what the check accepts: S.makeFilter((text: string) => text.length > 0, { arbitraryConstraint: { minLength: 1 } })',
  },
}

export class LawDrawFailed extends Schema.TaggedError<LawDrawFailed>()('LawDrawFailed', {
  law: Schema.String,
  kind: LawDrawFailureKind,
  detail: Schema.String,
}) {
  override get message(): string {
    return reportOf(this.law, DRAW_ADVICE[this.kind], [['detail', this.detail]])
  }
}

/** A defect one side of a codec raised, before the law that ran it is known. */
export class CodecDefect extends Schema.TaggedError<CodecDefect>()('CodecDefect', {
  step: Schema.Literals(['encode', 'decode']),
  cause: Schema.Unknown,
}) {
  override get message(): string {
    return `${this.step} raised ${String(this.cause)}`
  }
}

export const LawErrorKind = Schema.Literals(['Threw', 'Asynchronous'])

export type LawErrorKind = typeof LawErrorKind.Type

const ERROR_ADVICE: Readonly<Record<LawErrorKind, Advice>> = {
  Threw: {
    finding: 'the codec threw',
    expected: 'the codec returns a value or fails with a schema issue',
    fix:
      "fail instead of throwing: SchemaGetter.transformEffect(() => Effect.fail(new SchemaIssue.InvalidValue({ message: 'reason' })))",
  },
  Asynchronous: {
    finding: 'the codec is asynchronous, and generated laws only run synchronous codecs',
    expected: 'encode and decode finish synchronously',
    fix:
      'move the async work (Effect.promise, Effect.sleep) out of the codec, or keep this schema out of ruleOfSchemas and test it with S.decodeUnknownEffect',
  },
}

export class LawErred extends Schema.TaggedError<LawErred>()('LawErred', {
  law: Schema.String,
  kind: LawErrorKind,
  observed: Observed,
  cause: Schema.Unknown,
}) {
  override get message(): string {
    return reportOf(this.law, ERROR_ADVICE[this.kind], this.observed)
  }
}

export type LawFailure = LawRefuted | LawDrawFailed | LawErred
