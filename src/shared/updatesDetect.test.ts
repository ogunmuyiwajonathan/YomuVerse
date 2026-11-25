import { describe, expect, it } from 'vitest'

import {
  newChapterEvents,
  nextSnapshot,
  updateNotificationCopy,
  type UnreadSnapshot
} from './updatesDetect'

const titles = new Map([[1, 'Alpha'], [2, 'Beta']])
const snapshot: UnreadSnapshot = { counts: new Map([[1, 2], [2, 0]]) }

describe('newChapterEvents', () => {
  it('reports only positive increases for known titles', () => {
    const events = newChapterEvents(snapshot, new Map([[1, 5], [2, 0]]), titles)
    expect(events).toEqual([{ mangaId: 1, newChapters: 3 }])
  })

  it('skips completed titles when asked (FR-UPD-02)', () => {
    const withCompleted: UnreadSnapshot = {
      counts: snapshot.counts,
      completed: new Set([1])
    }
    expect(newChapterEvents(withCompleted, new Map([[1, 5]]), titles)).toEqual([])
  })

  it('ignores unknown titles and decreases', () => {
    expect(newChapterEvents(snapshot, new Map([[1, 1], [99, 4]]), titles)).toEqual([])
  })
})

describe('updateNotificationCopy', () => {
  it('names a single title', () => {
    expect(updateNotificationCopy([{ mangaId: 1, newChapters: 3 }], titles)).toBe(
      '3 new chapters: Alpha'
    )
  })

  it('uses singular for one chapter', () => {
    expect(updateNotificationCopy([{ mangaId: 2, newChapters: 1 }], titles)).toBe(
      '1 new chapter: Beta'
    )
  })

  it('summarises several titles', () => {
    expect(
      updateNotificationCopy(
        [{ mangaId: 1, newChapters: 2 }, { mangaId: 2, newChapters: 1 }],
        titles
      )
    ).toBe('3 new chapters: Alpha +1 more')
  })

  it('is null when nothing is new', () => {
    expect(updateNotificationCopy([], titles)).toBeNull()
  })
})

describe('nextSnapshot', () => {
  it('replaces counts and keeps completed flags', () => {
    const completed = new Set([1])
    const next = nextSnapshot(new Map([[1, 5]]), completed)
    expect(next.counts.get(1)).toBe(5)
    expect(next.completed?.has(1)).toBe(true)
  })
})
