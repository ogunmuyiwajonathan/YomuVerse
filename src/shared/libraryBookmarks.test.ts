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

  it('flattenBookmarks follows group order', () => {
    const flat = flattenBookmarks([
      chapter({ chapterId: 3, mangaId: 20, mangaTitle: 'Series B' }),
      chapter({ chapterId: 1 })
    ])
    expect(flat.map((c) => c.mangaTitle)).toEqual(['Series A', 'Series B'])
  })
})

describe('bookmarkChapterLabel', () => {
  it('prefers the chapter name, then the number', () => {
    expect(bookmarkChapterLabel(chapter({ chapterName: 'The Finale' }))).toBe('The Finale')
    expect(bookmarkChapterLabel(chapter({ chapterName: '  ', chapterNumber: 12 }))).toBe('Chapter 12')
    expect(bookmarkChapterLabel(chapter({ chapterName: '', chapterNumber: null }))).toBe('Chapter')
  })
})
