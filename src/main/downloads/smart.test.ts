import { describe, expect, it, vi } from 'vitest'

import type { DownloadedChapter, DownloadedChapters, DownloadQueueItem, DownloadStatus } from '@shared/download'

import { afterChaptersRead, idsFromKeys, queueNextUnread } from './smart'

function downloaded(id: number, mangaId: number, chapterNumber: number | null): DownloadedChapter {
  return {
    id,
    name: `Chapter ${chapterNumber ?? id}`,
    chapterNumber,
    isDownloaded: true,
    manga: { id: mangaId, title: `Title ${mangaId}` }
  }
}

function queued(id: number): DownloadQueueItem {
  return {
    position: 0,
    progress: 0,
    state: 'QUEUED',
    chapter: {
      id,
      name: `Chapter ${id}`,
      chapterNumber: null,
      isDownloaded: false,
      manga: { id: 7, title: 'Title 7' }
    }
  }
}

describe('idsFromKeys', () => {
  it('reads the ids from the right of the event keys', () => {
    expect(idsFromKeys('42:7', '42:7:90')).toEqual({ mangaId: 7, chapterId: 90 })
  })

  it('still works when the source id itself contains a colon', () => {
    expect(idsFromKeys('pkg:name:7', 'pkg:name:7:90')).toEqual({ mangaId: 7, chapterId: 90 })
  })

  it('rejects a missing or non-numeric key instead of guessing', () => {
    expect(idsFromKeys(undefined, '42:7:90')).toBeNull()
    expect(idsFromKeys('42:7', undefined)).toBeNull()
    expect(idsFromKeys('42:x', '42:x:y')).toBeNull()
    expect(idsFromKeys('42:0', '42:0:90')).toBeNull()
  })
})

describe('queueNextUnread (FR-DL-09)', () => {
  function client(chapters: { id: number; chapterNumber: number | null; isRead?: boolean }[]) {
    return {
      mangaWithChapters: vi.fn(async () => ({ manga: null, chapters })),
      downloadStatus: vi.fn(async (): Promise<DownloadStatus> => ({ state: 'STARTED', queue: [] })),
      downloadedChapters: vi.fn(
        async (): Promise<DownloadedChapters> => ({ totalCount: 0, chapters: [] })
      ),
      enqueueDownloads: vi.fn(async () => undefined)
    }
  }

  it('queues the next unread chapters in reading order, not the engine list order', async () => {
    const fake = client([
      { id: 30, chapterNumber: 3 },
      { id: 10, chapterNumber: 1 },
      { id: 20, chapterNumber: 2 }
    ])

    expect(await queueNextUnread(fake, 7, 10, 2)).toBe(2)
    expect(fake.enqueueDownloads).toHaveBeenCalledWith([20, 30])
  })

  it('skips read, stored and already queued chapters', async () => {
    const fake = client([
      { id: 10, chapterNumber: 1 },
      { id: 20, chapterNumber: 2, isRead: true },
      { id: 30, chapterNumber: 3 },
      { id: 40, chapterNumber: 4 }
    ])
    fake.downloadedChapters.mockResolvedValue({ totalCount: 1, chapters: [downloaded(30, 7, 3)] })
    fake.downloadStatus.mockResolvedValue({ state: 'STARTED', queue: [queued(40)] })

    expect(await queueNextUnread(fake, 7, 10, 5)).toBe(0)
    expect(fake.enqueueDownloads).not.toHaveBeenCalled()
  })

  it('does nothing when the setting is off', async () => {
    const fake = client([{ id: 10, chapterNumber: 1 }, { id: 20, chapterNumber: 2 }])

    expect(await queueNextUnread(fake, 7, 10, 0)).toBe(0)
    expect(fake.mangaWithChapters).not.toHaveBeenCalled()
  })

  it('starts from the beginning when the current chapter is not in the list', async () => {
    const fake = client([{ id: 10, chapterNumber: 1 }, { id: 20, chapterNumber: 2 }])

    expect(await queueNextUnread(fake, 7, 999, 1)).toBe(1)
    expect(fake.enqueueDownloads).toHaveBeenCalledWith([10])
  })
})

describe('afterChaptersRead (FR-DL-09)', () => {
  function client(chapters: DownloadedChapter[], failIds: readonly number[] = []) {
    return {
      downloadedChapters: vi.fn(async () => ({ totalCount: chapters.length, chapters })),
      deleteDownloadedChapter: vi.fn(async (id: number) => {
        if (failIds.includes(id)) throw new Error('busy')
      })
    }
  }

  it('deletes exactly the read chapters that are stored', async () => {
    const fake = client([downloaded(1, 7, 1), downloaded(2, 7, 2), downloaded(3, 8, 1)])

    const outcome = await afterChaptersRead(fake, [1, 99], {
      autoDeleteAfterRead: true,
      keepLastPerManga: 0
    })

    expect(fake.deleteDownloadedChapter).toHaveBeenCalledTimes(1)
    expect(fake.deleteDownloadedChapter).toHaveBeenCalledWith(1)
    expect(outcome).toEqual({ deleted: 1, pruned: 0, failed: 0 })
  })

  it('keeps only the newest N per touched title and leaves other titles alone', async () => {
    const fake = client([
      downloaded(1, 7, 1),
      downloaded(2, 7, 2),
      downloaded(3, 7, 3),
      downloaded(4, 8, 1)
    ])

    const outcome = await afterChaptersRead(fake, [2], {
      autoDeleteAfterRead: false,
      keepLastPerManga: 2
    })

    // Title 7 keeps 3 and 2; title 8 was not touched.
    expect(fake.deleteDownloadedChapter).toHaveBeenCalledTimes(1)
    expect(fake.deleteDownloadedChapter).toHaveBeenCalledWith(1)
    expect(outcome).toEqual({ deleted: 0, pruned: 1, failed: 0 })
  })

  it('counts a refused delete instead of hiding it', async () => {
    const fake = client([downloaded(1, 7, 1)], [1])

    const outcome = await afterChaptersRead(fake, [1], {
      autoDeleteAfterRead: true,
      keepLastPerManga: 0
    })

    expect(outcome).toEqual({ deleted: 0, pruned: 0, failed: 1 })
  })

  it('does nothing when both settings are off', async () => {
    const fake = client([downloaded(1, 7, 1)])

    expect(
      await afterChaptersRead(fake, [1], { autoDeleteAfterRead: false, keepLastPerManga: 0 })
    ).toEqual({ deleted: 0, pruned: 0, failed: 0 })
    expect(fake.downloadedChapters).not.toHaveBeenCalled()
  })
})