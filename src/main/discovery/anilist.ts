/**
 * The real Discover catalogue: AniList's public, read-only GraphQL API (FR-DSC-03/15).
 *
 * It lives in the **main** process on purpose. The renderer's CSP never learns `anilist.co`
 * (D-28/D-38); the renderer asks for one `CatalogueRequest` and gets a `DiscoveryResult` back,
 * exactly like every engine call. Results are cached for hours, never per keystroke (FR-DSC-03),
 * and no account, token or identifier is involved.
 *
 * Mapping is pure (`toDiscoverTitle`, `toGenres`) so the shapes are testable without a network
 * call. The one rule that is not negotiable: the score is AniList's own `averageScore`, shown as
 * it is, or omitted — never averaged, re-scaled or invented (FR-DSC-04).
 */
import {
  CATALOGUE_PAGE_SIZE,
  FEATURED_FETCH_SIZE,
  type CatalogueData,
  type CatalogueFilters,
  type CatalogueRequest
} from '@shared/discover/catalogue'
import { isAdultGenre } from '@shared/discover/filters'
import type { DiscoverLink, DiscoverOrigin, DiscoverTitle } from '@shared/discover/types'
import { failure, success, type DiscoveryResult } from '@shared/discovery'

const ENDPOINT = 'https://graphql.anilist.co'
const REQUEST_TIMEOUT_MS = 12_000
const LIST_TTL_MS = 30 * 60_000
const TITLE_TTL_MS = 12 * 60 * 60_000
const GENRES_TTL_MS = 24 * 60 * 60_000
const LIST_SIZE = CATALOGUE_PAGE_SIZE
/** One call fills the carousel and the row beneath it: 20 + 20 (owner, 2026-11-15). */
const FEATURED_SIZE = FEATURED_FETCH_SIZE
const MAX_TAGS = 8
const MAX_ALT_TITLES = 6
const TAG_MIN_RANK = 60

/** A failure already worded for the screen; `run` turns it into a `DiscoveryResult`. */
export class CatalogueError extends Error {}

interface MediaTitle {
  readonly romaji?: string | null
  readonly english?: string | null
  readonly native?: string | null
}

interface MediaTag {
  readonly name?: string
  readonly rank?: number | null
  readonly isMediaSpoiler?: boolean | null
}

interface MediaLink {
  readonly site?: string | null
  readonly url?: string | null
  readonly type?: string | null
}

export interface AniMedia {
  readonly id?: number
  readonly title?: MediaTitle | null
  readonly synonyms?: readonly string[] | null
  readonly description?: string | null
  readonly coverImage?: { readonly extraLarge?: string | null; readonly large?: string | null } | null
  readonly averageScore?: number | null
  readonly format?: string | null
  readonly status?: string | null
  readonly genres?: readonly string[] | null
  readonly tags?: readonly MediaTag[] | null
  readonly isAdult?: boolean | null
  readonly countryOfOrigin?: string | null
  readonly externalLinks?: readonly MediaLink[] | null
}

const MEDIA_FIELDS = `
  id
  title { romaji english native }
  synonyms
  description(asHtml: false)
  coverImage { extraLarge large }
  averageScore
  format
  status
  genres
  tags { name rank isMediaSpoiler }
  isAdult
  countryOfOrigin
  externalLinks { site url type }
`

const PAGE_QUERY = `
  query Catalogue(
    $page: Int
    $perPage: Int
    $sort: [MediaSort]
    $search: String
    $genre: String
    $country: CountryCode
    $adult: Boolean
    $formats: [MediaFormat]
  ) {
    Page(page: $page, perPage: $perPage) {
      media(
        type: MANGA
        sort: $sort
        search: $search
        genre: $genre
        countryOfOrigin: $country
        isAdult: $adult
        format_in: $formats
      ) {
        ${MEDIA_FIELDS}
      }
    }
  }
`

const TITLE_QUERY = `
  query Title($id: Int) {
    Media(id: $id, type: MANGA) {
      ${MEDIA_FIELDS}
    }
  }
`

const GENRES_QUERY = `
  query {
    GenreCollection
  }
`

type Sort = 'TRENDING_DESC' | 'POPULARITY_DESC' | 'SCORE_DESC' | 'SEARCH_MATCH'

const OP_SORTS: Record<'featured' | 'trending' | 'popular' | 'topRated' | 'search', Sort> = {
  featured: 'TRENDING_DESC',
  trending: 'TRENDING_DESC',
  popular: 'POPULARITY_DESC',
  topRated: 'SCORE_DESC',
  search: 'SEARCH_MATCH'
}

// ---------------------------------------------------------------------------
// Pure mapping
// ---------------------------------------------------------------------------

function cleanText(value: string | null | undefined): string {
  if (!value) return ''
  return value
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{2,}/g, '\n')
    .trim()
}

function uniqueTitles(values: readonly (string | null | undefined)[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of values) {
    const value = (raw ?? '').trim()
    const key = value.toLowerCase()
    if (value === '' || seen.has(key)) continue
    seen.add(key)
    out.push(value)
  }
  return out
}

function originOf(country: string | null | undefined): DiscoverOrigin {
  switch (country) {
    case 'JP':
      return 'JP'
    case 'KR':
      return 'KR'
    case 'CN':
      return 'CN'
    default:
      return 'OTHER'
  }
}

function formatOf(value: string | null | undefined): string {
  if (!value) return 'Manga'
  const known: Record<string, string> = {
    MANGA: 'Manga',
    ONE_SHOT: 'One-shot',
    NOVEL: 'Novel'
  }
  return known[value] ?? value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, ' ')
}

function statusOf(value: string | null | undefined): string {
  if (!value) return 'Unknown'
  const known: Record<string, string> = {
    FINISHED: 'Finished',
    RELEASING: 'Releasing',
    NOT_YET_RELEASED: 'Not yet released',
    CANCELLED: 'Cancelled',
    HIATUS: 'On hiatus',
    UNKNOWN: 'Unknown'
  }
  return known[value] ?? value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, ' ')
}

function linksOf(links: readonly MediaLink[] | null | undefined): DiscoverLink[] {
  const seen = new Set<string>()
  const out: DiscoverLink[] = []
  for (const link of links ?? []) {
    const url = (link.url ?? '').trim()
    if (!url.startsWith('https://') || seen.has(url)) continue
    seen.add(url)
    const label =
      (link.site ?? '').trim() ||
      (link.type ?? '').trim().replace(/_/g, ' ').toLowerCase() ||
      'Official link'
    out.push({ label, url })
  }
  return out
}

/** One AniList media row → the screen's title. Nothing is invented; missing values stay empty. */
export function toDiscoverTitle(media: AniMedia): DiscoverTitle {
  const title =
    (media.title?.english ?? '').trim() ||
    (media.title?.romaji ?? '').trim() ||
    (media.title?.native ?? '').trim() ||
    'Untitled'
  const altTitles = uniqueTitles([
    media.title?.romaji,
    media.title?.english,
    media.title?.native,
    ...(media.synonyms ?? [])
  ])
    .filter((value) => value.toLowerCase() !== title.toLowerCase())
    .slice(0, MAX_ALT_TITLES)

  const tags = (media.tags ?? [])
    .filter((tag) => tag.isMediaSpoiler !== true && (tag.rank ?? 0) >= TAG_MIN_RANK)
    .map((tag) => (tag.name ?? '').trim())
    .filter((name) => name !== '')
    .slice(0, MAX_TAGS)

  const score = media.averageScore
  return {
    id: String(media.id ?? ''),
    title,
    altTitles,
    cover: { tone: 'slate', glyph: title.slice(0, 1).toUpperCase() || '?' },
    coverUrl: media.coverImage?.extraLarge ?? media.coverImage?.large ?? null,
    rating: typeof score === 'number' && score > 0 ? Math.round(score) : null,
    format: formatOf(media.format),
    status: statusOf(media.status),
    origin: originOf(media.countryOfOrigin),
    genres: (media.genres ?? []).filter((genre) => genre.trim() !== ''),
    tags,
    synopsis: cleanText(media.description),
    adult: media.isAdult === true,
    links: linksOf(media.externalLinks)
  }
}

/** `GenreCollection` → strings, de-duplicated, in AniList's order. */
export function toGenres(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return uniqueTitles(raw.filter((value): value is string => typeof value === 'string'))
}

// ---------------------------------------------------------------------------
// Transport
// ---------------------------------------------------------------------------

interface CacheEntry {
  readonly expires: number
  readonly data: CatalogueData
}

export interface AniListOptions {
  /** Injected for tests; defaults to the platform `fetch`. */
  readonly fetchImpl?: typeof fetch
  readonly now?: () => number
}

function filtersToVariables(filters: CatalogueFilters): Record<string, unknown> {
  return {
    genre: filters.genre ?? undefined,
    country: filters.origin === 'ALL' || filters.origin === 'OTHER' ? undefined : filters.origin,
    adult: filters.adult ? undefined : false
  }
}

export interface AniListCatalogue {
  run(request: CatalogueRequest): Promise<DiscoveryResult<CatalogueData>>
}

export function createAniListCatalogue(options: AniListOptions = {}): AniListCatalogue {
  const fetchImpl = options.fetchImpl ?? fetch
  const now = options.now ?? Date.now
  const cache = new Map<string, CacheEntry>()

  async function graphql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
    let response: Response
    try {
      response = await fetchImpl(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query, variables }),
        signal: controller.signal
      })
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new CatalogueError('AniList took too long to answer. Retry in a moment.')
      }
      throw new CatalogueError('AniList could not be reached. Check your connection and retry.')
    } finally {
      clearTimeout(timer)
    }

    if (response.status === 429) {
      throw new CatalogueError('AniList is busy right now. Retry in a minute.')
    }
    if (!response.ok) {
      throw new CatalogueError("AniList didn't answer. Retry in a moment.")
    }

    let payload: { data?: T; errors?: readonly { message?: string }[] }
    try {
      payload = (await response.json()) as typeof payload
    } catch {
      throw new CatalogueError("AniList's answer could not be read. Retry in a moment.")
    }
    if (payload.errors && payload.errors.length > 0) {
      throw new CatalogueError('AniList could not answer that request. Retry in a moment.')
    }
    if (!payload.data) {
      throw new CatalogueError("AniList's answer was empty. Retry in a moment.")
    }
    return payload.data
  }

  async function fetchFor(request: CatalogueRequest): Promise<CatalogueData> {
    if (request.op === 'genres') {
      const data = await graphql<{ GenreCollection?: unknown }>(GENRES_QUERY, {})
      return toGenres(data.GenreCollection)
    }

    if (request.op === 'title') {
      const id = Number(request.id)
      if (!Number.isSafeInteger(id) || id <= 0) return null
      const data = await graphql<{ Media?: AniMedia | null }>(TITLE_QUERY, { id })
      return data.Media ? toDiscoverTitle(data.Media) : null
    }

    const search = request.op === 'search' ? request.term.trim().slice(0, 100) : undefined
    const variables: Record<string, unknown> = {
      // `See all` walks pages; a row asks once and stops at the first page.
      page: request.op === 'featured' || request.op === 'search' ? 1 : (request.page ?? 1),
      perPage: request.op === 'featured' ? FEATURED_SIZE : LIST_SIZE,
      sort: [OP_SORTS[request.op]],
      // Novels are not manga: AniList's NOVEL format is dropped at the query, so no list can show
      // one and no caller has to remember to filter it out.
      formats: ['MANGA', 'ONE_SHOT'],
      ...filtersToVariables(request.filters),
      ...(search ? { search } : {})
    }
    const data = await graphql<{ Page?: { media?: readonly AniMedia[] | null } | null }>(
      PAGE_QUERY,
      variables
    )
    const titles = (data.Page?.media ?? []).map(toDiscoverTitle)
    // `isAdult` does not catch every Ecchi-tagged title, so with the switch off the genre is the
    // second gate (owner, 2026-11-15). Filtering here keeps it true for every list at once.
    return request.filters.adult
      ? titles
      : titles.filter((title) => !isAdultGenre(title.genres))
  }

  function ttlFor(request: CatalogueRequest): number {
    if (request.op === 'genres') return GENRES_TTL_MS
    if (request.op === 'title') return TITLE_TTL_MS
    return LIST_TTL_MS
  }

  return {
    async run(request: CatalogueRequest): Promise<DiscoveryResult<CatalogueData>> {
      const key = JSON.stringify(request)
      const cached = cache.get(key)
      if (cached && cached.expires > now()) return success(cached.data)
      try {
        const data = await fetchFor(request)
        cache.set(key, { expires: now() + ttlFor(request), data })
        return success(data)
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'AniList could not be reached. Retry in a moment.'
        return failure('failed', message)
      }
    }
  }
}
