import { describe, expect, it } from 'vitest'

import type { NovelEntry } from '@shared/novel'
import { filterAndSortNovels, type NovelShelfControls } from './novelShelfFilters'

function entry(overrides: Partial<NovelEntry> & { id: number }): NovelEntry {
  return {
    source: 'local',
    title: `Novel ${overrides.id}`,
    author: null,
    thumbnail: null,
    status: 'UNKNOWN',
    categoryIds: '',
    sourceHash: null,
    addedAt: overrides.id * 100,
    updatedAt: overrides.id * 100,
    favourite: false,
    sortOrder: 0,
    ...overrides
  }
}

const rows: NovelEntry[] = [
  entry({ id: 1, title: 'Zebra', author: 'Ann', thumbnail: 'data:image/png;base64,x' }),
  entry({ id: 2, title: 'Alpha', source: 'plugin', author: 'Bob', categoryIds: '3,1' }),
  entry({ id: 3, title: 'Middle', author: 'Ann', categoryIds: '2' })
]

const base: NovelShelfControls = { query: '', category: null, sourceFilter: 'all', sort: 'added' }

describe('novel shelf filters', () => {
  it('sorts by title both ways', () => {
    expect(filterAndSortNovels(rows, { ...base, sort: 'title' }).map((r) => r.title)).toEqual([
      'Alpha',
      'Middle',
      'Zebra'
    ])
    expect(filterAndSortNovels(rows, { ...base, sort: 'titleDesc' }).map((r) => r.title)).toEqual([
      'Zebra',
      'Middle',
      'Alpha'
    ])
  })

  it('searches title and author case-insensitively', () => {
    expect(filterAndSortNovels(rows, { ...base, query: ' ANN ' }).map((r) => r.id)).toEqual([3, 1])
    expect(filterAndSortNovels(rows, { ...base, query: 'alpha' }).map((r) => r.id)).toEqual([2])
  })

  it('filters by source and by category', () => {
    expect(filterAndSortNovels(rows, { ...base, sourceFilter: 'plugin' }).map((r) => r.id)).toEqual([2])
    expect(filterAndSortNovels(rows, { ...base, category: 3 }).map((r) => r.id)).toEqual([2])
  })

  it('finds only local novels without a cover', () => {
    expect(filterAndSortNovels(rows, { ...base, sourceFilter: 'no-cover' }).map((r) => r.id)).toEqual([
      3
    ])
  })

  it('defaults to newest added and never mutates the input', () => {
    const copy = [...rows]
    expect(filterAndSortNovels(rows, base).map((r) => r.id)).toEqual([3, 2, 1])
    expect(rows).toEqual(copy)
  })

  it('filters the All-titles chips by favourite and reading state', () => {
    const starred = rows.map((row) => (row.id === 2 ? { ...row, favourite: true } : row))
    expect(filterAndSortNovels(starred, { ...base, shelfFilter: 'favourites' }).map((r) => r.id)).toEqual([
      2
    ])
    const states = new Map([
      [1, 'completed' as const],
      [2, 'reading' as const]
    ])
    expect(
      filterAndSortNovels(rows, { ...base, shelfFilter: 'unread', readStateById: states }).map(
        (r) => r.id
      )
    ).toEqual([3])
    expect(
      filterAndSortNovels(rows, { ...base, shelfFilter: 'completed', readStateById: states }).map(
        (r) => r.id
      )
    ).toEqual([1])
  })

  it('sorts by the persisted manual order', () => {
    const ordered = rows.map((row) =>
      row.id === 1
        ? { ...row, sortOrder: 2 }
        : row.id === 2
          ? { ...row, sortOrder: 0 }
          : { ...row, sortOrder: 1 }
    )
    expect(filterAndSortNovels(ordered, { ...base, sort: 'manual' }).map((r) => r.id)).toEqual([
      2, 3, 1
    ])
  })
})
