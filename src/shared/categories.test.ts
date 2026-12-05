import { describe, expect, it } from 'vitest'

import {
  categoryDiff,
  categoryNameConflict,
  categoryNameError,
  categoryShelfRows,
  categoryTabs,
  formatCategoryOrder,
  MAX_CATEGORY_NAME,
  MIN_CATEGORY_TABS,
  moveCategoryTab,
  normalizeCategoryOrder,
  parseCategoryOrder,
  resolveCategory,
  sameCategorySet,
  shelfCategories,
  shelfCountLabel,
  shelfForCategory,
  tabMoveTarget
} from './categories'
import type { LibraryEntry } from './library'

function entry(
  id: number,
  categories: ReadonlyArray<{ id: number; name: string }> = []
): LibraryEntry {
  return {
    id,
    title: `Title ${id}`,
    thumbnailUrl: null,
    unreadCount: 0,
    sourceId: '42',
    sourceName: 'Source',
    status: 'ONGOING',
    inLibraryAt: 1_700_000_000_000 + id,
    categories,
    latestChapterNumber: null
  }
}

const reading = { id: 7, name: 'Reading' }
const favourites = { id: 9, name: 'Favourites' }
const later = { id: 11, name: 'Later' }

describe('shelfCategories', () => {
  it('lists each category once, in shelf order, ignoring titles filed nowhere', () => {
    const shelf = [entry(1, [reading]), entry(2), entry(3, [favourites, reading])]
    expect(shelfCategories(shelf)).toEqual([reading, favourites])
  })

  it('puts the reader’s arrangement first and appends the rest at the end', () => {
    const shelf = [entry(1, [reading]), entry(2, [favourites]), entry(3, [later])]
    // Favourites was dragged in front; Later has never been placed, so it follows the shelf.
    expect(shelfCategories(shelf, [9])).toEqual([favourites, reading, later])
  })

  it('ignores an arranged id the shelf no longer uses', () => {
    const shelf = [entry(1, [reading])]
    expect(shelfCategories(shelf, [404, 7])).toEqual([reading])
  })

  it('is empty for a shelf with no categories', () => {
    expect(shelfCategories([entry(1), entry(2)])).toEqual([])
  })
})

describe('categoryTabs', () => {
  it('leads with All counting every title, then one chip per category', () => {
    const shelf = [entry(1, [reading]), entry(2, [reading, favourites]), entry(3)]
    expect(categoryTabs(shelf)).toEqual([
      { id: 'all', label: 'All', count: 3 },
      { id: 7, label: 'Reading', count: 2 },
      { id: 9, label: 'Favourites', count: 1 }
    ])
  })

  it('counts a title in every category it is filed under', () => {
    const shelf = [entry(1, [reading, favourites]), entry(2, [favourites])]
    const tabs = categoryTabs(shelf)
    expect(tabs.find((tab) => tab.id === 7)?.count).toBe(1)
    expect(tabs.find((tab) => tab.id === 9)?.count).toBe(2)
  })

  it('is just All when nothing is filed, so the strip stays hidden', () => {
    const tabs = categoryTabs([entry(1), entry(2)])
    expect(tabs).toHaveLength(1)
    expect(tabs.length).toBeLessThan(MIN_CATEGORY_TABS)
  })

  it('follows the arranged order', () => {
    const shelf = [entry(1, [reading]), entry(2, [favourites])]
    expect(categoryTabs(shelf, [9, 7]).map((tab) => tab.label)).toEqual([
      'All',
      'Favourites',
      'Reading'
    ])
  })
})

describe('shelfForCategory', () => {
  const shelf = [entry(1, [reading]), entry(2, [favourites]), entry(3)]

  it('returns the whole shelf for All, unfiled titles included', () => {
    expect(shelfForCategory(shelf, 'all').map((row) => row.id)).toEqual([1, 2, 3])
  })

  it('returns only the titles filed under one category', () => {
    expect(shelfForCategory(shelf, 9).map((row) => row.id)).toEqual([2])
  })

  it('returns nothing for a category no title carries', () => {
    expect(shelfForCategory(shelf, 404)).toEqual([])
  })
})

describe('resolveCategory', () => {
  it('keeps a selection that still exists', () => {
    expect(resolveCategory(9, [reading, favourites])).toBe(9)
  })

  it('falls back to All when the category is gone', () => {
    expect(resolveCategory(404, [reading])).toBe('all')
  })

  it('keeps All as All', () => {
    expect(resolveCategory('all', [reading])).toBe('all')
  })
})

describe('the stored category order', () => {
  it('parses and formats the same way the shelf order does', () => {
    expect(parseCategoryOrder('9,7,11')).toEqual([9, 7, 11])
    expect(formatCategoryOrder([9, 7, 11])).toBe('9,7,11')
  })

  it('drops malformed tokens instead of repairing them', () => {
    expect(parseCategoryOrder('9, x, 7,,7')).toEqual([9, 7])
    expect(parseCategoryOrder(undefined)).toEqual([])
  })

  it('normalises by dropping gone categories and appending new ones', () => {
    expect(normalizeCategoryOrder([11, 404, 9], [reading, favourites, later])).toEqual([
      11,
      9,
      7
    ])
  })

  it('moves a tab within the normalised order', () => {
    expect(moveCategoryTab([9], [reading, favourites, later], 2, 0)).toEqual([11, 9, 7])
  })
})

describe('tabMoveTarget', () => {
  it('steps one tab at a time and stops at the ends', () => {
    expect(tabMoveTarget(1, 3, 'left')).toBe(0)
    expect(tabMoveTarget(1, 3, 'right')).toBe(2)
    expect(tabMoveTarget(0, 3, 'left')).toBeNull()
    expect(tabMoveTarget(2, 3, 'right')).toBeNull()
  })

  it('jumps to the first and last tab', () => {
    expect(tabMoveTarget(2, 3, 'top')).toBe(0)
    expect(tabMoveTarget(0, 3, 'end')).toBe(2)
    expect(tabMoveTarget(0, 3, 'top')).toBeNull()
    expect(tabMoveTarget(2, 3, 'end')).toBeNull()
  })

  it('rejects an index outside the strip', () => {
    expect(tabMoveTarget(3, 3, 'left')).toBeNull()
    expect(tabMoveTarget(-1, 3, 'left')).toBeNull()
  })
})

describe('categoryDiff', () => {
  it('sends only what the click changed', () => {
    expect(categoryDiff([1, 2], [1, 3])).toEqual({ add: [3], remove: [2] })
  })

  it('is empty when nothing changed, so a click cannot write for nothing', () => {
    expect(categoryDiff([1, 2], [2, 1])).toEqual({ add: [], remove: [] })
    expect(categoryDiff([], [])).toEqual({ add: [], remove: [] })
  })

  it('sorts and de-duplicates, so the same edit always sends the same request', () => {
    expect(categoryDiff([], [5, 3, 5, 3])).toEqual({ add: [3, 5], remove: [] })
    expect(categoryDiff([5, 3], [])).toEqual({ add: [], remove: [3, 5] })
  })

  it('adds only, removes only, and clears by removing everything', () => {
    expect(categoryDiff([], [7])).toEqual({ add: [7], remove: [] })
    expect(categoryDiff([7], [])).toEqual({ add: [], remove: [7] })
  })
})

describe('categoryNameError', () => {
  it('accepts a normal name', () => {
    expect(categoryNameError('Favourites')).toBeNull()
    expect(categoryNameError('  Spaced  ')).toBeNull()
  })

  it('refuses a name that would draw an empty chip', () => {
    expect(categoryNameError('')).not.toBeNull()
    expect(categoryNameError('   ')).not.toBeNull()
  })

  it('refuses a name past the limit, and accepts exactly the limit', () => {
    expect(categoryNameError('a'.repeat(MAX_CATEGORY_NAME))).toBeNull()
    expect(categoryNameError('a'.repeat(MAX_CATEGORY_NAME + 1))).not.toBeNull()
  })
})

describe('sameCategorySet', () => {
  it('ignores order and duplicates', () => {
    expect(sameCategorySet([2, 1], [1, 2, 2])).toBe(true)
    expect(sameCategorySet([], [])).toBe(true)
  })

  it('is false when the engine kept a different set, which is how a refused Default add shows up', () => {
    expect(sameCategorySet([], [0])).toBe(false)
    expect(sameCategorySet([1], [1, 2])).toBe(false)
    expect(sameCategorySet([1, 2], [1])).toBe(false)
  })
})

describe('categoryNameConflict', () => {
  it('refuses a name another shelf already has, ignoring case and space', () => {
    expect(categoryNameConflict('Reading', ['Reading', 'Later'])).toBe(
      'That name is already in use.'
    )
    expect(categoryNameConflict('  reading ', ['Reading'])).toBe('That name is already in use.')
    expect(categoryNameConflict('Plan', ['Reading'])).toBeNull()
  })

  it('does not report a shelf as conflicting with itself, which is what a rename needs', () => {
    expect(categoryNameConflict('Reading', ['Reading', 'Later'], 'Reading')).toBeNull()
    expect(categoryNameConflict('reading ', ['Reading'], 'Reading')).toBeNull()
    expect(categoryNameConflict('Later', ['Reading', 'Later'], 'Reading')).toBe(
      'That name is already in use.'
    )
  })

  it('says nothing about a blank name — that is categoryNameError’s rule, not this one', () => {
    expect(categoryNameConflict('', ['Reading'])).toBeNull()
    expect(categoryNameConflict('   ', ['Reading'])).toBeNull()
  })
})

describe('shelfCountLabel', () => {
  it('says none, one, and many without a bare number', () => {
    expect(shelfCountLabel(0)).toBe('No titles yet')
    expect(shelfCountLabel(1)).toBe('1 title')
    expect(shelfCountLabel(4)).toBe('4 titles')
  })
})

describe('categoryShelfRows', () => {
  const categories = [
    { id: 7, name: 'Reading' },
    { id: 9, name: 'Favourites' },
    { id: 11, name: 'Later' }
  ]
  const shelf = [entry(1, [reading, favourites]), entry(2, [reading]), entry(3, [])]

  it('counts the titles filed under each shelf, and an unfiled title under none', () => {
    const rows = categoryShelfRows(categories, shelf)
    expect(rows.map((row) => [row.name, row.count])).toEqual([
      ['Reading', 2],
      ['Favourites', 1],
      ['Later', 0]
    ])
  })

  it('keeps an empty shelf, because the management screen is where it gets deleted', () => {
    expect(categoryShelfRows(categories, []).map((row) => row.count)).toEqual([0, 0, 0])
  })

  it('follows the stored arrangement and appends a category the arrangement does not name', () => {
    const rows = categoryShelfRows(categories, shelf, [11, 7])
    expect(rows.map((row) => row.name)).toEqual(['Later', 'Reading', 'Favourites'])
  })

  it('does not invent a row from a stored id the engine no longer returns', () => {
    const rows = categoryShelfRows(categories, shelf, [999, 9])
    expect(rows.map((row) => row.id)).toEqual([9, 7, 11])
  })
})
