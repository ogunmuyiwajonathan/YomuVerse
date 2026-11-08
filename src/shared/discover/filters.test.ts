import { describe, expect, it } from 'vitest'

import { applyFilters, isVisible, matchesTerm, normalizeTerm, shouldSearch } from './filters'
import type { DiscoverTitle } from './types'

function title(overrides: Partial<DiscoverTitle> = {}): DiscoverTitle {
  return {
    id: 'fixture-1',
    title: 'Sample Title 1',
    altTitles: ['Sample One'],
    cover: { tone: 'accent', glyph: '01' },
    rating: 80,
    format: 'Manga',
    status: 'Ongoing',
    origin: 'JP',
    genres: ['Action', 'Adventure'],
    tags: [],
    synopsis: 'A sample.',
    adult: false,
    links: [],
    ...overrides
  }
}

const ALL = { genre: null, origin: 'ALL', adult: false } as const

describe('normalizeTerm', () => {
  it('trims and collapses whitespace', () => {
    expect(normalizeTerm('  one   piece ')).toBe('one piece')
  })
})

describe('shouldSearch', () => {
  it('needs three characters after trimming', () => {
    expect(shouldSearch('')).toBe(false)
    expect(shouldSearch(' ab ')).toBe(false)
    expect(shouldSearch('abc')).toBe(true)
    expect(shouldSearch('  abc ')).toBe(true)
  })
})

describe('isVisible', () => {
  it('hides adult titles while the Content switch is off', () => {
    expect(isVisible(title({ adult: true }), ALL)).toBe(false)
    expect(isVisible(title({ adult: true }), { ...ALL, adult: true })).toBe(true)
  })

  it('filters by genre and origin without disturbing the others', () => {
    const korean = title({ origin: 'KR', genres: ['Romance'] })
    expect(isVisible(korean, { ...ALL, origin: 'KR' })).toBe(true)
    expect(isVisible(korean, { ...ALL, origin: 'JP' })).toBe(false)
    expect(isVisible(korean, { ...ALL, genre: 'Romance' })).toBe(true)
    expect(isVisible(korean, { ...ALL, genre: 'Action' })).toBe(false)
  })

  it('treats ALL and null as no filter', () => {
    expect(applyFilters([title()], ALL)).toHaveLength(1)
  })
})

describe('applyFilters', () => {
  it('never lets a genre or origin query smuggle an adult title through', () => {
    const adult = title({ adult: true, origin: 'KR', genres: ['Romance'] })
    expect(applyFilters([adult], { genre: 'Romance', origin: 'KR', adult: false })).toEqual([])
    expect(applyFilters([adult], { genre: 'Romance', origin: 'KR', adult: true })).toHaveLength(1)
  })
})

describe('matchesTerm', () => {
  it('matches the title, an alternate title or a genre, case-insensitively', () => {
    const t = title()
    expect(matchesTerm(t, 'sample')).toBe(true)
    expect(matchesTerm(t, 'SAMPLE ONE')).toBe(true)
    expect(matchesTerm(t, 'action')).toBe(true)
    expect(matchesTerm(t, 'nothing here')).toBe(false)
  })

  it('matches everything when the term is empty', () => {
    expect(matchesTerm(title(), '   ')).toBe(true)
  })
})
