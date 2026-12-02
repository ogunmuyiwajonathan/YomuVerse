import { describe, expect, it } from 'vitest'

import {
  chapterFilterLabel,
  filterChapterRows,
  filterCount,
  findChapterByNumber,
  markChaptersRead,
  previousChapters,
  type ChapterRowState
} from './chapterTools'
import type { DiscoveryChapter } from './discovery'
import { EMPTY_READING, MAX_CHAPTERS, chapterKey, type ReadingState } from './reading'

function chapter(overrides: Partial<DiscoveryChapter> = {}): DiscoveryChapter {
  return {
    id: 1,
    name: 'Chapter 1',
    chapterNumber: 1,
    isRead: false,
    isDownloaded: false,
    isBookmarked: false,
    uploadDate: null,
    scanlator: null,
    pageCount: 20,
    lastPageRead: 0,
    ...overrides
  }
}

const list = [
  chapter({ id: 13, chapterNumber: 13, name: 'Chapter 13' }),
  chapter({ id: 12, chapterNumber: 12.5, name: 'Chapter 12.5' }),
  chapter({ id: 11, chapterNumber: 12, name: 'Chapter 12' }),
  chapter({ id: 10, chapterNumber: 11, name: 'Chapter 11' }),
  chapter({ id: 9, chapterNumber: null, name: 'Bonus' })
]

const rows: readonly ChapterRowState[] = [
  { chapter: chapter({ id: 1 }), read: true },
  { chapter: chapter({ id: 2, isDownloaded: true }), read: false },
  { chapter: chapter({ id: 3 }), read: false }
]

describe('chapter filters', () => {
  it('prints the chip labels', () => {
    expect(['all', 'unread', 'downloaded'].map((f) => chapterFilterLabel(f as never))).toEqual([
      'All',
      'Unread',
      'Downloaded'
    ])
  })

  it('keeps every row for All and only unread rows for Unread', () => {
    expect(filterChapterRows(rows, 'all').map((row) => row.chapter.id)).toEqual([1, 2, 3])
    expect(filterChapterRows(rows, 'unread').map((row) => row.chapter.id)).toEqual([2, 3])
  })

  it('reads the downloaded flag off the chapter, not the read state', () => {
    expect(filterChapterRows(rows, 'downloaded').map((row) => row.chapter.id)).toEqual([2])
  })

  it('counts what each chip would show, including an honest zero', () => {
    expect(filterCount(rows, 'all')).toBe(3)
    expect(filterCount(rows, 'unread')).toBe(2)
    expect(filterCount([], 'unread')).toBe(0)
  })
})

describe('previousChapters', () => {
  it('is reading order, oldest first, with the unnumbered chapter last', () => {
    expect(previousChapters(list, 13).map((c) => c.chapterNumber)).toEqual([11, 12, 12.5])
    expect(previousChapters(list, 9).map((c) => c.chapterNumber)).toEqual([11, 12, 12.5, 13])
  })

  it('excludes the target and answers nothing for the first chapter or an unknown id', () => {
    expect(previousChapters(list, 10)).toEqual([])
    expect(previousChapters(list, 404)).toEqual([])
  })
})

describe('findChapterByNumber', () => {
  it('finds an exact number, including a decimal', () => {
    expect(findChapterByNumber(list, '12.5')?.id).toBe(12)
    expect(findChapterByNumber(list, ' 13 ')?.id).toBe(13)
  })

  it('falls back to the nearest chapter so 14 still lands on 13', () => {
    expect(findChapterByNumber(list, '14')?.id).toBe(13)
    expect(findChapterByNumber(list, '12.2')?.id).toBe(11)
  })

  it('accepts a comma decimal, a prefixed number, and refuses text that holds none', () => {
    expect(findChapterByNumber(list, '12,5')?.id).toBe(12)
    expect(findChapterByNumber(list, 'ch. 12')?.id).toBe(11)
    expect(findChapterByNumber(list, 'later')).toBeNull()
    expect(findChapterByNumber(list, '')).toBeNull()
    expect(findChapterByNumber([], '12')).toBeNull()
  })
})

describe('markChaptersRead', () => {
  const base = { sourceId: 'src', mangaId: 7, updatedAt: '2026-11-16T10:00:00.000Z' }

  it('writes a finished entry for a chapter this app never opened', () => {
    const result = markChaptersRead(EMPTY_READING, { ...base, chapters: [list[0]] })
    expect(result.marked).toBe(1)
    expect(result.skipped).toBe(0)
    const entry = result.state.chapters[chapterKey('src', 7, 13)]
    expect(entry).toMatchObject({
      sourceId: 'src',
      mangaId: 7,
      chapterId: 13,
      chapterNumber: 13,
      pageIndex: 20,
      totalPages: 20,
      finished: true
    })
  })

  it('keeps an existing resume point worth of page count and leaves pointers alone', () => {
    const started: ReadingState = {
      chapters: {
        [chapterKey('src', 7, 11)]: {
          sourceId: 'src',
          mangaId: 7,
          chapterId: 11,
          chapterNumber: 12,
          pageIndex: 3,
          totalPages: 40,
          updatedAt: '2026-11-15T10:00:00.000Z',
          finished: false
        }
      },
      lastByManga: {
        'src:7': {
          sourceId: 'src',
          mangaId: 7,
          chapterId: 11,
          chapterNumber: 12
        }
      }
    }
    const result = markChaptersRead(started, { ...base, chapters: list })
    expect(result.state.chapters[chapterKey('src', 7, 11)]).toMatchObject({
      pageIndex: 40,
      totalPages: 40,
      finished: true
    })
    expect(result.state.lastByManga).toEqual(started.lastByManga)
  })

  it('skips chapters already finished and is idempotent', () => {
    const first = markChaptersRead(EMPTY_READING, { ...base, chapters: [list[0]] })
    const second = markChaptersRead(first.state, { ...base, chapters: [list[0]] })
    expect(second.marked).toBe(0)
    expect(second.state).toBe(first.state)
  })

  it('finishes a legacy un-keyed entry instead of creating a second one', () => {
    const legacy: ReadingState = {
      chapters: {
        [chapterKey('', 7, 13)]: {
          sourceId: '',
          mangaId: 7,
          chapterId: 13,
          chapterNumber: 13,
          pageIndex: 9,
          totalPages: 30,
          updatedAt: '2026-11-14T10:00:00.000Z',
          finished: false
        }
      },
      lastByManga: {}
    }
    const result = markChaptersRead(legacy, { ...base, chapters: [list[0]] })
    expect(Object.keys(result.state.chapters)).toEqual([chapterKey('', 7, 13)])
    expect(result.state.chapters[chapterKey('', 7, 13)].finished).toBe(true)
  })

  it('marks the nearest chapters when the backlog passes the history cap, and says how many', () => {
    const many = Array.from({ length: MAX_CHAPTERS + 12 }, (_, index) =>
      chapter({ id: index + 1, chapterNumber: index + 1, name: `Chapter ${index + 1}` })
    )
    const result = markChaptersRead(EMPTY_READING, { ...base, chapters: many })
    expect(result.marked).toBe(MAX_CHAPTERS)
    expect(result.skipped).toBe(12)
    const written = Object.values(result.state.chapters)
    expect(written).toHaveLength(MAX_CHAPTERS)
    // The chapters nearest the target are the ones that survive.
    expect(result.state.chapters[chapterKey('src', 7, MAX_CHAPTERS + 12)]).toBeDefined()
    expect(result.state.chapters[chapterKey('src', 7, 1)]).toBeUndefined()
  })
})

describe('filterChapterRows keeps the caller row shape', () => {
  it('carries extra fields through the filter', () => {
    const rich = [
      { chapter: chapter({ id: 1, isDownloaded: true }), read: false, download: 'downloaded' as const },
      { chapter: chapter({ id: 2 }), read: false, download: 'queued' as const }
    ]
    const kept = filterChapterRows(rich, 'downloaded')
    expect(kept.map((row) => [row.chapter.id, row.download])).toEqual([[1, 'downloaded']])
  })
})
