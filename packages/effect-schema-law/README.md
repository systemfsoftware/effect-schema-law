# @systemfsoftware/effect-schema-law

Property-test codec and generation laws for [Effect Schema](https://effect.website), as ordinary Vitest tests.

Effect's documentation states [The Rule of Schemas](https://effect.website/docs/v3/schema/introduction#the-rule-of-schemas): schemas should be defined so that encoding and then decoding a value returns the original value. A schema whose encoder and decoder disagree still compiles, and its ordinary tests can pass. `ruleOfSchemas` turns that rule into tests that try the edge values of every part of the schema, the same ones on every run. `recursionLaws` adds the matching generation laws for recursive unions.

## Install

```sh
pnpm add -D @systemfsoftware/effect-schema-law vitest
```

`effect` and `vitest` are peer dependencies. Install `effect` with your application if it is not already there. `vitest` is marked optional only so installing this package outside a test toolchain does not warn; registering laws requires it. No other test runner or property-testing engine is needed.

## Quick start

```ts
import { ruleOfSchemas } from '@systemfsoftware/effect-schema-law'
import { Schema as S } from 'effect'

const Email = S.String.pipe(S.brand('Email'))

// In a Vitest test file (or in an `if (import.meta.vitest !== void 0)` block).
// Registers the codec property tests for this schema.
ruleOfSchemas('Email', Email)
```

Call `ruleOfSchemas(name, schema)` at the top level of a Vitest test file, or inside an `if (import.meta.vitest !== void 0)` block in the module that declares the schema. A bundler that defines `import.meta.vitest` as `undefined` compiles that branch away, so nothing reaches your published output.

`@systemfsoftware/effect-schema-vite` can generate the law suite automatically for every exported schema it discovers. `ruleOfSchemas` is also usable directly when you want to choose the schemas yourself.

## What `ruleOfSchemas` checks

`ruleOfSchemas(name, schema)` registers up to two property tests for the codec:

- **Round-trip identity** — `decode(encode(x))` is equivalent to `x`.
- **Encode stability** — re-encoding the decoded value is equivalent to the original encoded form.
- **One-way schemas** — a codec that refuses one direction settles the laws that can apply to it. See [One-way schemas](#one-way-schemas).
- **Determinism** — when a refusal is observed, an additional law checks that decoding or encoding twice yields the same outcome and equivalent values.
- **Never a silent pass** — a law whose values never produce an instance ends skipped with a reason. A refutation is raised before the skip decision.

A failing law says what broke, shows the input and what the codec did with it, and suggests a fix. When the fault is in one part of a larger schema, a `part` line names it, such as `.items[].count`:

```text
LawRefuted: ∀x_EmailEnc_=x: decoding the encoded value returned a different value
  input: "\t"
  encoded: "\t"
  decoded: ""
  expected: decoded equals input
  fix: make decode undo encode. If decode normalizes on purpose, accept only normalized values on the Type side, ...
```

| Failure         | Meaning                                                                                              |
| --------------- | ---------------------------------------------------------------------------------------------------- |
| `LawRefuted`    | The codec ran and broke the law. A codec that fails with a schema issue shows that issue.            |
| `LawErred`      | The codec threw or ran asynchronously. `step` names the side, and the original error is the `cause`. |
| `LawDrawFailed` | No input could be generated, so the law was not judged.                                              |

## Which values are tried

The round-trip laws make no random draws unless you ask for them, so the same code gives the same result on every run. They test each part that can break by itself, innermost first, and then the whole schema. A part can break when it has a transformation, a check or a declared type, or is a union.

Each part is tried with:

- **The range of its types** — for numbers, both signs around every power of two and ten, fractions, `-0`, `NaN` and the infinities. For strings, every ASCII character, whitespace and one character from each Unicode category, in several positions, and lengths up to 1,025. For lists, items all different and all equal, in lengths up to 1,025 where a transformation reads the list and up to 9 elsewhere.
- **The limits it declares**, such as `isBetween`, `isMaxLength` and the values beside them, whatever their size.
- **The constants of its code**, passed as `constants`. A codec usually breaks beside a number or a string it mentions. `@systemfsoftware/effect-schema-vite` reads them from the source for you.
- **Every value**, when there are at most 4,096. A struct of twelve flags has all its combinations tried.

A part that only groups others, such as a plain struct or a union whose members carry different tags, gets a few values of each field. The fields themselves get the full set where they are tested. A union whose members carry no tag gets each character and constant once, not in several positions.

A schema listed in `testedElsewhere` is left out where another schema holds it, because its own laws already test it. An optional field is still tried with its key missing. `@systemfsoftware/effect-schema-vite` lists the package's exported schemas for you.

A value from one member of a union must come back as a value of that member. This finds a union such as `{ id }` or `{ id, name }` that drops `name`.

The schema and the options below decide how much work a law does, so the laws ignore the `testTimeout` of your Vitest config. On a busy machine a law takes longer and gives the same result.

### Telling `-0` from `0`

The laws compare with the schema's own equivalence, and Effect's says `-0` equals `0`. To make a codec that loses the sign fail, declare a stricter equivalence:

```ts
const Signed = S.Number.pipe(S.overrideToEquivalence(() => Object.is))
```

### What the laws can miss

- **A combination of conditions**, such as text of exactly five characters with a `Q` in the middle. Set `runs` to add random draws for a schema at risk of this.
- **A value nothing points to**, such as a number that is wrong by itself and appears only inside a third-party library.
- **Input the schema should have refused.** Every value tried is one the schema accepts.

## Options and API

```ts
ruleOfSchemas('Timeout', Timeout, { constants: [86400, 'never'], runs: 250 })

// Curried form
ruleOfSchemas('Timeout')(Timeout, { constants: [86400, 'never'], runs: 250 })
```

| Export                 | Signature                                 | What it does                                                                                |
| ---------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------- |
| `ruleOfSchemas`        | `(name, schema, options?) => void`        | Registers the codec laws for an Effect `Codec`.                                             |
| `recursionLaws`        | `(label, schema) => void`                 | Registers generation laws for a recursive union, or nothing if there is no recursion cycle. |
| `RuleOfSchemasOptions` | `{ constants?, runs?, testedElsewhere? }` | The options below.                                                                          |

| Option            | Type                                        | Default | What it does                                                                                                                   |
| ----------------- | ------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `constants`       | `ReadonlyArray<number \| bigint \| string>` | `[]`    | Constants of the codec's code. The laws also try the values beside them, and text and lists of those lengths.                  |
| `runs`            | `number`                                    | —       | Adds this many random draws to each round-trip law. For the determinism laws of a one-way schema, it replaces the draw budget. |
| `testedElsewhere` | `ReadonlyArray<Schema.Top>`                 | `[]`    | Schemas with laws of their own, which are not tested again inside this one.                                                    |

Without `runs`, the determinism laws draw 100 inputs, or the budget your test runner provides.

## One-way schemas

A schema may forbid a direction with `SchemaGetter.forbidden`, and Effect reports the restriction as a `Forbidden` schema issue. A schema that refuses every value in one direction has no round trip, so it spends no draws on one. It keeps the law for its working direction, and the report shows the round trip as skipped.

A schema that refuses only some values, such as an array of a decode-only element, keeps its round-trip laws. They hold for a value the codec refuses. A value that encodes must still round-trip, and any failure that is not a `Forbidden` issue refutes as before.

The laws recognize a one-way schema from what the codec returns, never from a name, suffix, or annotation. At registration, a fixed sample of 33 Type-side values decides which laws are registered and how they are titled:

- `∀x_<name>Enc_=x` and `∀x_<name>_=x` — no refusal was sampled; the schema is held to the round trip.
- `∀x_<name>Enc_→Forbidden|=x` and `∀x_<name>_→Forbidden|=x` — some sampled values were refused; the values it refuses have no round trip to state.
- `∀x_<name>_=x (not run: all 33 sampled values refused)` — one direction refused every sampled value. This entry is always skipped and stands for both round-trip laws.
- `∀i_<name>Dec_→Deterministic` — added when an encode refusal was sampled. `i` is drawn from `Schema.toEncoded(schema)`; decoding it twice must yield the same outcome and equivalent values, and a decoded value must be one the encode law accepts.
- `∀x_<name>Enc_→Deterministic` — added when a decode refusal was sampled (an encode-only schema). Encoding `x` twice must yield the same outcome and equivalent encoded values.

The verdict of a law that runs never depends on the sample: a refusal drawn at run time holds under either title. A codec that accepts only a few rare values can be sampled as one that refuses everything. Its round-trip laws then do not run, so give those values an example test.

The generated laws do not prove that a one-way decode maps each input to the right value — a decoder that returns a constant passes them. That proof is an example, a property of its own, or an adapter's contract cases. Decode totality over the Encoded side is not required either: a decoder that refuses unwelcome input is a working codec.

## A law that evaluated nothing

A law never reports a pass for a relation no value evaluated. When every value held but none was an instance, the test ends skipped with the reason:

- a surviving-direction decode law whose Encoded side the generator cannot draw decodable values from — declare the wire format on the Encoded side so the generator can draw it, or write the transformation over the parsed value; until then only examples and contract cases exercise the decoder;
- a Type-side law titled `=x` on which no value completed a round trip, or an encode-determinism law on which no value encoded.

A law under a `→Forbidden|=x` title has an instance on every value, because the refusal is part of what it states.

## Recursive schemas

`recursionLaws(label, schema)` adds the generation laws a recursive union needs. Pass the schema that is the recursion point — the `Schema.suspend` that returns the union, or the union itself. A schema without a recursive union at that root registers nothing:

```ts
import { recursionLaws } from '@systemfsoftware/effect-schema-law'

// Beside ruleOfSchemas — registers the recursion laws for a recursive union.
recursionLaws('Expr', Expr)
```

The recursion laws check:

- **Nesting inside the declared ceiling** — every generated value stays within the budget the schema declares. A schema that declares none is held to the fixed per-suspension ceiling.
- **Deep values stay reachable** — a sample of generated values keeps a floor of deeply nested values. Registered only when the declaration asks for more depth than stock derivation reaches.
- **Every member stays inhabited** — each member of the cycle is reachable from generation.

A recursive union declares its budget with a `recursionBudget` annotation. `@systemfsoftware/effect-schema-recursion-budget` materializes that annotation for the generator; `@systemfsoftware/effect-schema-vite` includes its transform. A budget that nothing materialized fails the suite by name (`Budget_RequiresTransform`) rather than quietly generating stock values.

## Support

Report bugs or open issues in the [effect-schema-law issue tracker](https://github.com/systemfsoftware/effect-schema-law/issues).

## License

[Apache-2.0](https://github.com/systemfsoftware/effect-schema-law/blob/main/LICENSE). Part of [systemfsoftware/effect-schema-law](https://github.com/systemfsoftware/effect-schema-law).
