import { IDLE_ANSWER, type SearchAnswer } from '@shared/discover/search'
import type { DiscoverTitle } from '@shared/discover/types'

/**
 * What Discover is looking at above the fold: the chip list and the hero deck. Both come from the
 * same request, so a retry clears both together instead of leaving old titles under a new answer.
 */
export interface CatalogueRows {
  readonly genres: readonly string[]
  readonly featured: readonly DiscoverTitle[]
}

export const EMPTY_ROWS: CatalogueRows = { genres: [], featured: [] }

/**
 * Retry is a state transition, not just another effect pass (owner, 2026-12-01). Bumping the
 * attempt alone leaves the error panel on screen until the network answers, so a click looks like
 * it did nothing. Clearing the failure and setting `loading` paints the first-paint skeleton on
 * the very next frame, and clearing the rows keeps stale titles from flashing under it.
 *
 * Pure so the transition can be tested without a DOM or a network.
 */
export function catalogueRetry(attempt: number): {
  readonly failure: null
  readonly loading: true
  readonly rows: CatalogueRows
  readonly attempt: number
} {
  return { failure: null, loading: true, rows: EMPTY_ROWS, attempt: attempt + 1 }
}

/**
 * A failed search uses its own panel: putting its answer back to idle makes `searchView` report
 * *searching*, which is the spinner and the four poster placeholders. Earlier non-empty matches
 * stay on screen under their own term, so nothing disappears while the term is retried.
 */
export function searchRetry(attempt: number): {
  readonly searchAnswer: SearchAnswer
  readonly attempt: number
} {
  return { searchAnswer: IDLE_ANSWER, attempt: attempt + 1 }
}
