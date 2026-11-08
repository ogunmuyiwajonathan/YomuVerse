import type { DiscoverFilters, DiscoverTitle } from './types'

/**
 * The Discover filter rules (FR-DSC-05, FR-DSC-11) — pure, so the demo and the real provider agree without
 * either owning the behaviour.
 *
 * The adult rule is the one that must never drift: Discover trusts AniList's `isAdult` flag, and
 * with the existing Content switch off an adult title is *not requested and not rendered*
 * (FR-DSC-11). D-17/FR-NSFW-03 stay exactly as they are for engine data — this flag lives only
 * here.
 */

/** AniList title search needs at least three characters (FR-DSC-21). */
export const SEARCH_MIN_LENGTH = 3

/** Never a request per keystroke; the search settles for this long first (FR-DSC-21). */
export const SEARCH_DEBOUNCE_MS = 400

export function normalizeTerm(input: string): string {
  return input.trim().replace(/\s+/g, ' ')
}

/** False for empty or two-character terms — the screen keeps showing the rows it already has. */
export function shouldSearch(input: string): boolean {
  return normalizeTerm(input).length >= SEARCH_MIN_LENGTH
}

export function isVisible(title: DiscoverTitle, filters: DiscoverFilters): boolean {
  if (!filters.adult && title.adult) return false
  if (filters.genre !== null && !title.genres.includes(filters.genre)) return false
  if (filters.origin !== 'ALL' && title.origin !== filters.origin) return false
  return true
}

export function applyFilters(
  titles: readonly DiscoverTitle[],
  filters: DiscoverFilters
): DiscoverTitle[] {
  return titles.filter((title) => isVisible(title, filters))
}

/**
 * Cheapest possible title match for the search box over fixture data: lower-case containment on
 * the title, the alternate titles and the genres. The real provider sends AniList a search term;
 * the demo needs the same visible behaviour (rows narrow as you type) without a network call.
 */
export function matchesTerm(title: DiscoverTitle, input: string): boolean {
  const term = normalizeTerm(input).toLowerCase()
  if (term.length === 0) return true
  return (
    title.title.toLowerCase().includes(term) ||
    title.altTitles.some((alt) => alt.toLowerCase().includes(term)) ||
    title.genres.some((genre) => genre.toLowerCase().includes(term))
  )
}
