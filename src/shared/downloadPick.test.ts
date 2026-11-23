import { describe, expect, it } from 'vitest'

import { batchIds, pickChapterIds, pickCount, type PickableChapter } from './downloadPick'

const rows: PickableChapter[] = [
  { id: 1, isRead: true },
  { id: 2, isRead: false },
  { id: 3, isRead: false },
  { id: 4, isRead: true }
]

describe('pickChapterIds', () => {
  it('all keeps every id in reading order', () => {
    expect(pickChapterIds(rows, 'all')).toEqual([1, 2, 3, 4])
  })

  it('unread drops the read rows', () => {
    expect(pickChapterIds(rows, 'unread')).toEqual([2, 3])
  })

  it('selected keeps only the picked ids, still in reading order', () => {
    expect(pickChapterIds(rows, 'selected', [4, 2])).toEqual([2, 4])
    expect(pickChapterIds(rows, 'selected', [])).toEqual([])
    expect(pickChapterIds(rows, 'selected', [99])).toEqual([])
  })

  it('an empty shelf selects nothing in every mode', () => {
    expect(pickChapterIds([], 'all')).toEqual([])
    expect(pickChapterIds([], 'unread')).toEqual([])
    expect(pickChapterIds([], 'selected', [1])).toEqual([])
  })
})

describe('pickCount', () => {
  it('matches the ids each mode would queue', () => {
    expect(pickCount(rows, 'all')).toBe(4)
    expect(pickCount(rows, 'unread')).toBe(2)
    expect(pickCount(rows, 'selected', [2])).toBe(1)
  })
})

describe('batchIds', () => {
  it('splits into batches of at most the limit, in order', () => {
    expect(batchIds([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
    expect(batchIds([1, 2], 5)).toEqual([[1, 2]])
  })

  it('never returns an empty batch and handles an empty list', () => {
    expect(batchIds([], 20)).toEqual([])
    expect(batchIds([1], 20)).toEqual([[1]])
  })

  it('clamps a nonsense limit to one per batch rather than looping forever', () => {
    expect(batchIds([1, 2], 0)).toEqual([[1], [2]])
    expect(batchIds([1, 2], -3)).toEqual([[1], [2]])
  })
})
