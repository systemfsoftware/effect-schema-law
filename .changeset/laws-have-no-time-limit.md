---
"@systemfsoftware/effect-schema-law": patch
---

A generated law can no longer fail because the machine was busy.

- The laws ignore the `testTimeout` of your Vitest config. They do a fixed amount of work without pausing, so the limit could not stop one: it only failed a correct result that finished late.
