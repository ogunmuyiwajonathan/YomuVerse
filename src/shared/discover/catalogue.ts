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

export type CatalogueRequest =
  | { readonly op: 'genres' }
  | { readonly op: 'title'; readonly id: string }
  | { readonly op: 'search'; readonly term: string; readonly filters: CatalogueFilters }
  | {
      readonly op: 'featured' | 'trending' | 'popular' | 'topRated'
      readonly filters: CatalogueFilters
    }

/**
 * What a successful call can carry. The caller narrows by `op`; the union is deliberately small
 * so the preload bridge stays one typed channel instead of four near-identical ones.
 */
export type CatalogueData = readonly DiscoverTitle[] | readonly string[] | DiscoverTitle | null
