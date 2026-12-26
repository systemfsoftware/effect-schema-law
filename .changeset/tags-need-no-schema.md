---
"@systemfsoftware/oxlint-plugin-effect-schema": major
---

Remove `ban-data-taggederror` and `no-manual-tag-member`. `Data.TaggedError`, `Data.TaggedEnum` and plain types with a `_tag` are now accepted: a value that nothing decodes or encodes needs no schema. A config that names either rule must drop it. `no-manual-tag-property` now suggests `Data.TaggedError` or `Data.TaggedClass` first.
