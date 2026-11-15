import { describe, expect, it } from 'vitest'

import { FEATURED_FETCH_SIZE, splitFeatured } from './catalogue'
import { createFixtureProvider, FIXTURE_GENRES, FIXTURE_TITLES } from './fixture'
import { ALL_FILTERS } from './types'

describe('the fixture catalogue', () => {
  const provider = createFixtureProvider()

  it('is invented, stable and big enough for every row', () => {
    expect(FIXTURE_TITLES).toHaveLength(24)
    expect(FIXTURE_TITLES.every((t) => /^Sample Title \d+$/.test(t.title))).toBe(true)
    expect(new Set(FIXTURE_TITLES.map((t) => t.id)).size).toBe(24)
    expect(FIXTURE_TITLES.some((t) => t.adult)).toBe(true)
    expect(FIXTURE_TITLES.some((t) => t.rating === null)).toBe(true)
  })

  it('lists the genres actually present, once each, sorted', async () => {
    const genres = await provider.genres()
    expect(genres).toEqual(FIXTURE_GENRES)
    expect(new Set(genres).size).toBe(genres.length)
    expect([...genres].sort((a, b) => a.localeCompare(b))).toEqual(genres)
  })

  it('keeps adult titles out of every row while the switch is off', async () => {
    const rows = await Promise.all([
      provider.featured(ALL_FILTERS),
      provider.trending(ALL_FILTERS),
      provider.popular(ALL_FILTERS),
      provider.topRated(ALL_FILTERS)
    ])
    for (const row of rows) expect(row.every((t) => !t.adult)).toBe(true)

    const withAdult = await provider.trending({ ...ALL_FILTERS, adult: true })
    expect(withAdult.some((t) => t.adult)).toBe(true)
  })

  it('filters by genre and origin and combines them with the adult gate', async () => {
    const romance = await provider.byGenre('Romance', { ...ALL_FILTERS, adult: true })
    expect(romance.length).toBeGreaterThan(0)
    expect(romance.every((t) => t.genres.includes('Romance'))).toBe(true)

    const korean = await provider.byOrigin('KR', ALL_FILTERS)
    expect(korean.length).toBeGreaterThan(0)
    expect(korean.every((t) => t.origin === 'KR')).toBe(true)
  })

  it('searches invented titles without a network call', async () => {
    const hits = await provider.search('sample title 1', ALL_FILTERS)
    expect(hits.some((t) => t.title === 'Sample Title 1')).toBe(true)
    expect(await provider.search('nothing matches this', ALL_FILTERS)).toEqual([])
  })

  it('gives featured a rating to show and enough in one answer for the carousel and the row', async () => {
    const featured = await provider.featured(ALL_FILTERS)
    expect(featured.length).toBeLessThanOrEqual(FEATURED_FETCH_SIZE)
    expect(featured.every((t) => t.rating !== null)).toBe(true)
    const { hero, trending } = splitFeatured(featured)
    const heroIds = new Set(hero.map((t) => t.id))
    expect(hero.length).toBeGreaterThan(0)
    expect(trending.some((t) => heroIds.has(t.id))).toBe(false)
  })
})
