import { describe, expect, it } from 'vitest'

import { fuzzyMatch } from './fuzzyMatch'

describe('fuzzyMatch', () => {
  it('matches an exact prefix and marks every character', () => {
    const match = fuzzyMatch('down', 'Downloads')
    expect(match?.indices).toEqual([0, 1, 2, 3])
  })

  it('matches a subsequence: "dwn" finds Downloads', () => {
    const match = fuzzyMatch('dwn', 'Downloads')
    expect(match).not.toBeNull()
    expect(match?.indices).toEqual([0, 2, 3])
  })

  it('is case-insensitive and ignores surrounding whitespace', () => {
    expect(fuzzyMatch('  LIB ', 'Library')).not.toBeNull()
  })

  it('returns null when the characters are out of order', () => {
    expect(fuzzyMatch('nwod', 'Downloads')).toBeNull()
    expect(fuzzyMatch('xyz', 'Downloads')).toBeNull()
  })

  it('ranks a prefix above a word-start above a scattered subsequence', () => {
    const prefix = fuzzyMatch('set', 'Settings')?.score ?? 0
    const wordStart = fuzzyMatch('set', 'Tray settings')?.score ?? 0
    const scattered = fuzzyMatch('set', 'Status entry table')?.score ?? 0
    expect(prefix).toBeGreaterThan(wordStart)
    expect(wordStart).toBeGreaterThan(scattered)
  })

  it('prefers contiguous runs over spread-out matches', () => {
    const contiguous = fuzzyMatch('stor', 'Storage')?.score ?? 0
    const scattered = fuzzyMatch('stor', 'Show all titles or rows')?.score ?? 0
    expect(contiguous).toBeGreaterThan(scattered)
  })

  it('an empty query matches everything with score 0 and no marks', () => {
    expect(fuzzyMatch('   ', 'Anything')).toEqual({ score: 0, indices: [] })
  })

  it('never marks an index outside the text', () => {
    const match = fuzzyMatch('ab', 'A big row')
    for (const index of match?.indices ?? []) {
      expect(index).toBeGreaterThanOrEqual(0)
      expect(index).toBeLessThan('A big row'.length)
    }
  })
})
