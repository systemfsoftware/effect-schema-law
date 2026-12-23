---
"@systemfsoftware/effect-schema-law": minor
---

A schema that refuses every sampled value in one direction no longer runs round-trip laws. It keeps the law for its working direction, and one skipped entry, `∀x_<name>_=x (not run: all 33 sampled values refused)`, reports the missing round trip. Two-way schemas and schemas that refuse only some values are unchanged.
