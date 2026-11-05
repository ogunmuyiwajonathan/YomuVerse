import { describe, expect, it } from 'vitest'

import { EMPTY_READING, finishProgress, saveProgress, type ReadingState } from './reading'
import { STATS_WINDOW_DAYS, readingStats } from './readingStats'

const NOW = new Date('2026-11-05T12:00:00.000Z')
const SRC = 'source'

function save(
  mangaId: number,
  chapterId: number,
  updatedAt: string,
  pageIndex = 2
): ReadingState {
  return saveProgress(EMPTY_READING, {
    sourceId: SRC,
    mangaId,
    chapterId,
    chapterNumber: chapterId,
    pageIndex,
    totalPages: 20,
    updatedAt
  })
}

function merge(...states: ReadingState[]): ReadingState {
  return {
    chapters: Object.assign({}, ...states.map((state) => state.chapters)),
    lastByManga: Object.assign({}, ...states.map((state) => state.lastByManga))
  }
}

describe('readingStats', () => {
  it('is all zeros on a fresh install', () => {
    expect(readingStats(EMPTY_READING, NOW)).toEqual({
      chaptersFinished: 0,
      chaptersInProgress: 0,
      titlesOpened: 0,
      chaptersThisWeek: 0,
      activeDaysThisWeek: 0,
      lastReadAt: null
    })
  })

  it('counts finished and in-progress chapters separately', () => {
    const finished = finishProgress(
      save(1, 10, '2026-11-04T09:00:00.000Z'),
      SRC,
      1,
      10,
      '2026-11-04T10:00:00.000Z'
    )
    const state = merge(finished, save(1, 11, '2026-11-04T11:00:00.000Z'))

    const stats = readingStats(state, NOW)

    expect(stats.chaptersFinished).toBe(1)
    expect(stats.chaptersInProgress).toBe(1)
    expect(stats.titlesOpened).toBe(1)
  })

  it('counts distinct titles, not chapters', () => {
    const state = merge(
      save(1, 10, '2026-11-04T09:00:00.000Z'),
      save(1, 11, '2026-11-04T10:00:00.000Z'),
      save(2, 20, '2026-11-04T11:00:00.000Z')
    )

    expect(readingStats(state, NOW).titlesOpened).toBe(2)
  })

  it('counts saves inside the seven-day window and the days they happened on', () => {
    const state = merge(
      save(1, 10, '2026-11-05T09:00:00.000Z'),
      save(1, 11, '2026-11-05T10:00:00.000Z'),
      save(2, 20, '2026-11-02T09:00:00.000Z'),
      save(3, 30, '2026-10-20T09:00:00.000Z')
    )

    const stats = readingStats(state, NOW)

    expect(stats.chaptersThisWeek).toBe(3)
    expect(stats.activeDaysThisWeek).toBe(2)
    expect(stats.lastReadAt).toBe('2026-11-05T10:00:00.000Z')
  })

  it('excludes a save that is exactly at the edge only if it is older than the window', () => {
    const edge = new Date(NOW.getTime() - STATS_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString()
    const state = save(1, 10, edge)

    expect(readingStats(state, NOW).chaptersThisWeek).toBe(1)

    const justBefore = new Date(Date.parse(edge) - 1).toISOString()
    expect(readingStats(save(1, 10, justBefore), NOW).chaptersThisWeek).toBe(0)
  })

  it('survives a bad timestamp without counting it as this week', () => {
    const state = save(1, 10, '2026-11-04T09:00:00.000Z')
    const chapter = Object.values(state.chapters)[0]
    if (chapter === undefined) throw new Error('fixture did not save')
    const broken: ReadingState = {
      chapters: { ...state.chapters, [Object.keys(state.chapters)[0] as string]: { ...chapter, updatedAt: 'nope' } },
      lastByManga: state.lastByManga
    }

    const stats = readingStats(broken, NOW)
    expect(stats.chaptersThisWeek).toBe(0)
    expect(stats.lastReadAt).toBeNull()
    expect(stats.chaptersInProgress).toBe(1)
  })
})
