import { it } from '@systemfsoftware/vitest'
import { Predicate, Schema as S } from 'effect'
import { codecVia as via, failuresOfRegisteredLaws } from './registered-laws.fixture.js'

interface Fault {
  readonly codec: S.Codec<unknown>
  readonly constants?: ReadonlyArray<number | bigint | string>
}

if (import.meta.vitest !== void 0) {
  const Text = S.String.check(S.isPattern(/^\P{Cs}*$/u))

  const Entries = S.Array(S.Tuple([S.String, S.String]))

  const ItemText = S.String.check(S.isPattern(/^[^,]*$/))

  const NonNegative = S.BigInt.check(S.isGreaterThanOrEqualToBigInt(0n))

  const parsed = (text: string): unknown => JSON.parse(text)

  const assigned = (entries: ReadonlyArray<readonly [string, string]>): unknown => {
    const record: Record<string, string> = {}
    for (const [key, value] of entries) record[key] = value
    return record
  }

  const areIndexes = (keys: ReadonlyArray<string>): boolean => keys.length > 0 && keys.every((key) => /^\d+$/.test(key))

  const queryPairs = (text: string): ReadonlyArray<string> => text === '' ? [] : text.split(',')

  const DAY = 86_400_000

  const calendar = new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  })

  const CalendarDay = S.Struct({ year: S.Number, month: S.Number, day: S.Number, millis: S.Number })

  const calendarDayOf = (date: Date): typeof CalendarDay.Type => {
    const found = new Map(calendar.formatToParts(date).map((part) => [part.type, Number(part.value)]))
    const partOf = (type: Intl.DateTimeFormatPartTypes): number => found.get(type) ?? NaN
    const millis = date.getTime() - Math.floor(date.getTime() / DAY) * DAY
    return { year: partOf('year'), month: partOf('month'), day: partOf('day'), millis }
  }

  const dateOfCalendarDay = ({ year, month, day, millis }: typeof CalendarDay.Type): Date => {
    const midnight = new Date(0)
    midnight.setUTCFullYear(year, month - 1, day)
    return new Date(midnight.getTime() + millis)
  }

  const ESCAPED = new Map([['"', '\\"'], ['\\', '\\\\'], ['\n', '\\n'], ['\r', '\\r'], ['\t', '\\t']])

  const expandedKey = ([key, value]: readonly [string, unknown]): readonly [string, unknown] => {
    const dot = key.indexOf('.')
    return dot === -1 ? [key, value] : [key.slice(0, dot), { [key.slice(dot + 1)]: value }]
  }

  const entriesOf = (value: unknown): ReadonlyArray<[string, unknown]> =>
    Predicate.isObject(value) ? Object.entries(value) : []

  const EFFECT_FAULTS: Readonly<Record<string, Fault>> = {
    '2602: a __proto__ key was dropped': {
      codec: via(Entries, S.Record(S.String, S.String), (record) => Object.entries(record), assigned),
    },
    '2603: an earlier union member took the value of a later one': {
      codec: S.Union([S.Struct({ id: S.Int }), S.Struct({ id: S.Int, name: S.String })]),
    },
    '3458: a zero offset was lost': {
      codec: via(
        S.String,
        S.Struct({ at: S.Int, offset: S.NullOr(S.Int.check(S.isBetween({ minimum: -840, maximum: 840 }))) }),
        ({ at, offset }) => [null, 0].includes(offset) ? `${at}` : `${at}/${offset}`,
        (text) => {
          const [at, offset] = text.split('/')
          return { at: Number(at), offset: offset === undefined ? null : Number(offset) }
        },
      ),
    },
    '6270: a fractional number of milliseconds threw': {
      codec: via(
        S.String,
        S.Finite.check(S.isBetween({ minimum: 0, maximum: 1e6 })),
        (millis) => String(BigInt(millis * 1e6)),
        (text) => Number(text) / 1e6,
      ),
    },
    '6865: attribute text was not decoded': {
      codec: via(
        S.String,
        S.Record(Text, Text),
        (record) => Object.entries(record).map((entry) => entry.map(encodeURIComponent).join('=')).join(','),
        (text) => Object.fromEntries(queryPairs(text).map((pair) => pair.split('='))),
      ),
    },
    '7623: the text "null" was read as null': {
      codec: via(S.String, S.NullOr(S.String), String, (text) => text === 'null' ? null : text),
      constants: ['null'],
    },
    '7673: a byte-order mark was dropped': {
      codec: via(
        S.Uint8Array,
        Text,
        (text) => new TextEncoder().encode(text),
        (bytes) => new TextDecoder().decode(bytes),
      ),
    },
    '7796: a list of one list lost a level': {
      codec: via(
        S.Unknown,
        S.Array(S.Union([S.String, S.Array(S.String)])),
        (items) => items.length === 1 ? items[0] : items,
        (wire) => [wire].flat(),
      ),
    },
    '7855: a record with numeric keys became a list': {
      codec: via(
        Entries,
        S.Record(S.String, S.String),
        (record) => Object.entries(record),
        (entries) =>
          areIndexes(entries.map(([key]) => key)) ? entries.map(([, value]) => value) : Object.fromEntries(entries),
      ),
    },
    '7872: a falsy cause was dropped': {
      codec: via(
        S.Struct({ message: S.String, cause: S.optionalKey(S.Unknown) }),
        S.Struct({ message: S.String, cause: S.Union([S.Undefined, S.Null, S.String, S.Finite, S.Boolean]) }),
        ({ message, cause }) => [undefined, null, '', 0, false].includes(cause) ? { message } : { message, cause },
        (wire) => ({ message: wire.message, cause: wire.cause }),
      ),
    },
    '8405: a probability was rounded to two places': {
      codec: via(
        S.String,
        S.Number.check(S.isBetween({ minimum: 0, maximum: 1 })),
        (share) => share.toFixed(2),
        Number,
      ),
    },
    '8707: a time before 1970 moved by a second': {
      codec: via(
        S.Struct({ seconds: S.Number, millis: S.Number }),
        S.Date,
        (date) => ({ seconds: Math.trunc(date.getTime() / 1000), millis: ((date.getTime() % 1000) + 1000) % 1000 }),
        ({ seconds, millis }) => new Date(seconds * 1000 + millis),
      ),
    },
    '8752: extra trailing line breaks were dropped': {
      codec: via(
        S.String,
        S.String,
        (text) => text.endsWith('\n') ? `|+\n${text}` : `|-\n${text}`,
        (text) => text.startsWith('|+') ? text.slice(3).replace(/\n+$/, '\n') : text.slice(3),
      ),
    },
    '9096: a lone carriage return split the data': {
      codec: via(
        S.String,
        S.String,
        (data) => data.split('\n').map((line) => `data: ${line}`).join('\n'),
        (text) =>
          text.split(/\r\n|\r|\n/).filter((line) => line.startsWith('data: ')).map((line) => line.slice(6)).join('\n'),
      ),
    },
    '9109: a large duration was written with an exponent': {
      codec: via(
        S.String,
        S.Int.check(S.isGreaterThanOrEqualTo(0)),
        (millis) => String(millis * 1e6),
        (text) => Number(BigInt(text) / 1_000_000n),
      ),
    },
    '9258: nanoseconds were rounded': {
      codec: via(
        S.Tuple([S.Number, S.Number]),
        NonNegative,
        (nanos) => [Number(nanos / 1_000_000_000n), Number(nanos % 1_000_000_000n)] as const,
        ([seconds, nanos]) => BigInt(Math.round(seconds * 1e9 + nanos)),
      ),
    },
    '9261: decimal milliseconds were rounded': {
      codec: via(
        S.String,
        NonNegative,
        (nanos) => `${nanos / 1_000_000n}.${String(nanos % 1_000_000n).padStart(6, '0')}`,
        (text) => BigInt(Math.round(Number(text) * 1e6)),
      ),
    },
    '9485: a row id above 2^53 changed': {
      codec: via(
        S.Number,
        S.BigInt.check(S.isBetweenBigInt({ minimum: 0n, maximum: 9_223_372_036_854_775_807n })),
        Number,
        BigInt,
      ),
    },
    '9602: file bytes became a record': {
      codec: via(
        S.String,
        S.Struct({ mediaType: S.String, data: S.Union([S.String, S.Uint8Array]) }),
        (part) => JSON.stringify(part),
        parsed,
      ),
    },
    '9608: a line of only spaces became empty': {
      codec: via(
        S.String,
        S.String,
        (text) => text.split('\n').map((line) => `  ${line}`).join('\n'),
        (text) => text.split('\n').map((line) => /^\s*$/.test(line) ? '' : line.slice(2)).join('\n'),
      ),
    },
    '9609: a trailing backslash was dropped': {
      codec: via(
        S.String,
        S.String,
        (text) => text.replace(/\\(?=[;#\\])/g, '\\\\').replace(/[;#]/g, '\\$&'),
        (text) => text.replace(/\\([\s\S]?)/g, (escape, next: string) => ';#\\'.includes(next) ? next : escape),
      ),
    },
    '9719: a year beyond four digits was cut': {
      codec: via(
        S.String,
        S.Int.check(S.isBetween({ minimum: -1e8, maximum: 1e8 })),
        (day) => new Date(day * DAY).toISOString().slice(0, 10),
        (text) => Date.parse(text) / DAY,
      ),
    },
    '9725: a year before 1 came back positive': {
      codec: via(CalendarDay, S.Date, calendarDayOf, dateOfCalendarDay),
    },
    '10019: a large integer lost its last digits': {
      codec: via(S.String, S.BigInt, String, (text) => BigInt(Number(text))),
    },
    '10025: quotes around a cookie value were dropped': {
      codec: via(S.String, S.String, (value) => `sid=${value}`, (text) => text.slice(4).replace(/^"([\s\S]*)"$/, '$1')),
    },
    '10067: a form field name lost its leading question mark': {
      codec: via(
        S.String,
        S.Struct({ name: Text, value: Text }),
        ({ name, value }) => `${encodeURIComponent(name).replaceAll('%3F', '?')}=${encodeURIComponent(value)}`,
        (text) => {
          const [[name, value] = []] = new URLSearchParams(text)
          return { name, value }
        },
      ),
    },
  }

  const HELD_OUT_FAULTS: Readonly<Record<string, Fault>> = {
    'devalue: a lone surrogate was replaced in UTF-8': {
      codec: via(
        S.Uint8Array,
        S.String,
        (text) => new TextEncoder().encode(text),
        (bytes) => new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes),
      ),
    },
    'devalue: control characters were not escaped': {
      codec: via(
        S.String,
        S.String,
        (text) => `"${Array.from(text, (character) => ESCAPED.get(character) ?? character).join('')}"`,
        parsed,
      ),
    },
    'superjson: NaN in a list became null': {
      codec: via(S.String, S.Array(S.Number), (list) => JSON.stringify(list), parsed),
    },
    'superjson: a path key ending in a backslash joined the next key': {
      codec: via(
        S.String,
        S.Tuple([S.String, S.String]),
        (path) => path.map((key) => key.replace(/\./g, '\\.')).join('.'),
        (text) => text.split(/(?<!\\)\./).map((key) => key.replace(/\\\./g, '.')),
      ),
    },
    'superjson: an undefined field disappeared': {
      codec: via(
        S.String,
        S.Struct({ a: S.UndefinedOr(S.String), b: S.Int }),
        (value) => JSON.stringify(value),
        parsed,
      ),
    },
    'qs: "]=" inside a value moved the split': {
      codec: via(
        S.String,
        S.Struct({ key: S.String.check(S.isPattern(/^[a-z]+$/)), value: S.String }),
        ({ key, value }) => `${key}=${value}`,
        (text) => {
          const split = (text.indexOf(']=') + 1) || text.indexOf('=')
          return { key: text.slice(0, split), value: text.slice(split + 1) }
        },
      ),
      constants: [']='],
    },
    'qs: a list of one empty item became an empty list': {
      codec: via(
        S.String,
        S.Array(ItemText).check(S.isMinLength(1)),
        (list) => list.join(','),
        queryPairs,
      ),
    },
    'qs: a character beyond 16 bits was cut': {
      codec: via(
        S.String,
        Text,
        (text) => Array.from(text, (character) => `&#${character.codePointAt(0)};`).join(''),
        (text) => text.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code))),
      ),
    },
    'qs: a plus sign became a space': {
      codec: via(S.String, Text, encodeURI, (text) => decodeURIComponent(text.replace(/\+/g, ' '))),
    },
    'qs: a dot in a key made a nested record': {
      codec: via(
        S.String,
        S.Record(S.String, S.String),
        (record) => JSON.stringify(record),
        (text) => Object.fromEntries(entriesOf(parsed(text)).map(expandedKey)),
      ),
    },
    'qs: a list beyond 20 items became a record': {
      codec: via(
        S.Array(S.Tuple([S.Number, S.String])),
        S.Array(S.String),
        (list) => list.map((value, index) => [index, value] as const),
        (pairs) => pairs.length <= 21 ? pairs.map(([, value]) => value) : Object.fromEntries(pairs),
      ),
    },
    'qs: items beyond the first 1,000 were dropped': {
      codec: via(
        S.String,
        S.Array(Text),
        (list) => list.map((value) => `v=${encodeURIComponent(value)}`).join('&'),
        (text) => text === '' ? [] : text.split('&', 1000).map((pair) => decodeURIComponent(pair.slice(2))),
      ),
    },
    'qs: a falsy value became null': {
      codec: via(
        S.Unknown,
        S.Struct({ self: S.Union([S.String, S.Boolean, S.Finite]), child: S.String }),
        (value) => value,
        (wire) => ({ self: null, ...Object.fromEntries(entriesOf(wire).filter(([, value]) => Boolean(value))) }),
      ),
    },
  }

  for (const [fault, { codec, constants = [] }] of Object.entries({ ...EFFECT_FAULTS, ...HELD_OUT_FAULTS })) {
    const lawFailures = failuresOfRegisteredLaws(codec, { constants })

    it(`Should_FailTheLaws_When_${fault}`, function*({ expect }) {
      const failures = yield* lawFailures
      yield* expect(failures.length).toBeGreaterThan(0)
    })
  }
}
