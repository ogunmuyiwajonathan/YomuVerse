/**
 * Novel Updates (Stage C, local-only shape).
 *
 * The app has no novel plugin feeds yet, so "new chapters since your last visit" cannot be known
 * from a server. What it *does* have is each chapter's `updatedAt` and the reader's own history.
 * An update is therefore an unread or unfinished chapter, grouped by the day it arrived — honest
 * for a local shelf, and it becomes the real plugin feed list once Stage B ships.
 */

import type { NovelChapter, NovelEntry, NovelHistorySummary } from './novel'

export interface NovelUpdateRow {
  readonly novelId: number
  readonly chapterId: number
  readonly novelTitle: string
  readonly chapterNumber: number
  readonly chapterTitle: string | null
  readonly thumbnail: string | null
  readonly updatedAt: number
  readonly unread: boolean
}

/** One day's group in the Updates list. */
export interface NovelUpdateGroup {
  readonly label: 'Today' | 'Yesterday' | 'Earlier'
  readonly rows: readonly NovelUpdateRow[]
}

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Unread / unfinished chapters with the join fields a row needs, newest first.
 * A chapter with no history row is unread; a finished one is excluded entirely.
 */
export function novelUpdateRows(
  novels: readonly NovelEntry[],
  chaptersByNovel: ReadonlyMap<number, readonly NovelChapter[]>,
  history: readonly NovelHistorySummary[]
): NovelUpdateRow[] {
  const byChapter = new Map(history.map((row) => [row.chapterId, row]))
  const rows: NovelUpdateRow[] = []
  for (const novel of novels) {
    for (const chapter of chaptersByNovel.get(novel.id) ?? []) {
      const read = byChapter.get(chapter.id)
      if (read?.finished === true) continue
      rows.push({
        novelId: novel.id,
        chapterId: chapter.id,
        novelTitle: novel.title,
        chapterNumber: chapter.number,
        chapterTitle: chapter.title,
        thumbnail: novel.thumbnail,
        updatedAt: chapter.updatedAt,
        unread: read === undefined
      })
    }
  }
  return rows.sort((a, b) => b.updatedAt - a.updatedAt)
}

/** Group rows into Today / Yesterday / Earlier against `now` (local calendar days via ms math). */
export function groupNovelUpdatesByDay(
  rows: readonly NovelUpdateRow[],
  now: number = Date.now()
): NovelUpdateGroup[] {
  const startOfToday = new Date(now)
  startOfToday.setHours(0, 0, 0, 0)
  const today = startOfToday.getTime()
  const groups: Record<NovelUpdateGroup['label'], NovelUpdateRow[]> = {
    Today: [],
    Yesterday: [],
    Earlier: []
  }
  for (const row of rows) {
    const label = row.updatedAt >= today ? 'Today' : row.updatedAt >= today - DAY_MS ? 'Yesterday' : 'Earlier'
    groups[label].push(row)
  }
  return (['Today', 'Yesterday', 'Earlier'] as const)
    .filter((label) => groups[label].length > 0)
    .map((label) => ({ label, rows: groups[label] }))
}
