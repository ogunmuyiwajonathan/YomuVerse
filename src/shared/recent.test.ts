import { describe, expect, it } from 'vitest'

import {
  EMPTY_READING,
  chapterKey,
  finishProgress,
  lastKey,
  saveProgress,
  type ReadingState
} from './reading'
import { recentEntries, activityFeed, chapterPercent, groupActivity } from './recent'

const SRC = 'source'

function read(
  mangaId: number,
  chapterId: number,
  updatedAt: string,
  pageIndex = 3,
  chapterNumber: number | null = chapterId
): ReadingState {
  return saveProgress(EMPTY_READING, {
    sourceId: SRC,
    mangaId,
    chapterId,
    chapterNumber,
    pageIndex,
    totalPages: 20,
    updatedAt
  })
}

describe('recentEntries', () => {
  it('returns nothing for a fresh install', () => {
    expect(recentEntries(EMPTY_READING)).toEqual([])
  })

  it('lists one row per title + source, newest first', () => {
    const older = read(1, 10, '2026-11-01T09:00:00.000Z')
    const newer = read(2, 20, '2026-11-04T09:00:00.000Z')
    const state: ReadingState = {
      chapters: { ...older.chapters, ...newer.chapters },
      lastByManga: { ...older.lastByManga, ...newer.lastByManga }
    }

    const rows = recentEntries(state)

    expect(rows.map((row) => row.mangaId)).toEqual([2, 1])
    expect(rows[0]).toMatchObject({
      sourceId: SRC,
      mangaId: 2,
      chapterId: 20,
      chapterNumber: 20,
      pageIndex: 3,
      totalPages: 20,
      finished: false,
      updatedAt: '2026-11-04T09:00:00.000Z'
    })
  })

  it('keeps the last chapter number the reader actually opened', () => {
    const state = read(1, 7, '2026-11-04T09:00:00.000Z', 2, 12.5)

    expect(recentEntries(state)[0]?.chapterNumber).toBe(12.5)
  })

  it('reflects a finished chapter', () => {
    const saved = read(1, 7, '2026-11-04T09:00:00.000Z')
    const state = finishProgress(saved, SRC, 1, 7, '2026-11-05T09:00:00.000Z')

    expect(recentEntries(state)[0]).toMatchObject({
      finished: true,
      pageIndex: 20,
      updatedAt: '2026-11-05T09:00:00.000Z'
    })
  })

  it('keeps a pointer whose chapter row was pruned, dated last', () => {
    const saved = read(1, 7, '2026-11-04T09:00:00.000Z')
    const state: ReadingState = { chapters: {}, lastByManga: saved.lastByManga }

    const rows = recentEntries(state)

    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      mangaId: 1,
      chapterId: 7,
      updatedAt: null,
      pageIndex: null,
      totalPages: null,
      finished: false
    })
  })

  it('separates the same title on two sources', () => {
    const first = read(1, 7, '2026-11-04T09:00:00.000Z')
    const second = saveProgress(EMPTY_READING, {
      sourceId: 'other',
      mangaId: 1,
      chapterId: 7,
      chapterNumber: 7,
      pageIndex: 2,
      totalPages: 20,
      updatedAt: '2026-11-05T09:00:00.000Z'
    })
    const state: ReadingState = {
      chapters: { ...first.chapters, ...second.chapters },
      lastByManga: { ...first.lastByManga, ...second.lastByManga }
    }

    expect(recentEntries(state).map((row) => row.sourceId)).toEqual(['other', SRC])
  })

  it('caps the list so one visit cannot query every title ever opened', () => {
    const states = Array.from({ length: 40 }, (_, index) =>
      read(index + 1, index + 1, `2026-11-0${(index % 9) + 1}T09:00:00.000Z`)
    )
    const state: ReadingState = {
      chapters: Object.assign({}, ...states.map((entry) => entry.chapters)),
      lastByManga: Object.assign({}, ...states.map((entry) => entry.lastByManga))
    }

    expect(recentEntries(state)).toHaveLength(30)
    expect(recentEntries(state, 5)).toHaveLength(5)
    expect(recentEntries(state, 0)).toHaveLength(0)
  })

  it('reads a legacy row with no source id', () => {
    const state: ReadingState = {
      chapters: {
        [chapterKey('', 4, 9)]: {
          sourceId: '',
          mangaId: 4,
          chapterId: 9,
          chapterNumber: null,
          pageIndex: 2,
          totalPages: 10,
          updatedAt: '2026-11-04T09:00:00.000Z',
          finished: false
        }
      },
      lastByManga: {
        [lastKey('', 4)]: { sourceId: '', mangaId: 4, chapterId: 9, chapterNumber: null }
      }
    }

    expect(recentEntries(state)[0]).toMatchObject({ mangaId: 4, pageIndex: 2, totalPages: 10 })
  })
})

describe('chapterPercent', () => {
  it('reads a finished chapter as 100', () => {
    expect(chapterPercent({ finished: true, pageIndex: 1, totalPages: 20 })).toBe(100)
  })

  it('is the saved page out of the chapter total', () => {
    expect(chapterPercent({ finished: false, pageIndex: 3, totalPages: 20 })).toBe(15)
  })

  it('has nothing to show for an unlimited or missing position', () => {
    expect(chapterPercent({ finished: false, pageIndex: null, totalPages: null })).toBe(0)
    expect(chapterPercent({ finished: false, pageIndex: 4, totalPages: 0 })).toBe(0)
  })
})

describe('activityFeed', () => {
  it('logs each saved chapter, newest first', () => {
    let state = read(1, 7, '2026-11-04T09:00:00.000Z')
    state = saveProgress(state, {
      sourceId: SRC,
      mangaId: 1,
      chapterId: 8,
      chapterNumber: 8,
      pageIndex: 1,
      totalPages: 20,
      updatedAt: '2026-11-05T09:00:00.000Z'
    })

    const feed = activityFeed(state)

    expect(feed.map((item) => item.chapterId)).toEqual([8, 7])
    expect(feed[0]).toMatchObject({ mangaId: 1, chapterNumber: 8, finished: false })
  })

  it('keeps the chapter number saved with the row, not the current pointer', () => {
    let state = read(1, 7, '2026-11-04T09:00:00.000Z', 3, 12.5)
    state = saveProgress(state, {
      sourceId: SRC,
      mangaId: 1,
      chapterId: 9,
      chapterNumber: 13,
      pageIndex: 1,
      totalPages: 20,
      updatedAt: '2026-11-05T09:00:00.000Z'
    })

    expect(activityFeed(state).find((item) => item.chapterId === 7)?.chapterNumber).toBe(12.5)
  })

  it('caps the feed', () => {
    const states = Array.from({ length: 30 }, (_, index) =>
      read(index + 1, index + 1, `2026-11-01T09:${String(index).padStart(2, '0')}:00.000Z`)
    )
    const state: ReadingState = {
      chapters: Object.assign({}, ...states.map((entry) => entry.chapters)),
      lastByManga: Object.assign({}, ...states.map((entry) => entry.lastByManga))
    }

    expect(activityFeed(state, 5)).toHaveLength(5)
  })
})

describe('groupActivity', () => {
  const now = new Date('2026-11-06T12:00:00.000Z')

  it('groups by day and keeps the newest group first', () => {
    const feed = [
      {
        key: 'a',
        sourceId: SRC,
        mangaId: 1,
        chapterId: 1,
        chapterNumber: 1,
        pageIndex: 1,
        totalPages: 10,
        finished: false,
        updatedAt: '2026-11-06T09:00:00.000Z'
      },
      {
        key: 'b',
        sourceId: SRC,
        mangaId: 2,
        chapterId: 2,
        chapterNumber: 2,
        pageIndex: 1,
        totalPages: 10,
        finished: false,
        updatedAt: '2026-11-05T09:00:00.000Z'
      },
      {
        key: 'c',
        sourceId: SRC,
        mangaId: 3,
        chapterId: 3,
        chapterNumber: 3,
        pageIndex: 1,
        totalPages: 10,
        finished: false,
        updatedAt: '2026-11-06T08:00:00.000Z'
      }
    ]

    const days = groupActivity(feed, now)

    expect(days.map((day) => day.label)).toEqual(['Today', 'Yesterday'])
    expect(days[0]?.items.map((item) => item.key)).toEqual(['a', 'c'])
  })

  it('puts an unparseable timestamp in its own group instead of dropping the save', () => {
    const days = groupActivity(
      [
        {
          key: 'x',
          sourceId: SRC,
          mangaId: 1,
          chapterId: 1,
          chapterNumber: null,
          pageIndex: 1,
          totalPages: 10,
          finished: false,
          updatedAt: 'not a date'
        }
      ],
      now
    )

    expect(days).toEqual([{ label: 'Earlier', items: [expect.objectContaining({ key: 'x' })] }])
  })
})
