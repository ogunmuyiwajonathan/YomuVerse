/**
 * Stage 6 (FR-UPD-03/09): the Updates feed, grouped by day.
 *
 * The engine's chapter rows carry `uploadDate` (epoch ms or null). A chapter is an "update" while
 * it is unread and belongs to a title in the library; the feed groups those by the day they were
 * uploaded. This is a pure helper so the rules are testable in Node — the screen only supplies the
 * library titles and their chapter lists from the existing `discoveryDetails` IPC.
 */

import type { DiscoveryChapter } from './discovery'

export interface UpdateRow {
  readonly mangaId: number
  readonly mangaTitle: string
  readonly thumbnailUrl: string | null
  readonly chapterId: number
  readonly chapterName: string
  readonly chapterNumber: number | null
  readonly uploadDate: number | null
  /** Every unread chapter of this title, this row included — shown as a "+N more unread" hint. */
  readonly unreadTotal: number
  /**
   * Every unread chapter id of this title (owner, 2026-12-21): the per-title Mark read action
   * marks them all in one go, so the card leaves the feed and its unread badge clears.
   */
  readonly unreadChapterIds: readonly number[]
}

/** Owner 2026-12-21: the details New pill means fresh AND unread — one week at most. */
export const NEW_CHAPTER_WINDOW_MS = 7 * 24 * 60 * 60 * 1000

/**
 * The details New pill rule. Unread is required; a chapter with an upload date older than a
 * week is no longer "new". A source that gives no date keeps the pill while the chapter is
 * unread, so missing metadata never hides the marker.
 */
export function isNewChapter(
  chapter: { readonly isRead: boolean; readonly uploadDate: number | null },
  now: number = Date.now()
): boolean {
  if (chapter.isRead) return false
  if (chapter.uploadDate === null) return true
  return now - chapter.uploadDate <= NEW_CHAPTER_WINDOW_MS
}

export interface UpdateGroup {
  readonly label: 'Today' | 'Yesterday' | 'Earlier'
  readonly rows: readonly UpdateRow[]
}

/**
 * Owner 2026-11-28: one card per title, like Mangazone. A title with chapters 306 and 307 shows
 * one card headed by 307 and a "＋1 more" summary; a new chapter moves that same card to the top
 * instead of creating a second one. Input rows are already newest-first from `unreadUpdates`.
 */
export interface UpdateCard {
  readonly mangaId: number
  readonly mangaTitle: string
  readonly thumbnailUrl: string | null
  readonly latest: UpdateRow
  readonly more: readonly UpdateRow[]
  readonly total: number
}

export function groupUpdatesByManga(rows: readonly UpdateRow[]): UpdateCard[] {
  const byManga = new Map<number, UpdateRow[]>()
  for (const row of rows) {
    const existing = byManga.get(row.mangaId)
    if (existing) existing.push(row)
    else byManga.set(row.mangaId, [row])
  }
  return [...byManga.values()]
    .map((list) => {
      const sorted = [...list].sort(
        (a, b) =>
          (b.uploadDate ?? 0) - (a.uploadDate ?? 0) ||
          (b.chapterNumber ?? 0) - (a.chapterNumber ?? 0)
      )
      return {
        mangaId: sorted[0]!.mangaId,
        mangaTitle: sorted[0]!.mangaTitle,
        thumbnailUrl: sorted[0]!.thumbnailUrl,
        latest: sorted[0]!,
        more: sorted.slice(1),
        total: sorted.length
      }
    })
    .sort((a, b) => (b.latest.uploadDate ?? 0) - (a.latest.uploadDate ?? 0))
}

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Owner 2026-11-29: Updates is an inbox of *new* chapters, not a backlog. A title appears only
 * while its newest chapter is unread and not downloaded; once that chapter is read the title
 * leaves the feed until a newer one arrives. Older unread chapters never resurface on their own.
 *
 * Owner 2026-12-12: "newest" means the highest chapter number first. Upload dates are source
 * noise — a re-uploaded old chapter (or a missing date) must not crown a past chapter as the
 * update and resurrect it after the real latest is read. Date, then id, only break ties.
 */
/**
 * The one "latest" (owner, 2026-12-12): highest chapter number first, then upload date, then
 * id. Shared by Updates and the details New marker so the two surfaces can never disagree.
 */
export function latestChapterOf(
  chapters: readonly DiscoveryChapter[]
): DiscoveryChapter | null {
  return chapters.reduce<DiscoveryChapter | null>((best, entry) => {
    if (best === null) return entry
    const entryNumber = entry.chapterNumber ?? Number.NEGATIVE_INFINITY
    const bestNumber = best.chapterNumber ?? Number.NEGATIVE_INFINITY
    if (entryNumber !== bestNumber) return entryNumber > bestNumber ? entry : best
    const entryDate = entry.uploadDate ?? 0
    const bestDate = best.uploadDate ?? 0
    if (entryDate !== bestDate) return entryDate > bestDate ? entry : best
    return entry.id > best.id ? entry : best
  }, null)
}

export function unreadUpdates(
  titles: ReadonlyArray<{ id: number; title: string; thumbnailUrl: string | null }>,
  chaptersByTitle: ReadonlyMap<number, readonly DiscoveryChapter[]>
): UpdateRow[] {
  const rows: UpdateRow[] = []
  for (const title of titles) {
    const chapters = chaptersByTitle.get(title.id) ?? []
    if (chapters.length === 0) continue
    const latest = latestChapterOf(chapters)
    if (latest === null) continue
    const unread = chapters.filter((c) => !c.isRead)
    if (latest.isRead || latest.isDownloaded) continue
    rows.push({
      mangaId: title.id,
      mangaTitle: title.title,
      thumbnailUrl: title.thumbnailUrl,
      chapterId: latest.id,
      chapterName: latest.name,
      chapterNumber: latest.chapterNumber,
      uploadDate: latest.uploadDate,
      unreadTotal: unread.length,
      unreadChapterIds: unread.map((c) => c.id)
    })
  }
  return rows.sort((a, b) => (b.uploadDate ?? 0) - (a.uploadDate ?? 0))
}

/** FR-UPD-10: the IPC handler accepts at most 500 ids per call; split a large feed into batches. */
export function chunkIds(ids: readonly number[], size = 500): number[][] {
  const chunks: number[][] = []
  for (let i = 0; i < ids.length; i += size) chunks.push([...ids.slice(i, i + size)])
  return chunks
}

/** Today / Yesterday / Earlier against local calendar days; empty groups are omitted. */
export function groupUpdatesByDay(
  rows: readonly UpdateRow[],
  now: number = Date.now()
): UpdateGroup[] {
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  const today = start.getTime()
  const groups: Record<UpdateGroup['label'], UpdateRow[]> = {
    Today: [],
    Yesterday: [],
    Earlier: []
  }
  for (const row of rows) {
    const when = row.uploadDate ?? 0
    const label =
      when >= today ? 'Today' : when >= today - DAY_MS ? 'Yesterday' : 'Earlier'
    groups[label].push(row)
  }
  return (['Today', 'Yesterday', 'Earlier'] as const)
    .filter((label) => groups[label].length > 0)
    .map((label) => ({ label, rows: groups[label] }))
}
