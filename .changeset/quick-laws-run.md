---
"@systemfsoftware/effect-schema-law": patch
"@systemfsoftware/effect-schema-vite": patch
"@systemfsoftware/effect-schema-recursion-budget": patch
---

Schema laws now run through Effect's native `Arbitrary` property checker, and `fast-check` is no longer a dependency.
