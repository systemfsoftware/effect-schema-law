---
title: Boundary values in the schema laws - Plan
type: feat
date: 2026-12-31
topic: boundary-values-in-schema-laws
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# Boundary values in the schema laws - Plan

## Goal Capsule

- **Objective:** A codec that breaks on an edge value fails its tests on every run, and CI no longer needs 1,000 random draws per law.
- **Means:** The laws check a fixed set of values, worked out from the schema's types and from the constants in the codec's own source. Every run tries the same set: local, pull request or any other.
- **Product authority:** The request to make the laws stronger without 1,000 runs in CI, without brittle rules and without a table of draw counts. Effect's documentation decides what "equivalent" means.
- **Execution profile:** One pull request, four units in order.
- **Stop conditions:** Stop if a correct public schema fails its laws under the fixed values and the cause is the values, not the schema.
- **Open blockers:** None.

---

## Product Contract

### Summary

The laws test each part of a schema that can break against the same values every time, with no random draws. The values come from three places: the full range of each primitive type, the constants written in the codec's source, and the limits the schema declares. A schema with few enough possible values has all of them tried. Each union is also checked member by member, which finds a field lost to the wrong member.

### Problem Frame

In CI a law draws 1,000 values, because `@systemfsoftware/vitest` sets that budget when `CI` is set and the laws inherit it. More draws repeat the same distribution, so they cannot reach a value the distribution excludes.

Generation size is capped at 10. At that size an unbounded integer stays within ±100, and strings and arrays hold at most ten items. A codec that breaks at 86,400, at 2^50 or on a byte-order mark passes at any number of draws.

Some faults stay hidden even when the value is drawn. A union of `{ id }` and `{ id, name }` with no tag drops `name`, and the derived equality then compares both values against the first member and calls them equal.

### Evidence

All results use effect 4.2.1 and a scratch prototype. "Today" is the current generator at size 10. "Fixed values" is the proposed check, with no random draws. A bug counts as caught only when every suite of eight caught it.

| Bugs                                                                    | Today, 10,946 draws | Fixed values |
| ----------------------------------------------------------------------- | ------------------- | ------------ |
| 26 codec faults rebuilt from Effect's changelogs                        | 19                  | 26           |
| 14 faults written to defeat an earlier version of this design           | 9                   | 13           |
| 14 faults from the `devalue`, `superjson` and `qs` changelogs, held out | 11                  | 12           |

The held-out faults were chosen and rebuilt after the generator was frozen. The rebuilt faults follow each changelog's description and are not the original code. Each was checked to fail for the published reason.

Today's generator never caught these at 10,946 draws: a dropped byte-order mark, text equal to `null` read as null, extra trailing line breaks, a lone carriage return, a duration too large to parse, the untagged union, a list of more than 20 items, a list of more than 1,000 items, and a surrogate pair split at character 1,024.

The fixed values missed three:

- a surrogate pair split at character 1,024;
- a list of more than 1,000 items, because the prototype capped lists at 256. Without that cap it was caught;
- text wrong only when it is five characters long with `Q` in the middle. At random, 10,946 draws found it every time. It is the only one of the 54 faults that random draws found and the fixed values missed.

Earlier evidence that random draws scale poorly still holds. With a fault in one of 40 union members, 987 draws on the whole schema found it on 11% of runs.

The laws were also run on 617 schemas from six public repositories:

- **False alarms:** none. Five decode-only schemas refused to encode, which the shipped law already treats as a refusal.
- **Time:** the fixed values took 36 s on one core, against 44 s for 1,000 draws of the single-value law.

### Key Decisions

- **Choose better values; do not draw more.** Raising 1,000 draws to 10,946 still misses seven of the 26 published faults. Governs R1, R2, R24.
- **Derive the values; do not list them by hand.** A hand-written list holds only the edges its author thought of. The ranges of a type come from its representation, and the rest from the codec's source. Governs R2, R24, R25.
- **Take constants from the source.** Codecs usually break beside a number or a string they mention. Hypothesis, the Python testing library, does the same. A constant that is missed only means fewer values tried, never a false failure. Governs R24.
- **Judge a union value by the member it came from.** This finds a dropped field with Effect's own equality. It needs no rule about which members overlap and no second comparison. Governs R18.
- **No random draws.** The same code then gives the same result on every run, and there is no draw count to tune. Governs R10.
- **No nightly search, and so no cache for one.** In the evidence, 10,946 draws added one fault in 54 over the fixed values. A cached nightly result would save time only for the next nightly run: a pull request that changes a package cannot reuse it, and one that does not change it already reuses its own result. Governs R10.
- **Effect's equivalence stays the default.** Effect states the round trip as `decode(encode(value)) ≈ value`, and its equivalence says `-0 ≈ 0`. A stricter default would fail every JSON-text codec with a plain number in it, because `JSON.stringify(-0)` is `"0"`. Governs R8, R9.

### Requirements

**Values tried**

- R1. On every run, the round-trip laws try a fixed set of values on each part of a schema that can break. A part can break when it has a transformation, a check of its own or a declared type, or is a union.
- R2. The fixed set covers the full range of each primitive type:
  - numbers: both signs at every power of two and of ten and the numbers beside them, fractions, zero, `-0`, `NaN`, both infinities and the largest and smallest magnitudes;
  - big integers: both signs at every power of two to 128 bits, and the numbers beside them;
  - strings: every ASCII character, every whitespace character and one character from each Unicode category, each alone, first, last, in the middle and doubled; lengths on both sides of each power of two; and the names every JavaScript object inherits;
  - lists: lengths on both sides of each power of two up to 1,024, with all items different and with all items equal.
- R24. The fixed set includes the numbers, strings and patterns written in the codec's own source, the values beside them, and strings and lists of those lengths. The codec's own source is its file and the files of the same package that it imports.
- R3. The minimum and maximum a schema declares, including length limits, are in the fixed set.
- R4. A value is used only where the schema's own type accepts it.
- R5. The fixed set reaches every field at any depth, every member of a union, record keys and values, and the contents of wrappers such as `Option`. It grows with the longest field, not with the number of fields.
- R25. A schema with few possible values, such as a set of flags or a pair of codes, has every value tried.
- R6. A part whose type has no known range uses a sample from Effect's own generator with a fixed seed.
- R20. Each part that can break is tested by itself, wherever it sits in the schema, and the whole schema is tested as well.
- R21. A part whose encoding can leave its key out is tested inside a struct with one field, because a missing key has no meaning elsewhere.
- R22. Only parts on the decoded side are tested alone. The schema on the wire side of a transformation may accept values its transformation never produces.
- R7. A failure names the field or part, and the value that broke the round trip, not only the whole input.

**Equality**

- R8. The laws judge equality with the schema's own equivalence, as they do today.
- R9. A schema whose equivalence tells `-0` from `0` fails on every run when its codec loses the sign.
- R18. A value drawn from one member of a union must return as a value of that member, equal under that member's equivalence.

**Run budget**

- R10. The values a round-trip law tries never depend on chance or on the budget the test runner sets. The sample of R6 has a fixed seed, so it is the same on every run. A `runs` value set for one schema adds that many random draws from Effect's own generator.

**Documentation and release**

- R12. The documentation describes where the values come from, shows how to make a schema strict about `-0`, and says which faults the laws can miss.
- R13. The change is released as a major version, because a suite that passes today can fail.

### Acceptance Examples

- AE1. **Covers R1, R2.**
  - **Given** an integer codec that truncates to 32 bits,
  - **When** its laws run,
  - **Then** the round-trip law fails.
- AE2. **Covers R3, R4.**
  - **Given** a port number from 1 to 65535 whose codec is wrong only at 65535,
  - **When** its laws run,
  - **Then** the law fails, and no value outside 1 to 65535 was tried.
- AE3. **Covers R5, R7, R20.**
  - **Given** a 31-field struct with the codec of AE1 on one field inside an array,
  - **When** its laws run,
  - **Then** the law fails and names that field and its value.
- AE4. **Covers R8.**
  - **Given** a JSON-text codec of an integer, which writes `-0` as `0`,
  - **When** its laws run,
  - **Then** they pass.
- AE5. **Covers R9.**
  - **Given** a number schema with `Schema.overrideToEquivalence(() => Object.is)` and a codec that writes `-0` as `0`,
  - **When** its laws run,
  - **Then** the law fails on every run.
- AE6. **Covers R2, R4.**
  - **Given** Effect's own `NumberFromString`, `FiniteFromString`, `BigIntFromString`, `DateFromString` and `DateFromMillis`,
  - **When** their laws run,
  - **Then** they pass.
- AE13. **Covers R24.**
  - **Given** a codec whose source compares its input with 86400 and is wrong only there,
  - **When** its laws run,
  - **Then** the law fails on every run.
- AE14. **Covers R25.**
  - **Given** a struct of twelve flags whose codec is wrong for one combination,
  - **When** its laws run,
  - **Then** the law fails on every run.
- AE9. **Covers R18, R20.**
  - **Given** a union of `{ id }` and `{ id, name }` with no tag, by itself, in a list, and inside JSON text,
  - **When** the laws run,
  - **Then** all three fail and show that `name` was dropped.
- AE12. **Covers R21.**
  - **Given** a correct field codec that writes the value "undeclared" as a missing key,
  - **When** the laws run,
  - **Then** they pass.
- AE15. **Covers R10.**
  - **Given** any schema with no `runs` value,
  - **When** its laws run twice with no change between them, once under each budget the test runner offers,
  - **Then** both runs try the same values and give the same result.

### Success Criteria

- All 26 published faults, and 12 or more of the 14 held-out ones, are tests that fail on every run without random draws.
- The laws of the 617 measured schemas take no longer than they do at 1,000 draws.
- The 617 schemas produce no false failure.

### Scope Boundaries

- **A nightly search, and any cache of results.** The key decision above gives the reason.
- **Combinations of conditions.** A fault that needs a certain length and a certain character at a certain place can pass. Today's 1,000 draws sometimes find one by chance. A schema at risk of this can set `runs`.
- **Constants outside the codec's package.** Values written inside third-party libraries are not read.
- **Encoded-side values.** The decode law of a one-way schema is unchanged.
- **Wrong acceptance.** The laws still cannot tell that a schema accepts input it should refuse, because every value they try is one the schema accepts.
- **Other properties.** The 1,000-draw CI tier stays for tests that are not schema laws.
- **Recursion laws and the one-way sample.** Neither changes.

### Dependencies / Assumptions

- `oxc-parser`, which can read the constants, is already a dependency of this repository.
- One author rebuilt every fault in the evidence. The changelogs decided which faults, not how each was written.
- `Schema.fromJsonString(Schema.Number)` already fails its laws in most suites, because JSON has no `NaN` or infinity. It will now fail every time.

### Sources

- The current laws: a size cap of 10, a default of 100 draws, and a budget inherited from the test runner.
- The "Run budgets" table in the `@systemfsoftware/vitest` README: 1,000 draws in CI, 100 locally, 10,000 nightly, 30 under mutation.
- [Hypothesis changelog](https://hypothesis.readthedocs.io/en/latest/changelog.html), version 6.131.1: constants collected from the code under test.
- [Effect Schema v4, Round-Trip](https://effect.website/docs/v4/schema/introduction#round-trip).

---

## Planning Contract

Product Contract preservation: changed after its requirements review. R10 now allows the fixed-seed sample of R6, R2 names the list lengths, and R24 names the files that count as the codec's source. The nightly requirements R11, R26 and R27 and the example AE16 are gone, and so is R16, which reported a draw count.

### Key Technical Decisions

- KTD1. **Values come from the schema's syntax tree.** A new module walks the decoded side of the schema with `SchemaAST` and returns a list of values for each node. A struct value takes one value from each field at the same index, shifted by the field's position, so the list is as long as its longest field (R5).
- KTD2. **Declared types are built through their own link.** Effect's `toCodecArbitrary` and `toCodec` annotations name the plain shape a class, `Option`, `Chunk` or map is built from. The fixed values of that shape go through the link. No list of wrapper names is needed. `Date` and `Uint8Array` have no usable link, so the module builds them from a timestamp and from bytes. Governs R5, R6.
- KTD3. **A sample fills the gaps.** Recursive nodes, pattern strings and declared types with no link add a sample from `Arbitrary.sampleEffect` with a fixed seed. So does any node whose checks refuse nearly every fixed value (R6).
- KTD4. **At most 4,096 values are tried exhaustively.** That is twelve flags, the size AE14 names (R25).
- KTD5. **Parts run innermost first.** The first failure is then the smallest part and its own value, so no shrinking is needed (R7, R20).
- KTD6. **A union is judged in one pass.** Each member's values go through the whole union. The result must be an instance of that member and equal under that member's equivalence. This replaces the plain round trip for the union part, because it is stricter (R18).
- KTD7. **Constants are read when the law files are written.** `effect-schema-vite` already knows each schema's file and already depends on `oxc-parser`. It passes the constants to the law through a new `constants` option. Someone who calls `ruleOfSchemas` directly can pass the same option. The law package cannot read source itself, because it runs in the test worker and has no dependencies. Governs R24.
- KTD8. **The round-trip laws ignore the runner's budget.** They use only their own `runs` option, which adds draws after the fixed values. The determinism laws of one-way schemas keep today's budget (R10).
- KTD9. **Test titles and test count stay the same.** Each schema still registers the same two laws, so reports and filters keep working.

### High-Level Technical Design

```mermaid
flowchart LR
  src[Schema's source file and same-package imports] --> mine[Read constants]
  mine --> shard[Generated law file]
  shard --> law[ruleOfSchemas]
  ast[Schema syntax tree] --> parts[Parts that can break]
  parts --> law
  law --> values[Fixed values of each part]
  values --> trip[Encode, decode, compare]
```

### Assumptions

- Following relative imports reaches the constants of a codec's helpers. An import that does not resolve to a `.ts` file is skipped, which only means fewer values.
- Constants of every file in the import closure are cheap enough. The census in the Verification Contract measures this. If it fails the time criterion, the closure is cut to direct imports.

### Risks

- **A correct schema fails.** Impact: a user's suite turns red for no reason. The census over the public schemas must show no failure that the schema itself does not cause.
- **A slow schema exceeds its test timeout.** The census reports the slowest schema. Long lists of nested values are the main cost, so long lists repeat a few small elements when the element is not a primitive.

---

## Implementation Units

### U1. Fixed values from a schema

- **Goal:** A list of values for any schema, from its types, limits and constants.
- **Requirements:** R2, R3, R4, R5, R6, R24, R25.
- **Dependencies:** None.
- **Files:** `packages/effect-schema-law/src/fixed-values.ts`, with its in-source tests.
- **Approach:** KTD1 to KTD4. Values refused by a node's checks are dropped at that node.
- **Test scenarios:**
  - Covers AE2. Every value of a port schema is between 1 and 65535, and both limits are present.
  - Covers AE14. A struct of twelve flags gives all 4,096 combinations.
  - A class, an `Option`, a map and a `Date` all give values their own schema accepts, holding the edges of their contents.
  - A recursive schema and a pattern string give the same values on two calls.
  - A record includes the key `__proto__` as its own key.
- **Verification:** The scenarios pass, and every value is accepted by the type it was made for.

### U2. Laws over parts and fixed values

- **Goal:** The round-trip laws try the fixed values on each part, and judge unions by member.
- **Requirements:** R1, R7, R8, R9, R10, R18, R20, R21, R22.
- **Dependencies:** U1.
- **Files:** `packages/effect-schema-law/src/breakable-parts.ts`, `packages/effect-schema-law/src/RuleOfSchemas.ts`, `packages/effect-schema-law/src/property.ts`, `packages/effect-schema-law/src/published-faults.test.ts`, `packages/effect-schema-law/etc/effect-schema-law.api.md`.
- **Approach:** KTD5, KTD6, KTD8, KTD9. A failure in a part adds a `part` line with its path to the report.
- **Test scenarios:**
  - Covers AE1, AE3. A 32-bit truncation fails, alone and in a 31-field struct, and the report names the field.
  - Covers AE4, AE6, AE12. The correct codecs pass.
  - Covers AE5. Strict equivalence fails on `-0`.
  - Covers AE9. The untagged union fails alone, in a list and in JSON text.
  - Covers AE15. A codec that counts its calls sees the same inputs under two different provided budgets.
  - Each rebuilt published fault fails its law. The fault table names the changelog each one comes from.
- **Verification:** All scenarios pass, and the existing one-way and title tests pass unchanged.

### U3. Constants from the source

- **Goal:** The generated law files pass each schema the constants of its own source.
- **Requirements:** R24.
- **Dependencies:** U2.
- **Files:** `packages/effect-schema-vite/src/source-constants.ts`, `packages/effect-schema-vite/src/schema-shards.ts`, `packages/effect-schema-vite/src/mod.ts`, `packages/effect-schema-vite/package.json`.
- **Approach:** KTD7. Follow the parser use in `packages/effect-schema-recursion-budget/src/recursion-budget-transform.ts`. Schemas of one file share one constant block in a shard.
- **Test scenarios:**
  - Covers AE13. A package whose codec is wrong only at 86400 fails through the plugin, with the number in the codec's file and with it in an imported file.
  - Numbers, big integers, strings, template text and regular-expression characters are all found. Import paths are not.
  - Two files that import each other finish.
- **Verification:** The scenarios pass and the existing plugin tests pass.

### U4. Documentation and release

- **Goal:** A reader knows what the laws try, what they can miss and how to make `-0` strict.
- **Requirements:** R12, R13.
- **Dependencies:** U1, U2, U3.
- **Files:** `packages/effect-schema-law/README.md`, `packages/effect-schema-vite/README.md`, one intent file in `.changeset/`.
- **Approach:** Replace the text about draw counts. Both packages take a major version: the law because suites can newly fail, and the plugin because it needs the new law.
- **Test expectation:** none, because this unit changes text only.
- **Verification:** The README examples match the exported options.

---

## Verification Contract

| Check                                           | Applies to | Passes when                                                                                              |
| ----------------------------------------------- | ---------- | -------------------------------------------------------------------------------------------------------- |
| Tests of the two changed packages               | U1, U2, U3 | All pass.                                                                                                |
| `pnpm check:static`                             | All        | Exit code 0.                                                                                             |
| Census of the public schemas with the built law | U2, U3     | No failure that the schema does not cause, and total time no longer than the current law at 1,000 draws. |
| The three fault sets with the built law         | U2         | 26 of 26 published, 12 or more of 14 held out, with no draws.                                            |

## Definition of Done

- Every requirement and acceptance example is covered by a test or by the census.
- The census and fault results are in the pull request's description.
- No prototype code or temporary script is in the diff.
- The changeset describes only what a user of the packages sees.
