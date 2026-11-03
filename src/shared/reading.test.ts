import { describe, expect, it } from 'vitest'

import {
  EMPTY_READING,
  MAX_CHAPTERS,
  chapterKey,
  clearProgress,
  finishProgress,
  isChapterFinished,
  lastReadFor,
  mergeReading,
  restoreProgress,
  saveProgress,
  validateReading
} from './reading'

const AT = '2026-11-03T10:00:00.000Z'

function save(page: number, total = 20, chapterId = 2, mangaId = 1): ReturnType<typeof saveProgress> {
  return saveProgress(EMPTY_READING, {
    sourceId: 'source',
    mangaId,
    chapterId,
    chapterNumber: chapterId,
    pageIndex: page,
    totalPages: total,
    updatedAt: AT
  })
}

describe('saveProgress', () => {
  it('records the page, clamps it into range and remembers the last chapter', () => {
    const state = save(7)

    expect(state.chapters[chapterKey(1, 2)]).toMatchObject({
      pageIndex: 7,
      totalPages: 20,
      finished: false,
      updatedAt: AT
    })
    expect(lastReadFor(state, 1)).toEqual({ chapterId: 2, chapterNumber: 2 })
  })

  it('clamps a page below 1 and above the last page', () => {
    expect(save(0).chapters[chapterKey(1, 2)]?.pageIndex).toBe(1)
    expect(save(99).chapters[chapterKey(1, 2)]?.pageIndex).toBe(20)
  })

  it('keeps at most MAX_CHAPTERS entries, finished ones first to go', () => {
    let state = EMPTY_READING
    for (let id = 1; id <= MAX_CHAPTERS + 5; id += 1) {
      state = saveProgress(state, {
        sourceId: 'source',
        mangaId: 1,
        chapterId: id,
        chapterNumber: id,
        pageIndex: 2,
        totalPages: 20,
        updatedAt: new Date(Date.UTC(2026, 0, 1, 0, 0, id)).toISOString()
      })
    }

    expect(Object.keys(state.chapters)).toHaveLength(MAX_CHAPTERS)
    // The oldest ids went first.
    expect(state.chapters[chapterKey(1, 1)]).toBeUndefined()
    expect(state.chapters[chapterKey(1, MAX_CHAPTERS + 5)]).toBeDefined()
  })
})

describe('finishProgress, restoreProgress, clearProgress', () => {
  it('marks the chapter finished at its last page and refuses to resume it', () => {
    const finished = finishProgress(save(9), 1, 2)

    expect(isChapterFinished(finished, 1, 2)).toBe(true)
    expect(finished.chapters[chapterKey(1, 2)]?.pageIndex).toBe(20)
    expect(restoreProgress(finished, 1, 2)).toBeNull()
  })

  it('does not resume a chapter that is already on its last page', () => {
    expect(restoreProgress(save(20), 1, 2)).toBeNull()
  })

  it('does not resume an unknown chapter', () => {
    expect(restoreProgress(EMPTY_READING, 1, 2)).toBeNull()
  })

  it('forgets the entry on clear and leaves other chapters alone', () => {
    const state = { ...save(5), chapters: { ...save(5).chapters, ...save(3, 20, 4).chapters } }
    const cleared = clearProgress(state, 1, 2)

    expect(cleared.chapters[chapterKey(1, 2)]).toBeUndefined()
    expect(cleared.chapters[chapterKey(1, 4)]).toBeDefined()
  })
})

describe('mergeReading', () => {
  it('keeps whichever copy of a chapter was written later', () => {
    const older = saveProgress(EMPTY_READING, {
      sourceId: 'source',
      mangaId: 1,
      chapterId: 2,
      chapterNumber: 2,
      pageIndex: 3,
      totalPages: 20,
      updatedAt: '2026-11-03T09:00:00.000Z'
    })
    const newer = saveProgress(EMPTY_READING, {
      sourceId: 'source',
      mangaId: 1,
      chapterId: 2,
      chapterNumber: 2,
      pageIndex: 8,
      totalPages: 20,
      updatedAt: '2026-11-03T11:00:00.000Z'
    })

    expect(mergeReading(newer, older).chapters[chapterKey(1, 2)]?.pageIndex).toBe(8)
    expect(mergeReading(older, newer).chapters[chapterKey(1, 2)]?.pageIndex).toBe(8)
  })

  it('keeps the in-memory last-read pointer when the disk copy is older', () => {
    const memory = save(6)
    const disk = {
      chapters: {},
      lastByManga: { '1': { chapterId: 1, chapterNumber: 1 } }
    }

    expect(mergeReading(memory, disk).lastByManga['1']).toEqual({
      chapterId: 2,
      chapterNumber: 2
    })
  })
})

describe('validateReading', () => {
  it('returns the empty state for garbage', () => {
    expect(validateReading(null)).toEqual(EMPTY_READING)
    expect(validateReading('nope')).toEqual(EMPTY_READING)
    expect(validateReading({ chapters: 5 })).toEqual(EMPTY_READING)
  })

  it('drops unusable chapter rows and keeps the good ones', () => {
    const state = validateReading({
      chapters: {
        '1:2': {
          sourceId: 'source',
          mangaId: 1,
          chapterId: 2,
          pageIndex: 4,
          totalPages: 12,
          updatedAt: AT
        },
        broken: { mangaId: 1 },
        '1:9': {
          sourceId: 'source',
          mangaId: 1,
          chapterId: 9,
          pageIndex: 2,
          totalPages: 5,
          updatedAt: 'not a date'
        }
      },
      lastByManga: {
        '1': { chapterId: 2, chapterNumber: 2 },
        '2': { chapterId: 'x' }
      }
    })

    expect(Object.keys(state.chapters)).toEqual([chapterKey(1, 2)])
    expect(state.chapters[chapterKey(1, 2)]?.pageIndex).toBe(4)
    expect(state.lastByManga['1']).toEqual({ chapterId: 2, chapterNumber: 2 })
    expect(state.lastByManga['2']).toBeUndefined()
  })
})
