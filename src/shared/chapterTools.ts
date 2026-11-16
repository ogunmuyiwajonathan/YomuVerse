import { sortChapters, type DiscoveryChapter } from './discovery'
import { MAX_CHAPTERS, chapterKey, type ChapterProgress, type ReadingState } from './reading'

/**
 * The chapter-list tools on Details (FR-DET-11): filter, jump, and "mark previous as read".
 *
 * These live in `shared` because each one is a rule about data rather than a way of drawing it,
 * and every rule here is one the screen could get wrong quietly — "previous" is reading order,
 * not the order the list happens to be sorted in; a filtered list must not invent an empty state;
 * and marking a chapter read has to create the progress entry the rest of the app reads, because
 * the engine has no per-chapter read flag to write to.
 */

export type ChapterFilter = 'all' | 'unread' | 'downloaded'

/** The three chips, in the order they are drawn. `downloaded` stays inert until Stage 5. */
export const CHAPTER_FILTERS: readonly ChapterFilter[] = ['all', 'unread', 'downloaded']

export function chapterFilterLabel(filter: ChapterFilter): string {
  return filter === 'all' ? 'All' : filter === 'unread' ? 'Unread' : 'Downloaded'
}

/** A chapter, and whether this app considers it read (engine flag or the local finished entry). */
export interface ChapterRowState {
  readonly chapter: DiscoveryChapter
  readonly read: boolean
}

function matchesFilter(filter: ChapterFilter, row: ChapterRowState): boolean {
  if (filter === 'all') return true
  if (filter === 'unread') return !row.read
  return row.chapter.isDownloaded
}

export function filterChapterRows(
  rows: readonly ChapterRowState[],
  filter: ChapterFilter
): ChapterRowState[] {
  return filter === 'all' ? [...rows] : rows.filter((row) => matchesFilter(filter, row))
}

/** How many of `rows` the filter would keep — the count printed beside the chip. */
export function filterCount(rows: readonly ChapterRowState[], filter: ChapterFilter): number {
  return rows.reduce((total, row) => (matchesFilter(filter, row) ? total + 1 : total), 0)
}

/**
 * The chapters **before** `targetId` in reading order: oldest first, numbered chapters by number,
 * unnumbered ones last. Deliberately independent of the list's current sort — clicking "mark
 * previous" on chapter 40 in a newest-first list must still mean 1..39, not "the rows above".
 */
export function previousChapters(
  chapters: readonly DiscoveryChapter[],
  targetId: number
): DiscoveryChapter[] {
  const ordered = sortChapters(chapters, 'asc')
  const index = ordered.findIndex((chapter) => chapter.id === targetId)
  return index <= 0 ? [] : ordered.slice(0, index)
}

/**
 * The chapter a typed number refers to. An exact match wins; otherwise the nearest chapter by
 * number, so `41` finds `40.5` instead of nothing. Unnumbered chapters are never the answer to a
 * number, and text that holds no number at all answers `null` (the caller keeps the input open).
 */
export function findChapterByNumber(
  chapters: readonly DiscoveryChapter[],
  query: string
): DiscoveryChapter | null {
  // People type "12", "12.5" and "Chapter 12" alike; the first number in the box is the question.
  const literal = /\d+(?:[.,]\d+)?/.exec(query)
  if (literal === null) return null
  const wanted = Number.parseFloat(literal[0].replace(',', '.'))
  if (!Number.isFinite(wanted)) return null

  let best: { chapter: DiscoveryChapter; distance: number } | null = null
  for (const chapter of chapters) {
    const number = chapter.chapterNumber
    if (number === null || !Number.isFinite(number)) continue
    const distance = Math.abs(number - wanted)
    if (best === null || distance < best.distance) best = { chapter, distance }
    if (distance === 0) break
  }
  return best === null ? null : best.chapter
}

export interface MarkReadResult {
  readonly state: ReadingState
  /** How many chapters this call actually finished. */
  readonly marked: number
  /**
   * Chapters left alone because the history cap was reached. Surfaced, never silently dropped:
   * `reading.ts` keeps at most `MAX_CHAPTERS` entries so `settings.json` cannot grow without end.
   */
  readonly skipped: number
}

/**
 * "Mark previous as read" — and, later, any bulk mark. The engine has no chapter-read mutation, so
 * a read chapter *is* a finished entry in the local history: `finishProgress` (reading.ts) only
 * finishes chapters that already have a resume point, which is why the entry is written here for
 * chapters this app never opened.
 *
 * The last-read pointer is untouched: marking a backlog read is not reading it, and the Continue
 * row must keep pointing at the chapter the reader was actually in.
 */
export function markChaptersRead(
  state: ReadingState,
  input: {
    readonly sourceId: string
    readonly mangaId: number
    readonly chapters: readonly DiscoveryChapter[]
    readonly updatedAt?: string
  }
): MarkReadResult {
  const updatedAt = input.updatedAt ?? new Date().toISOString()

  const pending: DiscoveryChapter[] = []
  const seen = new Set<number>()
  for (const chapter of input.chapters) {
    if (seen.has(chapter.id)) continue
    seen.add(chapter.id)
    const key = chapterKey(input.sourceId, input.mangaId, chapter.id)
    const legacy = chapterKey('', input.mangaId, chapter.id)
    const existing = state.chapters[key] ?? state.chapters[legacy]
    if (existing?.finished === true) continue
    pending.push(chapter)
  }
  if (pending.length === 0) return { state, marked: 0, skipped: 0 }

  // Over the cap, the chapters nearest the target survive: catching up is about the recent past,
  // and the toast says how many older ones were left alone.
  const kept = pending.slice(Math.max(0, pending.length - MAX_CHAPTERS))
  const skipped = pending.length - kept.length

  const chapters: Record<string, ChapterProgress> = { ...state.chapters }
  for (const chapter of kept) {
    const key = chapterKey(input.sourceId, input.mangaId, chapter.id)
    const legacy = chapterKey('', input.mangaId, chapter.id)
    const existingKey = chapters[key] !== undefined ? key : chapters[legacy] !== undefined ? legacy : key
    const existing = chapters[existingKey]
    const totalPages = existing?.totalPages ?? Math.max(chapter.pageCount, 1)
    chapters[existingKey] = {
      sourceId: existing?.sourceId ?? input.sourceId,
      mangaId: input.mangaId,
      chapterId: chapter.id,
      chapterNumber: chapter.chapterNumber,
      ...(chapter.chapterNumber === null ? { chapterName: chapter.name } : {}),
      pageIndex: totalPages,
      totalPages,
      updatedAt,
      finished: true
    }
  }

  return {
    state: { ...state, chapters: bound(chapters) },
    marked: kept.length,
    skipped
  }
}

/**
 * The same bound as `reading.ts`'s private `prune()`: unfinished entries first, then the most
 * recently read. It cannot be imported, so the rule is restated here and covered by a test — if
 * the two ever disagree, `settings.json` is what gets big.
 */
function bound(chapters: Record<string, ChapterProgress>): Record<string, ChapterProgress> {
  const entries = Object.entries(chapters)
  if (entries.length <= MAX_CHAPTERS) return chapters
  entries.sort(([, a], [, b]) => {
    if (a.finished !== b.finished) return a.finished ? -1 : 1
    return Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
  })
  return Object.fromEntries(entries.slice(0, MAX_CHAPTERS))
}
