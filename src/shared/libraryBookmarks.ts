/**
 * FR-LIB-17: shaping the Library's Bookmarked row.
 *
 * The engine answers bookmarked chapters flat (one row per chapter); the row renders them grouped
 * by title so a series with several bookmarks reads as one home with chapters under it. Pure and
 * framework-free, like `libraryContinue` beside it, so the grouping rules are plain unit tests.
 */

import type { BookmarkedChapter } from './library'

export interface BookmarkedGroup {
  readonly mangaId: number
  readonly mangaTitle: string
  readonly thumbnailUrl: string | null
  readonly chapters: readonly BookmarkedChapter[]
}

/** The chapter's printed name: its own name when the source gave one, else its number. */
export function bookmarkChapterLabel(chapter: BookmarkedChapter): string {
  const name = chapter.chapterName.trim()
  if (name !== '') return name
  return chapter.chapterNumber === null ? 'Chapter' : `Chapter ${chapter.chapterNumber}`
}

/**
 * Group bookmarked chapters by title for the Library row.
 *
 * Duplicate rows for the same chapter (a defensive de-dupe — the engine should never repeat one)
 * keep the first. Groups sort by title; chapters inside a group sort by number, unnumbered last,
 * then by id so the order is stable run to run.
 */
export function groupBookmarked(
  records: readonly BookmarkedChapter[]
): readonly BookmarkedGroup[] {
  const seen = new Set<number>()
  const byManga = new Map<number, BookmarkedGroup & { chapters: BookmarkedChapter[] }>()
  for (const record of records) {
    if (seen.has(record.chapterId)) continue
    seen.add(record.chapterId)
    const existing = byManga.get(record.mangaId)
    if (existing === undefined) {
      byManga.set(record.mangaId, {
        mangaId: record.mangaId,
        mangaTitle: record.mangaTitle,
        thumbnailUrl: record.thumbnailUrl,
        chapters: [record]
      })
    } else {
      existing.chapters.push(record)
    }
  }
  const byNumber = (a: BookmarkedChapter, b: BookmarkedChapter): number => {
    if (a.chapterNumber === null && b.chapterNumber === null) return a.chapterId - b.chapterId
    if (a.chapterNumber === null) return 1
    if (b.chapterNumber === null) return -1
    return a.chapterNumber - b.chapterNumber || a.chapterId - b.chapterId
  }
  return [...byManga.values()]
    .map((group) => ({ ...group, chapters: [...group.chapters].sort(byNumber) }))
    .sort((a, b) => a.mangaTitle.localeCompare(b.mangaTitle) || a.mangaId - b.mangaId)
}

/** Every bookmarked chapter, flattened in group order — the row's card order. */
export function flattenBookmarks(records: readonly BookmarkedChapter[]): readonly BookmarkedChapter[] {
  return groupBookmarked(records).flatMap((group) => group.chapters)
}
