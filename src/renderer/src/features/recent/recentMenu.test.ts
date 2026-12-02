import { describe, expect, it, vi } from 'vitest'

import type { ContinueTarget, RecentEntry } from '@shared/recent'

import { recentMenuItems } from './recentMenu'

const entry: RecentEntry = {
  key: 'source:12',
  sourceId: 'source',
  mangaId: 12,
  chapterId: 340,
  chapterNumber: 12,
  chapterName: 'The chapter',
  title: 'A title',
  coverPath: 'http://127.0.0.1:4571/api/v1/manga/12/thumbnail',
  sourceName: 'Source',
  updatedAt: '2026-12-01T10:00:00.000Z',
  finished: false,
  pageIndex: 3,
  totalPages: 20
}

const target: ContinueTarget = {
  label: 'Continue Ch 12',
  chapterId: 340,
  pageIndex: 3,
  chapterLabel: 'Ch 12',
  chapterNumber: 12
}

function actions() {
  return {
    open: vi.fn(),
    openDetails: vi.fn(),
    remove: vi.fn()
  }
}

describe('recentMenuItems', () => {
  it('offers continue, details and a reversible remove, in that order', () => {
    const items = recentMenuItems(entry, target, actions())

    expect(items.map((item) => item.id)).toEqual(['continue', 'details', 'remove'])
    expect(items.map((item) => item.label)).toEqual([
      'Continue Ch 12',
      'Open details',
      'Remove from Recent'
    ])
    expect(items.find((item) => item.id === 'remove')?.danger).toBe(true)
    expect(items.filter((item) => item.id !== 'remove').every((item) => !item.danger)).toBe(true)
  })

  it('labels continue the way the card does, including the incognito wording', () => {
    const items = recentMenuItems(entry, { ...target, label: 'Read' }, actions())
    expect(items[0]?.label).toBe('Read')
  })

  it('routes each row to the screen handler with the row it belongs to', () => {
    const handlers = actions()
    const items = recentMenuItems(entry, target, handlers)

    items.find((item) => item.id === 'continue')?.onSelect()
    expect(handlers.open).toHaveBeenCalledWith(entry, target)

    items.find((item) => item.id === 'details')?.onSelect()
    expect(handlers.openDetails).toHaveBeenCalledWith(entry)

    items.find((item) => item.id === 'remove')?.onSelect()
    expect(handlers.remove).toHaveBeenCalledWith(entry)

    expect(handlers.open).toHaveBeenCalledTimes(1)
    expect(handlers.openDetails).toHaveBeenCalledTimes(1)
    expect(handlers.remove).toHaveBeenCalledTimes(1)
  })
})
