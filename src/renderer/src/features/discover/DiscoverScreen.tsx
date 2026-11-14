import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Search, Star } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'

import { EmptyState } from '@/components/EmptyState'
import { ErrorState } from '@/components/ErrorState'
import { Skeleton } from '@/components/Skeleton'
import offlineArt from '@/assets/offline.webp'
import { debounce } from '@shared/discover/debounce'
import { SEARCH_DEBOUNCE_MS, SEARCH_MIN_LENGTH, shouldSearch } from '@shared/discover/filters'
import { createFixtureProvider } from '@shared/discover/fixture'
import {
  ALL_FILTERS,
  ORIGIN_LABELS,
  type DiscoverFilters,
  type DiscoverOrigin,
  type DiscoverTitle,
  type DiscoveryProvider
} from '@shared/discover/types'

import { GeneratedCover } from './GeneratedCover'
import { DiscoverRail } from './DiscoverRail'

/**
 * The Discover tab body, built entirely against {@link DiscoveryProvider} (FR-DSC-12).
 *
 * Today it is rendered only by `/dev/discover-fixture` with the fixture provider, so every pixel
 * here is reviewable without a network call: the real main-process provider swaps in later and
 * changes no screen. Nothing in this file names a reading site, and the labels are AniList's own
 * (Trending / Popular / Top rated, "via AniList").
 */
export type DiscoverScenario = 'ready' | 'loading' | 'opt-in' | 'no-sources' | 'offline' | 'down'

export interface DiscoverScreenProps {
  provider?: DiscoveryProvider
  adult: boolean
  scenario?: DiscoverScenario
  onOptIn?: () => void
  onRetry?: () => void
  onAddSource?: () => void
  /** The dev demo keeps its own panel; production navigates to the title page instead. */
  onOpenTitle?: (title: DiscoverTitle) => void
  className?: string
}

interface Rows {
  readonly genres: readonly string[]
  readonly featured: readonly DiscoverTitle[]
  readonly trending: readonly DiscoverTitle[]
  readonly popular: readonly DiscoverTitle[]
  readonly top: readonly DiscoverTitle[]
}

const EMPTY_ROWS: Rows = { genres: [], featured: [], trending: [], popular: [], top: [] }

/** How long the hero holds a title before moving on. Paused on hover and on focus. */
const HERO_INTERVAL_MS = 6000

/**
 * `Discover` remembers its search text and chips while the user is on a title page and comes
 * back. Module scope (not localStorage) because it is a navigation detail, not a preference
 * (FR-UI-04 owns what is persisted); a reload legitimately starts clean.
 */
let sessionTerm = ''
let sessionFilters: DiscoverFilters = ALL_FILTERS

const ORIGIN_CHIPS: readonly (DiscoverOrigin | 'ALL')[] = ['ALL', 'JP', 'KR', 'CN']

export function DiscoverScreen({
  provider,
  adult,
  scenario = 'ready',
  onOptIn,
  onRetry,
  onAddSource,
  onOpenTitle,
  className = ''
}: DiscoverScreenProps) {
  const navigate = useNavigate()
  const catalogue = useMemo(() => provider ?? createFixtureProvider(), [provider])
  const [filters, setFilters] = useState<DiscoverFilters>(sessionFilters)
  const [term, setTerm] = useState(sessionTerm)
  const [settledTerm, setSettledTerm] = useState(sessionTerm)
  const [rows, setRows] = useState<Rows>(EMPTY_ROWS)
  const [results, setResults] = useState<readonly DiscoverTitle[]>([])
  const [loading, setLoading] = useState(true)
  const [failure, setFailure] = useState<unknown>(null)

  // A title page is a route, so leaving Discover unmounts it (FR-DSC-16, D-72). Keep the search
  // text and chips for the return trip; a reload legitimately starts clean.
  useEffect(() => {
    sessionTerm = term
  }, [term])
  useEffect(() => {
    sessionFilters = filters
  }, [filters])

  const open = useCallback(
    (title: DiscoverTitle) => {
      if (onOpenTitle) {
        onOpenTitle(title)
        return
      }
      sessionTerm = term
      sessionFilters = filters
      navigate(`/discover/${encodeURIComponent(title.id)}`, { state: { title } })
    },
    [navigate, onOpenTitle, term, filters]
  )

  // The 18+ switch is the existing Settings → Content setting, passed in by the shell. It is
  // merged at request time instead of copied into state, so flipping it can never leave the
  // filter state one render behind.
  const activeFilters = useMemo<DiscoverFilters>(() => ({ ...filters, adult }), [filters, adult])

  // Search settles for 400 ms and needs 3 characters; a short term leaves the rows alone.
  const settle = useMemo(() => debounce((value: string) => setSettledTerm(value), SEARCH_DEBOUNCE_MS), [])
  useEffect(() => () => settle.cancel(), [settle])

  const searching = shouldSearch(settledTerm)

  useEffect(() => {
    if (scenario === 'opt-in' || scenario === 'loading' || scenario === 'offline' || scenario === 'down') {
      return
    }
    let cancelled = false

    // No `setLoading(true)` here: the first paint starts in the loading state, and later filter
    // changes keep the previous rows on screen until the new ones arrive. A synchronous
    // setState in an effect body costs a cascading render (react-hooks/set-state-in-effect),
    // and a spinner that flashes between two ready rows is worse than no spinner at all.
    const run = async () => {
      try {
        if (searching) {
          const found = await catalogue.search(settledTerm, activeFilters)
          if (cancelled) return
          setFailure(null)
          setResults(found)
        } else {
          const [genres, featured, trending, popular, top] = await Promise.all([
            catalogue.genres(),
            activeFilters.genre === null ? catalogue.featured(activeFilters) : Promise.resolve([]),
            catalogue.trending(activeFilters),
            catalogue.popular(activeFilters),
            catalogue.topRated(activeFilters)
          ])
          if (cancelled) return
          setFailure(null)
          setRows({ genres, featured, trending, popular, top })
        }
        setLoading(false)
      } catch (error) {
        if (cancelled) return
        setFailure(error)
        setLoading(false)
      }
    }

    void run()
    return () => {
      cancelled = true
    }
  }, [catalogue, activeFilters, searching, settledTerm, scenario])

  const genreRow = filters.genre === null ? rows.trending : null

  if (scenario === 'offline') {
    return (
      <div data-testid="discover-offline" className={className}>
        <ErrorState
          title="You're offline"
          message="The catalogue can't be reached right now. Your library, downloads and sources still work."
          artwork={{ src: offlineArt, width: 920, height: 613 }}
          onRetry={onRetry}
        />
      </div>
    )
  }

  if (scenario === 'down') {
    return (
      <div data-testid="discover-down" className={className}>
        <ErrorState
          title="Discover isn't available right now"
          message="The catalogue didn't answer. Your sources, library and reading data are unaffected."
          onRetry={onRetry}
        />
      </div>
    )
  }

  if (scenario === 'opt-in') {
    return (
      <div data-testid="discover-opt-in" className={`px-6 py-10 ${className}`}>
        <div className="card mx-auto max-w-xl p-6 text-center">
          <h2 className="text-lg font-semibold">Discover uses AniList to list popular manga.</h2>
          <p className="mt-2 text-sm leading-6 text-text-muted">
            Turn it on to see what is trending, popular and top rated, with AniList's scores. Your
            search terms and IP address reach AniList; your library and reading history never do.
            You can turn it off in Settings → Content at any time.
          </p>
          <div className="mt-5 flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={onOptIn}
              className="hit-target btn-primary cursor-pointer rounded-pill px-4 text-sm font-semibold"
            >
              Turn on
            </button>
            <span className="text-xs text-text-subtle">Not now — Sources stays as it is today.</span>
          </div>
        </div>
      </div>
    )
  }

  const showHero = !searching && rows.featured.length > 0 && failure === null

  return (
    <div data-testid="discover-screen" className={`mx-auto flex w-full max-w-5xl flex-col gap-7 px-6 pt-2 pb-8 ${className}`}>
      {scenario === 'no-sources' ? <NoSourcesCard onAddSource={onAddSource} /> : null}

      {/* The hero leads the page; the search box and chips sit right under it (D-73). */}
      {showHero ? <HeroCarousel titles={rows.featured} onOpen={open} /> : null}

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative min-w-64 flex-1">
            <span className="sr-only">Search AniList titles</span>
            <Search
              className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-text-subtle"
              aria-hidden="true"
            />
            <input
              type="search"
              value={term}
              onChange={(event) => {
                setTerm(event.target.value)
                settle(event.target.value)
              }}
              placeholder="Search titles"
              data-testid="discover-search"
              className="hit-target w-full rounded-pill border border-border bg-surface-raised/70 pr-4 pl-10 text-sm shadow-sm placeholder:text-text-subtle focus:border-accent focus:bg-surface focus:outline-none"
            />
          </label>
          <p className="text-xs text-text-subtle">
            {term.length > 0 && term.trim().length < SEARCH_MIN_LENGTH
              ? `Type at least ${SEARCH_MIN_LENGTH} characters`
              : 'Powered by AniList'}
          </p>
        </div>

        {/* One compact filter block: origin, a divider, then genres. No visible scrollbars. */}
        <div className="flex flex-wrap items-center gap-2">
          <OriginChips
            value={filters.origin}
            onChange={(origin) => setFilters((current) => ({ ...current, origin }))}
          />
          <span aria-hidden="true" className="mx-1 h-4 w-px shrink-0 bg-border" />
          <ChipScroller label="Genres">
            <FilterChip
              active={filters.genre === null}
              onClick={() => setFilters((current) => ({ ...current, genre: null }))}
            >
              All
            </FilterChip>
            {rows.genres.map((genre) => (
              <FilterChip
                key={genre}
                active={filters.genre === genre}
                onClick={() => setFilters((current) => ({ ...current, genre }))}
              >
                {genre}
              </FilterChip>
            ))}
          </ChipScroller>
        </div>
      </div>

      {failure !== null ? (
        <ErrorState
          title="Discover didn't load"
          message="The catalogue didn't answer."
          cause={failure}
          onRetry={() => setSettledTerm((value) => `${value} `)}
        />
      ) : loading ? (
        <LoadingRows />
      ) : searching ? (
        <section aria-live="polite">
          {results.length === 0 ? (
            <EmptyState
              title="No matches"
              description={`Nothing matched “${settledTerm.trim()}”. Try a shorter word, or clear the filters.`}
              action={
                <button
                  type="button"
                  onClick={() => {
                    setTerm('')
                    setSettledTerm('')
                    setFilters(ALL_FILTERS)
                  }}
                  className="hit-target cursor-pointer rounded-pill border border-border px-4 text-sm text-text-muted hover:border-accent hover:text-text"
                >
                  Clear search
                </button>
              }
            />
          ) : (
            <Row heading={`Results for “${settledTerm.trim()}”`} titles={results} onOpen={open} />
          )}
        </section>
      ) : (
        <>
          {genreRow === null ? (
            <Row heading={`In ${filters.genre}`} titles={rows.popular} onOpen={open} />
          ) : (
            <>
              <Row heading="Trending now" titles={rows.trending} onOpen={open} />
              <Row heading="Popular" titles={rows.popular} onOpen={open} />
              <Row heading="Top rated" titles={rows.top} onOpen={open} />
            </>
          )}
        </>
      )}

      <p className="text-xs text-text-subtle">
        Ratings are AniList's, shown as they are. Some titles are licensed and absent from most
        sources.
      </p>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Pieces
// ---------------------------------------------------------------------------

function FilterChip({
  active,
  onClick,
  children
}: {
  active: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`hit-target shrink-0 cursor-pointer rounded-pill border px-3 text-xs whitespace-nowrap transition-colors ${
        active
          ? 'border-accent bg-accent/15 font-semibold text-accent'
          : 'border-border text-text-muted hover:border-accent hover:text-text'
      }`}
    >
      {children}
    </button>
  )
}

function OriginChips({
  value,
  onChange
}: {
  value: DiscoverOrigin | 'ALL'
  onChange: (next: DiscoverOrigin | 'ALL') => void
}) {
  return (
    <div className="flex shrink-0 gap-1.5" role="group" aria-label="Country of origin">
      {ORIGIN_CHIPS.map((origin) => (
        <FilterChip key={origin} active={value === origin} onClick={() => onChange(origin)}>
          {origin === 'ALL' ? 'All' : ORIGIN_LABELS[origin]}
        </FilterChip>
      ))}
    </div>
  )
}

/**
 * The chip strip. It is the same shared rail as the poster rows (D-73), with tighter spacing,
 * so drag, arrows, fades, keys and the hidden scrollbar behave identically everywhere.
 */
function ChipScroller({ label, children }: { label: string; children: ReactNode }) {
  return (
    <DiscoverRail label={label} gap="gap-1.5" className="flex-1 items-center py-0.5">
      {children}
    </DiscoverRail>
  )
}

/**
 * The hero carousel (D-73): the current title sits centre stage, its neighbours peek in at a
 * smaller scale, and the centre card carries the rating and the title. It advances on its own
 * after {@link HERO_INTERVAL_MS} and stops while the pointer or keyboard focus is inside, so a
 * title never moves out from under a reader who is about to click it.
 */
function HeroCarousel({
  titles,
  onOpen
}: {
  titles: readonly DiscoverTitle[]
  onOpen: (title: DiscoverTitle) => void
}) {
  const [active, setActive] = useState(0)
  const [paused, setPaused] = useState(false)
  const count = titles.length
  const index = Math.min(active, Math.max(0, count - 1))
  const current = titles[index]

  useEffect(() => {
    if (count < 2 || paused) return
    const timer = window.setInterval(() => setActive((value) => (value + 1) % count), HERO_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [count, paused])

  const move = useCallback(
    (step: number) => setActive((value) => (value + step + count) % count),
    [count]
  )

  if (!current) return null

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Featured titles"
      data-testid="discover-hero"
      className="relative"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      <div className="relative flex h-[300px] items-center justify-center overflow-hidden sm:h-[340px]">
        {/* Vignette so the peeking covers melt into the page instead of being cut off. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 z-30 w-20 bg-gradient-to-r from-bg to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 z-30 w-20 bg-gradient-to-l from-bg to-transparent"
        />

        {titles.map((title, position) => {
          const offset = position - index
          const distance = Math.abs(offset)
          if (distance > 3) return null
          const isCurrent = distance === 0
          return (
            <button
              key={title.id}
              type="button"
              onClick={() => (isCurrent ? onOpen(title) : setActive(position))}
              aria-current={isCurrent ? 'true' : undefined}
              aria-label={isCurrent ? `Open ${title.title}` : `Show ${title.title}`}
              data-testid={isCurrent ? 'discover-hero-card' : undefined}
              tabIndex={isCurrent ? 0 : -1}
              className="absolute cursor-pointer focus:outline-none"
              style={{
                transform: `translateX(${offset * 132}px) scale(${1 - distance * 0.13})`,
                zIndex: 20 - distance,
                opacity: distance > 2 ? 0 : 1 - distance * 0.18,
                transition: 'transform 420ms ease, opacity 420ms ease',
                pointerEvents: distance > 2 ? 'none' : 'auto'
              }}
            >
              <div
                className={`relative overflow-hidden rounded-card bg-surface shadow-2xl ring-1 ${
                  isCurrent ? 'ring-accent/40' : 'ring-border/60'
                }`}
              >
                <GeneratedCover
                  cover={title.cover}
                  url={title.coverUrl ?? null}
                  className="aspect-[2/3] w-[188px]"
                />
                {title.adult ? (
                  <span className="absolute top-2 left-2 rounded-pill bg-danger/90 px-1.5 py-0.5 text-[0.625rem] font-semibold text-white">
                    18+
                  </span>
                ) : null}
                {isCurrent ? (
                  <>
                    {title.rating !== null ? (
                      <span className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-pill bg-black/70 px-2 py-0.5 text-[0.6875rem] font-semibold text-white backdrop-blur">
                        <Star className="size-3 fill-current text-warning" aria-hidden="true" />
                        {title.rating}
                      </span>
                    ) : null}
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/70 to-transparent px-3 pt-8 pb-3 text-left">
                      <p className="line-clamp-2 text-sm leading-snug font-semibold text-white">
                        {title.title}
                      </p>
                      <p className="mt-0.5 text-[0.6875rem] text-white/70">
                        {title.format} · {title.status}
                      </p>
                    </div>
                  </>
                ) : null}
              </div>
            </button>
          )
        })}

        {count > 1 ? (
          <>
            <button
              type="button"
              aria-label="Previous featured title"
              onClick={() => move(-1)}
              className="absolute top-1/2 left-2 z-40 grid size-9 -translate-y-1/2 cursor-pointer place-items-center rounded-pill border border-border bg-surface/80 text-text-muted backdrop-blur transition-colors hover:border-accent hover:text-text"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              aria-label="Next featured title"
              onClick={() => move(1)}
              className="absolute top-1/2 right-2 z-40 grid size-9 -translate-y-1/2 cursor-pointer place-items-center rounded-pill border border-border bg-surface/80 text-text-muted backdrop-blur transition-colors hover:border-accent hover:text-text"
            >
              <ChevronRight className="size-4" />
            </button>
          </>
        ) : null}
      </div>

      {count > 1 ? (
        <div className="mt-2 flex items-center justify-center gap-1.5" role="group" aria-label="Featured titles">
          {titles.map((title, position) => (
            <button
              key={title.id}
              type="button"
              aria-label={`Show ${title.title}`}
              aria-current={position === index ? 'true' : undefined}
              onClick={() => setActive(position)}
              className={`h-1.5 cursor-pointer rounded-pill transition-all ${
                position === index ? 'w-5 bg-accent' : 'w-1.5 bg-border hover:bg-text-subtle'
              }`}
            />
          ))}
        </div>
      ) : null}
    </section>
  )
}

/**
 * One poster row. The shared Rail owns drag, arrows, fades, keys and the hidden scrollbar, so
 * every strip in Discover behaves identically (D-73).
 */
function Row({
  heading,
  titles,
  onOpen
}: {
  heading: string
  titles: readonly DiscoverTitle[]
  onOpen: (title: DiscoverTitle) => void
}) {
  if (titles.length === 0) return null

  return (
    <section className="min-w-0">
      <h2 className="mb-3 text-sm font-semibold tracking-wide text-text-muted uppercase">
        {heading}
      </h2>
      <DiscoverRail label={heading} snap>
        {titles.map((title) => (
          <TitleCard key={title.id} title={title} onOpen={onOpen} />
        ))}
      </DiscoverRail>
    </section>
  )
}

function TitleCard({
  title,
  onOpen
}: {
  title: DiscoverTitle
  onOpen: (title: DiscoverTitle) => void
}) {
  return (
    <button
      type="button"
      onClick={() => onOpen(title)}
      data-testid="discover-card"
      className="group relative w-[132px] shrink-0 cursor-pointer snap-start text-left focus:outline-none sm:w-[148px]"
    >
      <div className="relative transition-transform duration-200 group-hover:-translate-y-0.5 motion-reduce:transform-none">
        <GeneratedCover cover={title.cover} url={title.coverUrl ?? null} className="aspect-[2/3] w-full" />
        {title.adult ? (
          <span
            data-testid="adult-badge"
            className="absolute top-2 left-2 rounded-pill bg-danger/90 px-1.5 py-0.5 text-[0.625rem] font-semibold text-white"
          >
            18+
          </span>
        ) : null}
        {title.rating !== null ? (
          <span className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-pill bg-black/70 px-1.5 py-0.5 text-[0.625rem] font-semibold text-white backdrop-blur">
            <Star className="size-2.5 fill-current text-warning" aria-hidden="true" />
            {title.rating}
          </span>
        ) : null}
        <div className="absolute inset-x-0 bottom-0 flex translate-y-1 flex-col gap-1 overflow-hidden rounded-b-card bg-bg/90 p-2 opacity-0 transition-all group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100 motion-reduce:transition-none">
          <span className="rounded-pill bg-accent/20 py-1 text-center text-xs font-semibold text-accent">
            More info
          </span>
        </div>
      </div>
      <p className="mt-2 line-clamp-2 text-sm leading-snug font-medium">{title.title}</p>
      <p className="text-xs text-text-subtle">
        {title.format} · {title.status}
      </p>
    </button>
  )
}

function LoadingRows() {
  return (
    <div className="space-y-6" data-testid="discover-loading">
      <div className="flex items-center justify-center gap-3">
        <Skeleton width={188} height={282} radius="card" />
      </div>
      {[0, 1, 2].map((row) => (
        <div key={row}>
          <Skeleton width={120} height={14} radius="pill" className="mb-3" />
          <div className="flex gap-3">
            {[0, 1, 2, 3, 4, 5].map((card) => (
              <div key={card} className="w-[132px] shrink-0 space-y-2 sm:w-[148px]">
                <Skeleton height={216} radius="card" />
                <Skeleton width="80%" height={12} radius="pill" />
                <Skeleton width="50%" height={10} radius="pill" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

function NoSourcesCard({ onAddSource }: { onAddSource?: () => void }) {
  return (
    <div
      data-testid="discover-no-sources"
      className="card flex flex-wrap items-center justify-between gap-4 p-4"
    >
      <div>
        <h2 className="text-sm font-semibold">No sources installed yet</h2>
        <p className="mt-1 text-xs text-text-muted">
          Discover lists titles; reading needs a source. Add one in three steps:
        </p>
        <ol className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted">
          <li>1. Open Extensions</li>
          <li>2. Open Repos</li>
          <li>3. Add a repo, then install a source</li>
        </ol>
      </div>
      <Link
        to="/extensions"
        onClick={onAddSource}
        className="hit-target inline-flex items-center rounded-pill border border-border px-4 text-sm text-text-muted hover:border-accent hover:text-text"
      >
        Add extensions
      </Link>
    </div>
  )
}
