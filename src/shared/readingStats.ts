import type { ChapterProgress, ReadingState } from './reading'

/**
 * Local statistics, from the reading history v1 already stores.
 *
 * These are deliberately modest numbers: how many chapters are finished, how many are part-read,
 * how many titles have been opened, and how much of that happened in the last seven days. They are
 * counted from `settings.json`, so they describe **this device** and reset with the data — the SRS
 * statistics screen (events, reading time, per-source charts) is a later stage and will replace
 * this panel rather than extend it.
 */

export const STATS_WINDOW_DAYS = 7

export interface ReadingStats {
  /** Chapters read to the last page. */
  readonly chaptersFinished: number
  /** Chapters opened but not finished. */
  readonly chaptersInProgress: number
  /** Distinct title + source pairs the reader has opened. */
  readonly titlesOpened: number
  /** Chapter saves inside the window, finished or not. */
  readonly chaptersThisWeek: number
  /** Distinct UTC days with at least one save inside the window. */
  readonly activeDaysThisWeek: number
  /** Newest save, or null when nothing has been read. */
  readonly lastReadAt: string | null
}

function parsed(entry: ChapterProgress): number | null {
  const value = Date.parse(entry.updatedAt)
  return Number.isNaN(value) ? null : value
}

function dayKey(timestamp: number): string {
  return new Date(timestamp).toISOString().slice(0, 10)
}

export function readingStats(state: ReadingState, now: Date = new Date()): ReadingStats {
  const entries = Object.values(state.chapters)
  const nowMs = now.getTime()
  const windowStart = nowMs - STATS_WINDOW_DAYS * 24 * 60 * 60 * 1000

  let chaptersFinished = 0
  let chaptersInProgress = 0
  let chaptersThisWeek = 0
  let lastReadAtMs: number | null = null
  const activeDays = new Set<string>()

  for (const entry of entries) {
    if (entry.finished) chaptersFinished += 1
    else chaptersInProgress += 1

    const at = parsed(entry)
    if (at === null) continue
    if (lastReadAtMs === null || at > lastReadAtMs) lastReadAtMs = at
    if (at >= windowStart) {
      chaptersThisWeek += 1
      activeDays.add(dayKey(at))
    }
  }

  const titles = new Set<string>()
  for (const pointer of Object.values(state.lastByManga)) {
    titles.add(`${pointer.sourceId}:${pointer.mangaId}`)
  }
  for (const entry of entries) {
    titles.add(`${entry.sourceId}:${entry.mangaId}`)
  }

  return {
    chaptersFinished,
    chaptersInProgress,
    titlesOpened: titles.size,
    chaptersThisWeek,
    activeDaysThisWeek: activeDays.size,
    lastReadAt: lastReadAtMs === null ? null : new Date(lastReadAtMs).toISOString()
  }
}
