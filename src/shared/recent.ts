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

/**
 * How far through **its chapter** the reader is, 0–100. This is the only progress number the app
 * can honestly show: it knows pages read in the saved chapter, not pages read in the title, and
 * inventing a title-level percentage would be a number the owner cannot check against anything.
 * A finished chapter reads 100; an unsaved position reads 0 and the card says so instead.
 */
export function chapterPercent(
  entry: Pick<RecentEntry, 'finished' | 'pageIndex' | 'totalPages'>
): number {
  if (entry.finished) return 100
  if (entry.pageIndex === null || entry.totalPages === null || entry.totalPages <= 0) return 0
  const raw = Math.round((entry.pageIndex / entry.totalPages) * 100)
  return Math.min(100, Math.max(0, raw))
}

/** One save event: a chapter the reader touched, with the number it had at save time. */
export interface ActivityItem {
  readonly key: string
  readonly sourceId: string
  readonly mangaId: number
  readonly chapterId: number
  readonly chapterNumber: number | null
  readonly pageIndex: number
  readonly totalPages: number
  readonly finished: boolean
  readonly updatedAt: string
}

/**
 * Every saved chapter, newest first — the Recent screen's activity timeline.
 *
 * `recentEntries` answers "which titles, in what order"; this answers "what did I actually open".
 * One title can appear several times here (chapter 3, then chapter 4), which is the point: the
 * feed is a log of reads, not a directory of titles. Legacy rows with no `chapterNumber` still
 * appear, saying "Chapter" rather than guessing a number.
 */
export function activityFeed(state: ReadingState, limit = 24): ActivityItem[] {
  return Object.entries(state.chapters)
    .map(([key, entry]) => ({
      key,
      sourceId: entry.sourceId,
      mangaId: entry.mangaId,
      chapterId: entry.chapterId,
      chapterNumber: entry.chapterNumber,
      pageIndex: entry.pageIndex,
      totalPages: entry.totalPages,
      finished: entry.finished,
      updatedAt: entry.updatedAt
    }))
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .slice(0, Math.max(0, limit))
}

export interface ActivityDay {
  /** "Today", "Yesterday", or a short date. */
  readonly label: string
  readonly items: readonly ActivityItem[]
}

function dayStamp(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
}

/**
 * Groups the feed into days, newest first. `now` is injectable so the labels are testable without
 * freezing the clock. A date that cannot be parsed lands in its own "Earlier" group rather than
 * being dropped — the save happened even if the timestamp is junk.
 */
export function groupActivity(items: readonly ActivityItem[], now: Date = new Date()): ActivityDay[] {
  const today = dayStamp(now)
  const yesterdayDate = new Date(now)
  yesterdayDate.setDate(yesterdayDate.getDate() - 1)
  const yesterday = dayStamp(yesterdayDate)

  const groups = new Map<string, ActivityItem[]>()
  for (const item of items) {
    const at = new Date(item.updatedAt)
    const stamp = Number.isNaN(at.getTime()) ? 'earlier' : dayStamp(at)
    const label =
      stamp === today
        ? 'Today'
        : stamp === yesterday
          ? 'Yesterday'
          : stamp === 'earlier'
            ? 'Earlier'
            : at.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    const bucket = groups.get(label)
    if (bucket === undefined) groups.set(label, [item])
    else bucket.push(item)
  }

  return [...groups.entries()].map(([label, groupItems]) => ({ label, items: groupItems }))
}
