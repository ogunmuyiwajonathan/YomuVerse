import { describe, expect, it } from 'vitest'

import type { LibraryEntry } from './library'
import {
  DEFAULT_LIBRARY_GRID_SIZE,
  LIBRARY_FILTERS,
  LIBRARY_GRID_SIZES,
  LIBRARY_SORT_OPTIONS,
  filterLibraryEntries,
  libraryFilterCount,
  libraryFilterEmptyCopy,
  libraryFilterHeading,
  libraryGridMinWidth,
  libraryGridColumns,
  isLibraryGridSize,
  sortLibraryEntries,
  unreadBadge
} from './libraryView'

function entry(id: number, overrides: Partial<LibraryEntry> = {}): LibraryEntry {
  return {
    id,
    title: `Title ${id}`,
    thumbnailUrl: null,
    unreadCount: 0,
    sourceId: '42',
    sourceName: 'Source',
    status: 'ONGOING',
    inLibraryAt: 1_700_000_000_000 + id,
    categories: [],
    latestChapterNumber: null,
    ...overrides
  }
}

describe('sortLibraryEntries', () => {
  it('sorts by date added, newest first, and keeps a row with no date last', () => {
    const rows = [
      entry(1, { inLibraryAt: 300 }),
      entry(2, { inLibraryAt: 100 }),
      entry(3, { inLibraryAt: null }),
      entry(4, { inLibraryAt: 200 })
    ]
    expect(sortLibraryEntries(rows, 'added').map((row) => row.id)).toEqual([1, 4, 2, 3])
  })

  it('sorts titles the way a person reads them: case-insensitive and numeric-aware', () => {
    const rows = [
      entry(1, { title: 'overgeared' }),
      entry(2, { title: 'Berserk' }),
      entry(3, { title: 'Overgeared 2' }),
      entry(4, { title: 'Overgeared 10' })
    ]
    expect(sortLibraryEntries(rows, 'title').map((row) => row.title)).toEqual([
      'Berserk',
      'overgeared',
      'Overgeared 2',
      'Overgeared 10'
    ])
  })

  it('sorts unread counts high to low, with titles breaking the ties', () => {
    const rows = [
      entry(1, { title: 'B', unreadCount: 4 }),
      entry(2, { title: 'A', unreadCount: 4 }),
      entry(3, { title: 'C', unreadCount: 30 }),
      entry(4, { title: 'D', unreadCount: 0 })
    ]
    expect(sortLibraryEntries(rows, 'unread').map((row) => row.id)).toEqual([3, 2, 1, 4])
  })

  it('sorts latest chapter newest first, unknown chapters last and ties by title', () => {
    const rows = [
      entry(1, { title: 'B', latestChapterNumber: 120 }),
      entry(2, { title: 'A', latestChapterNumber: 120 }),
      entry(3, { title: 'C', latestChapterNumber: 300 }),
      entry(4, { title: 'D', latestChapterNumber: null })
    ]
    expect(sortLibraryEntries(rows, 'latest').map((row) => row.id)).toEqual([3, 2, 1, 4])
  })

  it('sorts last read newest first, and puts never-read titles after the read ones', () => {
    const rows = [
      entry(1, { inLibraryAt: 500 }),
      entry(2, { inLibraryAt: 400 }),
      entry(3, { inLibraryAt: 300 }),
      entry(4, { inLibraryAt: 200 })
    ]
    const lastRead = new Map<number, string>([
      [1, '2026-11-02T10:00:00.000Z'],
      [2, '2026-11-14T10:00:00.000Z']
    ])
    expect(sortLibraryEntries(rows, 'lastRead', lastRead).map((row) => row.id)).toEqual([
      2, 1, 3, 4
    ])
  })

  it('treats an unparseable timestamp as never read instead of throwing the order away', () => {
    const rows = [entry(1), entry(2), entry(3)]
    const lastRead = new Map<number, string>([
      [1, 'not a date'],
      [2, '2026-11-14T10:00:00.000Z']
    ])
    expect(sortLibraryEntries(rows, 'lastRead', lastRead).map((row) => row.id)).toEqual([
      2, 3, 1
    ])
  })

  it('does not mutate the rows it was handed', () => {
    const rows = [entry(1, { inLibraryAt: 1 }), entry(2, { inLibraryAt: 2 })]
    const before = rows.map((row) => row.id)
    sortLibraryEntries(rows, 'added')
    expect(rows.map((row) => row.id)).toEqual(before)
  })
})

describe('filterLibraryEntries', () => {
  const rows = [
    entry(1, { unreadCount: 0, status: 'COMPLETED' }),
    entry(2, { unreadCount: 7, status: 'ONGOING' }),
    entry(3, { unreadCount: 1, status: 'ON_HIATUS' }),
    entry(4, { unreadCount: 0, status: 'COMPLETED' })
  ]

  it('keeps every row for All', () => {
    expect(filterLibraryEntries(rows, 'all').map((row) => row.id)).toEqual([1, 2, 3, 4])
  })

  it('keeps titles with at least one unread chapter for Unread', () => {
    expect(filterLibraryEntries(rows, 'unread').map((row) => row.id)).toEqual([2, 3])
  })

  it('keeps titles the source marks completed, regardless of how much is unread', () => {
    expect(filterLibraryEntries(rows, 'completed').map((row) => row.id)).toEqual([1, 4])
  })

  it('keeps only starred titles for Favourites, keyed by source and manga', () => {
    const stars = new Set(['42:2', '9:4'])
    expect(filterLibraryEntries(rows, 'favourites', stars).map((row) => row.id)).toEqual([2])
    expect(libraryFilterCount(rows, 'favourites', stars)).toBe(1)
    expect(filterLibraryEntries(rows, 'favourites')).toEqual([])
  })

  it('answers nothing for Downloaded while Stage 5 owns the download store', () => {
    expect(filterLibraryEntries(rows, 'downloaded')).toEqual([])
  })

  it('prints the number each chip would show', () => {
    expect(libraryFilterCount(rows, 'all')).toBe(4)
    expect(libraryFilterCount(rows, 'unread')).toBe(2)
    expect(libraryFilterCount(rows, 'completed')).toBe(2)
    expect(libraryFilterCount(rows, 'downloaded')).toBe(0)
  })

  it('labels every chip and gives the two that need it a hint', () => {
    expect(LIBRARY_FILTERS.map((option) => option.label)).toEqual([
      'All',
      'Unread',
      'Completed',
      'Favourites',
      'Downloaded'
    ])
    expect(LIBRARY_FILTERS.find((option) => option.value === 'downloaded')?.hint).toContain(
      'Stage 5'
    )
    expect(LIBRARY_FILTERS.find((option) => option.value === 'completed')?.hint).toContain('source')
  })
})

describe('library grid sizes', () => {
  it('offers five steps with the shipped card size as the maximum', () => {
    expect([...LIBRARY_GRID_SIZES]).toEqual(['2', '3', '4', '5', '6'])
    expect(DEFAULT_LIBRARY_GRID_SIZE).toBe('6')
    expect(isLibraryGridSize(DEFAULT_LIBRARY_GRID_SIZE)).toBe(true)
    expect(libraryGridMinWidth(DEFAULT_LIBRARY_GRID_SIZE)).toBe(168)
  })

  it('gets wider as the step grows, so the slider reads left-to-right', () => {
    const widths = LIBRARY_GRID_SIZES.map((size) => libraryGridMinWidth(size))
    for (let index = 1; index < widths.length; index += 1) {
      expect(widths[index]).toBeGreaterThan(widths[index - 1])
    }
  })

  it('never widens a card past the shipped shelf, whatever the window does', () => {
    const shipped = libraryGridMinWidth(DEFAULT_LIBRARY_GRID_SIZE)
    for (const size of LIBRARY_GRID_SIZES) {
      expect(libraryGridMinWidth(size)).toBeLessThanOrEqual(shipped)
    }
  })

  it('turns each step into one more column, five columns at the top', () => {
    expect(LIBRARY_GRID_SIZES.map((size) => libraryGridColumns(size))).toEqual([9, 8, 7, 6, 5])
  })

  it('fits the stated column count at the measured 968px shelf width, and not one more', () => {
    // The shelf's grid measures 968px (max-w-5xl minus padding and an 8px scrollbar gutter). The
    // widths are chosen against 960px so a visible scrollbar can never cost a column.
    const reference = 960
    for (const size of LIBRARY_GRID_SIZES) {
      const columns = libraryGridColumns(size)
      const width = libraryGridMinWidth(size)
      expect(columns * width + (columns - 1) * 20).toBeLessThanOrEqual(reference)
      expect((columns + 1) * width + columns * 20).toBeGreaterThan(reference)
    }
  })

  it('renders every promised column at the 968px width the shelf actually gets', () => {
    // The live measurement of 2026-11-16: 968px of grid, 20px gaps, auto-fill. This is the check
    // that catches an aria-valuetext promising a column the CSS does not produce.
    const grid = 968
    for (const size of LIBRARY_GRID_SIZES) {
      const width = libraryGridMinWidth(size)
      const rendered = Math.floor((grid + 20) / (width + 20))
      expect(rendered).toBe(libraryGridColumns(size))
    }
  })

  it('rejects anything the registry could not store, including numbers that look right', () => {
    expect(isLibraryGridSize('4')).toBe(true)
    expect(isLibraryGridSize(4)).toBe(false)
    expect(isLibraryGridSize('7')).toBe(false)
  })
})

describe('filter copy', () => {
  it('names the section after the filter instead of always saying All titles', () => {
    expect(libraryFilterHeading('all')).toBe('All titles')
    expect(libraryFilterHeading('unread')).toBe('Unread titles')
    expect(libraryFilterHeading('completed')).toBe('Completed titles')
    expect(libraryFilterHeading('favourites')).toBe('Favourite titles')
    expect(libraryFilterHeading('downloaded')).toBe('Downloaded titles')
  })

  it('gives every empty filter a different card, and none of them blames the engine', () => {
    const copies = LIBRARY_FILTERS.map((option) => libraryFilterEmptyCopy(option.value))
    expect(new Set(copies.map((copy) => copy.title)).size).toBe(copies.length)
    for (const copy of copies) {
      expect(copy.description.toLowerCase()).not.toContain('error')
    }
  })

  it('orders the sort menu as the board listed it, with date added first', () => {
    expect(LIBRARY_SORT_OPTIONS.map((option) => option.label)).toEqual([
      'Date added',
      'Title',
      'Last read',
      'Latest chapter',
      'Unread count',
      'My order'
    ])
  })
})

describe('the hand arrangement (FR-LIB-15)', () => {
  const rows = [entry(1), entry(2), entry(3), entry(4)]

  it('puts the stored arrangement first, and new titles after it in engine order', () => {
    const order = [4, 1]
    expect(sortLibraryEntries(rows, 'manual', new Map(), order).map((row) => row.id)).toEqual([
      4, 1, 2, 3
    ])
  })

  it('behaves like date added when no arrangement has been made yet', () => {
    // The shelf arrives from the engine newest-added first; with nothing stored, that order is it.
    const dated = [
      entry(1, { inLibraryAt: 300 }),
      entry(3, { inLibraryAt: 200 }),
      entry(2, { inLibraryAt: 100 })
    ]
    expect(sortLibraryEntries(dated, 'manual', new Map(), []).map((row) => row.id)).toEqual([
      1, 3, 2
    ])
  })

  it('never mutates the rows or the arrangement', () => {
    const order = [4, 2, 1, 3]
    const before = rows.map((row) => row.id)
    sortLibraryEntries(rows, 'manual', new Map(), order)
    expect(rows.map((row) => row.id)).toEqual(before)
    expect(order).toEqual([4, 2, 1, 3])
  })

  it('is a sort the registry stores, so the arrangement survives a restart', () => {
    expect(LIBRARY_SORT_OPTIONS.some((option) => option.value === 'manual')).toBe(true)
  })
})

describe('unreadBadge', () => {
  it('hides zero and caps large engine counts at 99+', () => {
    expect(unreadBadge(0)).toBe('')
    expect(unreadBadge(1)).toBe('1')
    expect(unreadBadge(99)).toBe('99')
    expect(unreadBadge(100)).toBe('99+')
    expect(unreadBadge(301)).toBe('99+')
    expect(unreadBadge(Number.NaN)).toBe('')
  })
})
