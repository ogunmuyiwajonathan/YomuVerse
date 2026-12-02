import { beforeEach, describe, expect, it } from 'vitest'

import type { DownloadChapterRow, DownloadQueueItem } from '@shared/download'
import {
  applyPaused,
  forgetPaused,
  mangaQueueIds,
  pausedChapters,
  rememberPaused,
  resetPausedRegistry
} from './downloadScope'

function item(mangaId: number, chapterId: number, state: string): DownloadQueueItem {
  return {
    position: 0,
    progress: 0,
    state,
    chapter: {
      id: chapterId,
      name: `Chapter ${chapterId}`,
      chapterNumber: chapterId,
      isDownloaded: false,
      manga: { id: mangaId, title: `Manga ${mangaId}` }
    }
  }
}

describe('mangaQueueIds', () => {
  it('splits waiting and in-flight chapters of one manga and ignores the rest', () => {
    const queue = [
      item(1, 10, 'DOWNLOADING'),
      item(1, 11, 'QUEUED'),
      item(1, 12, 'QUEUED'),
      item(2, 20, 'DOWNLOADING'),
      item(2, 21, 'QUEUED'),
      item(1, 13, 'FINISHED'),
      item(1, 14, 'ERROR')
    ]

    expect(mangaQueueIds(queue, 1)).toEqual({ waiting: [11, 12], downloading: [10] })
    expect(mangaQueueIds(queue, 2)).toEqual({ waiting: [21], downloading: [20] })
  })

  it('is empty for a manga with no queue entries', () => {
    expect(mangaQueueIds([item(2, 20, 'QUEUED')], 1)).toEqual({ waiting: [], downloading: [] })
    expect(mangaQueueIds([], 1)).toEqual({ waiting: [], downloading: [] })
  })
})

describe('paused registry', () => {
  beforeEach(() => resetPausedRegistry())

  it('remembers chapters per manga and merges repeats', () => {
    rememberPaused(1, [10, 11])
    rememberPaused(1, [11, 12])
    rememberPaused(2, [20])

    expect(pausedChapters(1)).toEqual([10, 11, 12])
    expect(pausedChapters(2)).toEqual([20])
    expect(pausedChapters(3)).toEqual([])
  })

  it('forgets only the named chapters, then the whole manga', () => {
    rememberPaused(1, [10, 11, 12])
    forgetPaused(1, [11])
    expect(pausedChapters(1)).toEqual([10, 12])

    forgetPaused(1, [10, 12])
    expect(pausedChapters(1)).toEqual([])

    rememberPaused(1, [10])
    forgetPaused(1)
    expect(pausedChapters(1)).toEqual([])
  })

  it('ignores an empty remember', () => {
    rememberPaused(1, [])
    expect(pausedChapters(1)).toEqual([])
  })
})

describe('applyPaused', () => {
  beforeEach(() => resetPausedRegistry())

  function row(id: number, state: DownloadChapterRow['state']): DownloadChapterRow {
    return { id, name: `Chapter ${id}`, chapterNumber: id, state, progress: null, isRead: false }
  }

  it('marks a remembered chapter that the queue no longer holds', () => {
    rememberPaused(1, [10])
    const rows = applyPaused([row(10, 'available'), row(11, 'available')], 1)

    expect(rows.map((entry) => entry.state)).toEqual(['paused', 'available'])
  })

  it('lets the queue and stored files win over a stale pause record', () => {
    rememberPaused(1, [10, 11, 12])
    const rows = applyPaused(
      [row(10, 'downloaded'), row(11, 'queued'), row(12, 'downloading')],
      1
    )

    expect(rows.map((entry) => entry.state)).toEqual(['downloaded', 'queued', 'downloading'])
  })

  it('leaves another manga alone and returns the same list when nothing is paused', () => {
    rememberPaused(2, [20])
    const rows = [row(20, 'available')]

    expect(applyPaused(rows, 1)).toBe(rows)
    expect(applyPaused(rows, 2)[0].state).toBe('paused')
  })
})
