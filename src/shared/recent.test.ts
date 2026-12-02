import { describe, expect, it } from 'vitest'

import {
  EMPTY_READING,
  chapterKey,
  finishProgress,
  lastKey,
  saveProgress,
  type ReadingState
} from './reading'
import {
  RECENT_LIMIT,
  chapterPercent,
  continueState,
  dayLabel,
  displayTitle,
  filterRows,
  groupByDay,
  liveEngineUrl,
  metaLine,
  pageCounter,
  recentEntries,
  relativeTime,
  rowChapterLabel,
  titleHue
} from './recent'

const SRC = 'source'
const AT = '2026-11-04T09:00:00.000Z'

interface ReadOptions {
  readonly page?: number
  readonly total?: number
  readonly number?: number | null
  readonly name?: string
  readonly source?: string
  readonly title?: string
  readonly cover?: string
  readonly sourceName?: string
  readonly next?: { id: number; label: string }
}

function read(
  mangaId: number,
  chapterId: number,
  updatedAt: string = AT,
  options: ReadOptions = {}
): ReadingState {
  return saveProgress(EMPTY_READING, {
    sourceId: options.source ?? SRC,
    mangaId,
    chapterId,
    chapterNumber: options.number === undefined ? chapterId : options.number,
    ...(options.name !== undefined ? { chapterName: options.name } : {}),
    pageIndex: options.page ?? 3,
    totalPages: options.total ?? 20,
    ...(options.title !== undefined ? { title: options.title } : {}),
    ...(options.cover !== undefined ? { coverPath: options.cover } : {}),
    ...(options.sourceName !== undefined ? { sourceName: options.sourceName } : {}),
    ...(options.next !== undefined
      ? { nextChapterId: options.next.id, nextChapterLabel: options.next.label }
      : {}),
    updatedAt
  })
}

function combine(...states: ReadingState[]): ReadingState {
  return {
    chapters: Object.assign({}, ...states.map((state) => state.chapters)),
    lastByManga: Object.assign({}, ...states.map((state) => state.lastByManga))
  }
}

describe('recentEntries', () => {
  it('returns nothing for a fresh install', () => {
    expect(recentEntries(EMPTY_READING)).toEqual([])
  })

  it('lists one row per title + source, newest first', () => {
    const state = combine(
      read(2, 20, '2026-11-04T09:00:00.000Z'),
      read(1, 10, '2026-11-01T09:00:00.000Z')
    )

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

  it('keeps one row per manga when a second chapter is read (the latest wins)', () => {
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

    const rows = recentEntries(state)

    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ chapterId: 8, chapterNumber: 8 })
  })

  it('merges a legacy row into the real-source row for the same manga', () => {
    const legacy = read(5, 3, '2026-11-01T09:00:00.000Z', { source: '', number: 3 })
    const real = read(5, 4, '2026-11-02T09:00:00.000Z', { number: 4 })
    const rows = recentEntries(combine(legacy, real))

    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ sourceId: SRC, chapterId: 4 })
  })

  it('keeps a legacy row whose manga no real source has touched', () => {
    const legacy = read(4, 9, AT, { source: '', number: null, name: 'Prologue' })

    expect(recentEntries(legacy)[0]).toMatchObject({
      mangaId: 4,
      chapterName: 'Prologue',
      pageIndex: 3,
      totalPages: 20
    })
  })

  it('keeps two real sources that share a manga id as separate rows', () => {
    const first = read(1, 7, '2026-11-04T09:00:00.000Z')
    const second = read(1, 7, '2026-11-05T09:00:00.000Z', { source: 'other' })

    expect(recentEntries(combine(first, second)).map((row) => row.sourceId)).toEqual([
      'other',
      SRC
    ])
  })

  it('hydrates display info stored with the progress', () => {
    const state = read(1, 7, AT, {
      title: 'Manga One',
      cover: 'http://127.0.0.1:4571/cover/1',
      sourceName: 'Asura Scans'
    })

    expect(recentEntries(state)[0]).toMatchObject({
      title: 'Manga One',
      coverPath: 'http://127.0.0.1:4571/cover/1',
      sourceName: 'Asura Scans'
    })
  })

  it('reflects a finished chapter and the next chapter stored with it', () => {
    const saved = read(1, 7, AT, {
      number: 7,
      next: { id: 8, label: 'Ch 8' }
    })
    const state = finishProgress(saved, SRC, 1, 7, '2026-11-05T09:00:00.000Z')

    expect(recentEntries(state)[0]).toMatchObject({
      finished: true,
      pageIndex: 20,
      nextChapterId: 8,
      nextChapterLabel: 'Ch 8',
      updatedAt: '2026-11-05T09:00:00.000Z'
    })
  })

  it('keeps a pointer whose chapter row was pruned, dated last', () => {
    const saved = read(1, 7, AT)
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

  it('caps the list at 200 and accepts a smaller cap for the screen window', () => {
    const states = Array.from({ length: 260 }, (_, index) =>
      read(index + 1, index + 1, `2026-11-01T09:${String(index % 60).padStart(2, '0')}:00.000Z`)
    )
    const state = combine(...states)

    expect(recentEntries(state)).toHaveLength(RECENT_LIMIT)
    expect(recentEntries(state, 5)).toHaveLength(5)
    expect(recentEntries(state, 0)).toHaveLength(0)
  })
})

describe('labels', () => {
  it('reads a chapter number as the source gave it', () => {
    expect(rowChapterLabel({ chapterNumber: 12, chapterName: undefined })).toBe('Ch 12')
    expect(rowChapterLabel({ chapterNumber: 12.5, chapterName: undefined })).toBe('Ch 12.5')
    expect(rowChapterLabel({ chapterNumber: 0, chapterName: undefined })).toBe('Ch 0')
  })

  it('names an unnumbered chapter instead of saying "Chapter"', () => {
    expect(rowChapterLabel({ chapterNumber: null, chapterName: 'Prologue' })).toBe('Prologue')
    expect(rowChapterLabel({ chapterNumber: null, chapterName: undefined })).toBeNull()
  })

  it('never prints an internal id in place of a missing title', () => {
    expect(displayTitle({ title: undefined })).toBe('Untitled manga')
    expect(displayTitle({ title: 'Manga One' })).toBe('Manga One')
  })

  it('builds the meta line with the page position', () => {
    expect(metaLine({ chapterNumber: 12, chapterName: undefined, finished: false, pageIndex: 3, totalPages: 31 })).toBe(
      'Ch 12 · Page 3 of 31'
    )
    expect(metaLine({ chapterNumber: null, chapterName: 'Prologue', finished: false, pageIndex: 1, totalPages: 9 })).toBe(
      'Prologue · Page 1 of 9'
    )
    expect(metaLine({ chapterNumber: 12, chapterName: undefined, finished: true, pageIndex: 31, totalPages: 31 })).toBe(
      'Ch 12'
    )
  })
})

describe('continueState', () => {
  it('continues the stored chapter at the saved page', () => {
    const entry = recentEntries(read(1, 7, AT, { page: 3, total: 31 }))[0]

    expect(continueState(entry)).toEqual({
      label: 'Continue Ch 7',
      chapterId: 7,
      pageIndex: 3,
      chapterLabel: 'Ch 7',
      chapterNumber: 7
    })
  })

  it('continues the stored next chapter at page 1 when the current one is finished', () => {
    const state = finishProgress(
      read(1, 7, AT, { number: 7, next: { id: 8, label: 'Ch 8' } }),
      SRC,
      1,
      7
    )

    expect(continueState(recentEntries(state)[0])).toEqual({
      label: 'Continue Ch 8',
      chapterId: 8,
      pageIndex: 1,
      chapterLabel: 'Ch 8',
      chapterNumber: 8
    })
  })

  it('offers Read again when a finished chapter has no stored next', () => {
    const state = finishProgress(read(1, 7, AT, { number: 7 }), SRC, 1, 7)

    expect(continueState(recentEntries(state)[0])).toMatchObject({
      label: 'Read again',
      chapterId: 7,
      pageIndex: 1
    })
  })

  it('says a plain Read in incognito, and never prints a chapter number', () => {
    const entry = recentEntries(read(1, 7, AT))[0]

    expect(continueState(entry, true)).toMatchObject({ label: 'Read', chapterId: 7, pageIndex: 3 })
  })
})

describe('progress', () => {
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

  it('counts pages beside the bar', () => {
    expect(pageCounter({ finished: false, pageIndex: 3, totalPages: 31 })).toBe('3 / 31')
    expect(pageCounter({ finished: true, pageIndex: 31, totalPages: 31 })).toBe('Finished')
    expect(pageCounter({ finished: false, pageIndex: null, totalPages: null })).toBe('—')
  })
})

describe('relativeTime', () => {
  const now = new Date(2026, 10, 9, 12, 0, 0).getTime()

  it('says Just now under a minute', () => {
    expect(relativeTime(new Date(now - 30_000).toISOString(), now)).toBe('Just now')
  })

  it('counts minutes and hours', () => {
    expect(relativeTime(new Date(now - 5 * 60_000).toISOString(), now)).toBe('5 min ago')
    expect(relativeTime(new Date(now - 3 * 3_600_000).toISOString(), now)).toBe('3 h ago')
  })

  it('names yesterday instead of 30 h ago', () => {
    expect(relativeTime(new Date(2026, 10, 8, 22, 0).toISOString(), now)).toBe('Yesterday')
  })

  it('has plain copy for a missing position', () => {
    expect(relativeTime(null, now)).toBe('No saved position')
    expect(relativeTime('not a date', now)).toBe('No saved position')
  })
})

describe('dayLabel', () => {
  const now = new Date(2026, 10, 9, 12, 0, 0)

  it('separates today from yesterday across midnight', () => {
    expect(dayLabel(new Date(2026, 10, 9, 0, 1).toISOString(), now)).toBe('Today')
    expect(dayLabel(new Date(2026, 10, 8, 23, 59).toISOString(), now)).toBe('Yesterday')
  })

  it('groups the rest of the week, then the month, then earlier', () => {
    expect(dayLabel(new Date(2026, 10, 6, 9, 0).toISOString(), now)).toBe('This week')
    expect(dayLabel(new Date(2026, 9, 20, 9, 0).toISOString(), now)).toBe('October')
    expect(dayLabel(new Date(2025, 10, 20, 9, 0).toISOString(), now)).toBe('Earlier')
  })

  it('puts an undated row in Earlier instead of dropping it', () => {
    expect(dayLabel(null, now)).toBe('Earlier')
    expect(dayLabel('not a date', now)).toBe('Earlier')
  })
})

describe('groupByDay', () => {
  const now = new Date(2026, 10, 9, 12, 0, 0)

  it('groups by day and keeps the newest group first', () => {
    const rows = recentEntries(
      combine(
        read(3, 3, new Date(2026, 10, 9, 8, 0).toISOString()),
        read(1, 1, new Date(2026, 10, 9, 9, 0).toISOString()),
        read(2, 2, new Date(2026, 10, 8, 9, 0).toISOString())
      )
    )

    const days = groupByDay(rows, now)

    expect(days.map((day) => day.label)).toEqual(['Today', 'Yesterday'])
    expect(days[0]?.items.map((row) => row.mangaId)).toEqual([1, 3])
  })
})

describe('filterRows', () => {
  const rows = recentEntries(
    combine(
      read(1, 1, AT, { title: 'One Piece' }),
      read(2, 2, AT, { title: 'Blue Lock' }),
      read(3, 3, AT)
    )
  )

  it('passes everything through for an empty query', () => {
    expect(filterRows(rows, '   ')).toHaveLength(3)
  })

  it('matches titles case-insensitively', () => {
    expect(filterRows(rows, 'blue').map((row) => row.mangaId)).toEqual([2])
  })

  it('matches an untitled row by its placeholder, never by its id', () => {
    expect(filterRows(rows, 'untitled').map((row) => row.mangaId)).toEqual([3])
    expect(filterRows(rows, '3')).toHaveLength(0)
  })
})

describe('titleHue', () => {
  it('is stable for the same title and differs for different ones', () => {
    expect(titleHue('One Piece')).toBe(titleHue('One Piece'))
    expect(titleHue('One Piece')).not.toBe(titleHue('Blue Lock'))
    expect(titleHue('')).toBeGreaterThanOrEqual(0)
    expect(titleHue('One Piece')).toBeLessThan(360)
  })
})

describe('liveEngineUrl', () => {
  it('points a saved loopback cover at the live engine port', () => {
    expect(liveEngineUrl('http://127.0.0.1:4571/api/v1/manga/12/thumbnail', 6001)).toBe(
      'http://127.0.0.1:6001/api/v1/manga/12/thumbnail'
    )
    expect(liveEngineUrl('http://localhost:4571/api/v1/manga/12/thumbnail', 6001)).toBe(
      'http://127.0.0.1:6001/api/v1/manga/12/thumbnail'
    )
  })

  it('keeps the path and query, and normalises a bare origin to a slash', () => {
    expect(liveEngineUrl('http://127.0.0.1:4571', 6001)).toBe('http://127.0.0.1:6001/')
    expect(liveEngineUrl('http://127.0.0.1:4571/x?y=1', 6001)).toBe('http://127.0.0.1:6001/x?y=1')
  })

  it('leaves CDN URLs, relative paths and missing covers alone', () => {
    expect(liveEngineUrl('https://cdn.example.com/a.jpg', 6001)).toBe('https://cdn.example.com/a.jpg')
    expect(liveEngineUrl('/api/v1/manga/12/thumbnail', 6001)).toBe('/api/v1/manga/12/thumbnail')
    expect(liveEngineUrl(null, 6001)).toBeNull()
    expect(liveEngineUrl(undefined, 6001)).toBeNull()
    expect(liveEngineUrl('', 6001)).toBeNull()
  })

  it('returns the saved URL untouched while the engine has no port yet', () => {
    const saved = 'http://127.0.0.1:4571/api/v1/manga/12/thumbnail'
    expect(liveEngineUrl(saved, null)).toBe(saved)
  })
})

describe('legacy compatibility', () => {
  it('reads old chapter rows that carry no display fields', () => {
    const state: ReadingState = {
      chapters: {
        [chapterKey('', 4, 9)]: {
          sourceId: '',
          mangaId: 4,
          chapterId: 9,
          chapterNumber: null,
          pageIndex: 2,
          totalPages: 10,
          updatedAt: AT,
          finished: false
        }
      },
      lastByManga: {
        [lastKey('', 4)]: { sourceId: '', mangaId: 4, chapterId: 9, chapterNumber: null }
      }
    }

    expect(recentEntries(state)[0]).toMatchObject({
      mangaId: 4,
      title: undefined,
      coverPath: undefined,
      sourceName: undefined,
      pageIndex: 2
    })
  })
})
