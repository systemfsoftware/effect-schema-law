import { it } from '@systemfsoftware/vitest'
import { Effect, Option, Schema as S, SchemaGetter, SchemaParser, SchemaTransformation } from 'effect'
import { describe } from 'vitest'
import { ruleOfSchemas } from './mod.js'
import { codecVia, failuresOfRegisteredLaws } from './registered-laws.fixture.js'

if (import.meta.vitest !== void 0) {
  const Port = S.Int.check(S.isBetween({ minimum: 1, maximum: 65_535 }))

  const Truncated = codecVia(S.String, S.Int, (value) => String(value | 0), Number)

  const wrongOnlyAt = (wrong: number, type: S.Codec<number>) =>
    codecVia(S.String, type, (value) => String(value === wrong ? value - 1 : value), Number)

  const FLAGS = Array.from({ length: 12 }, (_, index) => `flag${index}`)

  const Flags = S.Struct(Object.fromEntries(FLAGS.map((flag) => [flag, S.Boolean])))

  const bitsOf = (flags: typeof Flags.Type): string => FLAGS.map((flag) => flags[flag] === true ? '1' : '0').join('')

  const OneWrongFlagCombination = codecVia(
    S.String,
    Flags,
    (flags) => bitsOf(flags).replace('101100111010', '000000000000'),
    (bits) => Object.fromEntries(FLAGS.map((flag, index) => [flag, bits[index] === '1'])),
  )

  const DropsName = S.Union([S.Struct({ id: S.Int }), S.Struct({ id: S.Int, name: S.String })])

  const JsonInt = S.fromJsonString(S.Int)

  const FromText = codecVia(S.String, S.Number.pipe(S.overrideToEquivalence(() => Object.is)), String, Number)

  const TruncatedDeepInside = S.Struct({
    items: S.Array(
      S.Struct({
        ...Object.fromEntries(Array.from({ length: 30 }, (_, index) => [`field${index}`, S.String])),
        count: Truncated,
      }),
    ),
  })

  const LargeNumberTakesTheFirstMember = S.Union([
    S.Struct({ size: S.Int.check(S.isGreaterThan(1000)) }),
    S.Struct({ size: S.Int, reason: S.String }),
  ])

  const OneWordTakesTheFirstMember = S.Union([
    S.Struct({ role: S.Literal('admin') }),
    S.Struct({ role: S.String, name: S.String }),
  ])

  const PrefixedIdTakesTheFirstMember = S.Union([
    S.Struct({ id: S.String.check(S.isStartingWith('usr_'), S.isMinLength(5)) }),
    S.Struct({ id: S.String, name: S.String }),
  ])

  const Named = S.Struct({ name: S.String })

  const StripsAPrefixOnEveryCheck = Named.pipe(
    S.decodeTo(
      S.declareConstructor<typeof Named.Type>()(
        [Named],
        ([named]) => (input, _ast, options) =>
          Effect.map(
            SchemaParser.decodeUnknownEffect(named)(input, options),
            ({ name }) => ({ name: name.replace(/^usr_/, '') }),
          ),
        {
          expected: 'a named value',
          toEquivalence: ([named]) => named,
          toCodecArbitrary: () => S.link<typeof Named.Type>()(Named, SchemaTransformation.passthrough()),
        },
      ),
      SchemaTransformation.passthrough(),
    ),
  )

  const NaNIsNeverEqual = S.Number.pipe(S.overrideToEquivalence(() => (left: number, right: number) => left === right))

  const TaggedWithItsOwnEquality = S.Union([
    S.Struct({ _tag: S.tag('Measured'), value: NaNIsNeverEqual }),
    S.Struct({ _tag: S.tag('Missing') }),
  ])

  const FAILING: Readonly<
    Record<string, { readonly failures: Effect.Effect<ReadonlyArray<unknown>>; readonly shows: Record<string, string> }>
  > = {
    IntegersAreCutTo32Bits: {
      failures: failuresOfRegisteredLaws(Truncated),
      shows: { input: '2147483648', decoded: '-2147483648' },
    },
    OnlyTheDeclaredMaximumIsWrong: {
      failures: failuresOfRegisteredLaws(wrongOnlyAt(65_535, Port)),
      shows: { input: '65535', decoded: '65534' },
    },
    OneFieldDeepInsideIsWrong: {
      failures: failuresOfRegisteredLaws(TruncatedDeepInside),
      shows: { part: '.items[].count', input: '{"field":2147483648}' },
    },
    AStrictEquivalenceSeesTheLostSignOfZero: {
      failures: failuresOfRegisteredLaws(FromText),
      shows: { input: '-0', decoded: '0' },
    },
    OnlyANumberFromTheSourceIsWrong: {
      failures: failuresOfRegisteredLaws(wrongOnlyAt(86_400, S.Int), { constants: [86_400] }),
      shows: { input: '86400', decoded: '86399' },
    },
    OneCombinationOfTwelveFlagsIsWrong: {
      failures: failuresOfRegisteredLaws(OneWrongFlagCombination),
      shows: { encoded: '"000000000000"' },
    },
    AUnionDropsAField: {
      failures: failuresOfRegisteredLaws(DropsName),
      shows: { decoded: '{"id":0}' },
    },
    AUnionDropsAFieldOnlyBesideALargeNumber: {
      failures: failuresOfRegisteredLaws(LargeNumberTakesTheFirstMember),
      shows: { decoded: '{"size":1023}' },
    },
    AUnionDropsAFieldOnlyBesideOneWord: {
      failures: failuresOfRegisteredLaws(OneWordTakesTheFirstMember, { constants: ['admin'] }),
      shows: { decoded: '{"role":"admin"}' },
    },
    AUnionDropsAFieldOnlyBesideAPrefixedId: {
      failures: failuresOfRegisteredLaws(PrefixedIdTakesTheFirstMember, { constants: ['usr_'] }),
      shows: { decoded: '{"id":"usr_a"}' },
    },
    ADeclarationStripsAPrefixOnEveryCheck: {
      failures: failuresOfRegisteredLaws(StripsAPrefixOnEveryCheck, { constants: ['usr_'] }),
      shows: { input: '{"name":"usr_"}', decoded: '{"name":""}' },
    },
    AFieldOfATaggedMemberNeverEqualsItself: {
      failures: failuresOfRegisteredLaws(TaggedWithItsOwnEquality),
      shows: { part: '.value', input: '{"field":NaN}' },
    },
    AUnionInAListDropsAField: {
      failures: failuresOfRegisteredLaws(S.Array(DropsName)),
      shows: { part: '[]', decoded: '{"id":0}' },
    },
    AUnionInsideJsonTextDropsAField: {
      failures: failuresOfRegisteredLaws(S.fromJsonString(DropsName)),
      shows: { decoded: '{"id":0}' },
    },
  }

  for (const [fault, { failures, shows }] of Object.entries(FAILING)) {
    it(`Should_ShowTheBrokenValue_When_${fault}`, function*({ expect }) {
      const [failure] = yield* failures
      yield* expect(failure).toMatchObject({
        _tag: 'LawRefuted',
        observed: expect.arrayContaining(Object.entries(shows)),
      })
    })
  }

  class Person extends S.Class<Person>('Person')({ name: S.String, age: S.optional(S.Int) }) {}

  interface Tree {
    readonly value: number
    readonly children: ReadonlyArray<Tree>
  }

  const Tree = S.Struct({ value: S.Int, children: S.Array(S.suspend((): S.Codec<Tree> => Tree)) })

  const UndeclaredLeavesTheKeyOut = S.Struct({
    source: S.optionalKey(S.String).pipe(
      S.decodeTo(S.String, {
        decode: SchemaGetter.withDefault(Effect.succeed('undeclared')),
        encode: SchemaGetter.transformOptional(Option.filter((source: string) => source !== 'undeclared')),
      }),
    ),
  })

  const CORRECT: Readonly<Record<string, Effect.Effect<ReadonlyArray<unknown>>>> = {
    NumberFromString: failuresOfRegisteredLaws(S.NumberFromString),
    FiniteFromString: failuresOfRegisteredLaws(S.FiniteFromString),
    BigIntFromString: failuresOfRegisteredLaws(S.BigIntFromString),
    DateFromString: failuresOfRegisteredLaws(S.DateFromString),
    DateFromMillis: failuresOfRegisteredLaws(S.DateFromMillis),
    JsonInt: failuresOfRegisteredLaws(JsonInt),
    UndeclaredLeavesTheKeyOut: failuresOfRegisteredLaws(UndeclaredLeavesTheKeyOut),
    Person: failuresOfRegisteredLaws(Person),
    Tree: failuresOfRegisteredLaws(Tree),
    OptionOfNumber: failuresOfRegisteredLaws(S.Option(S.Number)),
    MapOfNumbers: failuresOfRegisteredLaws(S.ReadonlyMap(S.String, S.Number)),
  }

  const tried: Array<number> = []

  const RecordsEachPort = codecVia(S.String, Port, (port) => {
    tried.push(port)
    return String(port)
  }, Number)

  const portLaws = failuresOfRegisteredLaws(RecordsEachPort)

  it('Should_TryBothDeclaredLimitsAndNothingBeyondThem_When_TheSchemaDeclaresARange', function*({ expect }) {
    yield* portLaws
    yield* expect([Math.min(...tried), Math.max(...tried)]).toEqual([1, 65_535])
  })

  const portsEncodedIn = (schemaWith: (port: S.Codec<number, string>) => S.Codec<unknown, unknown>) => {
    const encoded: Array<number> = []
    const CountsEachPort = codecVia(S.String, Port, (port) => {
      encoded.push(port)
      return String(port)
    }, Number)
    return failuresOfRegisteredLaws(schemaWith(CountsEachPort)).pipe(Effect.map(() => encoded.length))
  }

  const encodedAlone = portsEncodedIn((port) => S.Struct({ port }))
  const encodedBesideText = portsEncodedIn((port) => S.Struct({ port, text: S.String }))
  const encodedInAChoice = portsEncodedIn((port) =>
    S.Union([S.Struct({ port, text: S.String }), S.Struct({ port, text: S.String })])
  )

  it('Should_AddLittleWork_When_AStructGainsAPlainField', function*({ expect }) {
    yield* expect(yield* encodedBesideText).toBeLessThan(2 * (yield* encodedAlone))
  })

  it('Should_AddLittleWork_When_TextStandsInMembersWithoutATag', function*({ expect }) {
    yield* expect(yield* encodedInAChoice).toBeLessThan(8 * (yield* encodedAlone))
  })

  const Price = wrongOnlyAt(40_009, S.Int)

  const KeepsAMissingKeyAsEmptyText = S.String.pipe(
    S.decodeTo(S.optionalKey(S.String), {
      decode: SchemaGetter.passthrough(),
      encode: SchemaGetter.withDefault(Effect.succeed('')),
    }),
  )

  const DropsTheNote = S.Union([S.Struct({ price: Price }), S.Struct({ price: Price, note: S.String })])

  const priceOptions = { constants: [40_009], testedElsewhere: [Price] }

  const invoiceAlone = failuresOfRegisteredLaws(S.Struct({ price: Price }), { constants: [40_009] })
  const invoiceBesidePrice = failuresOfRegisteredLaws(S.Struct({ price: Price }), priceOptions)
  const priceByItself = failuresOfRegisteredLaws(Price, priceOptions)
  const wrapperWithItsOwnFault = failuresOfRegisteredLaws(DropsTheNote, priceOptions)
  const missingKey = failuresOfRegisteredLaws(S.Struct({ note: KeepsAMissingKeyAsEmptyText }), {
    testedElsewhere: [KeepsAMissingKeyAsEmptyText],
  })

  it('Should_ReportAFaultInAPart_When_NothingElseTestsThePart', function*({ expect }) {
    yield* expect(yield* invoiceAlone).not.toEqual([])
  })

  it('Should_LeaveAPartOut_When_ItIsTestedElsewhere', function*({ expect }) {
    yield* expect(yield* invoiceBesidePrice).toEqual([])
  })

  it('Should_ReportAFaultInTheSchemaItself_When_ItIsListedAsTestedElsewhere', function*({ expect }) {
    yield* expect(yield* priceByItself).not.toEqual([])
  })

  it('Should_ReportAFaultOfTheWrapper_When_ItsPartIsTestedElsewhere', function*({ expect }) {
    yield* expect(yield* wrapperWithItsOwnFault).not.toEqual([])
  })

  it('Should_ReportAFaultOnAMissingKey_When_TheFieldIsTestedElsewhere', function*({ expect }) {
    yield* expect(yield* missingKey).not.toEqual([])
  })

  const TEST_LIMIT_MILLIS = 1

  const OutlastsTheTestLimit = codecVia(S.String, S.Literals(['a', 'b']), (letter) => {
    const end = performance.now() + 5 * TEST_LIMIT_MILLIS
    while (performance.now() < end);
    return letter
  }, (letter) => letter)

  describe('OutlastsTheTestLimit', { timeout: TEST_LIMIT_MILLIS }, () => {
    ruleOfSchemas('OutlastsTheTestLimit', OutlastsTheTestLimit, { runs: 2 })
  })

  for (const [name, failures] of Object.entries(CORRECT)) {
    it(`Should_PassTheLaws_When_TheSchemaIs${name}`, function*({ expect }) {
      yield* expect(yield* failures).toEqual([])
    })
  }
}
