/**
 * The genre rows under Discover's Top rated row (owner request, 2026-11-14).
 *
 * AniList returns its genres alphabetically, which would open the page on "Ecchi" and "Hentai".
 * The curated order below leads with the genres people actually browse, and any genre AniList adds
 * later still appears, alphabetically, after them — nothing is silently dropped.
 *
 * Adult-only genres (Hentai and Ecchi, shared with the filter rule) are removed while the 18+
 * switch is off. The catalogue query filters adult titles too, so this is the second half of the
 * same promise: the row must not even exist.
 */
import { ADULT_GENRES } from '@shared/discover/filters'

/** Browsing order; a genre missing from AniList is simply not rendered. */
const CURATED_ORDER = [
  'Action',
  'Adventure',
  'Comedy',
  'Drama',
  'Fantasy',
  'Romance',
  'Sci-Fi',
  'Slice of Life',
  'Supernatural',
  'Mystery',
  'Psychological',
  'Horror',
  'Sports',
  'Thriller'
]

export function orderGenres(genres: readonly string[], adult: boolean): string[] {
  const allowed = genres.filter((genre) => adult || !ADULT_GENRES.has(genre.toLowerCase()))
  const unique = [...new Set(allowed)]
  const rank = new Map(CURATED_ORDER.map((genre, index) => [genre, index]))

  return unique.sort((a, b) => {
    const ra = rank.get(a)
    const rb = rank.get(b)
    if (ra !== undefined && rb !== undefined) return ra - rb
    if (ra !== undefined) return -1
    if (rb !== undefined) return 1
    return a.localeCompare(b)
  })
}

/** A stable DOM id for a genre row, e.g. `discover-row-genre-slice-of-life`. */
export function genreRowId(genre: string): string {
  return `discover-row-genre-${genre
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}`
}
