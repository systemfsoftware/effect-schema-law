---
title: "One file cannot show whether a value needs a schema"
date: 2026-12-26
category: architecture-patterns
module: oxlint-plugin-effect-schema
problem_type: architecture_pattern
component: tooling
severity: medium
applies_when:
  - adding a lint rule that asks for one way to declare a type
  - a rule's fix adds code that nothing calls
tags: [oxlint, schema, data, tagged-error, boundary]
---

# One file cannot show whether a value needs a schema

**Wrong assumption:** a hand-written `_tag`, or a `Data.TaggedError`, is a schema somebody forgot. A schema is worth
having when something decodes, encodes or validates the value. That happens where the value is used, often in another
file or another package, and a lint rule reads the file that declares it.

**How to spot it:** schemas whose only use is their own type, and errors declared with a codec that never leave the
process. The rule was satisfied and the program gained nothing.

**What would have caught it:** asking, before the rule was written, for a correct program it refuses. An error raised
and handled inside one function is one. Keep a lint rule for what the declaring file can prove, such as a class that
writes its own `_tag`, and leave the choice between a schema and a plain type to review.
