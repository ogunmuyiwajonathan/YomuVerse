import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { DownloadChapterRow, DownloadQueueItem } from '@shared/download'
import {
  applyPaused,
  forgetPaused,
  mangaQueueIds,
  pauseChapter,
  pausedChapters,
  queueChapterFirst,
  rememberPaused,
  resetPausedRegistry,
  resumeChapter
} from './downloadScope'

/** A stand-in for window.api's three single-chapter calls. */
function fakeQueueApi(overrides: {
  dequeue?: boolean
  enqueue?: boolean
  reorder?: boolean
} = {}) {
  const ok = <T>(value: T) => ({ ok: true as const, data: value })
  const no = { ok: false as const, error: { kind: 'engine_unavailable' as const, message: 'engine said no' } }
  return {
    downloadsDequeue: vi.fn(async () => (overrides.dequeue === false ? no : ok(undefined))),
    downloadsEnqueue: vi.fn(async () => (overrides.enqueue === false ? no : ok(undefined))),
    downloadsReorder: vi.fn(async (_id: number, _to: number) =>
      overrides.reorder === false ? no : ok(undefined)
    )
  }
}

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

describe('one chapter at a time', () => {
  beforeEach(() => {
    resetPausedRegistry()
  })

  it('pauses by dequeuing and remembering, so the row keeps reading Paused', async () => {
    const api = fakeQueueApi()

    await expect(pauseChapter(api, 7, 70)).resolves.toEqual({ ok: true })
    expect(api.downloadsDequeue).toHaveBeenCalledWith(70)
    expect(pausedChapters(7)).toEqual([70])
  })

  it('does not remember a chapter the engine refused to dequeue', async () => {
    const api = fakeQueueApi({ dequeue: false })

    await expect(pauseChapter(api, 7, 70)).resolves.toEqual({
      ok: false,
      message: 'engine said no'
    })
    expect(pausedChapters(7)).toEqual([])
  })

  it('resumes by enqueueing and forgetting only once the engine accepted it', async () => {
    const api = fakeQueueApi()
    rememberPaused(7, [70])

    await expect(resumeChapter(api, 7, 70)).resolves.toEqual({ ok: true })
    expect(api.downloadsEnqueue).toHaveBeenCalledWith(70)
    expect(pausedChapters(7)).toEqual([])

    rememberPaused(7, [71])
    await expect(resumeChapter(fakeQueueApi({ enqueue: false }), 7, 71)).resolves.toMatchObject({
      ok: false
    })
    // A refused resume leaves the row paused, which is the truth.
    expect(pausedChapters(7)).toEqual([71])
  })

  it('moves a chapter to the front of the queue, and says so when it cannot', async () => {
    const api = fakeQueueApi()

    await expect(queueChapterFirst(api, 70)).resolves.toEqual({ ok: true })
    expect(api.downloadsReorder).toHaveBeenCalledWith(70, 0)

    await expect(queueChapterFirst(fakeQueueApi({ reorder: false }), 70)).resolves.toEqual({
      ok: false,
      message: 'engine said no'
    })
  })
})
