---
title: "Edge values cost most where no code reads them"
date: 2026-12-31
category: architecture-patterns
module: effect-schema-law
problem_type: architecture_pattern
component: testing_framework
severity: medium
applies_when:
  - adding values to the set the round-trip laws try
  - giving a new kind of schema part its own code class
  - judging whether a change made the laws slower
tags: [schema, laws, edge-values, performance, unions]
---

# Edge values cost most where no code reads them

**Wrong assumption:** trying every edge value in every field is thorough, and a lower total time shows it is cheap. A
plain struct has no code that can break on a value; its fields are tested by themselves. Giving it every edge string
again multiplies the largest value list by the size of the value around it, and finds nothing. The total still fell,
because it was compared with a slow setting of the old laws and a few heavy schemas had become much faster.

**How to spot it:** compare schema by schema, not in total, and against the draw count people run locally as well as the
one CI runs. Here the total halved while two dozen schemas got slower. Counting nodes built per part shows where: the
cost sat in parts whose `OwnCode` is `none`.

**What would have caught it:** asking of each part which code reads the value. A transformation, a check, a custom
equality and a hand-written declaration do. So does a union whose members can accept the same value, because the value
decides which member is used; treating it like a plain struct hides a member chosen only by a large number. Members that
differ in type or tag cannot be confused and need only a few values. When unsure, keep the full set.

A union without tags needs its own, smaller set. Its cost is members times values times members, because every value of
every member is tried against all of them, so a union of twenty untagged members took longer than a test may run while
the small unions measured first looked cheap. What picks a member is a constant, a limit or a kind of character, so one
of each is enough, plus text after each constant for a prefix. Measure the largest schema a user has, not only typical
ones.

A lower cost does not make a law safe from a time limit. Codecs run without pausing, so the test runner cannot stop a
law early: it reads the clock once the law is done and fails a correct result. That clock also counts the time the
machine gave to other work, and a law well inside the limit on a quiet machine came close to it on a busy one. So the
laws of `ruleOfSchemas` and `recursionLaws` carry no time limit, and a test that counts encodes guards their cost.

Before cutting values, write broken schemas aimed at exactly what the cut removes, and run them before and after. A
fault list written earlier passes either way, since nothing in it depends on the values being removed.
