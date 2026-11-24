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

const DAY_MS = 24 * 60 * 60 * 1000

export function unreadUpdates(
  titles: ReadonlyArray<{ id: number; title: string; thumbnailUrl: string | null }>,
  chaptersByTitle: ReadonlyMap<number, readonly DiscoveryChapter[]>
): UpdateRow[] {
  const rows: UpdateRow[] = []
  for (const title of titles) {
    for (const chapter of chaptersByTitle.get(title.id) ?? []) {
      if (chapter.isRead || chapter.isDownloaded) continue
      rows.push({
        mangaId: title.id,
        mangaTitle: title.title,
        thumbnailUrl: title.thumbnailUrl,
        chapterId: chapter.id,
        chapterName: chapter.name,
        chapterNumber: chapter.chapterNumber,
        uploadDate: chapter.uploadDate
      })
    }
  }
  return rows.sort((a, b) => (b.uploadDate ?? 0) - (a.uploadDate ?? 0))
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
