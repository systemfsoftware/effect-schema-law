import { Cause, Effect, Formatter, Predicate, Schema } from 'effect'
import * as Arbitrary from 'effect/Arbitrary'
import { inject, it } from 'vitest'
import {
  CodecDefect,
  type LawBreachKind,
  LawDrawFailed,
  LawErred,
  type LawFailure,
  LawRefuted,
} from './law-failure.schema.js'

interface ProvidedPropertyBudget extends Omit<Arbitrary.CheckOptions, 'replay'> {
  readonly record?: boolean | undefined
}

declare module 'vitest' {
  interface TaskMeta {
    effectVitestMarked?: boolean
  }
  interface ProvidedContext {
    '@systemfsoftware/vitest:property-check'?: ProvidedPropertyBudget
  }
}

type LawInput = Schema.Top | Arbitrary.Arbitrary<Schema.Top['Type']>

type Gens = ReadonlyArray<LawInput>

type Generated<I> = I extends Schema.Schema<infer T> ? T : I extends Arbitrary.Arbitrary<infer A> ? A : never

type Values<G extends Gens> = { readonly [K in keyof G]: Generated<G[K]> }

/** Why a draw broke a law: the kind of breach, and the labelled values that show it. */
export interface LawBreach {
  readonly kind: LawBreachKind
  readonly observed: ReadonlyArray<readonly [label: string, text: string]>
}

export interface LawHeld {
  readonly holds: true
  readonly instance: boolean
}

export interface LawBroken {
  readonly holds: false
  readonly breach: LawBreach
}

/** The outcome of one draw: the relation held, and whether the draw was an instance of it, or how it broke. */
export type LawVerdict = LawHeld | LawBroken

const MAX_SHOWN = 200

const truncated = (text: string): string =>
  text.length > MAX_SHOWN ? `${text.slice(0, MAX_SHOWN)}… (${text.length - MAX_SHOWN} more characters)` : text

/** A value as a law failure prints it. */
export const show = (value: unknown): string => Object.is(value, -0) ? '-0' : truncated(Formatter.format(value))

export const broken = (kind: LawBreachKind, observed: LawBreach['observed']): LawBroken => ({
  holds: false,
  breach: { kind, observed },
})

interface PropertySpec<G extends Gens, S> {
  readonly of: G
  readonly subject: S
  readonly runs?: number | undefined
}

/** The widest generation size a law draws at; the registration sample visits every size up to it. */
export const LAW_MAX_SIZE = 10

const DEFAULT_RUNS = 100

const toArbitrary = (input: LawInput): Arbitrary.Arbitrary<unknown> =>
  Schema.isSchema(input) ? Arbitrary.schema(input) : input

function arbitraryOf<G extends Gens>(of: G): Arbitrary.Arbitrary<Values<G>>
function arbitraryOf(of: Gens): Arbitrary.Arbitrary<ReadonlyArray<unknown>> {
  return Arbitrary.all(of.map(toArbitrary))
}

const describeError = (error: unknown): string => error instanceof Error ? error.message : Formatter.format(error)

const arbitraryOrFailed = <G extends Gens>(law: string, of: G): Arbitrary.Arbitrary<Values<G>> => {
  try {
    return arbitraryOf(of)
  } catch (error) {
    throw new LawDrawFailed({ law, kind: 'NoGenerator', detail: describeError(error) })
  }
}

const runsField = (budget: ProvidedPropertyBudget | undefined): number | undefined =>
  budget === undefined ? undefined : budget.runs

const providedRuns = (): number | undefined => runsField(inject('@systemfsoftware/vitest:property-check'))

const orDefaultRuns = (runs: number | undefined): number => runs ?? DEFAULT_RUNS

const runsOf = (own: number | undefined): number => orDefaultRuns(own ?? providedRuns())

const isSampleError = (error: unknown): error is Arbitrary.SampleError => Predicate.isTagged(error, 'SampleError')

const errorKindOf = (error: unknown): LawErred['kind'] => Cause.isAsyncFiberError(error) ? 'Asynchronous' : 'Threw'

const sampleDetailOf = (error: Arbitrary.SampleError): string =>
  `${error.generated} values generated and ${error.discards} rejected, seed ${error.seed}`

const inputOf = (values: ReadonlyArray<unknown>): string => values.map(show).join(', ')

const erredOf = (
  law: string,
  values: ReadonlyArray<unknown>,
  cause: unknown,
  step: LawBreach['observed'],
): LawErred =>
  new LawErred({
    law,
    kind: errorKindOf(cause),
    observed: [['input', inputOf(values)], ...step, ['error', truncated(String(cause))]],
    cause,
  })

const defectOf = (
  law: string,
  values: ReadonlyArray<unknown>,
  error: unknown,
  where: LawBreach['observed'],
): LawErred =>
  error instanceof CodecDefect
    ? erredOf(law, values, error.cause, [...where, ['step', error.step]])
    : erredOf(law, values, error, where)

const stepFailureOf = (
  law: string,
  values: ReadonlyArray<unknown>,
  error: unknown,
): LawErred | LawDrawFailed =>
  isSampleError(error)
    ? new LawDrawFailed({ law, kind: 'Exhausted', detail: sampleDetailOf(error) })
    : defectOf(law, values, error, [])

const lawStep = <V extends ReadonlyArray<unknown>, E>(
  law: string,
  values: V,
  judge: (values: V) => Effect.Effect<LawVerdict, E>,
  note: (values: V, verdict: LawVerdict) => void,
): Effect.Effect<boolean, LawErred | LawDrawFailed> =>
  judge(values).pipe(
    Effect.catchCause((cause) => Effect.fail(stepFailureOf(law, values, Cause.squash(cause)))),
    Effect.map((verdict) => {
      note(values, verdict)
      return verdict.holds
    }),
  )

type Falsified<A> = Arbitrary.Falsified<A, LawErred | LawDrawFailed>

type Unchecked = Arbitrary.Exhausted | Arbitrary.ReplayMismatch

type Unsuccessful<A> = Falsified<A> | Unchecked

type BreachOf<A> = (values: A) => LawBreach

const relationFalse = (values: ReadonlyArray<unknown>): LawBroken =>
  broken('RelationFalse', [['input', inputOf(values)]])

const falsifiedOf = <A>(law: string, result: Falsified<A>, breachOf: BreachOf<A>): LawFailure =>
  result.failure._tag === 'PropertyError'
    ? result.failure.error
    : new LawRefuted({ law, ...breachOf(result.shrunkInput) })

const uncheckedOf = (law: string, result: Unchecked): LawFailure =>
  new LawDrawFailed({ law, kind: 'Exhausted', detail: Arbitrary.formatCheckFailure(result) ?? result._tag })

const failureOf = <A>(law: string, result: Unsuccessful<A>, breachOf: BreachOf<A>): LawFailure =>
  result._tag === 'Falsified' ? falsifiedOf(law, result, breachOf) : uncheckedOf(law, result)

/** Runs one law and answers whether any draw was an instance of the relation it states. */
const checkLaw = async <G extends Gens, E>(
  law: string,
  of: G,
  judge: (values: Values<G>) => Effect.Effect<LawVerdict, E>,
  runs: number,
): Promise<boolean> => {
  const arbitrary = arbitraryOrFailed(law, of)
  const breaches = new Map<Values<G>, LawBreach>()
  let instanced = false
  const noteHeld = (verdict: LawHeld): void => {
    if (verdict.instance) instanced = true
  }
  const note = (values: Values<G>, verdict: LawVerdict): void => {
    if (verdict.holds) return noteHeld(verdict)
    breaches.set(values, verdict.breach)
  }
  const breachOf = (values: Values<G>): LawBreach => breaches.get(values) ?? relationFalse(values).breach
  const result = await Effect.runPromise(
    Arbitrary.checkEffect(arbitrary, (values) => lawStep(law, values, judge, note), {
      runs,
      size: LAW_MAX_SIZE,
    }),
  )
  if (result._tag !== 'Passed') throw failureOf(law, result, breachOf)
  return instanced
}

export const runLaw = async <G extends Gens, E>(
  law: string,
  of: G,
  judge: (values: Values<G>) => Effect.Effect<LawVerdict, E>,
  runs?: number,
): Promise<boolean> => checkLaw(law, of, judge, orDefaultRuns(runs))

export interface FixedInput {
  readonly values: ReadonlyArray<unknown>
  readonly verdict: () => LawVerdict
}

export interface FixedRound {
  readonly part: string
  readonly inputs: ReadonlyArray<FixedInput>
}

const partLineOf = (part: string): LawBreach['observed'] => part === '' ? [] : [['part', part]]

const fixedVerdict = (law: string, part: string, input: FixedInput): LawVerdict => {
  try {
    return input.verdict()
  } catch (error) {
    throw defectOf(law, input.values, error, partLineOf(part))
  }
}

const heldOrRefuted = (law: string, part: string, verdict: LawVerdict): LawHeld => {
  if (verdict.holds) return verdict
  const { kind, observed } = verdict.breach
  throw new LawRefuted({ law, kind, observed: [...partLineOf(part), ...observed] })
}

const roundInstances = (law: string, { part, inputs }: FixedRound): ReadonlyArray<LawHeld> =>
  inputs.map((input) => heldOrRefuted(law, part, fixedVerdict(law, part, input))).filter((held) => held.instance)

const fixedInstanceCount = (law: string, rounds: Iterable<FixedRound>): number => {
  let instances = 0
  for (const round of rounds) instances += roundInstances(law, round).length
  return instances
}

interface FixedSpec<G extends Gens, S> {
  readonly of: G
  readonly subject: S
  readonly rounds: () => Iterable<FixedRound>
  readonly extraRuns: number
}

const extraDrawsInstanced = async <G extends Gens, S>(
  law: string,
  { of, subject, extraRuns }: FixedSpec<G, S>,
  judge: (subject: S, values: Values<G>) => LawVerdict,
): Promise<boolean> =>
  extraRuns === 0 ? false : checkLaw(law, of, (values) => Effect.sync(() => judge(subject, values)), extraRuns)

interface SkipContext {
  skip(note?: string): unknown
}

const NO_TIME_LIMIT = 0

const register = (name: string, run: (context: SkipContext) => Promise<void>): void => {
  it(name, { meta: { effectVitestMarked: true }, timeout: NO_TIME_LIMIT }, run)
}

const asVerdict = (holds: boolean, values: ReadonlyArray<unknown>): LawVerdict =>
  holds ? { holds, instance: true } : relationFalse(values)

export const prop = <const G extends Gens, S>(
  name: string,
  spec: PropertySpec<G, S>,
  holds: (subject: S, values: Values<G>) => boolean,
): void =>
  register(name, async () => {
    await checkLaw(
      name,
      spec.of,
      (values) => Effect.sync(() => asVerdict(holds(spec.subject, values), values)),
      runsOf(spec.runs),
    )
  })

export const effectProp = <const G extends Gens, S, E>(
  name: string,
  spec: PropertySpec<G, S>,
  holds: (subject: S, values: Values<G>) => Effect.Effect<boolean, E>,
): void =>
  register(name, async () => {
    await checkLaw(
      name,
      spec.of,
      (values) => Effect.suspend(() => holds(spec.subject, values)).pipe(Effect.map((held) => asVerdict(held, values))),
      runsOf(spec.runs),
    )
  })

/** Registers an effectful law whose failure names what it saw. */
export const effectLaw = <const G extends Gens, S, E>(
  name: string,
  spec: PropertySpec<G, S>,
  judge: (subject: S, values: Values<G>) => Effect.Effect<LawVerdict, E>,
): void =>
  register(name, async () => {
    await checkLaw(name, spec.of, (values) => Effect.suspend(() => judge(spec.subject, values)), runsOf(spec.runs))
  })

/**
 * Registers a law whose draws may all miss the relation it states. A run that holds without evaluating an instance
 * ends as a skipped test carrying `skipReason`, never as a pass.
 */
export const skipIfUninstanced = (context: SkipContext, instanced: boolean, reason: string): void => {
  if (!instanced) context.skip(reason)
}

export const notRunProp = (name: string, skipReason: string): void =>
  register(name, async (context) => {
    skipIfUninstanced(context, false, skipReason)
  })

export const fixedProp = <const G extends Gens, S>(
  name: string,
  spec: FixedSpec<G, S>,
  judge: (subject: S, values: Values<G>) => LawVerdict,
  skipReason: string,
): void =>
  register(name, async (context) => {
    arbitraryOrFailed(name, spec.of)
    const fixed = fixedInstanceCount(name, spec.rounds()) > 0
    const drawn = await extraDrawsInstanced(name, spec, judge)
    skipIfUninstanced(context, [fixed, drawn].includes(true), skipReason)
  })

export const instancedProp = <const G extends Gens, S>(
  name: string,
  spec: PropertySpec<G, S>,
  judge: (subject: S, values: Values<G>) => LawVerdict,
  skipReason: string,
): void =>
  register(name, async (context) => {
    const instanced = await checkLaw(
      name,
      spec.of,
      (values) => Effect.sync(() => judge(spec.subject, values)),
      runsOf(spec.runs),
    )
    skipIfUninstanced(context, instanced, skipReason)
  })
