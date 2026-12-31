import { Effect, Schema as S, SchemaGetter } from 'effect'
import { TestRunner } from 'vitest'
import { ruleOfSchemas, type RuleOfSchemasOptions } from './mod.js'

export const codecVia = <T, W, WE>(
  wire: S.Codec<W, WE>,
  type: S.Codec<T>,
  encode: (value: T) => W,
  decode: (wire: W) => unknown,
): S.Codec<T, WE> =>
  wire.pipe(
    S.decodeTo(type, {
      encode: SchemaGetter.transform(encode),
      decode: SchemaGetter.transformEffect((value: W) =>
        S.decodeUnknownEffect(type)(decode(value)).pipe(Effect.mapError((error) => error.issue))
      ),
    }),
  )

type Law = () => unknown

const lawsRegisteredBy = (register: () => void): ReadonlyArray<Law> => {
  const { tasks } = TestRunner.getCurrentSuite()
  const before = tasks.length
  register()
  return tasks.splice(before).flatMap((task): ReadonlyArray<Law> =>
    task.type === 'test' ? [TestRunner.getTestFn(task)] : []
  )
}

const failureOf = async (law: Law): Promise<ReadonlyArray<unknown>> => {
  try {
    await law()
    return []
  } catch (error) {
    return [error]
  }
}

export const failuresOfRegisteredLaws = <T, E>(
  schema: S.Codec<T, E>,
  options?: RuleOfSchemasOptions,
): Effect.Effect<ReadonlyArray<unknown>> => {
  const laws = lawsRegisteredBy(() => ruleOfSchemas('Subject', schema, options))
  return Effect.promise(async () => (await Promise.all(laws.map(failureOf))).flat())
}
