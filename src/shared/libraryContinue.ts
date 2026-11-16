import { continueState, recentEntries, type ContinueTarget, type RecentEntry } from './recent'
import type { ReadingState } from './reading'
import type { LibraryEntry } from './library'

/**
 * The Library's "Continue reading" row (FR-LIB-12).
 *
 * It is a join of two things the app already holds: the shelf (`inLibrary` rows, engine-owned) and
 * the reading history (`lastByManga`, written by the reader). Nothing new is stored, and a title
 * that was shelved but never opened has no place in the row — there is nothing to continue.
 *
 * Rows arrive newest-read first, one per title. The target comes from `continueState`, the same
 * function Recent and Details use, so "Continue Ch 12", "Continue Ch 13" after a finished chapter
 * and "Read again" all read identically wherever they appear (FR-RDR-49).
 */

/** Cards the row shows. Three to five is the planned range; five is the whole row at one glance. */
export const CONTINUE_ROW_LIMIT = 5

export interface ContinueEntry {
  /** The shelf row this card stands for — the card's cover and name come from here. */
  readonly shelf: LibraryEntry
  /** The saved position it continues. */
  readonly recent: RecentEntry
  /** Where the button goes: chapter id, page and label, resolved from the saved position. */
  readonly target: ContinueTarget
}

/**
 * Joins the shelf with the reading history.
 *
 * Matching is by the engine manga id, not by source name: the shelf is keyed by that id, and a
 * legacy progress row carries an empty source id while still belonging to the same title. One
 * card per title — if two sources have progress for one id, the most recent read wins, which is
 * the same rule `recentEntries` already applies before this join sees the rows.
 */
export function continueEntries(
  shelf: readonly LibraryEntry[],
  reading: ReadingState,
  limit: number = CONTINUE_ROW_LIMIT,
  incognito = false
): ContinueEntry[] {
  if (shelf.length === 0) return []
  const byManga = new Map(shelf.map((entry) => [entry.id, entry]))
  const seen = new Set<number>()
  const rows: ContinueEntry[] = []

  for (const row of recentEntries(reading, 500)) {
    const shelfEntry = byManga.get(row.mangaId)
    if (shelfEntry === undefined || seen.has(row.mangaId)) continue
    seen.add(row.mangaId)
    rows.push({ shelf: shelfEntry, recent: row, target: continueState(row, incognito) })
    if (rows.length >= limit) break
  }

  return rows
}

/** "Ch 12 · 3 / 31" — the line under the title; finished chapters read "Ch 12 · Finished". */
export function continueMeta(entry: ContinueEntry): string {
  const chapter =
    entry.recent.chapterNumber !== null
      ? `Ch ${entry.recent.chapterNumber}`
      : (entry.recent.chapterName ?? 'Chapter')
  if (entry.recent.finished) return `${chapter} · Finished`
  if (
    entry.recent.pageIndex === null ||
    entry.recent.totalPages === null ||
    entry.recent.totalPages <= 0
  ) {
    return chapter
  }
  return `${chapter} · ${entry.recent.pageIndex} / ${entry.recent.totalPages}`
}

/** How far through the saved chapter the reader is, 0–100. */
export function continuePercent(entry: ContinueEntry): number {
  const { finished, pageIndex, totalPages } = entry.recent
  if (finished) return 100
  if (pageIndex === null || totalPages === null || totalPages <= 0) return 0
  return Math.min(100, Math.max(0, Math.round((pageIndex / totalPages) * 100)))
}
