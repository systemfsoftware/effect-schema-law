---
title: One-way schemas skip the round trip - Plan
type: feat
date: 2026-12-22
topic: one-way-schemas-skip-round-trip
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-brainstorm
execution: code
---

# One-way schemas skip the round trip - Plan

## Goal Capsule

- **Objective:** A test suite spends no round-trip runs on a schema that only works one way, and its report says so.
- **Product authority:** The request that a one-way schema spend no runs on a round trip. Effect's documentation decides what a one-way schema is.
- **Means:** Let the registration sample decide that a round trip does not exist (KTD1).
- **Stop conditions:** Stop if a two-way or partly one-way schema would change its titles or verdicts (R6, R7).
- **Execution profile:** One pull request, with this plan as its first commit.
- **Open blockers:** None.

---

## Product Contract

### Summary

A schema that refuses every sampled value in one direction no longer runs round-trip laws. It keeps the law that checks its working direction, and the report shows one entry saying the round trip was not run and why. Schemas that refuse only some values, and two-way schemas, behave as they do today.

### Problem Frame

A decode-only schema registers three laws today, one more than a two-way schema. Two of them state a round trip that no value can complete. They run the full budget, and no defect in the decoder can make either one fail.

This makes one-way schemas the most expensive kind to test. An author who correctly marks a schema as one-way pays more for it, and gets two green results that prove nothing about the code that runs.

### Key Decisions

- **Replace the round-trip laws, do not exclude the schema.** Excluding the schema would also drop the only law that can catch a decoder that throws, changes its answer or returns a value its own type rejects. Governs R1, R2.
- **The registration sample may decide that a round trip does not exist.** The earlier design let the sample choose the titles and which working-direction law is registered, but not whether the round-trip laws exist, because a codec that refuses rarely could be misjudged. That reason holds for a codec that refuses some values, not for one that refuses all of them. Governs R3, R4.
- **A missing round trip is reported.** A reader must be able to tell an untested relation from a tested one. Governs R5.

### Requirements

**Fully one-way schemas**

- R1. A schema whose codec refuses every sampled value runs no round-trip law and draws no value for one.
- R2. It keeps the law for its working direction: the decode law for a decode-only schema, the encode law for an encode-only schema. A schema that forbids both directions counts as decode-only, and its decode law ends skipped because no value decodes.

**Recognition**

- R3. The library recognises a fully one-way schema only from what the codec does with a fixed sample of 33 values, three at each size from 0 to 10. It encodes each value and decodes what that produced. Every value must be refused with Effect's `Forbidden` issue, in the same direction.
- R4. One sampled value that completes the round trip, fails with another issue, throws, or is refused in the other direction keeps the round-trip laws.

**Reporting**

- R5. A fully one-way schema shows one entry for the round trip that is marked skipped, never passed. The entry's title names the schema, says the round trip was not run, and gives the number of sampled values that were refused.

**Unchanged behaviour**

- R6. A schema that refuses only some values keeps its round-trip laws, titles, run budget and working-direction law.
- R7. A schema that refuses nothing keeps its titles, verdicts and run budget.

**Documentation and release**

- R8. The documentation says which laws a fully one-way schema gets, and that a codec accepting only a few rare values can be sampled as fully one-way and needs an example test for those values.
- R9. The change is released as a minor version.

### Acceptance Examples

- AE1. **Covers R1, R2, R5.**
  - **Given** a content digest that decodes text and forbids encoding,
  - **When** its laws are registered and run,
  - **Then** the report shows one running decode law, one skipped entry saying the round trip was not run because all 33 sampled values were refused, and nothing else.
- AE2. **Covers R1, R2, R5.**
  - **Given** the same digest flipped, so that it encodes and forbids decoding,
  - **When** its laws are registered and run,
  - **Then** the report shows one running encode law and the same kind of skipped entry.
- AE3. **Covers R6.**
  - **Given** an array of decode-only elements, which encodes an empty array and refuses every other,
  - **When** its laws are registered,
  - **Then** both round-trip laws and the decode law are registered under the titles they have today.
- AE4. **Covers R4.**
  - **Given** a codec that forbids encoding some values and fails on the rest with an ordinary validation issue,
  - **When** its laws run,
  - **Then** the round-trip laws are registered and fail.
- AE5. **Covers R2.**
  - **Given** a decode-only schema whose decoder throws, or answers differently for the same input,
  - **When** its laws run,
  - **Then** the decode law fails.
- AE6. **Covers R7.**
  - **Given** a two-way schema,
  - **When** its laws are registered,
  - **Then** it has the two titles it has today and no skipped entry.
- AE7. **Covers R4.**
  - **Given** a codec that forbids encoding some values and forbids decoding what the rest encode to,
  - **When** its laws are registered,
  - **Then** both round-trip laws are registered, with the laws for both directions, and there is no skipped entry.

### Scope Boundaries

- **Declaring a schema one-way.** Authors get no option or type for it. The request was for automatic detection. A type annotation leaves nothing to check when the laws run, so a wrong one could not be reported.
- **Proving the mapping.** A decoder that returns a constant still passes. Examples and contract cases prove the mapping.
- **Run budgets.** The default budget, and the budget of every law that still runs, stay as they are.
- **Rare acceptance.** A codec that accepts a few values the sample misses loses its round-trip laws. The sample is fixed, so the outcome is the same on every run, and the skipped entry shows it. The decode law still round-trips any such value it decodes.
- **Recursion laws and schema discovery.** Neither changes.

### Dependencies / Assumptions

- Effect marks nothing on a one-way schema that the library could read without running the codec. If it adds such a mark, R3 can use it.
- In an earlier measurement the sample recognised all 25 one-way schemas in one package and misjudged none of the 190 others. The figures are in the measurements table of the [plan that introduced the one-way laws](https://github.com/systemfsoftware/systemfsoftware/blob/main/docs/plans/2026-11-22-one-way-schema-laws-plan.md).

---

## Planning Contract

### Key Technical Decisions

- KTD1. **Count refusals per direction instead of recording that one happened.** The sample's observation holds the number of values sampled, refused on encode and refused on decode. A schema is fully one-way when one of the two refusal counts equals the number sampled. The counts settle R3, R4 and the number in R5 with one structure. A single "some value was not refused" flag was rejected: it cannot tell refusals split across directions from refusals in one.
- KTD2. **The skipped entry is a registered test that skips itself.** It uses the same route as a law that evaluated nothing, so a report shows both the same way. Its title is `∀x_<name>_=x (not run: all 33 sampled values refused)`, following the existing title that carries a reason for a single-value schema. The reason is in the title because the default test reporter does not print skip notes.
- KTD3. **One entry stands for both laws.** The single-value law and the pair law state the same round trip, so two entries would report one fact twice.
- KTD4. **A sample that cannot run counts as zero values.** Zero sampled values is never fully one-way, so an asynchronous or throwing codec keeps its round-trip laws and reports its defect there, as it does today.

### Assumptions

- The two packages that generate and discover schemas pass each schema to the same entry point, so neither needs a change.

---

## Implementation Units

### U1. Replace the round-trip laws of a fully one-way schema

- **Goal:** R1 to R7.
- **Requirements:** R1, R2, R3, R4, R5, R6, R7. The choice to replace the laws and not exclude the schema is settled (R1, R2).
- **Dependencies:** None.
- **Files:**
  - `packages/effect-schema-law/src/RuleOfSchemas.ts`, which also holds its tests
  - `packages/effect-schema-law/src/property.ts`
- **Approach:** KTD1 to KTD4. The observation becomes three counts. The round-trip registration takes the observation and registers either the two laws or the one skipped entry. The law for the working direction is registered as today. The shortcut for a single-value schema stays first and still applies only when no refusal was sampled, so a one-way single-value schema takes the skipped entry.
- **Patterns to follow:** the in-source tests that compare registered titles, and the skip helper for a law with no instance.
- **Test scenarios:**
  - Covers AE1. The content digest registers the skipped entry and the decode law, in that order, and nothing else.
  - Covers AE1. A later test in the same file reads the entry's task, captured at registration, and finds its recorded state is skipped, not passed.
  - Covers AE2. The flipped digest registers the skipped entry and the encode law.
  - Covers AE3. An array of decode-only elements keeps its three titles. The existing case must stay green unchanged.
  - Covers AE4. A codec that forbids the empty string and fails on every other value is not fully one-way.
  - Covers AE7. A codec that refuses to encode some values and to decode the rest is not fully one-way.
  - Covers AE5, AE6. The existing decoder-defect and two-way cases must stay green unchanged.
  - A schema that forbids both directions registers the skipped entry and the decode law.
- **Verification:** each new case fails when its rule is removed from the code, and the package's tests pass.

### U2. Documentation and release note

- **Goal:** R8, R9.
- **Requirements:** R8, R9.
- **Dependencies:** U1.
- **Files:**
  - `packages/effect-schema-law/README.md`
  - `README.md`
  - `.changeset/one-way-schemas-skip-round-trip.md`
- **Approach:** Say which laws each of the three kinds of schema gets, show the skipped entry's title, and give the rare-value advice. The sentence that no verdict depends on the sample changes: the verdict of a registered law still does not, but which laws are registered does. The release note is minor.
- **Test expectation:** none, documentation only.
- **Verification:** no sentence in either file says that every one-way schema has round-trip laws.

---

## Verification Contract

| Check                       | Command                                                                                           | Proves                                                         |
| --------------------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Law package tests           | `pnpm --filter @systemfsoftware/effect-schema-law test`                                           | AE1 to AE7                                                     |
| Types, lint, public surface | `pnpm exec turbo build typecheck lint api:check attw --filter=@systemfsoftware/effect-schema-law` | No export or signature changed                                 |
| Formatting and conventions  | `dprint check` and `pnpm lint:conventions`                                                        | Repository rules                                               |
| Delivery gate               | `pnpm check:static`, with the test suites of the other packages left to continuous integration    | Build, lint, types, type tests, public surface and conventions |
| Whole repository            | Continuous integration on the pull request                                                        | The generated suites of the other packages are unchanged       |

---

## Definition of Done

- A decode-only schema's report shows one running law and one skipped round-trip entry.
- Every two-way and partly one-way case in the package keeps its titles and results.
- Removing the fully-one-way rule turns at least one test red.
- Both README files and the release note describe the behaviour that ships.
- No code from an abandoned attempt is left in the change.
- The pull request is green and merged.
