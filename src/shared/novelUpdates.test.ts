import { describe, expect, it } from 'vitest'

import type { NovelChapter, NovelEntry, NovelHistorySummary } from './novel'
import { groupNovelUpdatesByDay, novelUpdateRows } from './novelUpdates'

const NOW = new Date('2026-11-24T15:00:00').getTime()
const today = new Date(NOW)
today.setHours(0, 0, 0, 0)
const yesterday = today.getTime() - 24 * 60 * 60 * 1000

function novel(id: number): NovelEntry {
  return {
    id,
    source: 'local',
    title: `Novel ${id}`,
    author: null,
    thumbnail: null,
    status: 'ONGOING',
    categoryIds: '',
    sourceHash: null,
    addedAt: today.getTime(),
    updatedAt: NOW,
    favourite: false,
    sortOrder: 0
  }
}

function chapter(id: number, novelId: number, number: number, updatedAt: number): NovelChapter {
  return {
    id,
    novelId,
    number,
    title: null,
    path: '',
    wordCount: null,
    updatedAt
  }
}

function history(chapterId: number, finished: boolean): NovelHistorySummary {
  return {
    novelId: 1,
    chapterId,
    novelTitle: 'Novel 1',
    thumbnail: null,
    chapterNumber: null,
    chapterTitle: null,
    ratio: 0.5,
    paragraphIndex: -1,
    pageIndex: 0,
    totalPages: 0,
    updatedAt: new Date(NOW).toISOString(),
    finished
  }
}

describe('novelUpdateRows', () => {
  const chapters = new Map<number, readonly NovelChapter[]>([
    [1, [chapter(11, 1, 1, today.getTime()), chapter(12, 1, 2, yesterday)]],
    [2, [chapter(21, 2, 1, today.getTime())]]
  ])

  it('lists unread and unfinished chapters, newest first, with join fields', () => {
    const rows = novelUpdateRows([novel(1), novel(2)], chapters, [history(12, false)])
    expect(rows.map((r) => r.chapterId)).toEqual([11, 21, 12])
    expect(rows[0].novelTitle).toBe('Novel 1')
    expect(rows[0].chapterNumber).toBe(1)
    expect(rows[0].unread).toBe(true)
    expect(rows.find((r) => r.chapterId === 12)?.unread).toBe(false)
  })

  it('excludes finished chapters entirely', () => {
    const rows = novelUpdateRows([novel(1)], chapters, [history(11, true), history(12, true)])
    expect(rows).toEqual([])
  })

  it('shows nothing when there are no novels or chapters', () => {
    expect(novelUpdateRows([], new Map(), [])).toEqual([])
    expect(novelUpdateRows([novel(1)], new Map(), [])).toEqual([])
  })
})

describe('groupNovelUpdatesByDay', () => {
  const rows = novelUpdateRows(
    [novel(1)],
    new Map([
      [
        1,
        [
          chapter(11, 1, 1, today.getTime() + 1000),
          chapter(12, 1, 2, yesterday + 1000),
          chapter(13, 1, 3, yesterday - 2 * 24 * 60 * 60 * 1000)
        ]
      ]
    ]),
    []
  )

  it('buckets rows into Today / Yesterday / Earlier and omits empty groups', () => {
    const groups = groupNovelUpdatesByDay(rows, NOW)
    expect(groups.map((g) => g.label)).toEqual(['Today', 'Yesterday', 'Earlier'])
    expect(groups[0].rows.map((r) => r.chapterId)).toEqual([11])
    expect(groups[1].rows.map((r) => r.chapterId)).toEqual([12])
    expect(groups[2].rows.map((r) => r.chapterId)).toEqual([13])
  })

  it('is empty for an empty list', () => {
    expect(groupNovelUpdatesByDay([], NOW)).toEqual([])
  })
})
