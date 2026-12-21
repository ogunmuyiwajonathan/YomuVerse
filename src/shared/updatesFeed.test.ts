import { describe, expect, it } from 'vitest'

import type { DiscoveryChapter } from './discovery'
import { chunkIds, groupUpdatesByDay, groupUpdatesByManga, isNewChapter, latestChapterOf, NEW_CHAPTER_WINDOW_MS, unreadUpdates, type UpdateRow } from './updatesFeed'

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
  it('keeps only the highest chapter number, even when an older chapter was uploaded later', () => {
    const chapters = new Map<number, readonly DiscoveryChapter[]>([
      [1, [chapter(1, { uploadDate: today.getTime() }), chapter(2, { uploadDate: yesterday })]]
    ])
    expect(unreadUpdates(titles, chapters).map((r) => r.chapterId)).toEqual([2])
  })

  it('drops the whole title once its newest chapter is read', () => {
    const chapters = new Map<number, readonly DiscoveryChapter[]>([
      [
        1,
        [
          chapter(1, { uploadDate: yesterday }),
          chapter(2, { uploadDate: today.getTime(), isRead: true })
        ]
      ]
    ])
    expect(unreadUpdates(titles, chapters)).toEqual([])
  })

  it('brings the title back when a newer chapter arrives unread', () => {
    const chapters = new Map<number, readonly DiscoveryChapter[]>([
      [
        1,
        [
          chapter(1, { uploadDate: yesterday, isRead: true }),
          chapter(2, { uploadDate: today.getTime() })
        ]
      ]
    ])
    expect(unreadUpdates(titles, chapters).map((r) => r.chapterId)).toEqual([2])
  })

  it('reading the highest chapter clears the title even when older chapters stay unread', () => {
    const chapters = new Map<number, readonly DiscoveryChapter[]>([
      [
        1,
        [
          chapter(1, { uploadDate: today.getTime() }),
          chapter(2, { uploadDate: yesterday, isRead: true })
        ]
      ]
    ])
    expect(unreadUpdates(titles, chapters)).toEqual([])
  })

  it('counts every unread chapter on the row', () => {
    const chapters = new Map<number, readonly DiscoveryChapter[]>([
      [
        1,
        [
          chapter(1),
          chapter(2, { isRead: true }),
          chapter(3)
        ]
      ]
    ])
    const rows = unreadUpdates(titles, chapters)
    expect(rows.map((r) => r.chapterId)).toEqual([3])
    expect(rows[0]?.unreadTotal).toBe(2)
    expect(rows[0]?.unreadChapterIds).toEqual([1, 3])
  })

  it('carries every unread chapter id of the title for the per-title Mark read action', () => {
    const chapters = new Map<number, readonly DiscoveryChapter[]>([
      [1, [chapter(1), chapter(2, { isRead: true }), chapter(3), chapter(4)]]
    ])
    expect(unreadUpdates(titles, chapters)[0]?.unreadChapterIds).toEqual([1, 3, 4])
  })

  it('latestChapterOf picks the highest number even when an older chapter was uploaded later', () => {
    const chapters = [
      chapter(1, { uploadDate: today.getTime() }),
      chapter(2, { uploadDate: yesterday })
    ]
    expect(latestChapterOf(chapters)?.id).toBe(2)
  })

  it('latestChapterOf breaks number ties by upload date, then id', () => {
    const same = Date.parse('2026-12-11T00:00:00.000Z')
    const chapters = [
      chapter(5, { chapterNumber: 7, uploadDate: same }),
      chapter(6, { chapterNumber: 7, uploadDate: same }),
      chapter(4, { chapterNumber: null, uploadDate: Date.parse('2026-12-12T00:00:00.000Z') })
    ]
    expect(latestChapterOf(chapters)?.id).toBe(6)
    expect(latestChapterOf([])).toBeNull()
  })

  it('drops a title whose newest chapter is downloaded', () => {
    const chapters = new Map<number, readonly DiscoveryChapter[]>([
      [1, [chapter(1, { isDownloaded: true }), chapter(2)]]
    ])
    expect(unreadUpdates(titles, chapters).map((r) => r.chapterId)).toEqual([2])
  })

  it('is empty when no title has chapters', () => {
    expect(unreadUpdates([], new Map())).toEqual([])
    expect(unreadUpdates(titles, new Map())).toEqual([])
  })
})

describe('chunkIds — Read all batches', () => {
  it('splits a large feed into calls the IPC handler accepts', () => {
    const ids = Array.from({ length: 1201 }, (_, i) => i + 1)
    const chunks = chunkIds(ids)
    expect(chunks.map((part) => part.length)).toEqual([500, 500, 201])
    expect(chunks.flat()).toEqual(ids)
  })

  it('leaves an empty feed empty', () => {
    expect(chunkIds([])).toEqual([])
  })
})

describe('groupUpdatesByManga — one card per title', () => {
  const row = (mangaId: number, chapterId: number, when: number): UpdateRow => ({
    mangaId,
    mangaTitle: `Title ${mangaId}`,
    thumbnailUrl: null,
    chapterId,
    chapterName: `Chapter ${chapterId}`,
    chapterNumber: chapterId,
    uploadDate: when,
    unreadTotal: 1,
    unreadChapterIds: [chapterId]
  })

  it('keeps one title with several chapters as a single card headed by the newest', () => {
    const cards = groupUpdatesByManga([
      row(1, 306, today.getTime() - 1000),
      row(1, 307, today.getTime()),
      row(1, 305, today.getTime() - 2000)
    ])
    expect(cards).toHaveLength(1)
    expect(cards[0]?.latest.chapterId).toBe(307)
    expect(cards[0]?.more.map((r) => r.chapterId)).toEqual([306, 305])
    expect(cards[0]?.total).toBe(3)
  })

  it('orders cards by each title’s newest chapter', () => {
    const cards = groupUpdatesByManga([
      row(1, 1, yesterday),
      row(2, 2, today.getTime())
    ])
    expect(cards.map((c) => c.mangaId)).toEqual([2, 1])
  })

  it('returns nothing for an empty feed', () => {
    expect(groupUpdatesByManga([])).toEqual([])
  })
})

describe('groupUpdatesByDay', () => {
  const rows: UpdateRow[] = [
    { mangaId: 1, mangaTitle: 'T', thumbnailUrl: null, chapterId: 1, chapterName: 'Ch 1', chapterNumber: 1, uploadDate: today.getTime(), unreadTotal: 1, unreadChapterIds: [1] },
    { mangaId: 1, mangaTitle: 'T', thumbnailUrl: null, chapterId: 2, chapterName: 'Ch 2', chapterNumber: 2, uploadDate: yesterday, unreadTotal: 1, unreadChapterIds: [2] },
    { mangaId: 1, mangaTitle: 'T', thumbnailUrl: null, chapterId: 3, chapterName: 'Ch 3', chapterNumber: 3, uploadDate: yesterday - 2 * 24 * 60 * 60 * 1000, unreadTotal: 1, unreadChapterIds: [3] }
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

describe('isNewChapter — the details New pill rule', () => {
  const now = Date.parse('2026-12-21T12:00:00.000Z')

  it('shows while unread and uploaded within the last 7 days', () => {
    expect(isNewChapter({ isRead: false, uploadDate: now }, now)).toBe(true)
    expect(isNewChapter({ isRead: false, uploadDate: now - NEW_CHAPTER_WINDOW_MS }, now)).toBe(true)
    expect(isNewChapter({ isRead: false, uploadDate: now - 6 * 24 * 60 * 60 * 1000 }, now)).toBe(true)
  })

  it('hides once the chapter is older than a week', () => {
    expect(isNewChapter({ isRead: false, uploadDate: now - NEW_CHAPTER_WINDOW_MS - 1 }, now)).toBe(false)
    expect(isNewChapter({ isRead: false, uploadDate: now - 30 * 24 * 60 * 60 * 1000 }, now)).toBe(false)
  })

  it('never shows for a read chapter, even a fresh one', () => {
    expect(isNewChapter({ isRead: true, uploadDate: now }, now)).toBe(false)
  })

  it('keeps showing while unread when the source gives no upload date', () => {
    expect(isNewChapter({ isRead: false, uploadDate: null }, now)).toBe(true)
    expect(isNewChapter({ isRead: true, uploadDate: null }, now)).toBe(false)
  })
})
