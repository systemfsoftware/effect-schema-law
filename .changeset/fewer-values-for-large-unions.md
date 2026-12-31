---
"@systemfsoftware/effect-schema-law": patch
---

A union whose members carry no tag no longer takes the round-trip laws past a test's time limit.

- Such a union gets each character and constant once, instead of six positions for each. A union of twenty untagged members took more than 15 seconds.
- A member that no other member can be confused with gets only a few values.
- A declaration written by hand over a plain struct is now told apart from a class. It used to get only eight values.
- A declaration that only checks the result of another codec again is tested through that codec, not with the full set twice.
