/**
 * The Discover contract (FR-DSC-01..21) — pure data, no network, no DOM.
 *
 * The screen is built against these interfaces, never against AniList directly, so the fixture
 * provider on `/dev/discover-fixture` and the real main-process provider that lands later are
 * interchangeable (Stage 4.5, decision 11). Nothing in this tree may call AniList: requests are
 * the main process's job (CSP `connect-src` never includes anilist.co, D-28).
 *
 * Two interfaces, because the stage ships in two parts:
 * - {@link DiscoveryProvider} — the catalogue (search, featured, trending, popular, top rated).
 * - {@link SourceMatcher} — the LATER "Where to read it" check against installed sources
 *   (FR-DSC-19). It exists here so the demo can preview the panel without inventing a second
 *   data shape later.
 */

/** AniList's country of origin, reduced to the four chips the app offers (FR-DSC-05). */
export type DiscoverOrigin = 'JP' | 'KR' | 'CN' | 'OTHER'

export const ORIGIN_LABELS: Record<DiscoverOrigin, string> = {
  JP: 'Japan',
  KR: 'Korea',
  CN: 'China',
  OTHER: 'Other'
}

/**
 * Fixture cover art is generated, never a real cover (SRS 8.3, owner instruction): a gradient
 * built from the app's own colour tokens plus one glyph. The real provider will carry a cached
 * `data:` URL in the same slot, and the card component stays identical.
 */
export type CoverTone = 'accent' | 'purple' | 'teal' | 'amber' | 'rose' | 'slate'

export interface CoverArt {
  readonly tone: CoverTone
  readonly glyph: string
}

export interface DiscoverLink {
  readonly label: string
  readonly url: string
}

export interface DiscoverTitle {
  /** AniList id as a string once the real provider lands; a fixture key today. */
  readonly id: string
  readonly title: string
  /** Alternate titles the phase-2 source check searches with (FR-DSC-19). */
  readonly altTitles: readonly string[]
  readonly cover: CoverArt
  /** AniList's cover URL. The renderer turns it into a cached `data:` URL via `coverThumbnail`. */
  readonly coverUrl?: string | null
  /** AniList's own score, 0..100, or null when AniList has none. Never recomputed (FR-DSC-05). */
  readonly rating: number | null
  readonly format: string
  readonly status: string
  readonly origin: DiscoverOrigin
  readonly genres: readonly string[]
  readonly tags: readonly string[]
  readonly synopsis: string
  /** AniList's `isAdult`. Applies to Discover only; D-17/FR-NSFW-03 are untouched (FR-DSC-11). */
  readonly adult: boolean
  readonly links: readonly DiscoverLink[]
}

/** What the chips currently ask for. `genre: null` and `origin: 'ALL'` mean "no filter". */
export interface DiscoverFilters {
  readonly genre: string | null
  readonly origin: DiscoverOrigin | 'ALL'
  /** The existing Settings → Content switch (FR-DSC-21). Off hides `adult` titles entirely. */
  readonly adult: boolean
}

export const ALL_FILTERS: DiscoverFilters = { genre: null, origin: 'ALL', adult: false }

/**
 * The catalogue. Every method is async because the real implementation crosses IPC; the fixture
 * answers immediately. `byGenre` and `byOrigin` take the rest of the filters so the 18+ gate and
 * the other chip still apply — a genre search must never smuggle an adult title past the switch.
 */
export interface DiscoveryProvider {
  genres(): Promise<readonly string[]>
  featured(filters: DiscoverFilters): Promise<readonly DiscoverTitle[]>
  /** A 1-based page for listing screens; the rows omit it and get the first page. */
  trending(filters: DiscoverFilters, page?: number): Promise<readonly DiscoverTitle[]>
  popular(filters: DiscoverFilters, page?: number): Promise<readonly DiscoverTitle[]>
  topRated(filters: DiscoverFilters, page?: number): Promise<readonly DiscoverTitle[]>
  byGenre(
    genre: string,
    filters: DiscoverFilters,
    page?: number
  ): Promise<readonly DiscoverTitle[]>
  byOrigin(origin: DiscoverOrigin, filters: DiscoverFilters): Promise<readonly DiscoverTitle[]>
  search(term: string, filters: DiscoverFilters): Promise<readonly DiscoverTitle[]>
  /** One title for the title page (FR-DSC-16); null when AniList no longer has it. */
  title(id: string): Promise<DiscoverTitle | null>
}

/** One installed source's answer to "do you have this title?" (FR-DSC-19, phase 2). */
export interface SourceCandidate {
  readonly sourceId: string
  readonly sourceName: string
  /** The source's own key for the title — safe to store in the portable match record. */
  readonly sourceMangaKey: string
  /** The engine's numeric manga id, used to open that title's details page (FR-DSC-19). */
  readonly mangaId?: number
  readonly title: string
  readonly chapterCount: number
  /** The shared progress store's chapter, when the user has read this title here (FR-RDR-49). */
  readonly progressChapter: number | null
}

export type SourceCheckStatus = 'found' | 'not-found' | 'error'

export interface SourceMatchResult {
  readonly sourceId: string
  readonly sourceName: string
  readonly status: SourceCheckStatus
  readonly candidates: readonly SourceCandidate[]
  /** Set when `status === 'error'`, worded for the panel (never a raw exception). */
  readonly message?: string
}

/**
 * The phase-2 source check. Results arrive **source by source** through the callback so one slow
 * source never blocks the panel (FR-DSC-19): the panel renders each answer as it lands and the
 * remaining sources stay "Checking". An `AbortSignal` lets a closed panel cancel the rest.
 */
export interface SourceMatcher {
  checkSources(
    titles: readonly string[],
    onResult: (result: SourceMatchResult) => void,
    signal?: AbortSignal
  ): Promise<void>
}
