/**
 * Host-side libraries an LNReader v3 plugin expects from `require()`.
 *
 * Plugins are compiled TypeScript bundles that `require('@libs/fetch')`, `require('cheerio')`,
 * `require('dayjs')` and friends. We never hand them Node's real `require` — only these objects —
 * so a plugin cannot reach the filesystem, the process or the network beyond `fetchApi`.
 *
 * The dayjs here is a shim, not the package: plugins use it for display dates (`format`, `add`,
 * `diff`), so the tokens below cover that surface. A missing token prints literally rather than
 * throwing, which keeps a whole source working when one date format is unusual.
 */

import { createDecipheriv } from 'node:crypto'

/** LNReader's `NovelStatus` values, in both naming styles plugins use. */
export const NOVEL_STATUS = {
  Unknown: 'Unknown',
  Ongoing: 'Ongoing',
  Completed: 'Completed',
  Licensed: 'Licensed',
  PublishingFinished: 'Publishing Finished',
  Cancelled: 'Cancelled',
  OnHiatus: 'On Hiatus',
  UNKNOWN: 'Unknown',
  ONGOING: 'Ongoing',
  COMPLETED: 'Completed',
  LICENSED: 'Licensed',
  PUBLISHING_FINISHED: 'Publishing Finished',
  CANCELLED: 'Cancelled',
  ON_HIATUS: 'On Hiatus'
} as const

/** `@libs/filterInputs` only ever exposes these constants to a plugin. */
export const FILTER_TYPES = {
  Picker: 0,
  TextInput: 1,
  Checkbox: 2,
  Switch: 3,
  Button: 4,
  ExcludableCheckboxGroup: 5,
  XCheckbox: 6,
  Group: 7,
  RadioGroup: 8
} as const

/**
 * `@libs/pluginError` codes. Two of the 374 plugins in the LNReader list import this, so the shim
 * only has to be complete enough for them: a code, an Error carrying it, and the response check.
 */
export const PLUGIN_ERROR = {
  Cloudflare: 'Cloudflare',
  RateLimited: 'RateLimited',
  NovelNotFound: 'NovelNotFound',
  ChapterNotFound: 'ChapterNotFound',
  InvalidResponse: 'InvalidResponse',
  Unknown: 'Unknown'
} as const

const PLUGIN_ERROR_MESSAGE: Record<string, string> = {
  Cloudflare: 'The source is behind a Cloudflare check and did not answer.',
  RateLimited: 'The source is rate limiting requests. Try again in a moment.',
  NovelNotFound: 'The source no longer has that novel.',
  ChapterNotFound: 'The source no longer has that chapter.',
  InvalidResponse: 'The source returned an unexpected response.',
  Unknown: 'The source failed.'
}

/** Build the Error a plugin throws: `createPluginError(code, { message, url })`. */
export function createPluginError(
  code: string,
  options: { message?: string; url?: string } = {}
): Error {
  const error = new Error(options.message ?? PLUGIN_ERROR_MESSAGE[code] ?? PLUGIN_ERROR_MESSAGE.Unknown)
  error.name = 'PluginError'
  const extra = error as Error & { code?: string; url?: string }
  extra.code = code
  if (options.url !== undefined) extra.url = options.url
  return error
}

/**
 * Reject a response the way the plugins expect before they parse it.
 *
 * A 404 while searching is not an error — the site answered "nothing found" — so `search: true`
 * lets the plugin parse the page and return an empty list instead.
 */
export function checkResponse(
  response: { readonly ok: boolean; readonly status: number },
  options: { search?: boolean; notFoundCode?: string } = {}
): void {
  if (response.ok) return
  if (response.status === 404) {
    if (options.search === true) return
    throw createPluginError(options.notFoundCode ?? PLUGIN_ERROR.NovelNotFound)
  }
  if (response.status === 429) throw createPluginError(PLUGIN_ERROR.RateLimited)
  if (response.status === 403 || response.status === 503) {
    throw createPluginError(PLUGIN_ERROR.Cloudflare)
  }
  throw createPluginError(PLUGIN_ERROR.InvalidResponse)
}

/** `@libs/isAbsoluteUrl`: true for a full URL or a protocol-relative one. */
export function isUrlAbsolute(url: string): boolean {
  const trimmed = url.trim()
  return trimmed.startsWith('//') || /^[a-z][a-z\d+.-]*:/iu.test(trimmed)
}

/**
 * `@libs/aes`: the two plugins that import it decrypt an AES-GCM payload with
 * `gcm(key, iv).decrypt(ciphertextWithTag)`. Node's cipher is synchronous, which is what the
 * plugins' non-async call sites need.
 */
export function createAes(): {
  gcm: (key: string, iv: Uint8Array) => { decrypt: (data: Uint8Array) => Uint8Array }
} {
  return {
    gcm(key, iv) {
      return {
        decrypt(data) {
          const keyBytes = new TextEncoder().encode(key)
          const algorithm =
            keyBytes.length === 16
              ? 'aes-128-gcm'
              : keyBytes.length === 24
                ? 'aes-192-gcm'
                : 'aes-256-gcm'
          if (keyBytes.length !== 16 && keyBytes.length !== 24 && keyBytes.length !== 32) {
            throw new Error('AES-GCM needs a 16, 24 or 32 byte key')
          }
          if (data.length <= 16) throw new Error('AES-GCM payload is too short')
          const decipher = createDecipheriv(algorithm, keyBytes, iv)
          decipher.setAuthTag(data.subarray(data.length - 16))
          const body = decipher.update(data.subarray(0, data.length - 16))
          return new Uint8Array(Buffer.concat([body, decipher.final()]))
        }
      }
    }
  }
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
]

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

function pad(value: number, width = 2): string {
  return String(Math.abs(value)).padStart(width, '0')
}

/** A dayjs-shaped wrapper over one Date, enough for the tokens and maths plugins use. */
export interface DayjsLike {
  format(template: string): string
  add(value: number, unit: string): DayjsLike
  subtract(value: number, unit: string): DayjsLike
  startOf(unit: string): DayjsLike
  diff(other: unknown, unit?: string): number
  isBefore(other: unknown): boolean
  isAfter(other: unknown): boolean
  unix(): number
  valueOf(): number
  toDate(): Date
  fromNow(): string
  locale(): DayjsLike
}

const UNIT_MS: Record<string, number> = {
  second: 1000,
  minute: 60_000,
  hour: 3_600_000,
  day: 86_400_000,
  week: 604_800_000
}

function toDate(input: unknown): Date {
  if (input instanceof Date) return new Date(input.getTime())
  if (input === undefined || input === null || input === '') return new Date()
  const parsed = new Date(input as string | number)
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed
}

function shift(date: Date, value: number, unit: string): Date {
  const next = new Date(date.getTime())
  const singular = unit.replace(/s$/u, '')
  if (singular === 'month') next.setMonth(next.getMonth() + value)
  else if (singular === 'year') next.setFullYear(next.getFullYear() + value)
  else next.setTime(next.getTime() + value * (UNIT_MS[singular] ?? 0))
  return next
}

function startOf(date: Date, unit: string): Date {
  const next = new Date(date.getTime())
  const singular = unit.replace(/s$/u, '')
  if (singular === 'year') next.setMonth(0, 1)
  if (singular === 'year' || singular === 'month') next.setDate(1)
  if (singular !== 'hour' && singular !== 'minute') next.setHours(0, 0, 0, 0)
  if (singular === 'hour') next.setMinutes(0, 0, 0)
  if (singular === 'minute') next.setSeconds(0, 0)
  return next
}

function formatDate(date: Date, template: string): string {
  const hours12 = date.getHours() % 12 === 0 ? 12 : date.getHours() % 12
  const tokens: Record<string, string> = {
    YYYY: String(date.getFullYear()),
    YY: pad(date.getFullYear() % 100),
    MMMM: MONTHS[date.getMonth()] ?? '',
    MMM: (MONTHS[date.getMonth()] ?? '').slice(0, 3),
    MM: pad(date.getMonth() + 1),
    M: String(date.getMonth() + 1),
    DD: pad(date.getDate()),
    D: String(date.getDate()),
    dddd: DAYS[date.getDay()] ?? '',
    ddd: (DAYS[date.getDay()] ?? '').slice(0, 3),
    HH: pad(date.getHours()),
    H: String(date.getHours()),
    hh: pad(hours12),
    h: String(hours12),
    mm: pad(date.getMinutes()),
    m: String(date.getMinutes()),
    ss: pad(date.getSeconds()),
    s: String(date.getSeconds()),
    SSS: pad(date.getMilliseconds(), 3),
    A: date.getHours() < 12 ? 'AM' : 'PM',
    a: date.getHours() < 12 ? 'am' : 'pm',
    X: String(Math.floor(date.getTime() / 1000)),
    x: String(date.getTime())
  }
  // Longest token first so `MMMM` never gets eaten by `MM`.
  return template.replace(/\[([^\]]*)\]|YYYY|MMMM|dddd|MMM|ddd|YY|MM|DD|HH|hh|mm|ss|SSS|M|D|H|h|m|s|A|a|X|x/gu, (match, literal?: string) => {
    if (typeof literal === 'string') return literal
    return tokens[match] ?? match
  })
}

/** Build a `dayjs(...)` callable that returns {@link DayjsLike}. */
export function createDayjs(): (input?: unknown) => DayjsLike {
  const wrap = (date: Date): DayjsLike => ({
    format: (template) => formatDate(date, template),
    add: (value, unit) => wrap(shift(date, value, unit)),
    subtract: (value, unit) => wrap(shift(date, -value, unit)),
    startOf: (unit) => wrap(startOf(date, unit)),
    diff: (other, unit = 'millisecond') => {
      const ms = date.getTime() - toDate(other).getTime()
      return unit === 'second'
        ? Math.trunc(ms / 1000)
        : unit === 'minute'
          ? Math.trunc(ms / 60_000)
          : unit === 'hour'
            ? Math.trunc(ms / 3_600_000)
            : unit === 'day'
              ? Math.trunc(ms / 86_400_000)
              : ms
    },
    isBefore: (other) => date.getTime() < toDate(other).getTime(),
    isAfter: (other) => date.getTime() > toDate(other).getTime(),
    unix: () => Math.floor(date.getTime() / 1000),
    valueOf: () => date.getTime(),
    toDate: () => new Date(date.getTime()),
    fromNow: () => {
      const seconds = Math.round((Date.now() - date.getTime()) / 1000)
      const abs = Math.abs(seconds)
      if (abs < 45) return 'a few seconds ago'
      if (abs < 3600) return `${Math.round(abs / 60)} minutes ago`
      if (abs < 86_400) return `${Math.round(abs / 3600)} hours ago`
      return `${Math.round(abs / 86_400)} days ago`
    },
    locale: () => wrap(date)
  })
  return (input?: unknown) => wrap(toDate(input))
}

/** One plugin's key/value storage, backed by a JSON file the registry owns. */
export interface PluginStorage {
  get(key: string): unknown
  set(key: string, value: unknown): void
  /** Called after a plugin method returns, so the file is written once per call. */
  flush(): void
}

export function createPluginStorage(
  initial: Record<string, unknown>,
  persist: (data: Record<string, unknown>) => void
): PluginStorage {
  const data: Record<string, unknown> = { ...initial }
  let dirty = false
  return {
    get: (key) => data[key],
    set: (key, value) => {
      data[key] = value
      dirty = true
    },
    flush: () => {
      if (!dirty) return
      dirty = false
      persist(data)
    }
  }
}
