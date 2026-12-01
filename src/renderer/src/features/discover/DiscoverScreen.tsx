import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Loader2, Search, Star } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'

import { EmptyState } from '@/components/EmptyState'
import { ErrorState } from '@/components/ErrorState'
import { Skeleton } from '@/components/Skeleton'
import offlineArt from '@/assets/offline.webp'
import { debounce } from '@shared/discover/debounce'
import {
  SEARCH_DEBOUNCE_MS,
  SEARCH_MIN_LENGTH,
  normalizeTerm,
  shouldSearch
} from '@shared/discover/filters'
import { splitFeatured } from '@shared/discover/catalogue'
import {
  IDLE_ANSWER,
  keptMatchesLabel,
  matchesHeading,
  searchView,
  searchingLabel,
  type SearchAnswer,
  type SearchMatches,
  type SearchView
} from '@shared/discover/search'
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
import { allTargetHref, type AllTarget } from './allTitles'
import { DiscoverRail } from './DiscoverRail'
import { genreRowId, orderGenres } from './genreRows'
import { createLimiter } from './lazyQueue'
import { EMPTY_ROWS, catalogueRetry, searchRetry, type CatalogueRows as Rows } from './retryState'
import { scoreOutOfTen, scoreOutOfTenLabel } from '@/lib/score'
import { ROW_HEADING_CLASS, SEE_ALL_LINK_CLASS, seeAllAriaLabel } from './rowHeading'
import { TITLE_CARD_ART_PX, TITLE_CARD_WIDTH_PX, TitleCard } from './TitleCard'
import {
  HERO_CARD_PX,
  HERO_STEP_PX,
  HERO_VISIBLE_RADIUS,
  heroDepthRank,
  heroIndex,
  heroOpacityAt,
  heroRotateY,
  heroScaleAt,
  heroTranslateZ,
  heroTitles,
  heroWindow,
  heroDragVelocity,
  heroFlingDone,
  heroFlingFrame,
  heroSnapTarget,
  HERO_DRAG_CLICK_WINDOW_MS,
  heroClickSuppressed,
  isHeroMounted,
  isHeroVisible,
  visibleRadius,
  wrapOffset
} from './carousel'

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

/**
 * `Discover` remembers its search text and chips while the user is on a title page and comes
 * back. Module scope (not localStorage) because it is a navigation detail, not a preference
 * (FR-UI-04 owns what is persisted); a reload legitimately starts clean.
 */
let sessionTerm = ''
let sessionFilters: DiscoverFilters = ALL_FILTERS

const ORIGIN_CHIPS: readonly (DiscoverOrigin | 'ALL')[] = ['ALL', 'JP', 'KR', 'CN']
/** Where Discover remembers its scroll position across `See all` and title pages. */
const DISCOVER_SCROLL_KEY = 'yomu:discover-scroll'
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
  const rootRef = useRef<HTMLDivElement | null>(null)
  const [filters, setFilters] = useState<DiscoverFilters>(sessionFilters)
  const [term, setTerm] = useState(sessionTerm)
  const [settledTerm, setSettledTerm] = useState(sessionTerm)
  const [rows, setRows] = useState<Rows>(EMPTY_ROWS)
  const [searchAnswer, setSearchAnswer] = useState<SearchAnswer>(IDLE_ANSWER)
  const [searchMatches, setSearchMatches] = useState<SearchMatches | null>(null)
  const [loading, setLoading] = useState(true)
  const [failure, setFailure] = useState<unknown>(null)
  /** Bumped by Retry: the effect re-runs without touching the term or the chips. */
  const [attempt, setAttempt] = useState(0)

  // A title page is a route, so leaving Discover unmounts it (FR-DSC-16, D-72). Keep the search
  // text and chips for the return trip; a reload legitimately starts clean.
  useEffect(() => {
    sessionTerm = term
  }, [term])
  useEffect(() => {
    sessionFilters = filters
  }, [filters])

  /**
   * The rows can be twenty screens tall, and both `See all` and a title page unmount this screen.
   * Remember the frame's scroll position so Back returns to the same row instead of the top of
   * the page. It is saved at the moment of the click (`rememberScroll`): by the time the next
   * screen has replaced this one, the scroller is already shorter and `scrollTop` has clamped to
   * a value that means nothing.
   *
   * Restoring is not one assignment. The rows below the hero arrive lazily, so at mount the frame
   * is a few hundred pixels tall and the stored position clamps to the skeleton — and then grows
   * past it as rows land, leaving the page at the bottom. Re-apply the position as the content
   * grows (scrolling towards it is also what loads the rows in between), and stop as soon as the
   * frame can hold it, or as soon as the user takes over.
   */
  useEffect(() => {
    const scroller = rootRef.current?.closest('[data-browse-scroller]')
    const content = rootRef.current
    if (!(scroller instanceof HTMLElement) || content === null) return
    let saved = 0
    try {
      saved = Number(window.sessionStorage.getItem(DISCOVER_SCROLL_KEY))
    } catch {
      return
    }
    if (!Number.isFinite(saved) || saved <= 0) return

    const release = (): void => {
      observer.disconnect()
      window.removeEventListener('wheel', release)
      window.removeEventListener('touchstart', release)
      window.removeEventListener('keydown', release)
    }
    const apply = (): void => {
      const max = scroller.scrollHeight - scroller.clientHeight
      scroller.scrollTop = Math.min(saved, max)
      if (max >= saved) release()
    }

    const observer = new ResizeObserver(apply)
    observer.observe(content)
    window.addEventListener('wheel', release, { passive: true })
    window.addEventListener('touchstart', release, { passive: true })
    window.addEventListener('keydown', release)
    apply()
    return release
  }, [])

  const rememberScroll = useCallback(() => {
    const scroller = rootRef.current?.closest('[data-browse-scroller]')
    if (!(scroller instanceof HTMLElement)) return
    try {
      window.sessionStorage.setItem(DISCOVER_SCROLL_KEY, String(scroller.scrollTop))
    } catch {
      // Same as above.
    }
  }, [])

  const open = useCallback(
    (title: DiscoverTitle) => {
      if (onOpenTitle) {
        onOpenTitle(title)
        return
      }
      sessionTerm = term
      sessionFilters = filters
      rememberScroll()
      navigate(`/discover/${encodeURIComponent(title.id)}`, {
        // The catalogue tab, named, so Back cannot land on Sources by accident.
        state: { title, from: '/browse?tab=discover' }
      })
    },
    [navigate, onOpenTitle, term, filters, rememberScroll]
  )

  // The 18+ switch is the existing Settings → Content setting, passed in by the shell. It is
  // merged at request time instead of copied into state, so flipping it can never leave the
  // filter state one render behind.
  const activeFilters = useMemo<DiscoverFilters>(() => ({ ...filters, adult }), [filters, adult])

  // One answer, two lists: the carousel takes the first twenty titles and the row under it takes
  // the next twenty, so no title is shown twice (owner, 2026-11-15).
  const heroSplit = useMemo(() => splitFeatured(rows.featured), [rows.featured])

  // Poster rows below the fold share one gate: at most two catalogue requests are in flight, so
  // a fast scroll can never open six at once (FR-DSC-13). The gate lives above the rows so
  // remounting a row (filter change) does not reset it.
  const limiter = useMemo(() => createLimiter(2), [])
  const schedule = useCallback(<T,>(task: () => Promise<T>) => limiter.run(task), [limiter])
  // The row under the carousel is the second half of the same answer, so no title can be in both
  // and the screen asks AniList once (owner, 2026-11-15). A short answer falls back to the row's
  // own request instead of showing an empty strip.
  const loadTrending = useCallback(
    () =>
      heroSplit.trending.length > 0
        ? Promise.resolve(heroSplit.trending)
        : catalogue.trending(activeFilters),
    [heroSplit, catalogue, activeFilters]
  )
  const loadPopular = useCallback(() => catalogue.popular(activeFilters), [catalogue, activeFilters])
  const loadTop = useCallback(() => catalogue.topRated(activeFilters), [catalogue, activeFilters])
  const loadGenre = useCallback(
    (genre: string) => () => catalogue.byGenre(genre, activeFilters),
    [catalogue, activeFilters]
  )
  // A filter change remounts the rows, which drops their loaded pages and their observers.
  const rowKey = `${filters.genre ?? ''}|${filters.origin}|${adult}`

  // Genre rows and genre chips read one list, so a genre can never appear in one and not the
  // other, and 18+ off removes the row as well as the adult titles inside it.
  const genreList = useMemo(() => orderGenres(rows.genres, adult), [rows.genres, adult])
  // One stable loader per genre. `loadGenre(name)` returns a fresh closure, and a changing `load`
  // prop would re-run a row's effect — observer, request, render, new closure: a request loop.
  const genreLoaders = useMemo(
    () => new Map(genreList.map((name) => [name, () => catalogue.byGenre(name, activeFilters)])),
    [genreList, catalogue, activeFilters]
  )
  // `See all` carries the country chip so the list screen opens on the same filter.
  const seeAllHref = useCallback(
    (target: AllTarget) => allTargetHref(target, filters.origin),
    [filters.origin]
  )

  // Search settles for 400 ms and needs 3 characters; a short term leaves the rows alone.
  const settle = useMemo(() => debounce((value: string) => setSettledTerm(value), SEARCH_DEBOUNCE_MS), [])
  useEffect(() => () => settle.cancel(), [settle])

  const searching = shouldSearch(settledTerm)
  const searchTerm = searching ? normalizeTerm(settledTerm) : null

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
          const term = normalizeTerm(settledTerm)
          try {
            const found = await catalogue.search(term, activeFilters)
            if (cancelled) return
            // The answer carries its term, so a late reply for an older term can never be
            // shown under the term the reader has since typed.
            setSearchAnswer({ kind: 'ready', term, results: found })
            if (found.length > 0) setSearchMatches({ term, results: found })
          } catch (error) {
            if (cancelled) return
            setSearchAnswer({ kind: 'failed', term, error })
          }
          setLoading(false)
          return
        }
        // Only what is above the fold ships on first paint: the chip list and the hero. Every
        // poster row below asks for itself when it comes near the viewport (D-73), so opening
        // Discover costs two requests instead of five.
        const [genres, featured] = await Promise.all([
          catalogue.genres(),
          activeFilters.genre === null ? catalogue.featured(activeFilters) : Promise.resolve([])
        ])
        if (cancelled) return
        setFailure(null)
        setRows({ genres, featured })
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
  }, [catalogue, activeFilters, searching, settledTerm, scenario, attempt])

  const view = searchView({ term: searchTerm, answer: searchAnswer, matches: searchMatches })

  /**
   * Catalogue retry paints the skeleton the moment the click lands; search retry puts the answer
   * back to idle so the existing searching panel shows its spinner and placeholders. Both keep
   * the term and the chips exactly where the reader left them.
   */
  const retryCatalogue = useCallback(() => {
    const next = catalogueRetry(attempt)
    setFailure(next.failure)
    setLoading(next.loading)
    setRows(next.rows)
    setAttempt(next.attempt)
  }, [attempt])

  const retrySearch = useCallback(() => {
    const next = searchRetry(attempt)
    setSearchAnswer(next.searchAnswer)
    setAttempt(next.attempt)
  }, [attempt])

  const genre = filters.genre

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

  const showHero = !searching && heroSplit.hero.length > 0 && failure === null

  return (
    <div
      ref={rootRef}
      data-testid="discover-screen"
      className={`mx-auto flex w-full max-w-5xl flex-col gap-7 px-6 pt-2 pb-8 ${className}`}
    >
      {scenario === 'no-sources' ? <NoSourcesCard onAddSource={onAddSource} /> : null}

      {/* The hero leads the page; the search box and chips sit right under it (D-73). */}
      {showHero ? <HeroCarousel titles={heroSplit.hero} onOpen={open} /> : null}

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
            {genreList.map((genre) => (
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

      {view.kind !== 'idle' ? (
        <SearchPanel
          view={view}
          onRetry={retrySearch}
          onClear={() => {
            setTerm('')
            setSettledTerm('')
            setFilters(ALL_FILTERS)
          }}
          onOpen={open}
        />
      ) : failure !== null ? (
        <ErrorState
          title="Discover didn't load"
          message="The catalogue didn't answer."
          cause={failure}
          onRetry={retryCatalogue}
        />
      ) : loading ? (
        <LoadingRows />
      ) : (
        <>
          {genre === null ? (
            <>
              <LazyRow
                key={`trending-${rowKey}`}
                testId="discover-row-trending"
                heading="Trending now"
                load={loadTrending}
                schedule={schedule}
                onOpen={open}
                seeAllHref={seeAllHref({ kind: 'list', list: 'trending' })}
                onSeeAll={rememberScroll}
              />
              <LazyRow
                key={`popular-${rowKey}`}
                testId="discover-row-popular"
                heading="Popular"
                load={loadPopular}
                schedule={schedule}
                onOpen={open}
                seeAllHref={seeAllHref({ kind: 'list', list: 'popular' })}
                onSeeAll={rememberScroll}
              />
              <LazyRow
                key={`top-${rowKey}`}
                testId="discover-row-top"
                heading="Top rated"
                load={loadTop}
                schedule={schedule}
                onOpen={open}
                seeAllHref={seeAllHref({ kind: 'list', list: 'topRated' })}
                onSeeAll={rememberScroll}
              />
              {/* One row per genre after the three ranked rows (owner request, 2026-11-14). Each
                  one still asks for itself when it comes near the viewport, so the page grows to
                  twenty-two rows without opening twenty-two requests. */}
              {genreList.map((name) => {
                const load = genreLoaders.get(name)
                if (!load) return null
                return (
                  <LazyRow
                    key={`${genreRowId(name)}-${rowKey}`}
                    testId={genreRowId(name)}
                    heading={`In ${name}`}
                    load={load}
                    schedule={schedule}
                    onOpen={open}
                    seeAllHref={seeAllHref({ kind: 'genre', genre: name })}
                    onSeeAll={rememberScroll}
                  />
                )
              })}
            </>
          ) : (
            <LazyRow
              key={`genre-${rowKey}`}
              testId="discover-row-genre"
              heading={`In ${genre}`}
              load={loadGenre(genre)}
              schedule={schedule}
              onOpen={open}
              seeAllHref={seeAllHref({ kind: 'genre', genre })}
              onSeeAll={rememberScroll}
            />
          )}
        </>
      )}

      <p className="text-xs text-text-subtle">
        Scores are AniList's average, out of ten. Some titles are licensed and absent from most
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
 * The hero coverflow wheel (D-73, owner 2026-11-15 and 2026-12-01): twenty titles in an endless
 * loop, nine mounted, and a continuous fractional position so a drag moves every visible card in
 * real time. Release adds momentum with exponential decay, then a spring locks onto the nearest
 * card. A tap under 5 px still opens the title; a drag suppresses the click.
 */
function HeroCarousel({
  titles: allTitles,
  onOpen
}: {
  titles: readonly DiscoverTitle[]
  onOpen: (title: DiscoverTitle) => void
}) {
  const titles = heroTitles(allTitles)
  const count = titles.length
  const [position, setPosition] = useState(0)
  const positionRef = useRef(0)
  const [dragging, setDragging] = useState(false)
  const suppressClickUntil = useRef(0)
  const rafRef = useRef(0)
  const dragRef = useRef<{
    pointerId: number
    startX: number
    lastX: number
    lastT: number
    velocity: number
    startPos: number
    moved: number
  } | null>(null)
  const reduceMotion = useMemo(
    () =>
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    []
  )
  const rounded = Math.round(position)
  const index = heroIndex(rounded, count)
  const current = titles[index]

  const [width, setWidth] = useState(0)
  const frameRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const frame = frameRef.current
    if (!frame || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width ?? 0
      setWidth((value) => (Math.abs(value - next) < 1 ? value : next))
    })
    observer.observe(frame)
    return () => observer.disconnect()
  }, [])
  const radius = width > 0 ? visibleRadius(width) : HERO_VISIBLE_RADIUS

  const setPos = useCallback((value: number): void => {
    positionRef.current = value
    setPosition(value)
  }, [])
  const cancelAnim = useCallback((): void => {
    if (rafRef.current !== 0) cancelAnimationFrame(rafRef.current)
    rafRef.current = 0
  }, [])
  useEffect(() => () => cancelAnim(), [cancelAnim])

  /** Crisp ease-out lock onto a card, used by arrows, taps and the end of momentum. */
  const springTo = useCallback(
    (target: number): void => {
      cancelAnim()
      if (reduceMotion) {
        setPos(target)
        return
      }
      const from = positionRef.current
      const started = performance.now()
      const tick = (now: number): void => {
        const t = Math.min(1, (now - started) / 340)
        const eased = 1 - (1 - t) ** 3
        setPos(from + (target - from) * eased)
        if (t < 1) rafRef.current = requestAnimationFrame(tick)
        else {
          rafRef.current = 0
          setPos(target)
        }
      }
      rafRef.current = requestAnimationFrame(tick)
    },
    [cancelAnim, reduceMotion, setPos]
  )

  /** A flick keeps spinning with exponential deceleration, then locks onto a card. */
  const spin = useCallback(
    (velocity: number): void => {
      cancelAnim()
      if (reduceMotion || heroFlingDone(velocity)) {
        springTo(heroSnapTarget(positionRef.current))
        return
      }
      let last = performance.now()
      let v = velocity
      const tick = (now: number): void => {
        const frame = heroFlingFrame(positionRef.current, v, now - last)
        last = now
        v = frame.velocity
        setPos(frame.position)
        if (!heroFlingDone(v)) rafRef.current = requestAnimationFrame(tick)
        else {
          rafRef.current = 0
          springTo(heroSnapTarget(frame.position))
        }
      }
      rafRef.current = requestAnimationFrame(tick)
    },
    [cancelAnim, reduceMotion, setPos, springTo]
  )

  const move = useCallback(
    (step: number) => springTo(heroSnapTarget(positionRef.current) + step),
    [springTo]
  )

  const onPointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    cancelAnim()
    const now = performance.now()
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      lastX: event.clientX,
      lastT: now,
      velocity: 0,
      startPos: positionRef.current,
      moved: 0
    }
    // Capture keeps the drag alive when the pointer leaves the frame. It can throw for a pointer
    // that is already gone, and losing the drag is worse than losing the capture.
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      /* the drag still works inside the frame */
    }
    suppressClickUntil.current = 0
    setDragging(true)
  }, [cancelAnim])

  const onPointerMove = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (drag === null || drag.pointerId !== event.pointerId) return
    const now = performance.now()
    const dx = event.clientX - drag.lastX
    const dt = Math.max(1, now - drag.lastT)
    drag.velocity = heroDragVelocity(dx, dt)
    drag.moved = Math.max(drag.moved, Math.abs(event.clientX - drag.startX))
    drag.lastX = event.clientX
    drag.lastT = now
    setPos(drag.startPos - (event.clientX - drag.startX) / HERO_STEP_PX)
  }, [setPos])

  const onPointerUp = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (drag === null || drag.pointerId !== event.pointerId) return
    dragRef.current = null
    setDragging(false)
    if (drag.moved >= 5) {
      // The click that follows this drag may arrive a frame later; swallow it for a short window.
      suppressClickUntil.current = performance.now() + HERO_DRAG_CLICK_WINDOW_MS
      spin(drag.velocity)
    } else {
      suppressClickUntil.current = 0
      springTo(heroSnapTarget(positionRef.current))
    }
  }, [spin, springTo])

  if (!current) return null
  const mounted = heroWindow(rounded, count)
  const offsets = mounted.map((cardPosition) => wrapOffset(cardPosition, position, count))
  // Integer ranks keep the wheel a physical deck at every fractional position, not just on snap.
  const depths = heroDepthRank(offsets)

  return (
    <section
      aria-roledescription="carousel"
      aria-label={`Featured titles, ${count} titles`}
      data-testid="discover-hero"
      data-hero-count={count}
      data-hero-position={position}
      data-hero-mounted={mounted.length}
      className="relative focus-visible:outline-none"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft') { event.preventDefault(); move(-1) }
        if (event.key === 'ArrowRight') { event.preventDefault(); move(1) }
      }}
    >
      <div
        ref={frameRef}
        data-testid="discover-hero-frame"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className={`relative flex h-80 touch-pan-y select-none items-center justify-center overflow-hidden sm:h-90 ${
          dragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
        style={{ perspective: '900px' }}
      >
        <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 z-30 w-20 bg-linear-to-r from-bg to-transparent" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 z-30 w-20 bg-linear-to-l from-bg to-transparent" />

        {mounted.map((cardPosition, cardIndex) => {
          const title = titles[cardPosition]
          if (!title) return null
          const offset = offsets[cardIndex]!
          const distance = Math.abs(offset)
          if (!isHeroMounted(distance)) return null
          const isCurrent = distance < 0.5
          const visible = isHeroVisible(distance, radius)
          const score = scoreOutOfTen(title.rating)
          return (
            <button
              key={title.id}
              type="button"
              draggable={false}
              onClick={() => {
                if (heroClickSuppressed(performance.now(), suppressClickUntil.current)) return
                if (isCurrent) onOpen(title)
                else springTo(rounded + offset)
              }}
              aria-current={isCurrent ? 'true' : undefined}
              aria-label={isCurrent ? title.title : `Show ${title.title}`}
              aria-hidden={visible ? undefined : true}
              title={title.title}
              data-testid={isCurrent ? 'discover-hero-card' : 'discover-hero-side'}
              tabIndex={isCurrent ? 0 : -1}
              className="absolute cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              style={{
                width: HERO_CARD_PX,
                transform: `translateX(${offset * HERO_STEP_PX}px) translateZ(${heroTranslateZ(offset)}px) rotateY(${heroRotateY(offset)}deg) scale(${heroScaleAt(offset)})`,
                zIndex: depths[cardIndex],
                opacity: visible ? heroOpacityAt(offset) : 0,
                transition: reduceMotion ? 'none' : 'opacity 160ms ease-out',
                pointerEvents: visible ? 'auto' : 'none'
              }}
            >
              <div
                className={`relative overflow-hidden rounded-card bg-surface shadow-2xl ring-1 ${
                  isCurrent ? 'ring-accent/40' : 'ring-border/60'
                }`}
                style={{ filter: `brightness(${Math.max(0.65, 1 - distance * 0.09).toFixed(2)})` }}
              >
                <GeneratedCover cover={title.cover} url={title.coverUrl ?? null} className="aspect-2/3 w-full" />
                {title.adult ? (
                  <span className="absolute top-2 left-2 rounded-pill bg-danger/90 px-1.5 py-0.5 text-[0.625rem] font-semibold text-white">18+</span>
                ) : null}
                {isCurrent ? (
                  <>
                    {score !== null ? (
                      <span
                        data-testid="discover-hero-rating"
                        title={scoreOutOfTenLabel(title.rating) ?? undefined}
                        className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-pill bg-black/70 px-2 py-0.5 text-[0.6875rem] font-semibold text-white backdrop-blur"
                      >
                        <Star className="size-3 fill-current text-warning" aria-hidden="true" />
                        {score}
                      </span>
                    ) : null}
                    <div className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/95 via-black/70 to-transparent px-3 pt-8 pb-3 text-left">
                      <p className="line-clamp-2 text-sm leading-snug font-semibold text-white">{title.title}</p>
                      <p className="mt-0.5 text-[0.6875rem] text-white/70">{title.format} · {title.status}</p>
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
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => move(-1)}
              className="absolute top-1/2 left-2 z-40 grid size-9 -translate-y-1/2 cursor-pointer place-items-center rounded-pill border border-border bg-surface/80 text-text-muted backdrop-blur transition-colors hover:border-accent hover:text-text"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              aria-label="Next featured title"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => move(1)}
              className="absolute top-1/2 right-2 z-40 grid size-9 -translate-y-1/2 cursor-pointer place-items-center rounded-pill border border-border bg-surface/80 text-text-muted backdrop-blur transition-colors hover:border-accent hover:text-text"
            >
              <ChevronRight className="size-4" />
            </button>
          </>
        ) : null}
      </div>
    </section>
  )
}
/**
 * The search area, and the one rule it exists for: **a term that has not been answered is never
 * reported as empty** (FR-DSC-21).
 *
 * AniList can take seconds — a busy minute took twelve — so the screen says `Searching AniList for
 * “overgeared”…` for as long as that is true, and only prints *No matches* when the engine has
 * actually answered with nothing. If an earlier search already has results, they stay up under
 * their own heading while the new one runs, so nothing on screen belongs to a term it did not
 * answer.
 */
function SearchPanel({
  view,
  onRetry,
  onClear,
  onOpen
}: {
  view: Exclude<SearchView, { kind: 'idle' }>
  onRetry: () => void
  onClear: () => void
  onOpen: (title: DiscoverTitle) => void
}) {
  if (view.kind === 'searching') {
    return (
      <section
        aria-live="polite"
        aria-busy="true"
        data-testid="discover-searching"
        className="space-y-5"
      >
        <p role="status" className="flex items-center gap-2 text-sm text-text-muted">
          <Loader2 className="size-4 animate-spin text-accent" aria-hidden="true" />
          {searchingLabel(view.term)}
        </p>
        {view.matches !== null ? (
          <>
            <Row
              heading={matchesHeading(view.matches.term)}
              titles={view.matches.results}
              onOpen={onOpen}
            />
            <p className="text-xs text-text-subtle">{keptMatchesLabel(view.matches.term)}</p>
          </>
        ) : (
          <div
            aria-hidden="true"
            data-testid="discover-searching-placeholders"
            className="flex gap-5"
          >
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} style={{ width: TITLE_CARD_WIDTH_PX }} className="shrink-0">
                <Skeleton className="aspect-2/3 w-full" height="auto" radius="card" />
                <Skeleton className="mt-3 w-4/5" height={12} />
                <Skeleton className="mt-2 w-2/5" height={10} />
              </div>
            ))}
          </div>
        )}
      </section>
    )
  }

  if (view.kind === 'failed') {
    return (
      <ErrorState
        title="Search didn't finish"
        message={`AniList didn't answer for “${view.term}”. Nothing was lost — try again.`}
        cause={view.error}
        onRetry={onRetry}
      />
    )
  }

  if (view.kind === 'empty') {
    return (
      <EmptyState
        title="No matches"
        description={`Nothing matched “${view.term}”. Try a shorter word, or clear the filters.`}
        action={
          <button
            type="button"
            onClick={onClear}
            className="hit-target cursor-pointer rounded-pill border border-border px-4 text-sm text-text-muted hover:border-accent hover:text-text"
          >
            Clear search
          </button>
        }
      />
    )
  }

  return (
    <section aria-live="polite" data-testid="discover-results">
      <Row heading={matchesHeading(view.term)} titles={view.results} onOpen={onOpen} />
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

/**
 * One poster row that stays empty until it is near the viewport, then asks the catalogue for its
 * own page of titles. Observers, not a page-length effect: Discover opens with two requests, and
 * a row only costs one when the reader actually reaches it (FR-DSC-13). Requests pass through
 * the shared limiter, so a fast scroll runs at most two at a time.
 */
function LazyRow({
  heading,
  testId,
  load,
  schedule,
  onOpen,
  seeAllHref,
  onSeeAll
}: {
  heading: string
  testId: string
  load: () => Promise<readonly DiscoverTitle[]>
  schedule: <T>(task: () => Promise<T>) => Promise<T>
  onOpen: (title: DiscoverTitle) => void
  /** `See all` is a page, not an expansion: the rows below must never move. */
  seeAllHref: string
  /** Remember the scroll position before the page unmounts this screen. */
  onSeeAll: () => void
}) {
  const host = useRef<HTMLElement | null>(null)
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [titles, setTitles] = useState<readonly DiscoverTitle[]>([])
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const element = host.current
    if (!element) return
    let cancelled = false

    const start = () => {
      setStatus('loading')
      void schedule(load).then(
        (found) => {
          if (cancelled) return
          setTitles(found)
          setStatus('ready')
        },
        () => {
          if (cancelled) return
          setStatus('error')
        }
      )
    }

    if (typeof IntersectionObserver === 'undefined') {
      // No observer (an old engine or a test): load at once, asynchronously so the effect never
      // triggers a cascading synchronous render.
      void Promise.resolve().then(start)
      return () => {
        cancelled = true
      }
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        observer.disconnect()
        start()
      },
      // Start a little before the row is actually on screen, so the covers are usually there
      // by the time the reader arrives.
      { rootMargin: '320px 0px' }
    )
    observer.observe(element)
    return () => {
      cancelled = true
      observer.disconnect()
    }
  }, [load, schedule, attempt])

  if (status === 'ready' && titles.length === 0) return null

  return (
    <section ref={host} data-testid={testId} aria-busy={status === 'loading'} className="min-w-0">
      {/*
        The heading and its link share one centred axis and a stable 32 px row (the link's own hit
        target), so the row is exactly as tall whether the link is hovered or not. The link is
        `inline-flex` + `items-center` so its tint wraps the word with equal padding above and
        below; a bare `min-height` on a blockified flex item left the text at the top and painted
        the tint 16 px below it (owner report, 2026-11-15).
      */}
      <div className={ROW_HEADING_CLASS}>
        <h2 className="text-sm font-semibold tracking-wide text-text-muted uppercase">{heading}</h2>
        {status === 'ready' && titles.length > 0 ? (
          <Link
            to={seeAllHref}
            onClick={onSeeAll}
            aria-label={seeAllAriaLabel(heading)}
            className={SEE_ALL_LINK_CLASS}
          >
            See all
          </Link>
        ) : null}
      </div>

      {status === 'idle' || status === 'loading' ? <RowSkeleton /> : null}

      {status === 'error' ? (
        <p className="flex items-center gap-3 text-sm text-text-muted">
          This row didn't load.
          <button
            type="button"
            onClick={() => setAttempt((value) => value + 1)}
            className="cursor-pointer font-semibold text-accent hover:underline"
          >
            Try again
          </button>
        </p>
      ) : null}

      {status === 'ready' ? (
        <DiscoverRail label={heading} snap>
          {titles.map((title) => (
            <TitleCard key={title.id} title={title} onOpen={onOpen} />
          ))}
        </DiscoverRail>
      ) : null}
    </section>
  )
}

/**
 * The row's own waiting shape, measured off the real card: the same 140 px poster, the same 210 px
 * art, a two-line title and one meta line, inside the same `py-2` strip — 273 px of card either
 * way, so the row below never moves when the covers arrive (CLS target ≤ 0.05).
 */
function RowSkeleton() {
  return (
    <div className="flex gap-3 py-2" aria-hidden="true" data-testid="row-skeleton">
      {[0, 1, 2, 3, 4, 5].map((card) => (
        <div key={card} className="shrink-0" style={{ width: TITLE_CARD_WIDTH_PX }}>
          <Skeleton width={TITLE_CARD_WIDTH_PX} height={TITLE_CARD_ART_PX} radius="card" />
          <div className="mt-2">
            <Skeleton width="92%" height={19.25} radius="pill" />
            <Skeleton width="64%" height={19.25} radius="pill" />
          </div>
          <Skeleton width="46%" height={16} radius="pill" />
        </div>
      ))}
    </div>
  )
}

export function LoadingRows() {
  return (
    <div data-testid="discover-loading" aria-busy="true" className="space-y-6">
      <p role="status" className="sr-only">Loading the catalogue…</p>
      <div className="flex h-80 items-center justify-center sm:h-90">
        <Skeleton width={HERO_CARD_PX} height={HERO_CARD_PX * 1.5} radius="card" />
      </div>
      {[0, 1, 2].map((row) => (
        <div key={row}>
          <Skeleton width={120} height={14} radius="pill" className="mb-3" />
          <RowSkeleton />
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
