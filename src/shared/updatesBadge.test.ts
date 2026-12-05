import { describe, expect, it } from 'vitest'

import type { LibraryEntry } from './library'
import { countTitlesWithUpdates } from './updatesBadge'

function entry(id: number, unreadCount: number): LibraryEntry {
  return {
    id, title: `Title ${id}`, thumbnailUrl: null, unreadCount,
    sourceId: '42', sourceName: 'Source', status: 'ONGOING',
    inLibraryAt: 1, categories: [], latestChapterNumber: null
  }
}

describe('countTitlesWithUpdates (FR-UPD-05)', () => {
  it('counts titles with at least one unread chapter, not the chapters themselves', () => {
    expect(countTitlesWithUpdates([entry(1, 3), entry(2, 0), entry(3, 12)])).toBe(2)
  })

  it('is zero for an empty or not-yet-loaded shelf', () => {
    expect(countTitlesWithUpdates([])).toBe(0)
    expect(countTitlesWithUpdates(undefined)).toBe(0)
  })

  it('ignores negative unread counts', () => {
    expect(countTitlesWithUpdates([entry(1, -2), entry(2, 1)])).toBe(1)
  })
})
