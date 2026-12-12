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

/**
 * Every bookmarked chapter, newest first — the row's card order (owner, 2026-12-11: the latest
 * bookmarked chapter leads). "Latest" is when the chapter was last opened (`lastReadAt`): a
 * chapter bookmarked now was just read, so it sorts ahead of older saves; never-opened rows (no
 * parseable date) go last, ties break by chapter id descending so the order is stable.
 */
export function flattenBookmarks(records: readonly BookmarkedChapter[]): readonly BookmarkedChapter[] {
  const seen = new Set<number>()
  const unique: BookmarkedChapter[] = []
  for (const record of records) {
    if (seen.has(record.chapterId)) continue
    seen.add(record.chapterId)
    unique.push(record)
  }
  const time = (record: BookmarkedChapter): number => {
    const raw = record.lastReadAt
    if (raw === null || raw.trim() === '') return Number.NEGATIVE_INFINITY
    // The engine stores epoch seconds as a LongString ("0" = never read); ISO strings from
    // other producers still parse as dates. Seconds vs milliseconds by magnitude.
    const asNumber = Number(raw)
    if (Number.isFinite(asNumber)) {
      if (asNumber <= 0) return Number.NEGATIVE_INFINITY
      return asNumber < 100_000_000_000 ? asNumber * 1000 : asNumber
    }
    const parsed = Date.parse(raw)
    return Number.isNaN(parsed) ? Number.NEGATIVE_INFINITY : parsed
  }
  return unique.sort((a, b) => {
    const ta = time(a)
    const tb = time(b)
    return tb === ta ? b.chapterId - a.chapterId : tb - ta
  })
}
