/**
 * The Discover catalogue request (FR-DSC-03/05/11/21) — the one shape the renderer sends to
 * the main process, and the only place AniList's name appears in a transport type.
 *
 * Nothing here performs a request: the renderer builds a request, main validates it and calls
 * AniList, and the answer comes back as a `DiscoveryResult` in the existing shape. Keeping the
 * request a discriminated union means an unknown `op` is a validation failure, not a silent
 * empty screen.
 */
import type { DiscoverOrigin, DiscoverTitle } from './types'

/** The chips, merged with the existing 18+ switch at request time (FR-DSC-11). */
export interface CatalogueFilters {
  readonly adult: boolean
  readonly origin: DiscoverOrigin | 'ALL'
  readonly genre: string | null
}

/**
 * Titles per catalogue page. Exported because the renderer needs it for one honest question:
 * "did this page come back full?" — a short page is the end of the list, and `See all` can stop
 * offering more instead of asking forever.
 */
export const CATALOGUE_PAGE_SIZE = 24

/**
 * How many titles the hero carousel shows (owner, 2026-11-15). Twenty is the whole story the
 * carousel tells; the row beneath it is a different twenty.
 */
export const HERO_SIZE = 20

/**
 * One AniList call fills both: the answer's first {@link HERO_SIZE} titles are the carousel, the
 * next {@link HERO_SIZE} are the "Trending now" row. AniList caps `perPage` at 50, so 40 is one
 * request, not two, and no title can appear in both lists.
 */
export const FEATURED_FETCH_SIZE = HERO_SIZE * 2

/**
 * Split one catalogue answer into the carousel and the row. Duplicate ids are dropped first (a
 * title can be returned twice when AniList's order is unstable), so the two lists never share a
 * title; a short answer simply yields a shorter row, never a second request.
 */
export function splitFeatured(titles: readonly DiscoverTitle[]): {
  readonly hero: readonly DiscoverTitle[]
  readonly trending: readonly DiscoverTitle[]
} {
  const seen = new Set<string>()
  const unique: DiscoverTitle[] = []
  for (const title of titles) {
    if (seen.has(title.id)) continue
    seen.add(title.id)
    unique.push(title)
  }
  return { hero: unique.slice(0, HERO_SIZE), trending: unique.slice(HERO_SIZE, FEATURED_FETCH_SIZE) }
}

export type CatalogueRequest =
  | { readonly op: 'genres' }
  | { readonly op: 'title'; readonly id: string }
  | { readonly op: 'search'; readonly term: string; readonly filters: CatalogueFilters }
  | {
      readonly op: 'featured' | 'trending' | 'popular' | 'topRated'
      readonly filters: CatalogueFilters
      /** 1-based page for the paged rows; absent means the first page. */
      readonly page?: number
    }

/**
 * What a successful call can carry. The caller narrows by `op`; the union is deliberately small
 * so the preload bridge stays one typed channel instead of four near-identical ones.
 */
export type CatalogueData = readonly DiscoverTitle[] | readonly string[] | DiscoverTitle | null
