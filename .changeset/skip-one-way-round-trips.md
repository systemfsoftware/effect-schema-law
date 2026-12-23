---
"@systemfsoftware/effect-schema-law": patch
---

Stop running round-trip laws on a schema that refuses every sampled value in one direction. A decode-only or encode-only schema now gets only the law for its surviving direction. Schemas that refuse some values keep their round-trip laws.
