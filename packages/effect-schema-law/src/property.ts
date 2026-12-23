import { Cause, Effect, Formatter, Schema } from 'effect'
import * as Arbitrary from 'effect/Arbitrary'
import { inject, it } from 'vitest'
import { LawDrawFailed, LawErred, type LawFailure, LawRefuted } from './law-failure.schema.js'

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

/** The outcome of one draw: whether the relation held, and whether the draw was an instance of it. */
export interface LawVerdict {
  readonly holds: boolean
  readonly instance: boolean
}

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
    throw new LawDrawFailed({ law, detail: describeError(error) })
  }
}

const runsField = (budget: ProvidedPropertyBudget | undefined): number | undefined =>
  budget === undefined ? undefined : budget.runs

const providedRuns = (): number | undefined => runsField(inject('@systemfsoftware/vitest:property-check'))

const orDefaultRuns = (runs: number | undefined): number => runs ?? DEFAULT_RUNS

const runsOf = (own: number | undefined): number => orDefaultRuns(own ?? providedRuns())

const detailOf = (cause: Cause.Cause<unknown>): string => Formatter.format(Cause.squash(cause))

const lawStep = <V extends ReadonlyArray<unknown>, E>(
  law: string,
  values: V,
  judge: (values: V) => Effect.Effect<LawVerdict, E>,
  note: (verdict: LawVerdict) => void,
): Effect.Effect<boolean, LawErred> =>
  judge(values).pipe(
    Effect.catchCause((cause) =>
      Effect.fail(new LawErred({ law, counterexample: Formatter.format(values), detail: detailOf(cause) }))
    ),
    Effect.map((verdict) => {
      note(verdict)
      return verdict.holds
    }),
  )

type Falsified<A> = Arbitrary.Falsified<A, LawErred>

type Unchecked = Arbitrary.Exhausted | Arbitrary.ReplayMismatch

type Unsuccessful<A> = Falsified<A> | Unchecked

const falsifiedOf = <A>(law: string, result: Falsified<A>): LawFailure =>
  result.failure._tag === 'PropertyError'
    ? result.failure.error
    : new LawRefuted({ law, counterexample: Formatter.format(result.shrunkInput) })

const uncheckedOf = (law: string, result: Unchecked): LawFailure =>
  new LawDrawFailed({ law, detail: Arbitrary.formatCheckFailure(result) ?? result._tag })

const failureOf = <A>(law: string, result: Unsuccessful<A>): LawFailure =>
  result._tag === 'Falsified' ? falsifiedOf(law, result) : uncheckedOf(law, result)

/** Runs one law and answers whether any draw was an instance of the relation it states. */
const checkLaw = async <G extends Gens, E>(
  law: string,
  of: G,
  judge: (values: Values<G>) => Effect.Effect<LawVerdict, E>,
  runs: number,
): Promise<boolean> => {
  const arbitrary = arbitraryOrFailed(law, of)
  let instanced = false
  const note = (verdict: LawVerdict): void => {
    if (verdict.instance) instanced = true
  }
  const result = await Effect.runPromise(
    Arbitrary.checkEffect(arbitrary, (values) => lawStep(law, values, judge, note), {
      runs,
      size: LAW_MAX_SIZE,
    }),
  )
  if (result._tag !== 'Passed') throw failureOf(law, result)
  return instanced
}

export const runLaw = async <G extends Gens, E>(
  law: string,
  of: G,
  judge: (values: Values<G>) => Effect.Effect<LawVerdict, E>,
  runs?: number,
): Promise<boolean> => checkLaw(law, of, judge, orDefaultRuns(runs))

interface SkipContext {
  skip(note?: string): unknown
}

const register = (name: string, run: (context: SkipContext) => Promise<void>): void => {
  it(name, { meta: { effectVitestMarked: true } }, run)
}

const asVerdict = (holds: boolean): LawVerdict => ({ holds, instance: true })

export const prop = <const G extends Gens, S>(
  name: string,
  spec: PropertySpec<G, S>,
  holds: (subject: S, values: Values<G>) => boolean,
): void =>
  register(name, async () => {
    await checkLaw(
      name,
      spec.of,
      (values) => Effect.sync(() => asVerdict(holds(spec.subject, values))),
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
      (values) => Effect.suspend(() => holds(spec.subject, values)).pipe(Effect.map(asVerdict)),
      runsOf(spec.runs),
    )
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
