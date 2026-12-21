import { inlineSchemaTests, type InlineSchemaTestsOptions } from '@systemfsoftware/effect-schema-vite'
import { expectTypeOf } from 'vitest'

export const apiTypes = () => {
  expectTypeOf<Parameters<typeof inlineSchemaTests>[0]>().toEqualTypeOf<InlineSchemaTestsOptions>()
  expectTypeOf<{}>().not.toExtend<InlineSchemaTestsOptions>()
  expectTypeOf<undefined>().not.toExtend<InlineSchemaTestsOptions>()
  expectTypeOf<{ dir: string }>().not.toExtend<InlineSchemaTestsOptions>()
  expectTypeOf<{ shards: number }>().toExtend<InlineSchemaTestsOptions>()
}
