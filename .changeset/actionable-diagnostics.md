---
"@systemfsoftware/effect-schema-law": minor
"@systemfsoftware/oxlint-plugin-effect-schema": minor
"@systemfsoftware/effect-schema-vite": patch
"@systemfsoftware/effect-schema-discovery": patch
"@systemfsoftware/effect-schema-recursion-budget": patch
---

Every diagnostic now says what is wrong, what was found, and how to fix it.

- A failing law shows the input together with the encoded and decoded values, the schema's own issue text, the side that threw, or the union variants that were never generated. Before, it showed only the input, or a random seed.
- Lint messages name the offending code and give a fix that compiles. The `ban-data-taggederror` fix did not compile before. Longer guidance moved to the plugin README.
- Configuration errors list the available project names and show a correct example.

Rule names, message IDs, law titles and rule options are unchanged. No rule or law reports more or less than before.
