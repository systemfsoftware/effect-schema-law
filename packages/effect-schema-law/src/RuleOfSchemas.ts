import { it } from '@systemfsoftware/vitest'
import {
  Effect,
  Equivalence,
  Match,
  Option,
  Predicate,
  Schema as S,
  SchemaAST,
  SchemaGetter,
  SchemaIssue,
} from 'effect'
import * as Arbitrary from 'effect/Arbitrary'
import { TestRunner } from 'vitest'
import { type BreakablePart, partsInnermostFirst, wholeOf } from './breakable-parts.js'
import { type CodecNonValue, type CodecStep, decodeStep, encodeStep } from './codec-step.js'
import { wrapsItsParameter } from './encodings.js'
import { fixedValuesOf } from './fixed-values.js'
import { LawDrawFailed, LawErred, LawRefuted } from './law-failure.schema.js'
import { allOf, anyOf, present } from './lists.js'
import type { LawConstants } from './primitive-values.js'
import {
  broken,
  type FixedInput,
  fixedProp,
  type FixedRound,
  instancedProp,
  LAW_MAX_SIZE,
  type LawBreach,
  type LawBroken,
  type LawVerdict,
  notRunProp,
  prop,
  runLaw,
  show,
  skipIfUninstanced,
} from './property.js'

/** What a full round trip of one `Type` value found. `back` is present only when the draw was an instance. */
type RoundTrip<A> =
  | { readonly holds: true; readonly instance: true; readonly back: A }
  | { readonly holds: true; readonly instance: false }
  | LawBroken

type HeldTrip<A> = Exclude<RoundTrip<A>, LawBroken>

type Seen = ReadonlyArray<readonly [label: string, text: () => string]>

const brokenBy = (kind: LawBreach['kind'], seen: Seen): LawBroken =>
  broken(kind, seen.map(([label, text]) => [label, text()]))

interface LawSubject<A, I> {
  readonly schema: S.Codec<A, I>
  readonly typeEq: Equivalence.Equivalence<A>
  readonly encodedEq: Equivalence.Equivalence<I>
}

const subjectOf = <A, I>(schema: S.Codec<A, I>): LawSubject<A, I> => ({
  schema,
  typeEq: S.toEquivalence(schema),
  encodedEq: S.toEquivalence(S.toEncoded(schema)),
})

const noRoundTrip = <A>(): RoundTrip<A> => ({ holds: true, instance: false })

const nonValueRoundTrip = <A>(
  step: CodecNonValue,
  kind: 'EncodeIssue' | 'DecodeIssue',
  seen: Seen,
): RoundTrip<A> => step._tag === 'Refused' ? noRoundTrip() : brokenBy(kind, [...seen, ['issue', () => step.issue]])

const showFailure = (step: CodecNonValue): string =>
  step._tag === 'Refused' ? 'refused (every issue is Forbidden)' : `failed: ${step.issue}`

const showStep = (step: CodecStep<unknown>): string => step._tag === 'Value' ? show(step.value) : showFailure(step)

const sameEncoded = <A, I>(subject: LawSubject<A, I>, reencoded: CodecStep<I>, encoded: I): boolean =>
  reencoded._tag === 'Value' ? subject.encodedEq(reencoded.value, encoded) : false

const reencodedRoundTrip = <A, I>(
  subject: LawSubject<A, I>,
  encoded: I,
  back: A,
  seen: Seen,
): RoundTrip<A> => {
  const reencoded = encodeStep(subject.schema)(back)
  return sameEncoded(subject, reencoded, encoded)
    ? { holds: true, instance: true, back }
    : brokenBy('ReencodeChanged', [...seen, ['re-encoded', () => showStep(reencoded)]])
}

const completedRoundTrip = <A, I>(
  subject: LawSubject<A, I>,
  value: A,
  encoded: I,
  back: A,
  seen: Seen,
): RoundTrip<A> => {
  const decoded: Seen = [...seen, ['decoded', () => show(back)]]
  return subject.typeEq(back, value)
    ? reencodedRoundTrip(subject, encoded, back, decoded)
    : brokenBy('RoundTripChanged', decoded)
}

const decodedRoundTrip = <A, I>(
  subject: LawSubject<A, I>,
  value: A,
  encoded: I,
  seen: Seen,
): RoundTrip<A> => {
  const decoded = decodeStep(subject.schema)(encoded)
  return decoded._tag === 'Value'
    ? completedRoundTrip(subject, value, encoded, decoded.value, seen)
    : nonValueRoundTrip(decoded, 'DecodeIssue', seen)
}

/** R5: encode `value` and decode what it produced; a refusal means the value has no round trip to state. */
const roundTripOf = <A, I>(subject: LawSubject<A, I>, value: A): RoundTrip<A> => {
  const input: Seen = [['input', () => show(value)]]
  const encoded = encodeStep(subject.schema)(value)
  return encoded._tag === 'Value'
    ? decodedRoundTrip(subject, value, encoded.value, [...input, ['encoded', () => show(encoded.value)]])
    : nonValueRoundTrip(encoded, 'EncodeIssue', input)
}

const backOption = <A>(trip: HeldTrip<A>): Option.Option<A> => trip.instance ? Option.some(trip.back) : Option.none()

const distinctnessBreach = <A, I>(
  subject: LawSubject<A, I>,
  left: HeldTrip<A>,
  right: HeldTrip<A>,
  value: A,
  twin: A,
): Option.Option<LawBroken> =>
  Option.all([backOption(left), backOption(right)]).pipe(
    Option.filter(([leftBack, rightBack]) => subject.typeEq(leftBack, rightBack) !== subject.typeEq(value, twin)),
    Option.map(([leftBack, rightBack]) =>
      broken('EqualityChanged', [
        ['first input', show(value)],
        ['second input', show(twin)],
        ['first decoded', show(leftBack)],
        ['second decoded', show(rightBack)],
      ])
    ),
  )

const encodeLawVerdict = <A, I>(subject: LawSubject<A, I>, refusalTitle: boolean, value: A): LawVerdict => {
  const trip = roundTripOf(subject, value)
  return trip.holds ? { holds: true, instance: anyOf([refusalTitle, trip.instance]) } : trip
}

const heldPairVerdict = <A, I>(
  subject: LawSubject<A, I>,
  refusalTitle: boolean,
  [value, twin]: readonly [A, A],
  left: HeldTrip<A>,
  right: HeldTrip<A>,
): LawVerdict =>
  Option.getOrElse(
    distinctnessBreach(subject, left, right, value, twin),
    (): LawVerdict => ({ holds: true, instance: anyOf([refusalTitle, left.instance, right.instance]) }),
  )

const pairAfterLeft = <A, I>(
  subject: LawSubject<A, I>,
  refusalTitle: boolean,
  pair: readonly [A, A],
  left: HeldTrip<A>,
): LawVerdict => {
  const right = roundTripOf(subject, pair[1])
  return right.holds ? heldPairVerdict(subject, refusalTitle, pair, left, right) : right
}

const pairLawVerdict = <A, I>(subject: LawSubject<A, I>, refusalTitle: boolean, value: A, twin: A): LawVerdict => {
  const left = roundTripOf(subject, value)
  return left.holds ? pairAfterLeft(subject, refusalTitle, [value, twin], left) : left
}

const unstable = (
  kind: 'DecodeUnstable' | 'EncodeUnstable',
  input: unknown,
  first: CodecStep<unknown>,
  second: CodecStep<unknown>,
): LawBroken => broken(kind, [['input', show(input)], ['first', showStep(first)], ['second', showStep(second)]])

const equalValues = <A>(first: A, second: CodecStep<A>, equal: Equivalence.Equivalence<A>): boolean =>
  second._tag === 'Value' ? equal(first, second.value) : false

const sameOutcome = <A>(
  first: CodecStep<A>,
  second: CodecStep<A>,
  equal: Equivalence.Equivalence<A>,
): boolean => first._tag === 'Value' ? equalValues(first.value, second, equal) : first._tag === second._tag

const decodedFrom = (input: unknown, verdict: LawVerdict): LawVerdict =>
  verdict.holds
    ? verdict
    : broken(verdict.breach.kind, [['decoded from', show(input)], ...verdict.breach.observed])

const acceptedVerdict = <A, I>(subject: LawSubject<A, I>, input: I, step: CodecStep<A>): LawVerdict =>
  step._tag === 'Value'
    ? decodedFrom(input, encodeLawVerdict(subject, true, step.value))
    : { holds: true, instance: false }

const decodeLawVerdict = <A, I>(subject: LawSubject<A, I>, input: I): LawVerdict => {
  const first = decodeStep(subject.schema)(input)
  const second = decodeStep(subject.schema)(input)
  return sameOutcome(first, second, subject.typeEq)
    ? acceptedVerdict(subject, input, first)
    : unstable('DecodeUnstable', input, first, second)
}

const encodeDeterminismVerdict = <A, I>(subject: LawSubject<A, I>, value: A): LawVerdict => {
  const first = encodeStep(subject.schema)(value)
  const second = encodeStep(subject.schema)(value)
  return sameOutcome(first, second, subject.encodedEq)
    ? { holds: true, instance: first._tag === 'Value' }
    : unstable('EncodeUnstable', value, first, second)
}

const SAMPLE_VALUES = 3

const SAMPLE_SEED = 0

interface Observation {
  readonly sampled: number
  readonly encodeRefusals: number
  readonly decodeRefusals: number
}

const NOTHING_SAMPLED: Observation = { sampled: 0, encodeRefusals: 0, decodeRefusals: 0 }

const sampleValuesOf = <A, I>(schema: S.Codec<A, I>): ReadonlyArray<A> => {
  const arbitrary = Arbitrary.schema(schema)
  const values: Array<A> = []
  for (let size = 0; size <= LAW_MAX_SIZE; size++) {
    values.push(...Effect.runSync(Arbitrary.sampleEffect(arbitrary, { count: SAMPLE_VALUES, seed: SAMPLE_SEED, size })))
  }
  return values
}

const decodeObservation = <A, I>(schema: S.Codec<A, I>, observed: Observation, encoded: I): Observation =>
  decodeStep(schema)(encoded)._tag === 'Refused'
    ? { ...observed, decodeRefusals: observed.decodeRefusals + 1 }
    : observed

const encodeObservation = (observed: Observation, refused: boolean): Observation =>
  refused ? { ...observed, encodeRefusals: observed.encodeRefusals + 1 } : observed

const valueObservation = <A, I>(schema: S.Codec<A, I>, observed: Observation, value: A): Observation => {
  const encoded = encodeStep(schema)(value)
  return encoded._tag === 'Value'
    ? decodeObservation(schema, observed, encoded.value)
    : encodeObservation(observed, encoded._tag === 'Refused')
}

const valuesObservation = <A, I>(schema: S.Codec<A, I>, values: ReadonlyArray<A>): Observation =>
  values.reduce<Observation>(
    (observed, value) => valueObservation(schema, observed, value),
    { ...NOTHING_SAMPLED, sampled: values.length },
  )

const observeOneWay = <A, I>(schema: S.Codec<A, I>): Observation => {
  try {
    return valuesObservation(schema, sampleValuesOf(schema))
  } catch {
    return NOTHING_SAMPLED
  }
}

const refusalObserved = (observation: Observation): boolean =>
  observation.encodeRefusals > 0 || observation.decodeRefusals > 0

const isFullyOneWay = (observation: Observation): boolean =>
  observation.sampled > 0 &&
  [observation.encodeRefusals, observation.decodeRefusals].includes(observation.sampled)

const SINGLE_ATOMS: ReadonlyArray<(ast: SchemaAST.AST) => boolean> = [
  SchemaAST.isLiteral,
  SchemaAST.isVoid,
  SchemaAST.isUndefined,
  SchemaAST.isNull,
  SchemaAST.isUniqueSymbol,
]

const isAtomicSingle = (ast: SchemaAST.AST): boolean => SINGLE_ATOMS.some((isAtom) => isAtom(ast))

const singleValueStep = (ast: SchemaAST.AST, path: Set<SchemaAST.AST>): boolean =>
  Match.value(ast).pipe(
    Match.when(SchemaAST.isSuspend, (suspend) => singleValueWithin(suspend.thunk(), path)),
    Match.when(SchemaAST.isUnion, (union) => singleUnionMember(union, path)),
    Match.when(SchemaAST.isObjects, (objects) => singleObject(objects, path)),
    Match.when(SchemaAST.isDeclaration, (declaration) => singleDeclaration(declaration, path)),
    Match.orElse(isAtomicSingle),
  )

const singleValueWithin = (ast: SchemaAST.AST, path: Set<SchemaAST.AST>): boolean => {
  if (path.has(ast)) return false
  path.add(ast)
  const verdict = singleValueStep(ast, path)
  path.delete(ast)
  return verdict
}

const onlyMember = (types: ReadonlyArray<SchemaAST.AST>): SchemaAST.AST | undefined => {
  const [only, ...rest] = types
  return rest.length === 0 ? only : undefined
}

const singleUnionMember = (ast: SchemaAST.Union, path: Set<SchemaAST.AST>): boolean => {
  const only = onlyMember(ast.types)
  return only === undefined ? false : singleValueWithin(only, path)
}

const everyFieldSingle = (ast: SchemaAST.Objects, path: Set<SchemaAST.AST>): boolean =>
  ast.propertySignatures.every(
    (signature) => !SchemaAST.isOptional(signature.type) && singleValueWithin(signature.type, path),
  )

const singleObject = (ast: SchemaAST.Objects, path: Set<SchemaAST.AST>): boolean =>
  ast.indexSignatures.length === 0 && everyFieldSingle(ast, path)

const everyParameterSingle = (ast: SchemaAST.Declaration, path: Set<SchemaAST.AST>): boolean =>
  ast.typeParameters.every((parameter) => singleValueWithin(parameter, path))

const singleDeclaration = (ast: SchemaAST.Declaration, path: Set<SchemaAST.AST>): boolean =>
  wrapsItsParameter(ast) && everyParameterSingle(ast, path)

const isSingleInhabitant = (ast: SchemaAST.AST): boolean => singleValueWithin(ast, new Set<SchemaAST.AST>())

export interface RuleOfSchemasOptions {
  readonly runs?: number | undefined
  readonly constants?: ReadonlyArray<number | bigint | string> | undefined
  readonly testedElsewhere?: ReadonlyArray<S.Top> | undefined
}

type FixedValuesOf = ReturnType<typeof fixedValuesOf>

interface RoundSubject {
  readonly subject: LawSubject<unknown, unknown>
  readonly values: ReadonlyArray<unknown>
}

const trialSubjectOf = (schema: S.Codec<unknown>, returnedAs: S.Codec<unknown>): LawSubject<unknown, unknown> => {
  const returnsAs = S.is(returnedAs)
  const equal = S.toEquivalence(returnedAs)
  return { ...subjectOf(schema), typeEq: (back, value) => returnsAs(back) && equal(back, value) }
}

const roundSubjectsOf = (
  { schema, trials, inputsFrom }: BreakablePart,
  valuesOf: FixedValuesOf,
): ReadonlyArray<RoundSubject> =>
  trials.map(({ source, returnedAs, ownCode }) => ({
    subject: trialSubjectOf(schema, returnedAs),
    values: inputsFrom(valuesOf(source, ownCode)).filter(S.is(schema)),
  }))

const encodeInputsOf = (
  { subject, values }: RoundSubject,
  refusalTitle: boolean,
): ReadonlyArray<FixedInput> =>
  values.map((value) => ({ values: [value], verdict: () => encodeLawVerdict(subject, refusalTitle, value) }))

function* roundsOfPart(
  part: BreakablePart,
  valuesOf: FixedValuesOf,
  refusalTitle: boolean,
): Generator<FixedRound> {
  for (const roundSubject of roundSubjectsOf(part, valuesOf)) {
    yield { part: part.path, inputs: encodeInputsOf(roundSubject, refusalTitle) }
  }
}

function* encodeRoundsOf(
  schema: S.Codec<unknown>,
  options: RuleOfSchemasOptions | undefined,
  refusalTitle: boolean,
): Generator<FixedRound> {
  const valuesOf = fixedValuesOf(constantsOf(options))
  for (const part of [...partsInnermostFirst(schema, testedElsewhereOf(options)), wholeOf(schema)]) {
    yield* roundsOfPart(part, valuesOf, refusalTitle)
  }
}

const pairsOf = <A>(values: ReadonlyArray<A>): ReadonlyArray<readonly [A, A]> =>
  values.filter((_, index) => index % 2 === 0).map((value, index) => [value, values[2 * index + 1] ?? value])

const pairRoundsOf = <A, I>(
  subject: LawSubject<A, I>,
  refusalTitle: boolean,
): ReadonlyArray<FixedRound> => [{
  part: '',
  inputs: pairsOf(fixedValuesOf([])(subject.schema, 'none'))
    .map(([value, twin]) => ({
      values: [value, twin],
      verdict: () => pairLawVerdict(subject, refusalTitle, value, twin),
    })),
}]

const SINGLE_INHABITANT_REASON = 'single-inhabitant schema: a constant codec is correct'

const NO_ROUND_TRIP_REASON =
  'the codec refused every generated value, so no round trip was tested. If the schema should work in both directions, replace SchemaGetter.forbidden with a real transformation'

const FULLY_ONE_WAY_REASON =
  'one-way schema: one direction refused every sampled value, so there is no round trip to test. If both directions should work, replace SchemaGetter.forbidden with a real transformation'

const NO_DECODE_REASON =
  'no generated Encoded value decoded, so the decoder was not tested. If decode is forbidden, this is expected. Otherwise describe the accepted input on the Encoded side, e.g. S.String.check(S.isPattern(/^\\d+$/)), so the generator can produce it'

const NO_ENCODE_REASON =
  'no generated value encoded, so the encoder was not tested. If encode is forbidden, this is expected. Otherwise add a check on the Type side that accepts only values encode can handle'

const budgetOf = (options: RuleOfSchemasOptions | undefined): number | undefined => options?.runs

const constantsOf = (options: RuleOfSchemasOptions | undefined): LawConstants => present(options?.constants).flat()

const testedElsewhereOf = (options: RuleOfSchemasOptions | undefined): ReadonlyArray<S.Top> =>
  present(options?.testedElsewhere).flat()

const extraRunsOf = (options: RuleOfSchemasOptions | undefined): number => budgetOf(options) ?? 0

const encodeTitleOf = (name: string, refusalTitle: boolean): string =>
  refusalTitle ? `∀x_${name}Enc_→Forbidden|=x` : `∀x_${name}Enc_=x`

const pairTitleOf = (name: string, refusalTitle: boolean): string =>
  refusalTitle ? `∀x_${name}_→Forbidden|=x` : `∀x_${name}_=x`

const notRunTitleOf = (name: string, sampled: number): string =>
  `${pairTitleOf(name, false)} (not run: all ${sampled} sampled values refused)`

const registerTypeLaws = <A, I>(
  name: string,
  subject: LawSubject<A, I>,
  refusalTitle: boolean,
  options: RuleOfSchemasOptions | undefined,
): void => {
  const extraRuns = extraRunsOf(options)
  fixedProp(
    encodeTitleOf(name, refusalTitle),
    {
      of: [subject.schema],
      subject,
      rounds: () => encodeRoundsOf(subject.schema, options, refusalTitle),
      extraRuns,
    },
    (lawSubject, [value]) => encodeLawVerdict(lawSubject, refusalTitle, value),
    NO_ROUND_TRIP_REASON,
  )
  fixedProp(
    pairTitleOf(name, refusalTitle),
    {
      of: [subject.schema, subject.schema],
      subject,
      rounds: () => pairRoundsOf(subject, refusalTitle),
      extraRuns,
    },
    (lawSubject, [value, twin]) => pairLawVerdict(lawSubject, refusalTitle, value, twin),
    NO_ROUND_TRIP_REASON,
  )
}

const registerRoundTrip = <A, I>(
  name: string,
  subject: LawSubject<A, I>,
  observation: Observation,
  options: RuleOfSchemasOptions | undefined,
): void =>
  isFullyOneWay(observation)
    ? notRunProp(notRunTitleOf(name, observation.sampled), FULLY_ONE_WAY_REASON)
    : registerTypeLaws(name, subject, refusalObserved(observation), options)

const registerDecodeLaw = <A, I>(name: string, subject: LawSubject<A, I>, runs: number | undefined): void => {
  instancedProp(
    `∀i_${name}Dec_→Deterministic`,
    { of: [S.toEncoded(subject.schema)], subject, runs },
    (lawSubject, [input]) => decodeLawVerdict(lawSubject, input),
    NO_DECODE_REASON,
  )
}

const registerEncodeLaw = <A, I>(name: string, subject: LawSubject<A, I>, runs: number | undefined): void => {
  instancedProp(
    `∀x_${name}Enc_→Deterministic`,
    { of: [subject.schema], subject, runs },
    (lawSubject, [value]) => encodeDeterminismVerdict(lawSubject, value),
    NO_ENCODE_REASON,
  )
}

const registerDecodeLawIfRefused = <A, I>(
  name: string,
  subject: LawSubject<A, I>,
  refused: boolean,
  runs: number | undefined,
): void => {
  if (refused) registerDecodeLaw(name, subject, runs)
}

const registerEncodeLawIfRefused = <A, I>(
  name: string,
  subject: LawSubject<A, I>,
  refused: boolean,
  runs: number | undefined,
): void => {
  if (refused) registerEncodeLaw(name, subject, runs)
}

const registerSurvivingLaws = <A, I>(
  name: string,
  subject: LawSubject<A, I>,
  observation: Observation,
  runs: number | undefined,
): void => {
  registerDecodeLawIfRefused(name, subject, observation.encodeRefusals > 0, runs)
  registerEncodeLawIfRefused(name, subject, observation.decodeRefusals > 0, runs)
}

const registerSingleInhabitant = <A, I>(name: string, subject: LawSubject<A, I>): void => {
  fixedProp(
    `∀x_${name}_=x (${SINGLE_INHABITANT_REASON})`,
    { of: [subject.schema], subject, rounds: () => encodeRoundsOf(subject.schema, undefined, false), extraRuns: 0 },
    (lawSubject, [value]) => encodeLawVerdict(lawSubject, false, value),
    NO_ROUND_TRIP_REASON,
  )
}

const lawsOf = <A, I>(name: string, schema: S.Codec<A, I>, options?: RuleOfSchemasOptions): void => {
  const subject = subjectOf(schema)
  const observation = observeOneWay(schema)
  const shortcut = allOf([isSingleInhabitant(schema.ast), !refusalObserved(observation)])
  if (shortcut) return registerSingleInhabitant(name, subject)
  registerRoundTrip(name, subject, observation, options)
  registerSurvivingLaws(name, subject, observation, budgetOf(options))
}

export function ruleOfSchemas(name: string): <A, I>(schema: S.Codec<A, I>, options?: RuleOfSchemasOptions) => void
export function ruleOfSchemas<A, I>(
  name: string,
  schema: S.Codec<A, I>,
  options?: RuleOfSchemasOptions,
): void
export function ruleOfSchemas<A, I>(
  name: string,
  schema?: S.Codec<A, I>,
  options?: RuleOfSchemasOptions,
): void | ((curried: S.Codec<A, I>, curriedOptions?: RuleOfSchemasOptions) => void) {
  if (schema === undefined) {
    return (curried: S.Codec<A, I>, curriedOptions?: RuleOfSchemasOptions): void =>
      lawsOf(name, curried, curriedOptions)
  }
  return lawsOf(name, schema, options)
}

if (import.meta.vitest !== void 0) {
  const Lit = S.Literal(1)

  class WrappedLiteral extends S.Class<WrappedLiteral>('WrappedLiteral')({ a: Lit }) {}
  class WrappedEmpty extends S.TaggedClass<WrappedEmpty>()('WrappedEmpty', {}) {}
  class WrappedWide extends S.Class<WrappedWide>('WrappedWide')({ n: S.Int }) {}

  interface VariableBox {
    readonly contents: number
  }

  const isVariableBox = (input: unknown): input is VariableBox =>
    Predicate.hasProperty(input, 'contents') && Predicate.isNumber(input.contents)

  const VariableBox = S.declare(isVariableBox)

  const ArbitraryVariableBox = S.declare(isVariableBox, {
    toCodecArbitrary: () =>
      S.link<VariableBox>()(S.Int, {
        decode: SchemaGetter.transform((contents: number): VariableBox => ({ contents })),
        encode: SchemaGetter.transform((box: VariableBox): number => box.contents),
      }),
  })

  const DECLARED_INHABITANCE: ReadonlyArray<{ readonly ast: SchemaAST.AST; readonly single: boolean }> = [
    { ast: VariableBox.ast, single: false },
    { ast: ArbitraryVariableBox.ast, single: false },
    { ast: S.instanceOf(URL).ast, single: false },
    { ast: S.Option(Lit).ast, single: false },
    { ast: S.Chunk(Lit).ast, single: false },
    { ast: S.ReadonlySet(Lit).ast, single: false },
    { ast: S.ReadonlyMap(S.Literal('a'), Lit).ast, single: false },
    { ast: S.Result(Lit, S.Literal(2)).ast, single: false },
    { ast: WrappedLiteral.ast, single: true },
    { ast: WrappedEmpty.ast, single: true },
    { ast: WrappedWide.ast, single: false },
  ]

  const OptionalKeyStruct = S.Struct({ a: S.optionalKey(Lit) })

  prop(
    '∀s_OptionalKeyStruct_→TwoInhabitants',
    { of: [S.Literal(0)], subject: { isSingleInhabitant } },
    (subject) => !subject.isSingleInhabitant(OptionalKeyStruct.ast),
  )

  const DeclarationIndex = S.Int.pipe(S.check(S.isBetween({ minimum: 0, maximum: DECLARED_INHABITANCE.length - 1 })))

  prop(
    '∀s_DeclarationInhabitance_=Declared',
    { of: [DeclarationIndex], subject: { isSingleInhabitant } },
    (subject, [index]) => {
      const declared = DECLARED_INHABITANCE[index]
      if (declared === undefined) return false
      return subject.isSingleInhabitant(declared.ast) === declared.single
    },
  )

  const registeredTaskCount = (): number => TestRunner.getCurrentSuite().tasks.length

  const lawsRegisteredBy = (register: () => void): number => {
    const before = registeredTaskCount()
    register()
    return registeredTaskCount() - before
  }

  const tasksOf = (register: () => void) => {
    const before = registeredTaskCount()
    register()
    return TestRunner.getCurrentSuite().tasks.slice(before)
  }

  const titlesOf = (register: () => void): ReadonlyArray<string> => tasksOf(register).map((task) => task.name)

  const titlesLaw = (name: string, titles: ReadonlyArray<string>, expected: ReadonlyArray<string>): void =>
    prop(
      name,
      { of: [S.Literal(0)], subject: titles },
      (registered) => registered.join('\n') === expected.join('\n'),
    )

  const firstOf = <A>(values: ReadonlyArray<A>, fallback: A): A => values[0] ?? fallback

  const digestOf = (content: string): string => content.split('').map((char) => char.charCodeAt(0)).join('')

  const ContentDigest = S.String.pipe(
    S.decodeTo(S.String, {
      decode: SchemaGetter.transform(digestOf),
      encode: SchemaGetter.forbidden<string, string>(() => 'a digest cannot be turned back into its content'),
    }),
  )

  const DIGEST_TASKS = tasksOf(() => ruleOfSchemas('ContentDigest', ContentDigest))

  titlesLaw('∀t_ContentDigestLaws_→DecodeLawOnly', DIGEST_TASKS.map((task) => task.name), [
    '∀x_ContentDigest_=x (not run: all 33 sampled values refused)',
    '∀i_ContentDigestDec_→Deterministic',
  ])

  it('Should_ReportTheRoundTripAsSkipped_When_TheSchemaIsFullyOneWay', function*({ expect }) {
    yield* expect(DIGEST_TASKS.map((task) => 'result' in task ? task.result.state : undefined)).toEqual([
      'skip',
      'pass',
    ])
  })

  const Email = S.String.pipe(S.brand('Email'))

  const NumberFromString = S.String.pipe(
    S.decodeTo(S.Number, {
      decode: SchemaGetter.transform((text: string) => Number(text)),
      encode: SchemaGetter.transform((value: number) => String(value)),
    }),
  )

  const TWO_WAY_TITLES = titlesOf(() => {
    ruleOfSchemas('Email', Email)
    ruleOfSchemas('NumberFromString', NumberFromString)
  })

  titlesLaw('∀t_TwoWayLaws_=RoundTripTitles', TWO_WAY_TITLES, [
    '∀x_EmailEnc_=x',
    '∀x_Email_=x',
    '∀x_NumberFromStringEnc_=x',
    '∀x_NumberFromString_=x',
  ])

  const DigestArray = S.Array(ContentDigest)

  const HYBRID_TITLES = titlesOf(() => ruleOfSchemas('DigestArray', DigestArray))

  titlesLaw('∀t_HybridLaws_→ForbiddenTitles', HYBRID_TITLES, [
    '∀x_DigestArrayEnc_→Forbidden|=x',
    '∀x_DigestArray_→Forbidden|=x',
    '∀i_DigestArrayDec_→Deterministic',
  ])

  prop(
    '∀a_EmptyDigestArray_→RoundTrip',
    { of: [S.Literal(0)], subject: subjectOf(DigestArray) },
    (subject) => roundTripOf(subject, []).holds,
  )

  const SingleForbidden = S.Literal(1).pipe(
    S.decodeTo(S.Literal(1), {
      decode: SchemaGetter.transform((): 1 => 1),
      encode: SchemaGetter.forbidden<1, 1>(() => 'a constant is not written back'),
    }),
  )

  titlesLaw(
    '∀t_SingleForbiddenLaws_→DecodeLawOnly',
    titlesOf(() => ruleOfSchemas('SingleForbidden', SingleForbidden)),
    [
      '∀x_SingleForbidden_=x (not run: all 33 sampled values refused)',
      '∀i_SingleForbiddenDec_→Deterministic',
    ],
  )

  const forbiddenText = SchemaGetter.forbidden<string, string>(() => 'refused')

  const BothForbidden = S.String.pipe(S.decodeTo(S.String, { decode: forbiddenText, encode: forbiddenText }))

  titlesLaw('∀t_BothForbiddenLaws_→DecodeLawOnly', titlesOf(() => ruleOfSchemas('BothForbidden', BothForbidden)), [
    '∀x_BothForbidden_=x (not run: all 33 sampled values refused)',
    '∀i_BothForbiddenDec_→Deterministic',
  ])

  const refusedWhen = (refuses: (value: string) => boolean) =>
    SchemaGetter.transformEffect<string, string>((value) =>
      refuses(value) ? Effect.fail(new SchemaIssue.Forbidden({ message: 'refused' })) : Effect.succeed(value)
    )

  const RefusedInEitherDirection = S.String.pipe(
    S.decodeTo(S.String, {
      decode: refusedWhen((value) => value.length > 0),
      encode: refusedWhen((value) => value.length === 0),
    }),
  )

  titlesLaw(
    '∀t_RefusedInEitherDirectionLaws_→ForbiddenTitles',
    titlesOf(() => ruleOfSchemas('RefusedInEitherDirection', RefusedInEitherDirection)),
    [
      '∀x_RefusedInEitherDirectionEnc_→Forbidden|=x',
      '∀x_RefusedInEitherDirection_→Forbidden|=x',
      '∀i_RefusedInEitherDirectionDec_→Deterministic',
      '∀x_RefusedInEitherDirectionEnc_→Deterministic',
    ],
  )

  const RARELY_REFUSED = 'the-one-value-the-encoder-refuses'

  const RarelyRefused = S.String.pipe(
    S.decodeTo(S.String, {
      decode: SchemaGetter.transform((value: string) => value),
      encode: SchemaGetter.transformEffect<string, string>((value) =>
        value === RARELY_REFUSED
          ? Effect.fail(new SchemaIssue.Forbidden({ message: 'refused' }))
          : Effect.succeed(value)
      ),
    }),
  )

  titlesLaw('∀t_RarelyRefusedLaws_=RoundTripTitles', titlesOf(() => ruleOfSchemas('RarelyRefused', RarelyRefused)), [
    '∀x_RarelyRefusedEnc_=x',
    '∀x_RarelyRefused_=x',
  ])

  prop(
    '∀x_RarelyRefusedDraw_→Held',
    {
      of: [S.Literal(RARELY_REFUSED)],
      subject: {
        observation: observeOneWay(RarelyRefused),
        holds: (value: string) => roundTripOf(subjectOf(RarelyRefused), value).holds,
      },
    },
    (subject, [value]) => subject.observation.encodeRefusals === 0 && subject.holds(value),
  )

  const JsonDigest = S.fromJsonString(ContentDigest)

  titlesOf(() => ruleOfSchemas('JsonDigest', JsonDigest))

  const EncodeOnly = S.flip(ContentDigest)

  titlesLaw('∀t_EncodeOnlyLaws_→EncodeLawOnly', titlesOf(() => ruleOfSchemas('EncodeOnly', EncodeOnly)), [
    '∀x_EncodeOnly_=x (not run: all 33 sampled values refused)',
    '∀x_EncodeOnlyEnc_→Deterministic',
  ])

  const REGISTERED_LAWS: ReadonlyArray<{ readonly registered: number; readonly expected: number }> = [
    { registered: lawsRegisteredBy(() => ruleOfSchemas('VariableBox', ArbitraryVariableBox)), expected: 2 },
    {
      registered: lawsRegisteredBy(() => ruleOfSchemas('WrappedLiteral', WrappedLiteral)),
      expected: 1,
    },
    { registered: lawsRegisteredBy(() => ruleOfSchemas('WrappedWide', WrappedWide)), expected: 2 },
  ]

  const RegistrationIndex = S.Int.pipe(S.check(S.isBetween({ minimum: 0, maximum: REGISTERED_LAWS.length - 1 })))

  prop(
    '∀s_RuleOfSchemasLawCount_=Declared',
    { of: [RegistrationIndex], subject: REGISTERED_LAWS },
    (registrations, [index]) => {
      const registration = registrations[index]
      if (registration === undefined) return false
      return registration.registered === registration.expected
    },
  )

  prop(
    '∀b_ConstantCodecDistinctness_→Refuted',
    {
      of: [ArbitraryVariableBox, ArbitraryVariableBox],
      subject: subjectOf(ArbitraryVariableBox),
    },
    (subject, [value, twin]) =>
      subject.typeEq(value, twin) ||
      Option.isSome(
        distinctnessBreach(
          subject,
          { holds: true, instance: true, back: value },
          { holds: true, instance: true, back: value },
          value,
          twin,
        ),
      ),
  )

  const InvalidEncode = S.String.pipe(
    S.decodeTo(S.String, {
      decode: SchemaGetter.transform((value: string) => value),
      encode: SchemaGetter.transformEffect<string, string>(() =>
        Effect.fail(new SchemaIssue.InvalidValue({ message: 'encode is broken' }))
      ),
    }),
  )

  const RefusedOrBrokenEncode = S.String.pipe(
    S.decodeTo(S.String, {
      decode: SchemaGetter.transform((value: string) => value),
      encode: SchemaGetter.transformEffect<string, string>((value) =>
        Effect.fail(
          value.length === 0
            ? new SchemaIssue.Forbidden({ message: 'refused' })
            : new SchemaIssue.InvalidValue({ message: 'encode is broken' }),
        )
      ),
    }),
  )

  const isWireLiteral = (value: string): value is 'a' | 'b' => value.length > 0

  const rejectedWireLiteral = (): 'a' | 'b' => {
    const text: string = 'c'
    if (isWireLiteral(text)) return text
    return 'a'
  }

  const EncodedSideRejected = S.Union([S.Literal('a'), S.Literal('b')]).pipe(
    S.decodeTo(S.String, {
      decode: SchemaGetter.transform((value: 'a' | 'b') => value),
      encode: SchemaGetter.transform((_value: string) => rejectedWireLiteral()),
    }),
  )

  const MixedEncode = S.Struct({ digest: ContentDigest, broken: InvalidEncode })

  const WrongInverse = S.String.pipe(
    S.decodeTo(S.String, {
      decode: SchemaGetter.transform((value: string) => value),
      encode: SchemaGetter.transform((value: string) => `${value}!`),
    }),
  )

  const OneWayUnion = S.Union([ContentDigest, WrongInverse])

  let decodeCount = 0

  const CountingDecode = S.String.pipe(
    S.decodeTo(S.String, {
      decode: SchemaGetter.transform(() => {
        decodeCount += 1
        return `decode-${String(decodeCount)}`
      }),
      encode: SchemaGetter.transform((value: string) => value),
    }),
  )

  const ThrowingDecode = S.String.pipe(
    S.decodeTo(S.String, {
      decode: SchemaGetter.transform((): string => {
        throw new Error('decode is broken')
      }),
      encode: SchemaGetter.transform((value: string) => value),
    }),
  )

  const LyingDecode = S.String.pipe(
    S.decodeTo(S.String, {
      decode: SchemaGetter.transform((): string => ''),
      encode: SchemaGetter.checkEffect<string>((value) =>
        Effect.succeed(value.length === 0 ? 'must be non-empty' : undefined)
      ),
    }),
  )

  const ThrowingEncode = S.String.pipe(
    S.decodeTo(S.String, {
      decode: SchemaGetter.transform((value: string) => value),
      encode: SchemaGetter.transform((): string => {
        throw new Error('encode is broken')
      }),
    }),
  )

  const AsyncEncode = S.String.pipe(
    S.decodeTo(S.String, {
      decode: SchemaGetter.transform((value: string) => value),
      encode: SchemaGetter.transformEffect<string, string>((value) => Effect.sleep('1 millis').pipe(Effect.as(value))),
    }),
  )

  interface Opaque {
    readonly raw: string
  }

  const isOpaque = (input: unknown): input is Opaque =>
    Predicate.hasProperty(input, 'raw') && Predicate.isString(input.raw)

  const OpaqueWire = S.declare(isOpaque)

  const OpaqueOneWay = OpaqueWire.pipe(
    S.decodeTo(S.String, {
      decode: SchemaGetter.transform((wire: Opaque) => wire.raw),
      encode: SchemaGetter.forbidden<Opaque, string>(() => 'the wire shape is not written back'),
    }),
  )

  it('Should_PassTheDecodeLawWithInstances_When_TheDocumentationContentDigestIsLawTested', function*({ expect }) {
    const subject = subjectOf(ContentDigest)
    const instanced = yield* Effect.promise(() =>
      runLaw(
        '∀i_ContentDigestDec_→Deterministic',
        [S.String],
        (values) => Effect.sync(() => decodeLawVerdict(subject, firstOf(values, ''))),
        20,
      )
    )
    yield* expect(instanced ? 'instance' : 'none').toEqual('instance')
  })

  it('Should_KeepTheRoundTripLaws_When_TheEncodeBreaksOnTheValuesItDoesNotRefuse', function*({ expect }) {
    const observation = observeOneWay(RefusedOrBrokenEncode)
    yield* expect({ refused: refusalObserved(observation), oneWay: isFullyOneWay(observation) }).toEqual({
      refused: true,
      oneWay: false,
    })
  })

  const shows = (error: LawRefuted | LawErred, label: string, text: string): boolean =>
    error.observed.some(([shown, value]) => shown === label && value.includes(text))

  const refutedAs = (kind: LawRefuted['kind'], label: string, text: string) => (error: unknown): boolean =>
    error instanceof LawRefuted ? allOf([error.kind === kind, shows(error, label, text)]) : false

  const erredAs = (kind: LawErred['kind'], step: 'encode' | 'decode') => (error: unknown): boolean =>
    error instanceof LawErred ? allOf([error.kind === kind, shows(error, 'step', step)]) : false

  it('Should_RefuteTheEncodeLaw_When_TheEncodeFailsWithANonForbiddenIssue', function*({ expect }) {
    const subject = subjectOf(InvalidEncode)
    yield* expect(encodeStep(subject.schema)('value')._tag).toEqual('Failed')
    const rejection = yield* Effect.promise(() =>
      runLaw(
        '∀x_InvalidEncodeEnc_=x',
        [S.Literal('value')],
        (values) => Effect.sync(() => encodeLawVerdict(subject, false, firstOf(values, 'value'))),
        5,
      ).then(() => undefined, (error: unknown) => error)
    )
    yield* expect(rejection).toSatisfy(
      refutedAs('EncodeIssue', 'issue', 'encode is broken'),
      'the law names the breach and shows it',
    )
  })

  it('Should_RefuteTheEncodeLaw_When_TheEncodedSideRejectsItsOwnEncoderOutput', function*({ expect }) {
    const subject = subjectOf(EncodedSideRejected)
    yield* expect(encodeStep(subject.schema)('value')._tag).toEqual('Failed')
    const rejection = yield* Effect.promise(() =>
      runLaw(
        '∀x_EncodedSideRejectedEnc_=x',
        [S.Literal('value')],
        (values) => Effect.sync(() => encodeLawVerdict(subject, false, firstOf(values, 'value'))),
        5,
      ).then(() => undefined, (error: unknown) => error)
    )
    yield* expect(rejection).toSatisfy(
      refutedAs('EncodeIssue', 'input', 'value'),
      'the law names the breach and shows it',
    )
  })

  it('Should_RefuteTheEncodeLaw_When_AForbiddenFieldSitsBesideAFailingField', function*({ expect }) {
    const subject = subjectOf(MixedEncode)
    yield* expect(encodeStep(subject.schema)({ digest: 'abc', broken: 'value' })._tag).toEqual('Failed')
    const rejection = yield* Effect.promise(() =>
      runLaw(
        '∀x_MixedEncodeEnc_=x',
        [S.Literal(0)],
        () => Effect.sync(() => encodeLawVerdict(subject, false, { digest: 'abc', broken: 'value' })),
        5,
      ).then(() => undefined, (error: unknown) => error)
    )
    yield* expect(rejection).toSatisfy(
      refutedAs('EncodeIssue', 'issue', 'broken'),
      'the law names the breach and shows it',
    )
  })

  it('Should_ReportLawErred_When_TheEncodeThrows', function*({ expect }) {
    const subject = subjectOf(ThrowingEncode)
    const rejection = yield* Effect.promise(() =>
      runLaw(
        '∀x_ThrowingEncodeEnc_=x',
        [S.Literal('value')],
        (values) => Effect.sync(() => encodeLawVerdict(subject, false, firstOf(values, 'value'))),
        5,
      ).then(() => undefined, (error: unknown) => error)
    )
    yield* expect(rejection).toSatisfy(erredAs('Threw', 'encode'), 'the law names the side that failed')
  })

  it('Should_RefuteTheRoundTrip_When_TheInverseIsWrongOnTheValuesThatEncode', function*({ expect }) {
    const subject = subjectOf(WrongInverse)
    yield* expect(roundTripOf(subject, 'value').holds ? 'held' : 'broke').toEqual('broke')
    const rejection = yield* Effect.promise(() =>
      runLaw(
        '∀x_WrongInverse_=x',
        [S.Literal('value')],
        (values) => Effect.sync(() => encodeLawVerdict(subject, false, firstOf(values, 'value'))),
        5,
      ).then(() => undefined, (error: unknown) => error)
    )
    yield* expect(rejection).toSatisfy(
      refutedAs('RoundTripChanged', 'decoded', ''),
      'the law names the breach and shows it',
    )
  })

  it('Should_RefuteTheRoundTrip_When_AUnionHoldsAForbiddenMemberAndABrokenTwoWayMember', function*({ expect }) {
    const subject = subjectOf(OneWayUnion)
    yield* expect(roundTripOf(subject, 'value').holds ? 'held' : 'broke').toEqual('broke')
    const rejection = yield* Effect.promise(() =>
      runLaw(
        '∀x_OneWayUnion_=x',
        [S.Literal('value')],
        (values) => Effect.sync(() => encodeLawVerdict(subject, false, firstOf(values, 'value'))),
        5,
      ).then(() => undefined, (error: unknown) => error)
    )
    yield* expect(rejection).toSatisfy(
      refutedAs('RoundTripChanged', 'decoded', ''),
      'the law names the breach and shows it',
    )
  })

  it('Should_RefuteTheDecodeLaw_When_TheDecoderReadsACounter', function*({ expect }) {
    const subject = subjectOf(CountingDecode)
    decodeCount = 0
    yield* expect(decodeLawVerdict(subject, 'wire').holds ? 'held' : 'broke').toEqual('broke')
    const rejection = yield* Effect.promise(() =>
      runLaw(
        '∀i_CountingDecodeDec_→Deterministic',
        [S.Literal('wire')],
        (values) => Effect.sync(() => decodeLawVerdict(subject, firstOf(values, 'wire'))),
        5,
      ).then(() => undefined, (error: unknown) => error)
    )
    yield* expect(rejection).toSatisfy(
      refutedAs('DecodeUnstable', 'second', ''),
      'the law names the breach and shows it',
    )
  })

  it('Should_ReportLawErred_When_TheDecoderThrowsOnAnAdmittedInput', function*({ expect }) {
    const subject = subjectOf(ThrowingDecode)
    const rejection = yield* Effect.promise(() =>
      runLaw(
        '∀i_ThrowingDecodeDec_→Deterministic',
        [S.Literal('wire')],
        (values) => Effect.sync(() => decodeLawVerdict(subject, firstOf(values, 'wire'))),
        5,
      ).then(() => undefined, (error: unknown) => error)
    )
    yield* expect(rejection).toSatisfy(erredAs('Threw', 'decode'), 'the law names the side that failed')
  })

  it('Should_RefuteTheDecodeLaw_When_TheDecoderOutputItsOwnTypeRejects', function*({ expect }) {
    const subject = subjectOf(LyingDecode)
    yield* expect(decodeLawVerdict(subject, 'wire').holds ? 'held' : 'broke').toEqual('broke')
    const rejection = yield* Effect.promise(() =>
      runLaw(
        '∀i_LyingDecodeDec_→Deterministic',
        [S.Literal('wire')],
        (values) => Effect.sync(() => decodeLawVerdict(subject, firstOf(values, 'wire'))),
        5,
      ).then(() => undefined, (error: unknown) => error)
    )
    yield* expect(rejection).toSatisfy(
      refutedAs('EncodeIssue', 'decoded from', 'wire'),
      'the law names the breach and shows it',
    )
  })

  it('Should_ReportLawErred_When_TheGetterIsAsynchronous', function*({ expect }) {
    const subject = subjectOf(AsyncEncode)
    const rejection = yield* Effect.promise(() =>
      runLaw(
        '∀x_AsyncEncodeEnc_=x',
        [S.Literal('value')],
        (values) => Effect.sync(() => encodeLawVerdict(subject, false, firstOf(values, 'value'))),
        5,
      ).then(() => undefined, (error: unknown) => error)
    )
    yield* expect(rejection).toSatisfy(erredAs('Asynchronous', 'encode'), 'the law names the side that failed')
  })

  it('Should_FailWithLawDrawFailed_When_TheEncodedSideHasNoDerivableArbitrary', function*({ expect }) {
    const subject = subjectOf(OpaqueOneWay)
    const rejection = yield* Effect.promise(() =>
      runLaw(
        '∀i_OpaqueOneWayDec_→Deterministic',
        [S.toEncoded(subject.schema)],
        (values) => Effect.sync(() => decodeLawVerdict(subject, firstOf(values, { raw: '' }))),
        5,
      ).then(() => undefined, (error: unknown) => error)
    )
    yield* expect(rejection).toSatisfy(
      (error) => error instanceof LawDrawFailed && error.kind === 'NoGenerator',
      'the law reports the failed draw',
    )
  })

  it('Should_SkipWithItsReason_When_TheLawEvaluatedNoInstance', function*({ expect }) {
    const skipped: Array<string | undefined> = []
    skipIfUninstanced({ skip: (note) => skipped.push(note) }, false, NO_DECODE_REASON)
    yield* expect(skipped).toEqual([NO_DECODE_REASON])
  })
}
