import type { CatalogueData, CatalogueFilters, CatalogueRequest } from '@shared/discover/catalogue'
import type { DiscoverFilters, DiscoverTitle, DiscoveryProvider } from '@shared/discover/types'
import type { DiscoveryResult } from '@shared/discovery'

declare global {
  interface Window {
    /** Dev-only: number of catalogue IPC calls this session (see `createCatalogueProvider`). */
    __yomuCatalogueCalls?: number
    /** Dev-only: calls in flight right now, and the largest number seen at once. */
    __yomuCatalogueInFlight?: number
    __yomuCatalogueMaxInFlight?: number
  }
}

/**
 * The renderer half of the real catalogue (FR-DSC-03/12): a `DiscoveryProvider` that sends one
 * validated request over IPC. No URL, no fetch and no AniList name appears in renderer code, so
 * the CSP stays exactly as it is and the fixture and the real provider are interchangeable.
 *
 * Failures are re-thrown as {@link CatalogueFailure} with the message main already worded for the
 * screen; Discover's shared `ErrorState` displays it and offers Retry.
 */
export class CatalogueFailure extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CatalogueFailure'
  }
}

function filtersOf(filters: DiscoverFilters): CatalogueFilters {
  return { adult: filters.adult, origin: filters.origin, genre: filters.genre }
}

function unwrap<T>(result: DiscoveryResult<CatalogueData>): T {
  if (!result.ok) throw new CatalogueFailure(result.error.message)
  return result.data as T
}

export function createCatalogueProvider(): DiscoveryProvider {
  const call = (request: CatalogueRequest) => {
    // Dev-only counters for the discovery evidence runs (`docs/evidence/…`); production builds
    // drop the branch, so nothing is logged or exposed in a shipped app.
    if (import.meta.env.DEV && typeof window !== 'undefined') {
      window.__yomuCatalogueCalls = (window.__yomuCatalogueCalls ?? 0) + 1
      const inFlight = (window.__yomuCatalogueInFlight ?? 0) + 1
      window.__yomuCatalogueInFlight = inFlight
      window.__yomuCatalogueMaxInFlight = Math.max(window.__yomuCatalogueMaxInFlight ?? 0, inFlight)
      const done = (): void => {
        window.__yomuCatalogueInFlight = Math.max(0, (window.__yomuCatalogueInFlight ?? 1) - 1)
      }
      return window.api.discoveryCatalogue(request).finally(done)
    }
    return window.api.discoveryCatalogue(request)
  }

  return {
    async genres() {
      return unwrap<readonly string[]>(await call({ op: 'genres' }))
    },
    async featured(filters) {
      return unwrap<readonly DiscoverTitle[]>(await call({ op: 'featured', filters: filtersOf(filters) }))
    },
    async trending(filters, page) {
      return unwrap<readonly DiscoverTitle[]>(
        await call({ op: 'trending', filters: filtersOf(filters), ...(page ? { page } : {}) })
      )
    },
    async popular(filters, page) {
      return unwrap<readonly DiscoverTitle[]>(
        await call({ op: 'popular', filters: filtersOf(filters), ...(page ? { page } : {}) })
      )
    },
    async topRated(filters, page) {
      return unwrap<readonly DiscoverTitle[]>(
        await call({ op: 'topRated', filters: filtersOf(filters), ...(page ? { page } : {}) })
      )
    },
    async byGenre(genre, filters, page) {
      return unwrap<readonly DiscoverTitle[]>(
        await call({
          op: 'popular',
          filters: { ...filtersOf(filters), genre },
          ...(page ? { page } : {})
        })
      )
    },
    async byOrigin(origin, filters) {
      return unwrap<readonly DiscoverTitle[]>(
        await call({ op: 'popular', filters: { ...filtersOf(filters), origin } })
      )
    },
    async search(term, filters) {
      return unwrap<readonly DiscoverTitle[]>(await call({ op: 'search', term, filters: filtersOf(filters) }))
    },
    async title(id) {
      return unwrap<DiscoverTitle | null>(await call({ op: 'title', id }))
    }
  }
}
