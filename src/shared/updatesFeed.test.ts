import { describe, expect, it } from 'vitest'

import type { DiscoveryChapter } from './discovery'
import { groupUpdatesByDay, unreadUpdates, type UpdateRow } from './updatesFeed'

const NOW = new Date('2026-11-24T15:00:00').getTime()
const today = new Date(NOW)
today.setHours(0, 0, 0, 0)
const yesterday = today.getTime() - 24 * 60 * 60 * 1000

function chapter(id: number, overrides: Partial<DiscoveryChapter> = {}): DiscoveryChapter {
  return {
    id,
    name: `Ch ${id}`,
    chapterNumber: id,
    isRead: false,
    isDownloaded: false,
    isBookmarked: false,
    uploadDate: today.getTime(),
    scanlator: null,
    pageCount: 10,
    lastPageRead: 0,
    ...overrides
  }
}

const titles = [{ id: 1, title: 'Title', thumbnailUrl: null }]

describe('unreadUpdates', () => {
  it('keeps unread, not-downloaded chapters and sorts newest first', () => {
    const chapters = new Map<number, readonly DiscoveryChapter[]>([
      [1, [chapter(1, { uploadDate: today.getTime() }), chapter(2, { uploadDate: yesterday })]]
    ])
    expect(unreadUpdates(titles, chapters).map((r) => r.chapterId)).toEqual([1, 2])
  })

  it('drops read and downloaded chapters', () => {
    const chapters = new Map<number, readonly DiscoveryChapter[]>([
      [1, [chapter(1, { isRead: true }), chapter(2, { isDownloaded: true }), chapter(3)]]
    ])
    expect(unreadUpdates(titles, chapters).map((r) => r.chapterId)).toEqual([3])
  })

  it('is empty when no title has chapters', () => {
    expect(unreadUpdates([], new Map())).toEqual([])
    expect(unreadUpdates(titles, new Map())).toEqual([])
  })
})

describe('groupUpdatesByDay', () => {
  const rows: UpdateRow[] = [
    { mangaId: 1, mangaTitle: 'T', thumbnailUrl: null, chapterId: 1, chapterName: 'Ch 1', chapterNumber: 1, uploadDate: today.getTime() },
    { mangaId: 1, mangaTitle: 'T', thumbnailUrl: null, chapterId: 2, chapterName: 'Ch 2', chapterNumber: 2, uploadDate: yesterday },
    { mangaId: 1, mangaTitle: 'T', thumbnailUrl: null, chapterId: 3, chapterName: 'Ch 3', chapterNumber: 3, uploadDate: yesterday - 2 * 24 * 60 * 60 * 1000 }
  ]

  it('buckets by Today / Yesterday / Earlier, omitting empty groups', () => {
    const groups = groupUpdatesByDay(rows, NOW)
    expect(groups.map((g) => g.label)).toEqual(['Today', 'Yesterday', 'Earlier'])
    expect(groups[0].rows.map((r) => r.chapterId)).toEqual([1])
    expect(groups[1].rows.map((r) => r.chapterId)).toEqual([2])
    expect(groups[2].rows.map((r) => r.chapterId)).toEqual([3])
  })

  it('handles an empty feed', () => {
    expect(groupUpdatesByDay([], NOW)).toEqual([])
  })
})
