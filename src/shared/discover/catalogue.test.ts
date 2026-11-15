import { describe, expect, it } from 'vitest'

import { FEATURED_FETCH_SIZE, HERO_SIZE, splitFeatured } from './catalogue'
import type { DiscoverTitle } from './types'

function title(id: string): DiscoverTitle {
  return {
    id,
    title: `Title ${id}`,
    altTitles: [],
    cover: { tone: 'slate', glyph: id.slice(0, 1) },
    coverUrl: null,
    rating: null,
    format: 'Manga',
    status: 'Ongoing',
    origin: 'JP',
    genres: [],
    tags: [],
    synopsis: '',
    adult: false,
    links: []
  }
}

describe('featured split', () => {
  it('asks for forty in one call: twenty for the carousel, twenty for the row', () => {
    expect(HERO_SIZE).toBe(20)
    expect(FEATURED_FETCH_SIZE).toBe(40)
    const answer = Array.from({ length: 40 }, (_, index) => title(String(index)))
    const { hero, trending } = splitFeatured(answer)
    expect(hero).toHaveLength(20)
    expect(trending).toHaveLength(20)
    expect(hero[0]?.id).toBe('0')
    expect(hero.at(-1)?.id).toBe('19')
    expect(trending[0]?.id).toBe('20')
    expect(trending.at(-1)?.id).toBe('39')
  })

  it('never shows a title in both lists', () => {
    const answer = [
      title('a'),
      title('b'),
      title('a'),
      ...Array.from({ length: 30 }, (_, index) => title(`c${index}`)),
      title('b')
    ]
    const { hero, trending } = splitFeatured(answer)
    const heroIds = new Set(hero.map((entry) => entry.id))
    expect(trending.some((entry) => heroIds.has(entry.id))).toBe(false)
    expect(hero.map((entry) => entry.id).slice(0, 2)).toEqual(['a', 'b'])
    // The duplicate 'a' did not push a real title out of the carousel.
    expect(hero).toHaveLength(20)
  })

  it('takes a short answer as it is instead of asking for more', () => {
    const { hero, trending } = splitFeatured([title('a'), title('b')])
    expect(hero.map((entry) => entry.id)).toEqual(['a', 'b'])
    expect(trending).toEqual([])
    expect(splitFeatured([])).toEqual({ hero: [], trending: [] })
  })
})
