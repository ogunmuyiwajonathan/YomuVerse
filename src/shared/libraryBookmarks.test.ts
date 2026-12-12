import { describe, expect, it } from 'vitest'

import type { BookmarkedChapter } from './library'
import { bookmarkChapterLabel, flattenBookmarks, groupBookmarked } from './libraryBookmarks'

function chapter(overrides: Partial<BookmarkedChapter>): BookmarkedChapter {
  return {
    chapterId: 1,
    chapterName: 'Chapter 1',
    chapterNumber: 1,
    pageCount: 20,
    mangaId: 10,
    mangaTitle: 'Series A',
    thumbnailUrl: null,
    sourceId: 's1',
    lastReadAt: null,
    ...overrides
  }
}

describe('groupBookmarked', () => {
  it('groups by title, sorts groups by title and chapters by number', () => {
    const groups = groupBookmarked([
      chapter({ chapterId: 3, chapterNumber: 3, mangaId: 20, mangaTitle: 'Series B' }),
      chapter({ chapterId: 2, chapterNumber: 2 }),
      chapter({ chapterId: 1, chapterNumber: 1 })
    ])

    expect(groups.map((g) => g.mangaTitle)).toEqual(['Series A', 'Series B'])
    expect(groups[0]?.chapters.map((c) => c.chapterId)).toEqual([1, 2])
    expect(groups[1]?.chapters.map((c) => c.chapterId)).toEqual([3])
  })

  it('sorts unnumbered chapters last', () => {
    const groups = groupBookmarked([
      chapter({ chapterId: 9, chapterNumber: null, chapterName: 'Extra' }),
      chapter({ chapterId: 4, chapterNumber: 4 })
    ])
    expect(groups[0]?.chapters.map((c) => c.chapterId)).toEqual([4, 9])
  })

  it('keeps the first row when a chapter repeats', () => {
    const groups = groupBookmarked([
      chapter({ chapterId: 5, chapterName: 'First' }),
      chapter({ chapterId: 5, chapterName: 'Repeat' })
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0]?.chapters).toHaveLength(1)
    expect(groups[0]?.chapters[0]?.chapterName).toBe('First')
  })

  it('flattenBookmarks puts the most recently read chapter first', () => {
    const flat = flattenBookmarks([
      chapter({ chapterId: 1, lastReadAt: '2026-12-10T10:00:00.000Z' }),
      chapter({ chapterId: 3, mangaId: 20, mangaTitle: 'Series B', lastReadAt: '2026-12-11T09:00:00.000Z' }),
      chapter({ chapterId: 2, lastReadAt: '2026-12-11T12:00:00.000Z' })
    ])
    expect(flat.map((c) => c.chapterId)).toEqual([2, 3, 1])
  })

  it('flattenBookmarks sorts never-opened chapters last, ties by id descending', () => {
    const flat = flattenBookmarks([
      chapter({ chapterId: 4, lastReadAt: null }),
      chapter({ chapterId: 9, lastReadAt: 'not-a-date' }),
      chapter({ chapterId: 7, lastReadAt: '2026-12-11T12:00:00.000Z' }),
      chapter({ chapterId: 5, lastReadAt: null })
    ])
    expect(flat.map((c) => c.chapterId)).toEqual([7, 9, 5, 4])
  })

  it('flattenBookmarks parses epoch-second lastReadAt values as newest-first', () => {
    const flat = flattenBookmarks([
      chapter({ chapterId: 1, lastReadAt: '1765276800' }),
      chapter({ chapterId: 2, lastReadAt: '1765449600' }),
      chapter({ chapterId: 3, lastReadAt: '0' })
    ])
    expect(flat.map((c) => c.chapterId)).toEqual([2, 1, 3])
  })

  it('flattenBookmarks drops a repeated chapter row, keeping the first', () => {
    const flat = flattenBookmarks([
      chapter({ chapterId: 5, chapterName: 'First' }),
      chapter({ chapterId: 5, chapterName: 'Repeat' })
    ])
    expect(flat).toHaveLength(1)
    expect(flat[0]?.chapterName).toBe('First')
  })
})

describe('bookmarkChapterLabel', () => {
  it('prefers the chapter name, then the number', () => {
    expect(bookmarkChapterLabel(chapter({ chapterName: 'The Finale' }))).toBe('The Finale')
    expect(bookmarkChapterLabel(chapter({ chapterName: '  ', chapterNumber: 12 }))).toBe('Chapter 12')
    expect(bookmarkChapterLabel(chapter({ chapterName: '', chapterNumber: null }))).toBe('Chapter')
  })
})
