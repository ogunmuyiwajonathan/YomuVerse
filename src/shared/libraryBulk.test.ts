import { describe, expect, it } from 'vitest'

import { bulkSetLibrary, bulkToggleSummary, type LibraryToggle } from './libraryBulk'

describe('bulkSetLibrary (FR-LIB-09)', () => {
  it('writes one id at a time, in order, and returns exactly what landed', async () => {
    const calls: Array<[number, boolean]> = []
    const toggle: LibraryToggle = async (id, inLibrary) => {
      calls.push([id, inLibrary])
      return { ok: true }
    }
    const outcome = await bulkSetLibrary([3, 1, 2], false, toggle)
    expect(calls).toEqual([
      [3, false],
      [1, false],
      [2, false]
    ])
    expect(outcome.landed).toEqual([3, 1, 2])
    expect(outcome.failed).toEqual([])
  })

  it('keeps going after a refusal and reports it with its own message', async () => {
    const toggle: LibraryToggle = async (id) =>
      id === 2 ? { ok: false, error: { message: 'Source unavailable' } } : { ok: true }
    const outcome = await bulkSetLibrary([1, 2, 3], false, toggle)
    expect(outcome.landed).toEqual([1, 3])
    expect(outcome.failed).toEqual([{ mangaId: 2, message: 'Source unavailable' }])
  })

  it('treats a thrown write as a refusal, not a crash of the whole batch', async () => {
    const toggle: LibraryToggle = async (id) => {
      if (id === 2) throw new Error('engine restarted')
      return { ok: true }
    }
    const outcome = await bulkSetLibrary([1, 2, 3], true, toggle)
    expect(outcome.landed).toEqual([1, 3])
    expect(outcome.failed).toEqual([{ mangaId: 2, message: 'engine restarted' }])
  })

  it('an empty selection writes nothing', async () => {
    let calls = 0
    const toggle: LibraryToggle = async () => {
      calls += 1
      return { ok: true }
    }
    const outcome = await bulkSetLibrary([], false, toggle)
    expect(calls).toBe(0)
    expect(outcome.landed).toEqual([])
  })
})

describe('bulkToggleSummary', () => {
  it('says one, many, and the refused remainder honestly', () => {
    expect(bulkToggleSummary({ landed: [1], failed: [] }, 'Removed')).toBe('Removed 1 title')
    expect(bulkToggleSummary({ landed: [1, 2, 3], failed: [] }, 'Removed')).toBe('Removed 3 titles')
    expect(
      bulkToggleSummary({ landed: [1], failed: [{ mangaId: 2, message: 'x' }] }, 'Removed')
    ).toBe('Removed 1 title; 1 refused')
  })
})
