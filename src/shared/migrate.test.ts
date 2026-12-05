import { describe, expect, it } from 'vitest'

import type { DiscoveryChapter } from './discovery'

import { migrationCounts, planMigration } from './migrate'

function chapter(
  id: number,
  number: number | null,
  name = `Chapter ${number ?? id}`,
  isRead = false
): DiscoveryChapter {
  return {
    id,
    name,
    chapterNumber: number,
    isRead,
    isDownloaded: false,
    isBookmarked: false,
    uploadDate: null,
    scanlator: null,
    pageCount: 20,
    lastPageRead: 0
  }
}

describe('planMigration', () => {
  it('pairs numbered chapters one for one, fractional numbers included', () => {
    const from = [chapter(1, 1), chapter(2, 2), chapter(3, 2.5), chapter(4, 3)]
    const to = [chapter(101, 1), chapter(102, 2), chapter(103, 2.5), chapter(104, 3)]

    const plan = planMigration({ from, to })

    expect(plan.pairs.map((pair) => [pair.fromId, pair.toId, pair.how])).toEqual([
      [1, 101, 'number'],
      [2, 102, 'number'],
      [3, 103, 'number'],
      [4, 104, 'number']
    ])
    expect(plan.unmatchedFrom).toEqual([])
    expect(plan.unmatchedTo).toEqual([])
  })

  it('falls back to the normalised name for unnumbered chapters only', () => {
    const from = [chapter(1, null, 'Omake  Extra'), chapter(2, 5)]
    const to = [chapter(101, null, 'omake extra'), chapter(102, 6)]

    const plan = planMigration({ from, to })

    expect(plan.pairs).toEqual([{ fromId: 1, toId: 101, number: null, how: 'name' }])
    expect(plan.unmatchedFrom.map((c) => c.id)).toEqual([2])
    expect(plan.unmatchedTo.map((c) => c.id)).toEqual([102])
  })

  it('never matches on proximity: a number the target lacks stays unmatched', () => {
    const plan = planMigration({ from: [chapter(1, 14)], to: [chapter(101, 13), chapter(102, 15)] })

    expect(plan.pairs).toEqual([])
    expect(plan.unmatchedFrom.map((c) => c.id)).toEqual([1])
    expect(plan.unmatchedTo.map((c) => c.id)).toEqual([101, 102])
  })

  it('pairs duplicate numbers one for one, in list order', () => {
    const from = [chapter(1, 12), chapter(2, 12)]
    const to = [chapter(101, 12)]

    const plan = planMigration({ from, to })

    expect(plan.pairs).toEqual([{ fromId: 1, toId: 101, number: 12, how: 'number' }])
    expect(plan.unmatchedFrom.map((c) => c.id)).toEqual([2])
  })

  it('carries read state forward from the engine flag by default', () => {
    const from = [chapter(1, 1, 'Chapter 1', true), chapter(2, 2, 'Chapter 2', false)]
    const to = [chapter(101, 1), chapter(102, 2)]

    const plan = planMigration({ from, to })

    expect(plan.readToMark).toEqual([101])
  })

  it('accepts local progress as extra read chapters and keeps target order', () => {
    const from = [chapter(1, 1), chapter(2, 2)]
    const to = [chapter(102, 2), chapter(101, 1)]

    const plan = planMigration({ from, to, readFromIds: [2, 1] })

    expect(plan.readToMark).toEqual([102, 101])
  })

  it('maps the resume point to its exact counterpart', () => {
    const plan = planMigration({
      from: [chapter(1, 1), chapter(2, 2)],
      to: [chapter(101, 1), chapter(102, 2)],
      resume: { chapterId: 2, pageIndex: 7, totalPages: 20 }
    })

    expect(plan.resume).toEqual({
      fromChapterId: 2,
      toChapterId: 102,
      pageIndex: 7,
      totalPages: 20,
      chapterNumber: 2,
      exact: true
    })
  })

  it('falls back to the nearest mapped chapter at or below an unmatched resume point', () => {
    const plan = planMigration({
      from: [chapter(1, 1), chapter(2, 2), chapter(3, 3)],
      to: [chapter(101, 1), chapter(103, 3)],
      resume: { chapterId: 2, pageIndex: 4, totalPages: 10 }
    })

    expect(plan.resume?.toChapterId).toBe(101)
    expect(plan.resume?.exact).toBe(false)
  })

  it('uses the lowest mapped chapter when nothing is at or below', () => {
    const plan = planMigration({
      from: [chapter(1, 1), chapter(2, 2)],
      to: [chapter(102, 2)],
      resume: { chapterId: 1, pageIndex: 0, totalPages: 10 }
    })

    expect(plan.resume?.toChapterId).toBe(102)
    expect(plan.resume?.exact).toBe(false)
  })

  it('has no resume without one to map, or without pairs', () => {
    expect(planMigration({ from: [chapter(1, 1)], to: [chapter(101, 1)] }).resume).toBeNull()
    expect(
      planMigration({
        from: [chapter(1, 1)],
        to: [chapter(101, 2)],
        resume: { chapterId: 1, pageIndex: 3, totalPages: 10 }
      }).resume
    ).toBeNull()
  })

  it('summarises the counts for the preview', () => {
    const plan = planMigration({
      from: [chapter(1, 1), chapter(2, 2), chapter(3, 3)],
      to: [chapter(101, 1), chapter(102, 2), chapter(103, 9)]
    })

    expect(migrationCounts(plan)).toBe('2 matched · 1 only here · 1 only there')
  })
})
