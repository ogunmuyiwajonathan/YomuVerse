import { CATALOGUE_PAGE_SIZE, FEATURED_FETCH_SIZE } from './catalogue'
import { applyFilters, matchesTerm } from './filters'
import type {
  CoverTone,
  DiscoverFilters,
  DiscoverOrigin,
  DiscoverTitle,
  DiscoveryProvider
} from './types'

/**
 * Fixture catalogue for `/dev/discover-fixture` only (FR-DSC-11).
 *
 * Every title here is invented and the covers are generated gradients from the app's own tokens —
 * no real manga title, cover, logo or link is shipped (SRS 8.3; the repo is already flagged for
 * real art). The dev route is the only consumer and it is unreachable from production navigation.
 *
 * The data is deliberately shaped like AniList's: a score of 0..100 or null, an `adult` flag, an
 * origin, genres and tags. Swapping in the real provider must therefore change no screen.
 */

const TONES: readonly CoverTone[] = ['accent', 'purple', 'teal', 'amber', 'rose', 'slate']

interface Row {
  readonly origin: DiscoverOrigin
  readonly genres: readonly string[]
  readonly tags?: readonly string[]
  readonly adult?: boolean
  readonly format: string
  readonly status: string
  readonly alt?: readonly string[]
}

const ROWS: readonly Row[] = [
  { origin: 'JP', genres: ['Action', 'Adventure'], format: 'Manga', status: 'Ongoing', alt: ['Sample One'] },
  { origin: 'JP', genres: ['Fantasy', 'Romance'], format: 'Manga', status: 'Ongoing' },
  { origin: 'KR', genres: ['Action', 'Fantasy'], format: 'Manhwa', status: 'Ongoing', alt: ['Sample Three: Second Wind'] },
  { origin: 'KR', genres: ['Drama', 'Romance'], format: 'Manhwa', status: 'Completed' },
  { origin: 'CN', genres: ['Action', 'Martial Arts'], format: 'Manhua', status: 'Ongoing' },
  { origin: 'CN', genres: ['Fantasy', 'Adventure'], format: 'Manhua', status: 'Hiatus' },
  { origin: 'JP', genres: ['Mystery', 'Thriller'], format: 'Manga', status: 'Completed' },
  { origin: 'JP', genres: ['Comedy', 'Slice of Life'], format: 'Manga', status: 'Ongoing', tags: ['School'] },
  { origin: 'KR', genres: ['Horror', 'Supernatural'], format: 'Manhwa', status: 'Ongoing' },
  { origin: 'JP', genres: ['Sports', 'Drama'], format: 'Manga', status: 'Ongoing' },
  { origin: 'JP', genres: ['Romance', 'Drama'], format: 'Manga', status: 'Ongoing', adult: true, tags: ['Mature'] },
  { origin: 'KR', genres: ['Action', 'Mystery'], format: 'Manhwa', status: 'Completed' },
  { origin: 'CN', genres: ['Fantasy', 'Romance'], format: 'Manhua', status: 'Ongoing' },
  { origin: 'JP', genres: ['Sci-Fi', 'Adventure'], format: 'Manga', status: 'Cancelled' },
  { origin: 'JP', genres: ['Slice of Life', 'Comedy'], format: 'Manga', status: 'Ongoing', alt: ['Sample Fifteen (Alt)'] },
  { origin: 'KR', genres: ['Fantasy', 'Action'], format: 'Manhwa', status: 'Ongoing' },
  { origin: 'CN', genres: ['Mystery', 'Supernatural'], format: 'Manhua', status: 'Completed' },
  { origin: 'JP', genres: ['Drama', 'Slice of Life'], format: 'Manga', status: 'Ongoing' },
  { origin: 'KR', genres: ['Romance', 'Comedy'], format: 'Manhwa', status: 'Ongoing' },
  { origin: 'JP', genres: ['Horror', 'Mystery'], format: 'Manga', status: 'Completed' },
  { origin: 'CN', genres: ['Action', 'Drama'], format: 'Manhua', status: 'Ongoing' },
  { origin: 'JP', genres: ['Fantasy', 'Sci-Fi'], format: 'Manga', status: 'Ongoing' },
  { origin: 'KR', genres: ['Thriller', 'Mystery'], format: 'Manhwa', status: 'Hiatus' },
  { origin: 'OTHER', genres: ['Adventure', 'Comedy'], format: 'One-shot', status: 'Completed' }
]

function buildTitle(row: Row, index: number): DiscoverTitle {
  const n = index + 1
  const rating = n % 5 === 0 ? null : 61 + ((n * 7) % 37)
  return {
    id: `fixture-${n}`,
    title: `Sample Title ${n}`,
    altTitles: row.alt ?? [`Sample Title ${n} (Alt)`],
    cover: { tone: TONES[index % TONES.length], glyph: String(n).padStart(2, '0') },
    rating,
    format: row.format,
    status: row.status,
    origin: row.origin,
    genres: row.genres,
    tags: row.tags ?? [],
    synopsis:
      `A sample synopsis for Sample Title ${n}. This text exists only in the developer ` +
      'fixture: it describes nothing real, and it is here so the info panel can be reviewed ' +
      'with a realistic amount of prose, a Read more control and a stable line count.',
    adult: row.adult === true,
    links: [{ label: 'Sample link', url: `https://example.com/sample-title-${n}` }]
  }
}

export const FIXTURE_TITLES: readonly DiscoverTitle[] = ROWS.map(buildTitle)

/**
 * The genre chip list: every genre the fixture rows actually use, once each, sorted. Derived from
 * the rows rather than typed twice, so a new row can never introduce a genre that the chips do not
 * offer or leave a chip that matches nothing. The test asserts `genres()` returns exactly this.
 */
export const FIXTURE_GENRES: readonly string[] = [
  ...new Set(ROWS.flatMap((row) => row.genres))
].sort((a, b) => a.localeCompare(b))

function score(title: DiscoverTitle): number {
  return title.rating ?? 0
}

function byRating(a: DiscoverTitle, b: DiscoverTitle): number {
  return score(b) - score(a)
}

/**
 * The fixture provider. `genres()` answers the chip row; every other method applies the current
 * filters, including the adult gate, so a demo cannot show a title the switch should hide.
 */
export function createFixtureProvider(titles: readonly DiscoverTitle[] = FIXTURE_TITLES): DiscoveryProvider {
  const visible = (filters: DiscoverFilters) => applyFilters(titles, filters)
  /** The fixture is smaller than one real page, so only page 1 has titles — which is the truth. */
  const pageOf = (list: readonly DiscoverTitle[], page = 1) =>
    list.slice((Math.max(page, 1) - 1) * CATALOGUE_PAGE_SIZE, Math.max(page, 1) * CATALOGUE_PAGE_SIZE)

  return {
    async genres() {
      return FIXTURE_GENRES
    },
    async featured(filters) {
      return visible(filters)
        .filter((title) => title.rating !== null)
        .sort(byRating)
        .slice(0, FEATURED_FETCH_SIZE)
    },
    async trending(filters, page) {
      // Deterministic "trending" order: a rotation, so it is visibly not the rating order.
      return pageOf(
        [...visible(filters)].sort(
          (a, b) => Number(a.id.slice(8)) % 7 - Number(b.id.slice(8)) % 7
        ),
        page
      )
    },
    async popular(filters, page) {
      return pageOf(
        [...visible(filters)].sort(
          (a, b) => score(b) * 2 - score(a) * 2 || a.title.localeCompare(b.title)
        ),
        page
      )
    },
    async topRated(filters, page) {
      return pageOf([...visible(filters)].sort(byRating), page)
    },
    async byGenre(genre, filters, page) {
      return pageOf(visible({ ...filters, genre }), page)
    },
    async byOrigin(origin, filters) {
      return visible({ ...filters, origin })
    },
    async search(term, filters) {
      return visible(filters).filter((title) => matchesTerm(title, term))
    },
    async title(id) {
      return titles.find((title) => title.id === id) ?? null
    }
  }
}
