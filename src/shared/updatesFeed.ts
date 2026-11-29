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
 */
export function unreadUpdates(
  titles: ReadonlyArray<{ id: number; title: string; thumbnailUrl: string | null }>,
  chaptersByTitle: ReadonlyMap<number, readonly DiscoveryChapter[]>
): UpdateRow[] {
  const rows: UpdateRow[] = []
  for (const title of titles) {
    const chapters = chaptersByTitle.get(title.id) ?? []
    if (chapters.length === 0) continue
    const latest = chapters.reduce((best, entry) =>
      (entry.uploadDate ?? 0) > (best.uploadDate ?? 0) ||
      ((entry.uploadDate ?? 0) === (best.uploadDate ?? 0) && entry.id > best.id)
        ? entry
        : best
    )
    if (latest.isRead || latest.isDownloaded) continue
    rows.push({
      mangaId: title.id,
      mangaTitle: title.title,
      thumbnailUrl: title.thumbnailUrl,
      chapterId: latest.id,
      chapterName: latest.name,
      chapterNumber: latest.chapterNumber,
      uploadDate: latest.uploadDate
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
