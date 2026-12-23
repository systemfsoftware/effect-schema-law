---
title: A law that only ever sees refusals has tested nothing
date: 2026-12-22
category: logic-errors
module: effect-schema-law
problem_type: logic_error
component: testing_framework
symptoms:
  - "Round-trip laws on a decode-only schema pass after a full run budget without completing one round trip"
root_cause: logic_error
resolution_type: code_fix
severity: medium
retire_when: "Effect records a forbidden direction in the schema type or AST; check the decodeTo result type and the getter that SchemaGetter.forbidden builds in the installed release"
tags: [effect-schema, codec-laws, one-way-schema, vacuous-pass]
---

# A law that only ever sees refusals has tested nothing

## Problem

The wrong assumption was that a law which holds for a refused value is worth running on a schema that refuses every value. "Holds when refused" is correct for one value. Applied to every draw, it turns the whole run budget into a pass that no defect could break.

An accurate title hid this. A law named for its refusals reads as deliberate coverage, so nobody asks what it could refute.

## Symptoms

- A round-trip law passes on a decode-only or encode-only schema.
- Raising the run count makes the suite slower and changes nothing it can catch.

## What Didn't Work

- **Leaving one-way schemas out altogether.** The surviving direction can still be wrong: non-deterministic, throwing, or returning values its own type rejects.
- **Looking for the forbidden direction in the types or the AST.** `decodeTo` does not record the getters it was given, and `SchemaGetter.forbidden` builds an unmarked getter. Only what the codec returns shows that a direction is closed.
- **Treating every failed encode as one-way.** A broken encoder would then excuse itself from its own tests.

## Solution

Ask two separate questions. "Does this law hold for this value?" belongs to each draw. "Can any draw exercise this law?" belongs to registration. If the answer to the second is no, do not register the law. Keep the laws that still have something to refute.

## Why This Works

A refusal makes a law inapplicable to that value. It is not evidence for the law. Only a declared refusal, the `Forbidden` issue, may close a direction, so an undeclared one-way codec still fails and its author has to state the intent.

## Prevention

- For each law, name a defect that would refute it on this kind of schema. If there is none, the law is spending runs for nothing.
- Be suspicious of any branch that reports a draw as an instance without evaluating the relation. That branch disables the skip that would have exposed an empty run.
- A test that pins which laws a fully one-way schema receives would have caught this, provided its expected list was derived from what each law can refute and not copied from what was registered.
- Deciding from a sample has a cost: a codec that accepts only a few rare values can look fully one-way. Cover those values with an example test.
