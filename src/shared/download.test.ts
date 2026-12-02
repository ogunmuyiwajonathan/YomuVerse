import { describe, expect, it } from 'vitest'

import {
  CHAPTER_BYTES_ESTIMATE,
  chapterDownloadState,
  DOWNLOAD_BATCH_LIMIT,
  DOWNLOAD_POLL_PAUSED_MS,
  DOWNLOAD_POLL_RUNNING_MS,
  DOWNLOAD_RESERVE_BYTES,
  downloadsPollInterval,
  freeSpaceFor,
  groupDownloadCards,
  groupDownloaded,
  mergeDownloadChapters,
  moveTarget,
  nextUnread,
  summarizeQueue,
  type DownloadQueueItem
} from './download.js'

function item(id: number, state: string, position: number): DownloadQueueItem {
  return {
    position,
    progress: 0,
    state,
    chapter: {
      id,
      name: `Chapter ${id}`,
      chapterNumber: id,
      isDownloaded: state === 'FINISHED',
      manga: { id: 1, title: 'Manga' }
    }
  }
}

describe('freeSpaceFor — FR-DL-07', () => {
  it('accepts a batch that fits with the reserve left over', () => {
    const free = 2 * CHAPTER_BYTES_ESTIMATE + DOWNLOAD_RESERVE_BYTES
    expect(freeSpaceFor(2, free)).toEqual({ ok: true })
  })

  it('refuses a batch that would eat the reserve', () => {
    const free = 5 * CHAPTER_BYTES_ESTIMATE + DOWNLOAD_RESERVE_BYTES - 1
    const verdict = freeSpaceFor(5, free)
    expect(verdict.ok).toBe(false)
    expect(verdict.message).toContain('Not enough free space')
    expect(verdict.message).toContain('5 chapters need')
    expect(verdict.message).toContain('download fewer chapters')
  })

  it('says "chapter needs" for one chapter and names both sizes', () => {
    const verdict = freeSpaceFor(1, 10 * 1024 * 1024)
    expect(verdict.ok).toBe(false)
    expect(verdict.message).toContain('1 chapter needs')
    expect(verdict.message).toContain('256.0 MB')
    expect(verdict.message).toContain('10.0 MB')
  })

  it('keeps the batch limit small enough to check in one pass', () => {
    expect(DOWNLOAD_BATCH_LIMIT).toBeGreaterThan(0)
    expect(DOWNLOAD_BATCH_LIMIT).toBeLessThanOrEqual(50)
  })
})

describe('downloadsPollInterval — fast feedback', () => {
  it('polls once a second while the downloader is running', () => {
    expect(downloadsPollInterval('STARTED')).toBe(DOWNLOAD_POLL_RUNNING_MS)
    expect(DOWNLOAD_POLL_RUNNING_MS).toBe(1000)
  })

  it('backs off to five seconds when paused or before the first answer', () => {
    expect(downloadsPollInterval('STOPPED')).toBe(DOWNLOAD_POLL_PAUSED_MS)
    expect(downloadsPollInterval(undefined)).toBe(DOWNLOAD_POLL_PAUSED_MS)
    expect(DOWNLOAD_POLL_PAUSED_MS).toBe(5000)
  })
})

describe('groupDownloaded — Downloaded column', () => {
  const chapters = [
    { id: 2, name: 'Chapter 2', chapterNumber: 2, isDownloaded: true, manga: { id: 9, title: 'Zebra' } },
    { id: 1, name: 'Chapter 1', chapterNumber: 1, isDownloaded: true, manga: { id: 9, title: 'Zebra' } },
    { id: 3, name: 'Chapter 1', chapterNumber: 1, isDownloaded: true, manga: { id: 4, title: 'Alpha' } }
  ] as const

  it('groups by manga and sorts each group by chapter number', () => {
    const groups = groupDownloaded(chapters)
    expect(groups.map((g) => g.title)).toEqual(['Alpha', 'Zebra'])
    expect(groups[1]?.chapters.map((c) => c.id)).toEqual([1, 2])
  })

  it('returns nothing for an empty library', () => {
    expect(groupDownloaded([])).toEqual([])
  })
})

describe('nextUnread — FR-DL-02', () => {
  const chapters = [
    { id: 1, isRead: true },
    { id: 2, isRead: false },
    { id: 3, isRead: true },
    { id: 4, isRead: false },
    { id: 5, isRead: false }
  ]

  it('takes the first unread chapters in the order it is given', () => {
    expect(nextUnread(chapters, 2).map((c) => c.id)).toEqual([2, 4])
  })

  it('stops at the end instead of padding', () => {
    expect(nextUnread(chapters, 10).map((c) => c.id)).toEqual([2, 4, 5])
  })

  it('treats a missing flag as unread, so a new chapter is never skipped', () => {
    expect(nextUnread([{ id: 9 }, { id: 10, isRead: true }], 1).map((c) => c.id)).toEqual([9])
  })
})

describe('moveTarget — FR-DL-02 reorder', () => {
  const queue = [item(10, 'DOWNLOADING', 0), item(11, 'QUEUED', 1), item(12, 'QUEUED', 2)]

  it('moves an item up one position', () => {
    expect(moveTarget(queue, 11, 'up')).toBe(0)
    expect(moveTarget(queue, 12, 'up')).toBe(1)
  })

  it('moves an item down one position', () => {
    expect(moveTarget(queue, 10, 'down')).toBe(1)
    expect(moveTarget(queue, 11, 'down')).toBe(2)
  })

  it('refuses to move off either end, or an id that is not queued', () => {
    expect(moveTarget(queue, 10, 'up')).toBeNull()
    expect(moveTarget(queue, 12, 'down')).toBeNull()
    expect(moveTarget(queue, 99, 'up')).toBeNull()
  })
})

describe('summarizeQueue', () => {
  it('counts each engine state once and treats anything unknown as waiting', () => {
    const summary = summarizeQueue([
      item(1, 'DOWNLOADING', 0),
      item(2, 'QUEUED', 1),
      item(3, 'ERROR', 2),
      item(4, 'FINISHED', 3),
      item(5, 1 as unknown as string, 4)
    ])
    expect(summary).toEqual({ total: 5, downloading: 1, waiting: 2, failed: 1, finished: 1 })
  })

  it('is zeroed for an empty queue', () => {
    expect(summarizeQueue([])).toEqual({
      total: 0,
      downloading: 0,
      waiting: 0,
      failed: 0,
      finished: 0
    })
  })
})

describe('single-page Downloads grouping', () => {
  it('counts a chapter once when it is both stored and finished in the queue', () => {
    const stored = [
      { id: 10, name: 'Ch 1', chapterNumber: 1, isDownloaded: true, manga: { id: 7, title: 'One' } },
      { id: 11, name: 'Ch 2', chapterNumber: 2, isDownloaded: true, manga: { id: 7, title: 'One' } }
    ]
    const queue = [
      { ...item(11, 'FINISHED', 0), progress: 100 },
      { ...item(12, 'DOWNLOADING', 1), progress: 40 },
      { ...item(13, 'QUEUED', 2), progress: 0 },
      { ...item(14, 'ERROR', 3), progress: 0 }
    ].map((entry) => ({ ...entry, chapter: { ...entry.chapter, manga: { id: 7, title: 'One' } } }))
    const cards = groupDownloadCards(queue, stored, new Map([[7, 'cover.jpg']]))
    expect(cards).toHaveLength(1)
    expect(cards[0]).toMatchObject({
      mangaId: 7,
      title: 'One',
      thumbnailUrl: 'cover.jpg',
      downloaded: 2,
      downloading: 1,
      queued: 1,
      failed: 1,
      total: 5,
      progress: 40
    })
  })

  it('puts titles with work in progress first and leaves them stable by name', () => {
    const stored = [
      { id: 1, name: 'Ch 1', chapterNumber: 1, isDownloaded: true, manga: { id: 1, title: 'Zeta' } },
      { id: 2, name: 'Ch 2', chapterNumber: 2, isDownloaded: true, manga: { id: 1, title: 'Zeta' } }
    ]
    const queue = [{ ...item(3, 'QUEUED', 0), chapter: { ...item(3, 'QUEUED', 0).chapter, manga: { id: 2, title: 'Alpha' } } }]
    const cards = groupDownloadCards(queue, stored, new Map())
    expect(cards.map((card) => [card.title, card.downloaded, card.queued])).toEqual([
      ['Alpha', 0, 1],
      ['Zeta', 2, 0]
    ])
  })

  it('merges queue state over stored files and catalogue rows without duplicates', () => {
    const details = [
      { id: 1, name: 'Ch 1', chapterNumber: 1, isRead: true },
      { id: 2, name: 'Ch 2', chapterNumber: 2, isRead: false },
      { id: 3, name: 'Ch 3', chapterNumber: 3, isRead: false }
    ]
    const stored = [{ id: 1, name: 'Ch 1', chapterNumber: 1, isDownloaded: true, manga: { id: 7, title: 'One' } }]
    const queue = [{ ...item(2, 'DOWNLOADING', 0), progress: 62 }]
    const rows = mergeDownloadChapters(queue, stored, details)
    expect(rows.map((row) => [row.id, row.state, row.progress])).toEqual([
      [1, 'downloaded', null],
      [2, 'downloading', 62],
      [3, 'available', null]
    ])
    expect(rows[0]!.isRead).toBe(true)
  })
})

describe('chapterDownloadState', () => {
  it('lets the queue win over the catalogue flag', () => {
    expect(chapterDownloadState(false, 'DOWNLOADING')).toBe('downloading')
    expect(chapterDownloadState(false, 'QUEUED')).toBe('queued')
    expect(chapterDownloadState(true, 'QUEUED')).toBe('queued')
    expect(chapterDownloadState(false, 'ERROR')).toBe('failed')
  })

  it('reads stored files and the catalogue flag as downloaded', () => {
    expect(chapterDownloadState(true, null)).toBe('downloaded')
    expect(chapterDownloadState(false, null, true)).toBe('downloaded')
    expect(chapterDownloadState(false, 'FINISHED')).toBe('downloaded')
  })

  it('falls back to available when nothing knows about the chapter', () => {
    expect(chapterDownloadState(false, null)).toBe('available')
  })
})
