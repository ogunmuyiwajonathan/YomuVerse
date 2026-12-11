import { describe, expect, it } from 'vitest'

import { EMPTY_READING, finishProgress, saveProgress, type ReadingState } from './reading'
import {
  activitySeries,
  firstSaveAt,
  percentChange,
  readingHeatmap,
  readingStreak,
  topTitles,
  windowSummary
} from './stats'

const SRC = 'source'
const NOW = new Date(2026, 10, 5, 18, 0, 0) // Thursday 5 November 2026, local time

/** A local-time save, so the tests do not depend on the machine's time zone. */
function at(day: number, hour = 12, month = 10): string {
  return new Date(2026, month, day, hour).toISOString()
}

function save(
  mangaId: number,
  chapterId: number,
  updatedAt: string,
  pageIndex = 2,
  totalPages = 20
): ReadingState {
  return saveProgress(EMPTY_READING, {
    sourceId: SRC,
    mangaId,
    chapterId,
    chapterNumber: chapterId,
    pageIndex,
    totalPages,
    updatedAt
  })
}

function merge(...states: ReadingState[]): ReadingState {
  return {
    chapters: Object.assign({}, ...states.map((state) => state.chapters)),
    lastByManga: Object.assign({}, ...states.map((state) => state.lastByManga))
  }
}

describe('readingHeatmap (FR-STAT-06)', () => {
  const now = new Date(2026, 10, 5, 18, 0, 0) // Thursday 5 November 2026, local time

  it('lays out twelve whole weeks ending with this week, and counts saves per day', () => {
    const state = merge(save(1, 1, at(5)), save(2, 2, at(5)), save(3, 3, at(4)))
    const map = readingHeatmap(state, 12, now)
    const cells = map.weeks.flat()

    expect(map.weeks).toHaveLength(12)
    expect(map.weeks.every((week) => week.length === 7)).toBe(true)
    expect(cells.find((cell) => cell.key === '2026-11-05')?.count).toBe(2)
    expect(cells.find((cell) => cell.key === '2026-11-04')?.count).toBe(1)
    expect(map.max).toBe(2)
    expect(map.total).toBe(3)
    // Today is Thursday: Thursday has happened, Saturday of this week has not.
    expect(cells.find((cell) => cell.key === '2026-11-05')?.past).toBe(true)
    expect(cells.find((cell) => cell.key === '2026-11-07')?.past).toBe(false)
  })

  it('starts on a Sunday and leaves saves older than the window out', () => {
    const state = merge(save(1, 1, at(5)), save(2, 2, new Date(2020, 0, 1).toISOString()))
    const map = readingHeatmap(state, 12, now)

    expect(new Date(`${map.weeks[0]?.[0]?.key}T12:00:00`).getDay()).toBe(0)
    expect(map.total).toBe(1)
  })

  it('keeps a scale and a quiet grid on an empty library', () => {
    const map = readingHeatmap(EMPTY_READING, 12, now)

    expect(map.total).toBe(0)
    expect(map.max).toBe(1)
    expect(map.weeks.flat().every((cell) => cell.count === 0)).toBe(true)
  })
})

describe('stats — window summary', () => {
  it('is all zeros on a fresh install', () => {
    const summary = windowSummary(EMPTY_READING, 7, NOW)

    expect(summary).toMatchObject({
      chapters: 0,
      finished: 0,
      titles: 0,
      activeDays: 0,
      chaptersPerActiveDay: 0
    })
    expect(summary.previous).toEqual({ chapters: 0, titles: 0, activeDays: 0 })
  })

  it('counts a fixed window as calendar days including today', () => {
    const state = merge(
      save(1, 10, at(5, 9)),
      save(1, 11, at(5, 10)),
      save(2, 20, at(4, 9)),
      save(3, 30, at(20, 9, 9)) // 20 October, outside the 7-day window
    )

    const summary = windowSummary(state, 7, NOW)

    expect(summary.chapters).toBe(3)
    expect(summary.titles).toBe(2)
    expect(summary.activeDays).toBe(2)
    expect(summary.chaptersPerActiveDay).toBe(1.5)
  })

  it('includes the first day of the window and excludes the day before it', () => {
    // 7 days ending 5 Nov starts on 30 Oct.
    const inside = save(1, 10, at(30, 0, 9))
    const outside = save(2, 20, at(29, 23, 9))

    expect(windowSummary(inside, 7, NOW).chapters).toBe(1)
    expect(windowSummary(outside, 7, NOW).chapters).toBe(0)
    expect(windowSummary(outside, 7, NOW).previous?.chapters).toBe(1)
  })

  it('compares with the equal window immediately before', () => {
    const state = merge(
      save(1, 10, at(5, 9)),
      save(1, 11, at(4, 9)),
      save(2, 20, at(3, 9)),
      save(2, 21, at(2, 9)),
      save(2, 22, at(1, 9)),
      save(3, 30, at(30, 9, 9))
    )

    const summary = windowSummary(state, 7, NOW)

    expect(summary.chapters).toBe(6)
    // 23 Oct – 29 Oct holds none of these saves.
    expect(summary.previous).toEqual({ chapters: 0, titles: 0, activeDays: 0 })
  })

  it('has no previous window for all time', () => {
    const state = save(1, 10, at(1, 9, 0)) // 1 January 2026
    const summary = windowSummary(state, 'all', NOW)

    expect(summary.chapters).toBe(1)
    expect(summary.previous).toBeNull()
  })

  it('counts the finished flag inside the window only', () => {
    const finished = finishProgress(save(1, 10, at(5, 9)), SRC, 1, 10, at(5, 10))
    const state = merge(finished, save(1, 11, at(4, 9)))

    expect(windowSummary(state, 7, NOW).finished).toBe(1)
  })
})

describe('stats — percent change', () => {
  it('reports a rise and a fall', () => {
    expect(percentChange(12, 10)).toBe(20)
    expect(percentChange(5, 10)).toBe(-50)
    expect(percentChange(3, 3)).toBe(0)
  })

  it('refuses to divide by an empty baseline', () => {
    expect(percentChange(3, 0)).toBeNull()
    expect(percentChange(0, 0)).toBeNull()
  })
})

describe('stats — activity series', () => {
  it('gives a fixed window one bucket per day, oldest first, ending today', () => {
    const state = merge(save(1, 10, at(5, 9)), save(1, 11, at(5, 20)), save(2, 20, at(4, 9)))
    const series = activitySeries(state, 7, NOW)

    expect(series.buckets).toHaveLength(7)
    expect(series.unit).toBe('day')
    expect(series.total).toBe(3)
    expect(series.peak).toBe(2)
    expect(series.buckets.at(-1)?.count).toBe(2)
    expect(series.buckets.at(-2)?.count).toBe(1)
    expect(series.buckets[0]?.count).toBe(0)
  })

  it('keeps the empty days instead of closing them up', () => {
    const series = activitySeries(save(1, 10, at(1, 9)), 7, NOW)

    expect(series.buckets).toHaveLength(7)
    expect(series.buckets.filter((bucket) => bucket.count === 0)).toHaveLength(6)
  })

  it('switches a long all-time range to weeks', () => {
    const state = save(1, 10, at(1, 9, 0)) // 1 January 2026
    const series = activitySeries(state, 'all', NOW)

    expect(series.unit).toBe('week')
    expect(series.total).toBe(1)
    expect(series.buckets[0]?.count).toBe(1)
    expect(series.buckets).toHaveLength(
      Math.ceil((Math.round((new Date(2026, 10, 5).getTime() - new Date(2026, 0, 1).getTime()) / 86_400_000) + 1) / 7)
    )
  })

  it('keeps an all-time range of a few months daily', () => {
    const state = save(1, 10, at(1, 9, 9)) // 1 October 2026
    expect(activitySeries(state, 'all', NOW).unit).toBe('day')
  })

  it('ignores an unreadable timestamp but still counts the save elsewhere', () => {
    const state = save(1, 10, at(4, 9))
    const only = Object.values(state.chapters)[0]
    const key = Object.keys(state.chapters)[0]
    if (only === undefined || key === undefined) throw new Error('fixture did not save')
    const broken: ReadingState = {
      chapters: {
        ...state.chapters,
        [key]: { ...only, updatedAt: 'nope' }
      },
      lastByManga: state.lastByManga
    }

    expect(activitySeries(broken, 7, NOW).total).toBe(0)
    expect(windowSummary(broken, 'all', NOW).chapters).toBe(0)
    expect(firstSaveAt(broken)).toBeNull()
  })
})

describe('stats — streak', () => {
  it('is zero on a fresh install', () => {
    expect(readingStreak(EMPTY_READING, NOW)).toEqual({ current: 0, longest: 0 })
  })

  it('counts consecutive days ending today', () => {
    const state = merge(save(1, 10, at(5, 9)), save(1, 11, at(4, 9)), save(1, 12, at(3, 9)))

    expect(readingStreak(state, NOW)).toEqual({ current: 3, longest: 3 })
  })

  it('lets a streak end yesterday while today is still open', () => {
    const state = merge(save(1, 10, at(4, 9)), save(1, 11, at(3, 9)))

    expect(readingStreak(state, NOW).current).toBe(2)
  })

  it('breaks after a missed day and remembers the longest run', () => {
    const state = merge(
      save(1, 10, at(5, 9)),
      save(1, 11, at(3, 9)),
      save(2, 20, at(2, 9)),
      save(2, 21, at(1, 9)),
      save(2, 22, at(31, 9, 9)),
      save(2, 23, at(30, 9, 9)) // five days back to 30 October
    )

    const streak = readingStreak(state, NOW)

    expect(streak.current).toBe(1)
    expect(streak.longest).toBe(5)
  })

  it('counts several saves on one day once', () => {
    const state = merge(save(1, 10, at(5, 9)), save(1, 11, at(5, 10)), save(1, 12, at(5, 11)))

    expect(readingStreak(state, NOW).current).toBe(1)
  })
})

describe('stats — top titles', () => {
  it('orders by saves and shows the latest chapter, not a title percentage', () => {
    const state = merge(
      save(1, 10, at(3, 9)),
      save(1, 11, at(4, 9)),
      save(1, 12, at(5, 9), 5, 10),
      save(2, 20, at(2, 9)),
      save(3, 30, at(20, 9, 9)) // 20 October, outside the 7-day window
    )

    const titles = topTitles(state, 7, NOW)

    expect(titles.map((title) => title.mangaId)).toEqual([1, 2])
    expect(titles[0]).toMatchObject({ saves: 3, chapterNumber: 12, percent: 50 })
    expect(titles[1]?.percent).toBe(10)
  })

  it('reads 100% for a finished chapter', () => {
    const finished = finishProgress(save(1, 10, at(5, 9)), SRC, 1, 10, at(5, 10))
    expect(topTitles(finished, 7, NOW)[0]?.percent).toBe(100)
  })

  it('honours the limit and breaks ties by the most recent save', () => {
    const state = merge(
      save(1, 10, at(5, 9)),
      save(2, 20, at(4, 9)),
      save(3, 30, at(3, 9))
    )

    expect(topTitles(state, 7, NOW, 2).map((title) => title.mangaId)).toEqual([1, 2])
  })

  it('is empty for a window with no saves', () => {
    expect(topTitles(save(1, 10, at(1, 9, 0)), 7, NOW)).toEqual([])
  })
})
