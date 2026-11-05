import { chapterKey, type ReadingState } from './reading'

/**
 * The Recent screen's data, derived from what the reader already saves.
 *
 * `lastByManga` holds one pointer per title + source, and `chapters` holds the position of every
 * chapter touched. Joining them gives a list that needs no new storage and no new IPC: it is the
 * same data Details uses for its Read button, read in update order.
 *
 * A pointer whose chapter entry was pruned still gets a row — it is the pointer that says the title
 * was opened — it simply has no position and no date, and sorts last. Dropping it would make a
 * title vanish from Recent for no reason the user could see.
 */

/**
 * The screen asks for at most this many rows. Each row hydrates its title through one details
 * query, so an unbounded list of every title ever opened would mean hundreds of requests on one
 * visit; the newest 30 is what "Recent" means in practice.
 */
export const RECENT_LIMIT = 30

export interface RecentEntry {
  /** `sourceId:mangaId`, stable as a React key. */
  readonly key: string
  readonly sourceId: string
  readonly mangaId: number
  readonly chapterId: number
  readonly chapterNumber: number | null
  /** ISO timestamp of the last save, or null when the matching chapter row is gone. */
  readonly updatedAt: string | null
  readonly finished: boolean
  readonly pageIndex: number | null
  readonly totalPages: number | null
}

function progressFor(state: ReadingState, sourceId: string, mangaId: number, chapterId: number) {
  return (
    state.chapters[chapterKey(sourceId, mangaId, chapterId)] ??
    state.chapters[chapterKey('', mangaId, chapterId)]
  )
}

function when(entry: RecentEntry): number {
  if (entry.updatedAt === null) return 0
  const parsed = Date.parse(entry.updatedAt)
  return Number.isNaN(parsed) ? 0 : parsed
}

/** Most recently read first; undated rows last; ties broken by manga id so the order is stable. */
export function recentEntries(state: ReadingState, limit = RECENT_LIMIT): RecentEntry[] {
  const rows: RecentEntry[] = []

  for (const [key, pointer] of Object.entries(state.lastByManga)) {
    const progress = progressFor(state, pointer.sourceId, pointer.mangaId, pointer.chapterId)
    rows.push({
      key,
      sourceId: pointer.sourceId,
      mangaId: pointer.mangaId,
      chapterId: pointer.chapterId,
      chapterNumber: pointer.chapterNumber,
      updatedAt: progress?.updatedAt ?? null,
      finished: progress?.finished ?? false,
      pageIndex: progress?.pageIndex ?? null,
      totalPages: progress?.totalPages ?? null
    })
  }

  return rows.sort((a, b) => when(b) - when(a) || b.mangaId - a.mangaId).slice(0, Math.max(0, limit))
}
