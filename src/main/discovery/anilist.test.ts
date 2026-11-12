import { describe, expect, it, vi } from 'vitest'

import type { CatalogueFilters } from '@shared/discover/catalogue'

import { createAniListCatalogue, toDiscoverTitle, toGenres, type AniMedia } from './anilist'

const FILTERS: CatalogueFilters = { adult: false, origin: 'ALL', genre: null }

function media(overrides: Partial<AniMedia> = {}): AniMedia {
  return {
    id: 105398,
    title: { english: 'Solo Leveling', romaji: 'Ore dake Level Up na Ken', native: '俺だけレベルアップな件' },
    synonyms: ['Only I Level Up', 'solo leveling'],
    description: '<p>Ten years ago, the world changed.</p><br>Now hunters fight.',
    coverImage: { extraLarge: 'https://img.example/cover.jpg' },
    averageScore: 87,
    format: 'MANGA',
    status: 'RELEASING',
    genres: ['Action', 'Fantasy'],
    tags: [
      { name: 'Dungeon', rank: 90 },
      { name: 'Spoiler Tag', rank: 95, isMediaSpoiler: true },
      { name: 'Weak to Strong', rank: 40 }
    ],
    isAdult: false,
    countryOfOrigin: 'KR',
    externalLinks: [
      { site: 'Official Site', url: 'https://example.com/manga' },
      { site: 'Unsafe', url: 'http://example.com' },
      { site: 'Official Site', url: 'https://example.com/manga' }
    ],
    ...overrides
  }
}

describe('toDiscoverTitle', () => {
  it("keeps AniList's score, country, status and genres as they are", () => {
    const title = toDiscoverTitle(media())
    expect(title.rating).toBe(87)
    expect(title.origin).toBe('KR')
    expect(title.status).toBe('Releasing')
    expect(title.format).toBe('Manga')
    expect(title.genres).toEqual(['Action', 'Fantasy'])
    expect(title.id).toBe('105398')
    expect(title.coverUrl).toBe('https://img.example/cover.jpg')
  })

  it('prefers the English title and lists alternates without duplicates', () => {
    const title = toDiscoverTitle(media())
    expect(title.title).toBe('Solo Leveling')
    expect(title.altTitles).toEqual(['Ore dake Level Up na Ken', '俺だけレベルアップな件', 'Only I Level Up'])
  })

  it('strips HTML from the synopsis and drops rank-low or spoiler tags', () => {
    const title = toDiscoverTitle(media())
    expect(title.synopsis).toBe('Ten years ago, the world changed.\nNow hunters fight.')
    expect(title.tags).toEqual(['Dungeon'])
  })

  it('keeps only https official links, de-duplicated', () => {
    const title = toDiscoverTitle(media())
    expect(title.links).toEqual([{ label: 'Official Site', url: 'https://example.com/manga' }])
  })

  it('has no score when AniList has none', () => {
    expect(toDiscoverTitle(media({ averageScore: null })).rating).toBeNull()
    expect(toDiscoverTitle(media({ countryOfOrigin: 'US' })).origin).toBe('OTHER')
  })
})

describe('toGenres', () => {
  it('accepts a string array and drops junk', () => {
    expect(toGenres(['Action', 'Action', 42, 'Romance'])).toEqual(['Action', 'Romance'])
    expect(toGenres(null)).toEqual([])
  })
})

describe('createAniListCatalogue', () => {
  function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' }
    })
  }

  /** A fetch double that records each RequestInit so a test can read the GraphQL variables. */
  function captureFetch(body: () => Response): { fetchImpl: typeof fetch; calls: RequestInit[] } {
    const calls: RequestInit[] = []
    const fetchImpl = (async (_input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      calls.push(init ?? {})
      return body()
    }) as typeof fetch
    return { fetchImpl, calls }
  }

  function variablesOf(calls: readonly RequestInit[]): Record<string, unknown> {
    const parsed = JSON.parse(String(calls[0]?.body)) as { variables: Record<string, unknown> }
    return parsed.variables
  }

  it('answers from the cache without a second request', async () => {
    const { fetchImpl, calls } = captureFetch(() =>
      jsonResponse({ data: { GenreCollection: ['Action', 'Romance'] } })
    )
    const catalogue = createAniListCatalogue({ fetchImpl })

    const first = await catalogue.run({ op: 'genres' })
    const second = await catalogue.run({ op: 'genres' })

    expect(first.ok && first.data).toEqual(['Action', 'Romance'])
    expect(second).toEqual(first)
    expect(calls).toHaveLength(1)
  })

  it('asks AniList for non-adult titles when the 18+ switch is off', async () => {
    const { fetchImpl, calls } = captureFetch(() =>
      jsonResponse({ data: { Page: { media: [media()] } } })
    )
    const catalogue = createAniListCatalogue({ fetchImpl })

    const result = await catalogue.run({ op: 'popular', filters: FILTERS })
    expect(result.ok && result.data).toHaveLength(1)

    const variables = variablesOf(calls)
    expect(variables.adult).toBe(false)
    expect(variables.sort).toEqual(['POPULARITY_DESC'])
  })

  it('drops the adult filter when the switch is on', async () => {
    const { fetchImpl, calls } = captureFetch(() =>
      jsonResponse({ data: { Page: { media: [] } } })
    )
    const catalogue = createAniListCatalogue({ fetchImpl })

    await catalogue.run({ op: 'trending', filters: { ...FILTERS, adult: true } })
    expect(variablesOf(calls).adult).toBeUndefined()
  })

  it('returns a friendly failure on a rate limit and an empty title on a bad id', async () => {
    const limited = createAniListCatalogue({
      fetchImpl: vi.fn(async () => jsonResponse({}, 429)) as unknown as typeof fetch
    })
    const failed = await limited.run({ op: 'genres' })
    expect(failed.ok).toBe(false)
    if (!failed.ok) expect(failed.error.message).toContain('busy')

    const noFetch = vi.fn() as unknown as typeof fetch
    const catalogue = createAniListCatalogue({ fetchImpl: noFetch })
    expect(await catalogue.run({ op: 'title', id: '-4' })).toEqual({ ok: true, data: null })
    expect(noFetch).not.toHaveBeenCalled()
  })
})
