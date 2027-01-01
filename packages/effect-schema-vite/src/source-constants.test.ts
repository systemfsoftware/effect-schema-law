import { it } from '@systemfsoftware/vitest'
import { Effect } from 'effect'
import { constantsText, reachableSourceReader } from './source-constants.js'

const constantsReachedIn = (files: Readonly<Record<string, string>>) =>
  Effect.promise(async () => {
    const { constants } = await reachableSourceReader(async (filePath) => {
      const code = files[filePath]
      return code === undefined ? Promise.reject(new Error(`no file ${filePath}`)) : code
    })('/src/codec.ts')
    return constants
  })

it('Should_FindEachKindOfConstant_When_TheCodecWritesIt', function*({ expect }) {
  const constants = yield* constantsReachedIn({
    '/src/codec.ts': [
      `import { Schema } from 'effect'`,
      `export const limit = 86_400`,
      `export const id = 0x20n`,
      'export const text = `{{${limit}\\n`',
      String.raw`export const pattern = /^[;#]\u2028\n\\\d{4}$/`,
    ].join('\n'),
  })
  yield* expect(new Set(constants)).toEqual(new Set([86_400, 32n, '{{', '\n', ';', '#', '\u2028', '\\']))
})

it('Should_FollowImportsOnce_When_FilesImportEachOther', function*({ expect }) {
  const constants = yield* constantsReachedIn({
    '/src/codec.ts': `import { b } from './b.js'\nimport { gone } from './gone.js'\nexport const a = 1`,
    '/src/b.ts': `export * from './deep/c'\nexport const b = 2`,
    '/src/deep/c.ts': `import { a } from '../codec.js'\nexport const c = 3`,
  })
  yield* expect(new Set(constants)).toEqual(new Set([1, 2, 3]))
})

it('Should_ReadTheIndexFile_When_AFolderIsImported', function*({ expect }) {
  const constants = yield* constantsReachedIn({
    '/src/codec.ts': `import { a } from './limits'`,
    '/src/limits/index.ts': `import { b } from '..'\nexport const a = 1`,
    '/src/index.ts': `export const b = 2`,
  })
  yield* expect(new Set(constants)).toEqual(new Set([1, 2]))
})

it('Should_LeaveOutTypeOnlyImports_When_TheirFileHoldsConstants', function*({ expect }) {
  const constants = yield* constantsReachedIn({
    '/src/codec.ts': `import type { T } from './types.js'\nexport const a = 1`,
    '/src/types.ts': `export type T = 'never read'`,
  })
  yield* expect(constants).toEqual([1])
})

it('Should_KeepEveryCharacter_When_ConstantsBecomeSourceText', function*({ expect }) {
  const constants = [86_400, 0.5, Infinity, 2n ** 70n, "it's", '\n\r\u2028', '\ud800', '${x}`']
  const read = yield* constantsReachedIn({ '/src/codec.ts': `export const all = ${constantsText(constants)}` })
  yield* expect(read).toEqual(constants.filter((constant) => constant !== Infinity))
})
