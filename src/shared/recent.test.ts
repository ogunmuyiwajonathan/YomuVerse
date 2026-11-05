import { describe, expect, it } from 'vitest'

import {
  EMPTY_READING,
  chapterKey,
  finishProgress,
  lastKey,
  saveProgress,
  type ReadingState
} from './reading'
import { recentEntries } from './recent'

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
