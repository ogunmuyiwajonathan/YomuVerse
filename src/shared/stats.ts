import { chapterPercent } from './recent'
import type { ChapterProgress, ReadingState } from './reading'

/**
 * The Statistics screen's numbers, counted from the reading history `settings.json` already holds.
 *
 * There is no event log and no clock: every number here is derived from the **latest save per
 * chapter** (`state.chapters`). That buys honest numbers with no new storage, but it also sets the
 * limits this file refuses to cross — there is no reading time to report (the app never records
 * when a session started), no rating (D-17), and no genre (the catalogue is not stored). A chart is
 * therefore "chapters last saved per day", not "time read per day"; a title percentage would be a
 * number nobody could check, so title rows show the chapter they stopped in.
 *
 * Everything is local: local calendar days, so a save at 23:50 counts on the day the reader saw.
 */

export type StatsWindow = 7 | 30 | 90 | 'all'

/** SRS 5.4: the eight local event types. Only the reader's two are written today. */
export const READING_EVENT_TYPES = [
  'chapter_opened',
  'chapter_read',
  'library_added',
  'library_removed',
  'favourited',
  'unfavourited',
  'download_completed',
  'bookmark_added'
] as const

export type ReadingEventType = (typeof READING_EVENT_TYPES)[number]

export function isReadingEventType(value: unknown): value is ReadingEventType {
  return typeof value === 'string' && (READING_EVENT_TYPES as readonly string[]).includes(value)
}

/** One event row; page-level progress stays in reader state, never in `events`. */
export interface StatsEventRequest {
  readonly type: ReadingEventType
  readonly mangaKey?: string
  readonly chapterKey?: string
  readonly pageIndex?: number
  readonly payload?: string
}

/** Seconds accumulated for one manga on one local calendar day. */
export interface ReadingTimeRequest {
  readonly day: string
  readonly mangaKey: string
  readonly seconds: number
}

export const STATS_WINDOWS: readonly StatsWindow[] = [7, 30, 90, 'all']

export const WINDOW_LABELS: Record<StatsWindow, string> = {
  7: '7 days',
  30: '30 days',
  90: '3 months',
  all: 'All time'
}

export interface ActivityBucket {
  /** ISO local date (`YYYY-MM-DD`) of the bucket's first day; stable as a React key. */
  readonly key: string
  /** Axis label, e.g. "Oct 7". */
  readonly label: string
  readonly count: number
}

export interface ActivitySeries {
  readonly buckets: readonly ActivityBucket[]
  /** A day for the fixed windows; a week when all-time covers more than 120 days. */
  readonly unit: 'day' | 'week'
  readonly total: number
  /** Highest bucket, never below 1 so a flat chart still has a scale. */
  readonly peak: number
}

export interface WindowSummary {
  readonly window: StatsWindow
  /** Chapter saves (one per chapter touched) inside the window. */
  readonly chapters: number
  /** Those saved as finished. */
  readonly finished: number
  /** Distinct title + source pairs touched inside the window. */
  readonly titles: number
  /** Distinct calendar days with at least one save. */
  readonly activeDays: number
  /** Chapters per active day; 0 when the window is empty. */
  readonly chaptersPerActiveDay: number
  /**
   * The same three counts for the equal window immediately before this one, or null for
   * "All time", which has nothing before it.
   */
  readonly previous: {
    readonly chapters: number
    readonly titles: number
    readonly activeDays: number
  } | null
}

export interface TopTitle {
  readonly key: string
  readonly sourceId: string
  readonly mangaId: number
  /** Chapter saves in the window. */
  readonly saves: number
  /** The latest save's chapter number, or null for legacy/unnumbered chapters. */
  readonly chapterNumber: number | null
  /** Chapter progress of that latest save, 0–100. Never a whole-title percentage. */
  readonly percent: number
  readonly lastReadAt: string
}

export interface ReadingStreak {
  /** Days in a row ending today, or ending yesterday while today is still open. */
  readonly current: number
  readonly longest: number
}

export interface HeatmapCell {
  /** ISO local date (`YYYY-MM-DD`); stable as a React key and a tooltip. */
  readonly key: string
  /** Chapter saves that day. */
  readonly count: number
  /** False for the trailing days of this week that have not happened yet. */
  readonly past: boolean
}

export interface ReadingHeatmap {
  /** Oldest week first; each week is Sunday..Saturday. */
  readonly weeks: readonly (readonly HeatmapCell[])[]
  /** Highest day, never below 1 so an empty map still has a scale. */
  readonly max: number
  /** Saves inside the window. */
  readonly total: number
}

const DAY_MS = 24 * 60 * 60 * 1000

/** All-time charts switch to weeks past this span, because 900 daily points is not a chart. */
const ALL_TIME_MAX_DAILY_DAYS = 120

function atStartOfDay(timestamp: number): number {
  const date = new Date(timestamp)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

function addDays(timestamp: number, days: number): number {
  const date = new Date(timestamp)
  date.setDate(date.getDate() + days)
  return date.getTime()
}

function dayKey(timestamp: number): string {
  const date = new Date(timestamp)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function dayLabel(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

/** Parses a save's timestamp, returning null for a row whose date cannot be read. */
function parsedAt(entry: ChapterProgress): number | null {
  const value = Date.parse(entry.updatedAt)
  return Number.isNaN(value) ? null : value
}

/** Every chapter save with a readable timestamp, as `[timestamp, entry]` pairs. */
function datedEntries(state: ReadingState): [number, ChapterProgress][] {
  const rows: [number, ChapterProgress][] = []
  for (const entry of Object.values(state.chapters)) {
    const at = parsedAt(entry)
    if (at !== null) rows.push([at, entry])
  }
  return rows
}

/**
 * The start of a fixed window, inclusive, with its last day being today: "7 days" means today and
 * the six days before it, not the last 168 hours. Calendar days match what the chart's x-axis says.
 */
function windowStart(window: Exclude<StatsWindow, 'all'>, now: Date): number {
  return addDays(atStartOfDay(now.getTime()), -(window - 1))
}

/** Epoch ms where the selected window begins; `-Infinity` for all time. */
export function windowStartMs(window: StatsWindow, now: Date = new Date()): number {
  return window === 'all' ? Number.NEGATIVE_INFINITY : windowStart(window, now)
}

/**
 * Selected-window totals plus the equal window before it, for the cards' up/down deltas.
 * "All time" starts at the oldest readable save and has no previous window.
 */
export function windowSummary(
  state: ReadingState,
  window: StatsWindow,
  now: Date = new Date()
): WindowSummary {
  const rows = datedEntries(state)
  const today = atStartOfDay(now.getTime())
  // The window includes the whole of today: a save whose clock is a little fast still happened
  // today, and the chart already counts it in today's bucket.
  const end = addDays(today, 1)

  const currentStart = window === 'all' ? Number.NEGATIVE_INFINITY : windowStart(window, now)
  const previous =
    window === 'all'
      ? null
      : {
          start: addDays(currentStart, -window),
          end: currentStart
        }

  const current = rows.filter(([at]) => at >= currentStart && at < end)
  const before = previous === null ? [] : rows.filter(([at]) => at >= previous.start && at < previous.end)

  const activeDays = new Set(current.map(([at]) => dayKey(at))).size
  const titles = new Set(current.map(([, entry]) => `${entry.sourceId}:${entry.mangaId}`)).size

  return {
    window,
    chapters: current.length,
    finished: current.filter(([, entry]) => entry.finished).length,
    titles,
    activeDays,
    chaptersPerActiveDay: activeDays === 0 ? 0 : current.length / activeDays,
    previous:
      previous === null
        ? null
        : {
            chapters: before.length,
            titles: new Set(before.map(([, entry]) => `${entry.sourceId}:${entry.mangaId}`)).size,
            activeDays: new Set(before.map(([at]) => dayKey(at))).size
          }
  }
}

/**
 * Percentage change from the previous equal window. Null when there is no baseline to divide by —
 * "+∞%" is not a statistic, and neither is "0%" for a range that has no earlier data at all.
 */
export function percentChange(current: number, previous: number): number | null {
  if (previous <= 0) return null
  return Math.round(((current - previous) / previous) * 100)
}

/**
 * Chapters last saved per day (or per week for a long all-time range), oldest first, ending today.
 * A fixed window always has exactly `window` day buckets, including empty days, so the shape of a
 * quiet week is visible instead of silently closed up.
 */
export function activitySeries(
  state: ReadingState,
  window: StatsWindow,
  now: Date = new Date()
): ActivitySeries {
  const rows = datedEntries(state)
  const today = atStartOfDay(now.getTime())

  const counts = new Map<string, number>()
  for (const [at] of rows) {
    const key = dayKey(at)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }

  let start = today
  let unit: 'day' | 'week' = 'day'

  if (window === 'all') {
    const oldest = rows.reduce<number | null>(
      (min, [at]) => (min === null || at < min ? at : min),
      null
    )
    start = oldest === null ? today : atStartOfDay(oldest)
    const span = Math.round((today - start) / DAY_MS) + 1
    if (span > ALL_TIME_MAX_DAILY_DAYS) unit = 'week'
  } else {
    start = windowStart(window, now)
  }

  const buckets: ActivityBucket[] = []
  for (let cursor = start; cursor <= today; cursor = addDays(cursor, unit === 'week' ? 7 : 1)) {
    const days = unit === 'week' ? 7 : 1
    let count = 0
    for (let offset = 0; offset < days; offset += 1) {
      const day = addDays(cursor, offset)
      if (day > today) break
      count += counts.get(dayKey(day)) ?? 0
    }
    buckets.push({ key: dayKey(cursor), label: dayLabel(cursor), count })
  }

  const total = rows.filter(([at]) => window === 'all' || at >= start).length

  return {
    buckets,
    unit,
    total,
    peak: Math.max(1, ...buckets.map((bucket) => bucket.count))
  }
}

/**
 * FR-STAT-06: the 12-week heatmap. Same rows as the activity chart, laid out as whole weeks
 * (Sunday first) ending with this week, so a quiet day is a visible gap instead of being
 * closed up. Only chapter saves exist in the data; nothing here claims reading time.
 */
export function readingHeatmap(
  state: ReadingState,
  weeks = 12,
  now: Date = new Date()
): ReadingHeatmap {
  const counts = new Map<string, number>()
  for (const [at] of datedEntries(state)) {
    const key = dayKey(at)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }

  const today = atStartOfDay(now.getTime())
  const weekday = new Date(today).getDay()
  const firstWeekStart = addDays(today, -weekday - (weeks - 1) * 7)

  const grid: HeatmapCell[][] = []
  for (let week = 0; week < weeks; week += 1) {
    const column: HeatmapCell[] = []
    for (let day = 0; day < 7; day += 1) {
      const at = addDays(firstWeekStart, week * 7 + day)
      const key = dayKey(at)
      column.push({ key, count: counts.get(key) ?? 0, past: at <= today })
    }
    grid.push(column)
  }

  const cells = grid.flat()
  return {
    weeks: grid,
    max: Math.max(1, ...cells.map((cell) => cell.count)),
    total: cells.reduce((sum, cell) => sum + cell.count, 0)
  }
}

/**
 * A day counts towards a streak if at least one chapter was saved on it. The current streak may end
 * yesterday: a reader who has not opened the app yet today has not broken anything.
 */
export function readingStreak(state: ReadingState, now: Date = new Date()): ReadingStreak {
  const days = new Set(datedEntries(state).map(([at]) => dayKey(at)))
  if (days.size === 0) return { current: 0, longest: 0 }

  let cursor = atStartOfDay(now.getTime())
  if (!days.has(dayKey(cursor))) cursor = addDays(cursor, -1)

  let current = 0
  while (days.has(dayKey(cursor))) {
    current += 1
    cursor = addDays(cursor, -1)
  }

  const ordered = [...days].sort()
  let longest = 1
  let run = 1
  for (let index = 1; index < ordered.length; index += 1) {
    const previous = ordered[index - 1]
    const thisDay = ordered[index]
    if (previous === undefined || thisDay === undefined) continue
    const previousAt = atStartOfDay(new Date(`${previous}T12:00:00`).getTime())
    const thisAt = atStartOfDay(new Date(`${thisDay}T12:00:00`).getTime())
    run = thisAt - previousAt === DAY_MS ? run + 1 : 1
    longest = Math.max(longest, run)
  }

  return { current, longest }
}

/**
 * The titles with the most chapter saves in the window. This is activity, not quality: five saves
 * of one chapter series says "kept coming back", which is exactly what the app can know.
 */
export function topTitles(
  state: ReadingState,
  window: StatsWindow,
  now: Date = new Date(),
  limit = 5
): TopTitle[] {
  const end = addDays(atStartOfDay(now.getTime()), 1)
  const start = window === 'all' ? Number.NEGATIVE_INFINITY : windowStart(window, now)

  interface Row {
    sourceId: string
    mangaId: number
    saves: number
    latestAt: number
    latest: ChapterProgress
  }

  const rows = new Map<string, Row>()
  for (const [at, entry] of datedEntries(state)) {
    if (at < start || at > end) continue
    const key = `${entry.sourceId}:${entry.mangaId}`
    const existing = rows.get(key)
    if (existing === undefined || at > existing.latestAt) {
      rows.set(key, {
        sourceId: entry.sourceId,
        mangaId: entry.mangaId,
        saves: (existing?.saves ?? 0) + 1,
        latestAt: at,
        latest: entry
      })
    } else {
      existing.saves += 1
    }
  }

  return [...rows.entries()]
    .map(([key, row]) => ({
      key,
      sourceId: row.sourceId,
      mangaId: row.mangaId,
      saves: row.saves,
      chapterNumber: row.latest.chapterNumber,
      percent: chapterPercent(row.latest),
      lastReadAt: new Date(row.latestAt).toISOString()
    }))
    .sort((a, b) => b.saves - a.saves || Date.parse(b.lastReadAt) - Date.parse(a.lastReadAt) || a.mangaId - b.mangaId)
    .slice(0, Math.max(0, limit))
}

/** The oldest readable save, for "since …" copy; null when the history is empty. */
export function firstSaveAt(state: ReadingState): string | null {
  const rows = datedEntries(state)
  if (rows.length === 0) return null
  const oldest = rows.reduce((min, [at]) => (at < min ? at : min), Number.POSITIVE_INFINITY)
  return new Date(oldest).toISOString()
}
