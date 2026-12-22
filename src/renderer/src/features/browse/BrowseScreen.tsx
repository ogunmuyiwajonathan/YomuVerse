import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type RefObject,
  type UIEvent
} from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { useVirtualizer } from '@tanstack/react-virtual'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import {
  Compass,
  Filter,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  List,
  LoaderCircle
} from 'lucide-react'

import { ENGINE_BOOT_TIMEOUT_MS, FEATURE_DISCOVER, SCREEN_LOAD_TIMEOUT_MS } from '@shared/config'
import type { BrowseTab } from '@shared/uiPrefs'
import type {
  BrowseKind,
  BrowseManga,
  BrowsePage,
  BrowseRequest,
  DiscoveryResult,
  DiscoverySource,
  SourceFilter
} from '@shared/discovery'
import { buildFilterChanges, countActiveFilters, isFilterControl, isVisibleUnderAdult, nextBrowsePage } from '@shared/discovery'
import { EmptyState } from '@/components/EmptyState'
import { ErrorState } from '@/components/ErrorState'
import { MangaCover } from '@/components/MangaCover'
import { PageBanner } from '@/components/PageBanner'
import { ScreenHeader } from '@/components/ScreenHeader'
import { ToolbarButton } from '@/components/ToolbarButton'
import { SelectMenu } from '@/components/SelectMenu'
import { notifyTourAction, TOUR_ACTION_STEPS } from '@/features/tour/actionBridge'
import { BackToTop } from '@/components/BackToTop'
import { scrollToTop, useBackToTop } from '@/lib/backToTop'
import { TimeoutBoundary } from '@/components/TimeoutBoundary'
import { WindowBar } from '@/components/WindowBar'
import { DiscoverAllTitles } from '@/features/discover/DiscoverAllTitles'
import { DiscoverScreen } from '@/features/discover/DiscoverScreen'
import { parseAllOrigin, parseAllTarget } from '@/features/discover/allTitles'
import { createCatalogueProvider } from '@/features/discover/catalogueProvider'
import { useEngineStatus } from '@/lib/useEngineStatus'
import { describeFailure, reportFailure } from '@/lib/errors'
import { sourceStillInstalled } from '@/lib/sourceStillInstalled'
import { useViewPref } from '@/lib/useViewPref'
import { useViewportWidth } from '@/lib/useViewportWidth'
import { takeDiscoverSearch } from '@shared/discover/handoff'
import { useSettings } from '@/store/settings'
import { readBrowseMemory, writeBrowseMemory } from './browseMemory'
import { BrowseSkeleton } from './BrowseSkeleton'
import { BrowseTabs } from './BrowseTabs'
import {
  initialGroups,
  loadingGroup,
  runGlobalSearch,
  type GlobalSearchGroup,
  type GlobalSearchGroups,
  type GlobalSearchTarget
} from './globalSearch'

/** Filter values are primitives, strings or `{index, ascending}` objects, so a value compare is enough. */
function sameFilterValues(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  const keys = Object.keys(a)
  if (keys.length !== Object.keys(b).length) return false
  return keys.every((key) => JSON.stringify(a[key]) === JSON.stringify(b[key]))
}

/** How long the search box waits after the last keystroke before asking the source. */
const SEARCH_DEBOUNCE_MS = 400

/** Where the sources list remembers its scroll position, so Back from a title lands on the same row. */
const SOURCES_SCROLL_KEY = 'yomu:sources-scroll'

function readSavedScroll(): number | null {
  try {
    const saved = Number(window.sessionStorage.getItem(SOURCES_SCROLL_KEY))
    return Number.isFinite(saved) && saved > 0 ? saved : null
  } catch {
    return null
  }
}

function saveScroll(top: number): void {
  try {
    window.sessionStorage.setItem(SOURCES_SCROLL_KEY, String(Math.round(top)))
  } catch {
    // A scroll position is not worth failing the screen over.
  }
}

/**
 * Save the list's position at the moment a title is opened. Scroll events alone are not enough:
 * by the time the next screen has shortened the pane the position has already clamped, so the
 * value is taken here, while the list still has its full height.
 */
function rememberListScroll(): void {
  const scroller = document.querySelector('[data-browse-scroller]')
  if (scroller instanceof HTMLElement) saveScroll(scroller.scrollTop)
}

/** Stage 2: Browse / search / latest for one source (FR-BRW-01..05). */
export function BrowseScreen() {
  const api = window.api
  const navigate = useNavigate()

  // FR-BRW-01: the chosen source is a preference, not component state - leaving Browse and
  // coming back (or relaunching) must land on the same source. The registry stores '' for
  // "no explicit choice" so the first installed source stays the default.
  const [storedSourceId, setStoredSourceId] = useViewPref('browseSource')
  const sourceId = storedSourceId === '' ? null : storedSourceId
  const [kind, setKind] = useViewPref('browseKind')
  const [mode, setMode] = useViewPref('browseView')
  // FR-DSC-01 / D-68: Discover | Sources. The registry remembers the last tab; `sources` is the
  // default, so a profile that has never seen Discover lands on today's screen.
  //
  // The tab is also in the URL (`?tab=sources`), because a title page has to be able to name the
  // tab it was opened from: Back returns to Discover on that tab (owner, 2026-11-15). A missing
  // parameter falls back to the remembered preference, so every old link still works.
  const [storedBrowseTab, setStoredBrowseTab] = useViewPref('browseTab')
  const [searchParams, setSearchParams] = useSearchParams()
  /**
   * FR-BRW-06/10: "All sources" is a place, not a preference, so it rides in the URL beside the
   * tab — Back from a title returns to it — and is deliberately never written to settings. The
   * stored default therefore stays the last-used single source on first run and after a restart.
   */
  const scopeParam = searchParams.get('scope')
  const allSources = scopeParam === 'all'
  const setAllSources = useCallback(
    (next: boolean) => {
      setSearchParams(
        (current) => {
          const params = new URLSearchParams(current)
          if (next) params.set('scope', 'all')
          else params.delete('scope')
          return params
        },
        { replace: true }
      )
    },
    [setSearchParams]
  )
  /** One-shot: the palette's "Search all sources" asks Browse to focus the query box (FR-BRW-10). */
  const focusParam = searchParams.get('focus')
  const tabParam = searchParams.get('tab')
  const browseTab: BrowseTab =
    tabParam === 'discover' || tabParam === 'sources'
      ? tabParam
      : // `?view=all` is the catalogue's See-all page, so it always belongs to the catalogue.
        searchParams.get('view') === 'all'
        ? 'discover'
        : storedBrowseTab
  const setBrowseTab = useCallback(
    (next: BrowseTab) => {
      setStoredBrowseTab(next)
      // `replace`: a tab is a place, not a step — Back should leave Browse, not replay tab changes.
      // Leaving the See-all page for the other tab also drops its list, which belongs to Catalogue.
      setSearchParams(
        (current) => {
          const params = new URLSearchParams(current)
          params.set('tab', next)
          params.delete('view')
          params.delete('list')
          params.delete('genre')
          return params
        },
        { replace: true }
      )
    },
    [setStoredBrowseTab, setSearchParams]
  )
  const showAdultContent = useSettings((state) => state.showAdultContent)
  const discoveryEnabled = useSettings((state) => state.discoveryEnabled)
  const setDiscoveryEnabled = useSettings((state) => state.setDiscoveryEnabled)
  const discoverProvider = useMemo(() => createCatalogueProvider(), [])
  // Where the reader was when they opened a title: page, search text and the filter form.
  const remembered = useMemo(() => readBrowseMemory(), [])
  /**
   * FR-DSC-17: Discover's "Find in my sources" hands a title over through
   * `@shared/discover/handoff` — a typed search is transient (FR-UI-04), so it must not be
   * written to `settings.json`. Read once on mount; the tab and mode arrive as view prefs.
   */
  const handoffQuery = useMemo(() => takeDiscoverSearch(), [])
  /**
   * Both the search box and the filter panel are forms, not live controls. `query` and
   * `filterValues` are what the page on screen was asked for; the drafts are what the user is
   * editing. Typing a title must not fire a request per keystroke, and a filter pick must not
   * refetch twenty cards the user is still choosing.
   */
  const [query, setQuery] = useState(() => handoffQuery ?? remembered?.query ?? '')
  const [queryDraft, setQueryDraft] = useState(() => handoffQuery ?? remembered?.query ?? '')
  const [page, setPage] = useState(1)
  const [filterValues, setFilterValues] = useState<Record<string, unknown>>(
    remembered?.filterValues ?? {}
  )
  const [filterDraft, setFilterDraft] = useState<Record<string, unknown>>(
    remembered?.filterValues ?? {}
  )
  const [filtersOpen, setFiltersOpen] = useState(remembered?.filtersOpen ?? false)
  /**
   * FR-BRW-03 allows pagination or infinite scroll, so the user picks: `pages` asks for one page
   * at a time and steps with Prev/Next, `auto` appends the next page as the list nears its end.
   * It is a preference like the view mode, not transient state.
   */
  const [paging, setPaging] = useViewPref('browsePaging')
  /** The results area is the virtualizer's viewport: this screen scrolls its own pane, not the window. */
  const scrollRef = useRef<HTMLDivElement>(null)
  /** True while we are writing the saved position back, so our own writes are not saved again. */
  const restoringScroll = useRef(false)
  const sentinelRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const [listWidth, setListWidth] = useState(0)
  /**
   * Distance from the top of the scrolled pane to the first row. The virtualizer positions rows
   * from a zero origin, so without this it would draw them underneath the toolbar.
   */
  const [listOffset, setListOffset] = useState(0)
  /**
   * The grid's column count follows the app window (2 / 3 / 4), so the virtualizer needs the same
   * number the CSS is using, plus the width of a column to estimate a row's height.
   * useViewportWidth re-measures on maximize/restore/zoom too — a plain resize listener can be
   * skipped there, leaving the columns stuck at the small-window count (owner, 2026-12-14).
   */
  const viewportWidth = useViewportWidth()
  /**
   * FR-BRW-06: the fan-out's answer, one row per source, keyed by source id. The keying is what
   * makes the states independent — a slow or failed source writes into its own slot and cannot
   * touch the others, and a retry rewrites exactly one.
   */
  const [groups, setGroups] = useState<GlobalSearchGroups>({})
  /**
   * Which run each group is waiting on. An answer whose stamp no longer matches has been
   * superseded (a new query, a Refresh, a source that left the list) and is dropped instead of
   * overwriting what is on screen. The stamp is per group, so retrying one never freezes another.
   */
  const groupStamp = useRef(new Map<string, number>())
  const stampSeq = useRef(0)
  /** The query box the palette's "Search all sources" asks for (FR-BRW-10). */
  const searchInputRef = useRef<HTMLInputElement>(null)

  const handleScroll = useCallback((event: UIEvent<HTMLDivElement>) => {
    const element = event.currentTarget
    // Remember the position while scrolling, not on unmount: by the time a title page replaces
    // this screen the pane is already shorter and `scrollTop` has clamped to a value that means
    // nothing. A pane that can no longer scroll at all is mid-teardown, so it may not overwrite
    // what the last real screen left behind.
    if (!restoringScroll.current && element.scrollHeight > element.clientHeight + 8) {
      saveScroll(element.scrollTop)
    }
  }, [])

  /**
   * Come back to the row a title was opened from. The list is built page by page, so at mount the
   * pane is usually too short to hold the saved position: re-apply it frame by frame while the
   * pages land, and stop as soon as it fits or the reader takes over by scrolling themselves.
   * Bounded, because a saved position from a longer list may never fit again.
   */
  useEffect(() => {
    if (browseTab !== 'sources') return
    const saved = readSavedScroll()
    const scroller = scrollRef.current
    if (saved === null || scroller === null) return

    restoringScroll.current = true
    let frame = 0
    const deadline = window.performance.now() + 4000
    const release = (): void => {
      restoringScroll.current = false
      window.removeEventListener('wheel', release)
      window.removeEventListener('touchstart', release)
      window.removeEventListener('keydown', release)
    }
    const apply = (): void => {
      const max = scroller.scrollHeight - scroller.clientHeight
      scroller.scrollTop = Math.min(saved, max)
      if (max >= saved || window.performance.now() > deadline) {
        release()
        return
      }
      frame = window.requestAnimationFrame(apply)
    }
    window.addEventListener('wheel', release, { passive: true })
    window.addEventListener('touchstart', release, { passive: true })
    window.addEventListener('keydown', release)
    apply()
    return () => {
      window.cancelAnimationFrame(frame)
      release()
    }
  }, [browseTab])

  useEffect(() => {
    writeBrowseMemory({ page, query, filterValues, filtersOpen })
  }, [page, query, filterValues, filtersOpen])

  const sources = useQuery<DiscoveryResult<readonly DiscoverySource[]>>({
    queryKey: ['browse', 'sources'],
    queryFn: () => api.discoverySources(),
    retry: false
  })

  const view = sources.data
  const sourcesOk = view?.ok === true
  const sourceList: readonly DiscoverySource[] = sourcesOk ? view.data : []

  /**
   * Who the global fan-out asks (FR-BRW-06 / FR-NSFW): every installed source, minus the adult
   * ones while the setting is off. The picker still lists them — a single source is the owner's
   * explicit choice — but a search across *all* of them must not reach one they cannot see.
   */
  const searchTargets = useMemo<GlobalSearchTarget[]>(
    () =>
      sourceList
        .filter((entry) => isVisibleUnderAdult(entry.contentWarning, showAdultContent))
        .map((entry) => ({ id: entry.id, name: entry.name })),
    [sourceList, showAdultContent]
  )

  /**
   * The stored id is a wish, not a fact: the extension behind it can be uninstalled while Browse
   * still remembers it, and the id survives in settings. Resolving it against the list the engine
   * just answered with keeps the dropdown honest and the query runnable; a dead id falls back to
   * the first source and is reported once, below.
   */
  const resolved = useMemo(() => {
    if (!sourcesOk) return { source: undefined as DiscoverySource | undefined, removed: false }
    const wanted = sourceId === null ? undefined : sourceList.find((s) => s.id === sourceId)
    if (wanted) return { source: wanted, removed: false }
    return { source: sourceList[0], removed: sourceId !== null && sourceList.length > 0 }
  }, [sourcesOk, sourceList, sourceId])
  const source = resolved.source

  // Why the source changed under the user's feet, shown once above the toolbar.
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!resolved.removed || resolved.source === undefined) return
    // Clearing the preference ('' means "the first installed source") rather than repointing it:
    // the dead id must not come back after the next launch.
    setStoredSourceId('')
    setNotice(`The source you were browsing was removed; switched to ${resolved.source.name}.`)
  }, [resolved, setStoredSourceId])

  // Reset page whenever the source/kind/query changes.
  const resetPage = useCallback(() => setPage(1), [])

  /** The panel's Filter button: what the user picked becomes what the page asks for. */
  const applyFilters = useCallback(() => {
    setFilterValues(filterDraft)
    setFiltersOpen(false)
    resetPage()
  }, [filterDraft, resetPage])

  /** Reset clears the draft and the applied set together, so "Reset" never leaves half a filter. */
  const resetFilters = useCallback(() => {
    setFilterDraft({})
    setFilterValues({})
    setFiltersOpen(false)
    resetPage()
  }, [resetPage])

  /**
   * The panel edits a draft, so closing it keeps the edits for the next open. The draft is reset
   * only when it has been applied, cleared, or the source changed underneath it.
   */
  const toggleFilters = useCallback(() => setFiltersOpen((open) => !open), [])

  /**
   * FR-BRW-06/10: "All sources" is the fan-out's scope. Entering it is a search, so it also puts
   * the kind on Search — once, here — which leaves Popular and Latest clickable afterwards: they
   * then decide what every source is asked for instead of being disabled by the mode.
   */
  const toggleAllSources = useCallback(() => {
    const next = !allSources
    setAllSources(next)
    if (next) setKind('SEARCH')
  }, [allSources, setAllSources, setKind])

  const submitSearch = useCallback(
    (event: FormEvent) => {
      event.preventDefault()
      setQuery(queryDraft.trim())
      resetPage()
    },
    [queryDraft, resetPage]
  )

  /**
   * Search fires on its own once typing settles, like Recent's filter. The button and Enter still
   * submit immediately; they only exist because people expect them. Remote sources are the reason
   * for the wait: one keystroke is a whole round trip.
   */
  useEffect(() => {
    if (kind !== 'SEARCH') return undefined
    const next = queryDraft.trim()
    // Already committed (or committed by the button a moment ago): nothing to ask for.
    if (next === query) return undefined
    const timer = window.setTimeout(() => {
      setQuery(next)
      resetPage()
    }, SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [kind, queryDraft, query, resetPage])

  /** One page request; both paging modes ask for exactly the same shape. */
  const requestFor = useCallback(
    (pageNumber: number): BrowseRequest | null => {
      if (!source) return null
      const filters = buildFilterChanges(source.filters, filterValues as never)
      return {
        sourceId: source.id,
        kind,
        page: pageNumber,
        ...(kind === 'SEARCH' ? { query: query.trim() || undefined } : {}),
        ...(filters.length > 0 ? { filters } : {})
      }
    },
    [source, kind, query, filterValues]
  )

  /**
   * Pages mode: one request per page, kept under its own key so Prev/Next can return to a page
   * that is already in the cache instead of asking again.
   */
  const pages = useQuery<DiscoveryResult<BrowsePage>>({
    queryKey: ['browse', 'page', source?.id ?? null, kind, query, page, JSON.stringify(filterValues)],
    queryFn: async () => {
      const request = requestFor(page)
      if (request === null) throw new Error('Choose a source first.')
      return api.discoveryBrowse(request)
    },
    enabled: sourcesOk && Boolean(source) && paging === 'pages' && !allSources,
    retry: false
  })

  /**
   * Auto mode: the same request, but every answer carries the number of the page after it. The
   * key has no page in it — the whole growing list is one cached result.
   */
  const auto = useInfiniteQuery<DiscoveryResult<BrowsePage>>({
    queryKey: ['browse', 'auto', source?.id ?? null, kind, query, JSON.stringify(filterValues)],
    queryFn: async ({ pageParam }) => {
      const request = requestFor(Number(pageParam))
      if (request === null) throw new Error('Choose a source first.')
      return api.discoveryBrowse(request)
    },
    initialPageParam: 1,
    getNextPageParam: (last) => nextBrowsePage(last),
    enabled: sourcesOk && Boolean(source) && paging === 'auto' && !allSources,
    retry: false
  })

  const autoPages = paging === 'auto' ? (auto.data?.pages ?? []) : []
  const autoMangas = autoPages.flatMap((result) => (result.ok ? result.data.mangas : []))
  const autoLast = autoPages.length > 0 ? autoPages[autoPages.length - 1] : undefined
  /** A failed page ends the chain: nothing is retried behind the user's back. */
  const autoNextFailed = autoLast !== undefined && !autoLast.ok
  const autoHasNext = autoLast !== undefined && autoLast.ok && autoLast.data.hasNextPage

  const pageData = paging === 'pages' ? pages.data : autoPages[0]
  const pageOk = pageData?.ok === true
  const mangas: readonly BrowseManga[] =
    paging === 'pages'
      ? pageData?.ok === true
        ? pageData.data.mangas
        : []
      : autoMangas
  const hasNext =
    paging === 'pages'
      ? pageData?.ok === true
        ? pageData.data.hasNextPage
        : false
      : autoHasNext

  /**
   * Retry asks the live list first. A failed page may have failed because its source's extension
   * is gone, and re-sending that request only produces the same answer (and another engine stack
   * trace). The list is fetched again, the source resolved against it, and the page retried only
   * when that resolution is the source already on screen — a different one arrives by its query
   * key changing, so nothing is fetched twice.
   */
  const retryPage = useCallback(async () => {
    const next = await sources.refetch()
    if (next.data?.ok !== true) return
    const stillInstalled = sourceId !== null && sourceStillInstalled(next.data, sourceId) === true
    const target = stillInstalled ? sourceId : next.data.data[0]?.id
    if (target === undefined || target !== source?.id) return
    if (paging === 'pages') await pages.refetch()
    else await auto.refetch()
  }, [sources, sourceId, source, pages, auto, paging])

  /**
   * One global fan-out run over `targets` (FR-BRW-06). `reset` starts a fresh one: every group
   * goes back to loading. Without it — the Retry on a single group — only the groups passed in
   * are touched, which is what keeps one source's failure off everyone else's rows.
   */
  const runSearch = useCallback(
    (targets: readonly GlobalSearchTarget[], reset: boolean) => {
      // An empty query would ask every installed source for nothing; the box says what to do.
      if (kind === 'SEARCH' && query.trim() === '') {
        if (reset) setGroups({})
        return
      }
      if (reset) setGroups(initialGroups(targets))
      const stamps = new Map<string, number>()
      for (const target of targets) {
        const stamp = ++stampSeq.current
        stamps.set(target.id, stamp)
        groupStamp.current.set(target.id, stamp)
        if (!reset) setGroups((current) => ({ ...current, [target.id]: loadingGroup(target.id) }))
      }
      void runGlobalSearch(
        targets,
        (target) =>
          api.discoveryBrowse({
            sourceId: target.id,
            kind,
            page: 1,
            ...(kind === 'SEARCH' ? { query: query.trim() } : {})
          }),
        (group) => {
          // Superseded: a newer run owns this group now, so the late answer is not shown.
          if (groupStamp.current.get(group.sourceId) !== stamps.get(group.sourceId)) return
          if (group.status === 'error') reportFailure('browse:global-search', group.error)
          setGroups((current) => ({ ...current, [group.sourceId]: group }))
        }
      )
    },
    [api, kind, query]
  )

  /** FR-BRW-06: Retry re-runs the one group it belongs to, and nothing else. */
  const retryGroup = useCallback(
    (target: GlobalSearchTarget) => runSearch([target], false),
    [runSearch]
  )

  /** TopBar Refresh: the catalogue, then the mode that is actually on screen. */
  const refreshActive = useCallback(async () => {
    // All sources re-asks every source in the same order. The list of sources itself is refreshed
    // when Browse mounts and when the engine comes back, so there is nothing to wait for here.
    if (allSources) {
      runSearch(searchTargets, true)
      return
    }
    await sources.refetch()
    // No source on screen means the page query is disabled: refetching it would run its
    // query function with nothing to ask (it throws "Choose a source first." and the error
    // would take the whole screen). When a source appears, its query key changes and it
    // fetches on its own.
    if (source === undefined) return
    if (paging === 'pages') await pages.refetch()
    else await auto.refetch()
  }, [allSources, runSearch, searchTargets, sources, source, pages, auto, paging])

  /** The next page is only ever fetched from the end of the list, once per answer. */
  const loadMore = useCallback(() => {
    if (!autoHasNext || auto.isFetchingNextPage) return
    void auto.fetchNextPage()
  }, [autoHasNext, auto])

  /**
   * FR-BRW-06: the fan-out itself. One run per (scope, kind, committed query, source list). Each
   * run gives every group its own loading row and then lets the sources settle on their own
   * schedules — no group waits on another, and nothing is retried behind the owner's back.
   */
  useEffect(() => {
    if (!allSources) return undefined
    runSearch(searchTargets, true)
  }, [allSources, searchTargets, runSearch])

  /** The toolbar's Refresh says "Refreshing…" while any group is still asking. */
  const groupsBusy = Object.values(groups).some((group) => group.status === 'loading')
  /** What Refresh is waiting on: the global fan-out, or the single-source page in view. */
  const refreshing = allSources
    ? groupsBusy
    : paging === 'pages'
      ? pages.isFetching
      : auto.isFetching

  /**
   * "The engine is still booting" is not a failure, and it is not success either — it is the
   * skeleton, for as long as the boot takes.
   *
   * The IPC answers straight away with `engine_unavailable` while the JVM is warming up, which
   * is how the old screen ended up showing an error panel above its own loading line. Watching
   * the published status is the only honest way to tell that apart from a dead engine.
   */
  const engine = useEngineStatus()
  const engineReady = engine?.status === 'ready'
  const engineBooting =
    engine !== null && engine.status !== 'ready' && engine.status !== 'failed'
  const sourcesWaiting = !sourcesOk && !sources.isError && (sources.isLoading || engineBooting)
  const activeLoading = paging === 'pages' ? pages.isLoading : auto.isLoading
  const pageWaiting = !pageOk && !sources.isError && (activeLoading || engineBooting)
  /** The boot is slower than the data budget, so it gets the longer one. */
  const waitBudget = engineReady ? SCREEN_LOAD_TIMEOUT_MS : ENGINE_BOOT_TIMEOUT_MS

  // A cold start answers the first calls with engine_unavailable. When the engine finishes
  // booting, ask again on its behalf instead of leaving the owner on a Retry button.
  const wasReady = useRef(engineReady)
  useEffect(() => {
    if (engineReady && !wasReady.current) {
      void sources.refetch()
      // All sources was asking while the JVM was warming up, so every group is holding an engine
      // failure: asking again is the honest fix, and it is the same call Refresh would make.
      if (allSources) runSearch(searchTargets, true)
      else if (sourcesOk && source !== undefined) {
        if (paging === 'pages') void pages.refetch()
        else void auto.refetch()
      }
    }
    wasReady.current = engineReady
  }, [engineReady, sources, pages, auto, sourcesOk, source, paging, allSources, runSearch, searchTargets])

  /**
   * FR-BRW-10(2): the palette's "Search all sources" arrives as `?focus=search`. The query box
   * only exists once the Sources tab, the Search kind and the source list are all on screen, so
   * each step waits its turn; the parameter is dropped only once focus has actually landed, so a
   * slow boot cannot silently lose the request.
   */
  useEffect(() => {
    if (focusParam !== 'search' || browseTab !== 'sources') return
    if (kind !== 'SEARCH') {
      setKind('SEARCH')
      return
    }
    if (!sourcesOk || sourcesWaiting) return
    const input = searchInputRef.current
    if (input === null) return
    input.focus()
    setSearchParams(
      (current) => {
        const params = new URLSearchParams(current)
        params.delete('focus')
        return params
      },
      { replace: true }
    )
  }, [focusParam, browseTab, kind, setKind, sourcesOk, sourcesWaiting, setSearchParams])

  /** What the page on screen was asked with: only the controls the user changed count. */
  const activeFilters = useMemo(
    () => countActiveFilters(source?.filters ?? [], filterValues as never),
    [source, filterValues]
  )

  /** What the open panel would apply. Only used to tell "nothing to reset" from "edited". */
  const draftFilters = useMemo(
    () => countActiveFilters(source?.filters ?? [], filterDraft as never),
    [source, filterDraft]
  )

  const draftChanged =
    draftFilters !== activeFilters || !sameFilterValues(filterDraft, filterValues)

  /** `mangas` is already the page list (or every appended page in auto mode). */
  const visible = mangas

  /**
   * The results pane scrolls itself, so the virtualizer needs the list's distance from the top of
   * that pane, plus the column width its rows are measured by.
   */
  useLayoutEffect(() => {
    const list = listRef.current
    if (list === null) return
    const measure = (): void => {
      const width = list.getBoundingClientRect().width
      setListWidth((current) => (Math.abs(current - width) < 0.5 ? current : width))
      const scroller = scrollRef.current
      if (scroller === null) return
      const offset =
        list.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop
      setListOffset((current) => (Math.abs(current - offset) < 0.5 ? current : offset))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(list)
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
    // Re-attach whenever the list node itself can change: skeleton -> rows, mode, a new page, or
    // anything above the list resizing (the filter panel opening, the notice line appearing).
  }, [paging, mode, mangas.length, filtersOpen, notice, source?.id, kind])

  const errorObj = sources.error || (paging === 'pages' ? pages.error : auto.error)

  const filterCount = activeFilters

  /**
   * Auto mode can grow past a hundred cards, so it renders only the rows the pane can show. The
   * grid breakpoints are the same ones in the class name below; the row height follows the measured
   * column width, so a 2/3/4-column window all scroll to the right place.
   */
  const columns =
    mode === 'grid' ? (viewportWidth >= 1024 ? 4 : viewportWidth >= 640 ? 3 : 2) : 1
  const rowGap = mode === 'grid' ? 12 : 8
  const columnWidth =
    columns > 1 ? (listWidth - rowGap * (columns - 1)) / Math.max(columns, 1) : listWidth
  const estimatedRowHeight =
    mode === 'grid' ? Math.round(columnWidth * 1.5) + rowGap : 80 + rowGap

  const virtualizer = useVirtualizer({
    count: paging === 'auto' ? Math.ceil(visible.length / columns) : 0,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => Math.max(estimatedRowHeight, 40),
    overscan: 4,
    scrollMargin: listOffset
  })

  // The sentinel after the last row asks for the next page before the user reaches the end.
  useEffect(() => {
    if (paging !== 'auto') return undefined
    const target = sentinelRef.current
    const root = scrollRef.current
    if (target === null || root === null || !autoHasNext) return undefined
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadMore()
      },
      { root, rootMargin: '600px 0px' }
    )
    observer.observe(target)
    return () => observer.disconnect()
    // Re-subscribing after each answer matters for a source whose first page does not fill the
    // pane: the sentinel is still visible, so a fresh observer immediately asks for the next one.
  }, [paging, autoHasNext, loadMore, visible.length, auto.isFetchingNextPage])

  if (sourcesWaiting) {
    return (
      <BrowseFrame tab={browseTab} onTab={setBrowseTab}>
        <TimeoutBoundary
          waiting
          skeleton={<BrowseSkeleton mode={mode} />}
          timeoutMs={waitBudget}
          onRetry={() => void retryPage()}
          timeoutTitle={
            engineReady ? 'This is taking longer than usual' : 'YomuVerse is still starting up'
          }
          timeoutMessage={
            engineReady
              ? 'The site didn’t answer in time. Check your connection and try again.'
              : 'This usually takes a few seconds. Try again.'
          }
        >
          {null}
        </TimeoutBoundary>
      </BrowseFrame>
    )
  }

  // A failed single-source page takes the whole screen — unless All sources is on: those queries
  // are parked there and every group owns its own failure (FR-BRW-06), so only the source list
  // itself can fail the screen. With no source there is no page query to fail: a cached error
  // from an earlier empty list must not hide the "No sources installed" empty state.
  const pageFailed =
    !allSources && source !== undefined && (paging === 'pages' ? pages.isError : auto.isError)
  if (sources.isError || pageFailed) {
    return (
      <BrowseFrame tab={browseTab} onTab={setBrowseTab}>
        <ErrorState cause={errorObj} onRetry={() => void retryPage()} />
      </BrowseFrame>
    )
  }

  if (!sourcesOk) {
    return (
      <BrowseFrame tab={browseTab} onTab={setBrowseTab}>
        <ErrorState
          cause={view?.ok === false ? view.error.message : 'engine_unavailable'}
          onRetry={() => void sources.refetch()}
        />
      </BrowseFrame>
    )
  }

  if (!sourceList.length) {
    return (
      <BrowseFrame tab={browseTab} onTab={setBrowseTab}>
        <EmptyState
          title="No sources installed"
          description="Install an extension in Extensions, then its sources appear here."
          action={
            <button
              type="button"
              onClick={() => navigate('/extensions')}
              className="hit-target btn-primary cursor-pointer rounded-pill px-4 text-sm font-semibold"
            >
              Open Extensions
            </button>
          }
        />
      </BrowseFrame>
    )
  }

  const isSearch = kind === 'SEARCH'
  const canPrev = page > 1

  if (FEATURE_DISCOVER && browseTab === 'discover') {
    // FR-DSC-02: the tab is the opt-in. Until the switch is on, the card is the whole screen and
    // no AniList request can happen (main refuses them too). With no sources installed the tab
    // still lists titles, and says plainly what reading needs.
    const scenario = !discoveryEnabled
      ? 'opt-in'
      : sourceList.length === 0
        ? 'no-sources'
        : 'ready'
    // `See all` is a page under the same tab (owner request): the rows never move, and Back is one
    // step. It needs discovery on — with the switch off, the opt-in card stays the whole screen.
    const allTarget = parseAllTarget(searchParams)
    return (
      <BrowseFrame tab="discover" onTab={setBrowseTab} flush>
        {discoveryEnabled && allTarget !== null ? (
          <DiscoverAllTitles
            key={`${allTarget.kind === 'list' ? allTarget.list : allTarget.genre}|${parseAllOrigin(searchParams)}|${String(showAdultContent)}`}
            target={allTarget}
            origin={parseAllOrigin(searchParams)}
            adult={showAdultContent}
            provider={discoverProvider}
          />
        ) : (
          <DiscoverScreen
            provider={discoverProvider}
            adult={showAdultContent}
            scenario={scenario}
            onOptIn={() => void setDiscoveryEnabled(true)}
            onAddSource={() => void sources.refetch()}
          />
        )}
      </BrowseFrame>
    )
  }

  return (
    <div className="relative h-full">
      <BrowseFrame
        tab="sources"
        onTab={setBrowseTab}
        scrollRef={scrollRef}
        onScroll={handleScroll}
        actions={
          <>
            <div className="flex items-center gap-1">
              <ToolbarButton
                variant="glass"
                square
                label="Grid view"
                testId="browse-view-grid"
                pressed={mode === 'grid'}
                onClick={() => setMode('grid')}
              >
                <LayoutGrid aria-hidden="true" className="size-4" />
              </ToolbarButton>
              <ToolbarButton
                variant="glass"
                square
                label="List view"
                testId="browse-view-list"
                pressed={mode === 'list'}
                onClick={() => setMode('list')}
              >
                <List aria-hidden="true" className="size-4" />
              </ToolbarButton>
            </div>
            <ToolbarButton
              variant="glass"
              testId="browse-refresh"
              label="Refresh"
              onClick={() => void refreshActive()}
              disabled={refreshing}
              className="text-sm"
            >
              {refreshing ? 'Refreshing…' : 'Refresh'}
            </ToolbarButton>
          </>
        }
      >

          {/* The remembered source is gone: explain the screen changing under the user ----- */}
          {notice !== null ? (
            <p
              role="status"
              className="mb-4 rounded-card border border-border bg-surface px-4 py-2.5 text-sm text-text-muted"
            >
              {notice}
            </p>
          ) : null}

          {/* Source + kind ------------------------------------------------------------ */}
          <section className="mb-6">
            <div className="flex flex-wrap items-center gap-3">
              <SelectMenu
                label="Source"
                testId="browse-source"
                tourAnchor="browse-source"
                align="left"
                value={source?.id ?? ''}
                options={sourceList.map((s: DiscoverySource) => ({
                  value: s.id,
                  label: `${s.name} — ${s.extension.name} (${s.lang})`
                }))}
                onChange={(next) => {
                  notifyTourAction(TOUR_ACTION_STEPS.sourceOpened)
                  setStoredSourceId(next)
                  setNotice(null)
                  // Filters are positions in one source's declared list, so a set from another
                  // source means something else (or nothing) here.
                  setFilterValues({})
                  setFilterDraft({})
                  resetPage()
                }}
                triggerClassName="max-w-[26rem]"
              />

              {/*
                FR-BRW-06/10: the second mode beside the picker. It is a session choice only —
                `?scope=all` — so the stored default stays the last-used single source, and the
                anchor is here for the tour without touching the tour's own files.
              */}
              <button
                type="button"
                data-testid="browse-all-sources"
                data-tour="global-search"
                aria-pressed={allSources}
                onClick={toggleAllSources}
                className={`hit-target cursor-pointer rounded-pill border px-3 py-1.5 text-xs font-medium transition-colors ${
                  allSources
                    ? 'border-accent bg-accent/10 text-accent'
                    : 'border-border text-text-muted hover:bg-hover-tint hover:text-text'
                }`}
              >
                All sources
              </button>

              <div className="flex gap-1" data-tour="browse-kinds">
                {['POPULAR', 'LATEST', 'SEARCH'].map((k) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={kind === k}
                    data-tour={k === 'SEARCH' ? 'browse-kind-search' : undefined}
                    onClick={() => {
                      setKind(k as BrowseKind)
                      setQuery('')
                      setQueryDraft('')
                      resetPage()
                    }}
                    className={`hit-target cursor-pointer rounded-pill border px-3 py-1.5 text-xs text-text-sm font-medium transition-colors ${
                      kind === k
                        ? 'border-accent bg-accent/10 text-accent'
                        : 'border-border text-text-muted hover:bg-hover-tint hover:text-text'
                    }`}
                  >
                    {k === 'POPULAR' ? 'Popular' : k === 'LATEST' ? 'Latest' : 'Search'}
                  </button>
                ))}
              </div>

              {/* Paging is a single-source question: every global group is one page deep. */}
              {allSources ? null : (
                <div
                  role="group"
                  aria-label="Paging"
                  className="flex items-center gap-1 rounded-pill border border-border p-0.5"
                >
                  <button
                    type="button"
                    data-testid="browse-paging-pages"
                    aria-pressed={paging === 'pages'}
                    title="One page at a time"
                    onClick={() => {
                      setPaging('pages')
                      resetPage()
                    }}
                    className={`hit-target cursor-pointer rounded-pill px-2.5 py-1 text-xs font-medium transition-colors ${
                      paging === 'pages' ? 'bg-accent/10 text-accent' : 'text-text-muted hover:text-text'
                    }`}
                  >
                    Pages
                  </button>
                  <button
                    type="button"
                    data-testid="browse-paging-auto"
                    aria-pressed={paging === 'auto'}
                    title="Load the next page as you scroll"
                    onClick={() => {
                      setPaging('auto')
                      resetPage()
                    }}
                    className={`hit-target cursor-pointer rounded-pill px-2.5 py-1 text-xs font-medium transition-colors ${
                      paging === 'auto' ? 'bg-accent/10 text-accent' : 'text-text-muted hover:text-text'
                    }`}
                  >
                    Auto
                  </button>
                </div>
              )}

              {isSearch ? (
                <form
                  onSubmit={submitSearch}
                  className="flex w-full items-center gap-2 md:w-auto"
                >
                  <label className="sr-only" htmlFor="browse-search">
                    Search titles
                  </label>
                  <input
                    id="browse-search"
                    data-tour="browse-search-input"
                    ref={searchInputRef}
                    value={queryDraft}
                    onChange={(e) => setQueryDraft(e.target.value)}
                    placeholder="Search titles…"
                    className="w-full min-w-0 rounded-pill border border-border bg-surface px-4 py-2 text-sm text-text focus:border-accent focus:outline-none md:w-72"
                  />
                  <button
                    type="submit"
                    data-testid="browse-search-submit"
                    data-tour="browse-search-submit"
                    className="btn-primary hit-target shrink-0 cursor-pointer rounded-pill px-4 text-sm font-semibold"
                  >
                    Search
                  </button>
                </form>
              ) : null}
            </div>
          </section>

          {/* Filters ----------------------------------------------------------------- */}
          {/* Filters: a single source's own control list, so they do not apply to All sources. */}
          {!allSources && source && source.filters.length > 0 && (
            <section className="mb-6">
              <div className="mb-2 flex items-center gap-2">
                <button
                  type="button"
                  data-testid="browse-filters-toggle"
                  aria-expanded={filtersOpen}
                  aria-controls="browse-filters-panel"
                  onClick={toggleFilters}
                  className="hit-target inline-flex cursor-pointer items-center gap-1.5 rounded-pill border border-border px-3 py-1 text-xs text-text-muted transition-colors hover:bg-hover-tint hover:text-text"
                >
                  <Filter className="size-4" aria-hidden="true" />
                  Filters
                  {filterCount > 0 ? (
                    <span
                      aria-label={`${filterCount} ${filterCount === 1 ? 'filter' : 'filters'} applied`}
                      className="rounded-pill bg-accent/20 px-1.5 py-0.5 text-[0.6875rem] leading-none font-semibold text-accent"
                    >
                      {filterCount}
                    </span>
                  ) : null}
                </button>
                {draftChanged ? (
                  <span className="text-xs text-text-subtle">
                    {filtersOpen ? 'Not applied yet' : 'Unapplied changes'}
                  </span>
                ) : null}
              </div>
              {filtersOpen && (
                <div
                  id="browse-filters-panel"
                  data-testid="browse-filters-panel"
                  className="grid grid-cols-1 gap-x-4 gap-y-3 rounded-card border border-border bg-surface p-4 sm:grid-cols-2 xl:grid-cols-3"
                >
                  {source.filters.map((filter: SourceFilter) => {
                    if (!isFilterControl(filter)) return null
                    const key = String(filter.position)
                    const value = filterDraft[key]
                    switch (filter.kind) {
                      case 'checkbox': {
                        const checked = typeof value === 'boolean' ? value : filter.default
                        return (
                          <label
                            key={key}
                            className="flex min-w-0 cursor-pointer items-center gap-2 self-end pb-2"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setFilterDraft((v) => ({ ...v, [key]: e.target.checked }))
                              }
                              className="rounded border-border bg-surface text-accent focus:ring-accent"
                            />
                            {filter.name}
                          </label>
                        )
                      }
                      case 'select': {
                        const selected = typeof value === 'number' ? value : filter.default
                        return (
                          <div key={key} className="flex min-w-0 flex-col gap-1">
                            <label className="text-xs text-text-muted">{filter.name}</label>
                            <SelectMenu
                              label={filter.name}
                              testId={`browse-filter-${key}`}
                              align="left"
                              triggerClassName="w-full"
                              value={String(selected)}
                              options={filter.values.map((v: string, i: number) => ({
                                value: String(i),
                                label: v
                              }))}
                              onChange={(next) =>
                                setFilterDraft((v) => ({ ...v, [key]: Number(next) }))
                              }
                            />
                          </div>
                        )
                      }
                      case 'text': {
                        const text = typeof value === 'string' ? value : filter.default
                        return (
                          <div className="flex flex-col gap-1">
                            <label className="text-xs text-text-muted">{filter.name}</label>
                            <input
                              value={text}
                              onChange={(e) =>
                                setFilterDraft((v) => ({ ...v, [key]: e.target.value }))
                              }
                              className="w-full min-w-0 rounded-pill border border-border bg-surface px-3 py-1.5 text-sm text-text focus:border-accent focus:outline-none"
                            />
                          </div>
                        )
                      }
                      case 'tristate': {
                        const tri =
                          value === 'INCLUDE' || value === 'EXCLUDE' || value === 'IGNORE'
                            ? value
                            : filter.default
                        return (
                          <div key={key} className="flex min-w-0 flex-col gap-1">
                            <label className="text-xs text-text-muted">{filter.name}</label>
                            <SelectMenu
                              label={filter.name}
                              testId={`browse-filter-${key}`}
                              align="left"
                              triggerClassName="w-full"
                              value={tri}
                              options={[
                                { value: 'IGNORE', label: 'Ignore' },
                                { value: 'INCLUDE', label: 'Include' },
                                { value: 'EXCLUDE', label: 'Exclude' }
                              ]}
                              onChange={(next) =>
                                setFilterDraft((v) => ({ ...v, [key]: next }))
                              }
                            />
                          </div>
                        )
                      }
                      case 'sort': {
                        const defaultSel = filter.default as
                          | { readonly index: number; readonly ascending: boolean }
                          | null
                        const sel = (typeof value === 'object' && value !== null
                          ? value
                          : defaultSel) as { readonly index: number; readonly ascending: boolean } | null
                        return (
                          <div key={key} className="flex min-w-0 flex-col gap-1">
                            <label className="text-xs text-text-muted">{filter.name}</label>
                            <SelectMenu
                              label={filter.name}
                              testId={`browse-filter-${key}`}
                              align="left"
                              triggerClassName="w-full"
                              value={String(sel?.index ?? 0)}
                              options={filter.values.map((v: string, i: number) => ({
                                value: String(i),
                                label: v
                              }))}
                              onChange={(next) =>
                                setFilterDraft((v) => ({
                                  ...v,
                                  [key]: {
                                    index: Number(next),
                                    ascending: sel?.ascending ?? true
                                  }
                                }))
                              }
                            />
                          </div>
                        )
                      }
                    }
                    return null
                  })}

                  {/* The form's own submit row: nothing above has been requested yet. */}
                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3 sm:col-span-2 xl:col-span-3">
                    <button
                      type="button"
                      data-testid="browse-filters-reset"
                      onClick={resetFilters}
                      disabled={!draftChanged && filterCount === 0}
                      className="hit-target cursor-pointer rounded-pill border border-border px-4 py-1.5 text-xs font-medium text-text-muted transition-colors hover:bg-hover-tint hover:text-text disabled:cursor-default disabled:opacity-40"
                    >
                      Reset
                    </button>
                    <button
                      type="button"
                      data-testid="browse-filters-apply"
                      onClick={applyFilters}
                      className="btn-primary hit-target cursor-pointer rounded-pill px-5 py-1.5 text-xs font-semibold"
                    >
                      Filter
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Results ------------------------------------------------------------------ */}
          {allSources ? (
            <GlobalSearchResults
              targets={searchTargets}
              groups={groups}
              kind={kind}
              query={query}
              mode={mode}
              onRetry={retryGroup}
            />
          ) : (
          <TimeoutBoundary
            waiting={pageWaiting}
            skeleton={<BrowseSkeleton mode={mode} />}
            timeoutMs={waitBudget}
            onRetry={() => void retryPage()}
            timeoutTitle={
              engineReady
                ? 'This is taking longer than usual'
                : 'YomuVerse is still starting up'
            }
            timeoutMessage={
              engineReady
                ? 'The site didn’t answer in time. Check your connection and try again.'
                : 'This usually takes a few seconds. Try again.'
            }
          >
          {pageData?.ok === false ? (
            pageData.error.kind === 'source_unavailable' ? (
              <ErrorState
                title="This source is gone"
                message="Its extension was removed. Reinstall it from Extensions, or pick another source."
                actionLabel="Open Extensions"
                actionTo="/extensions"
              />
            ) : (
              <ErrorState cause={pageData.error.message} onRetry={() => void retryPage()} />
            )
          ) : null}

          {visible.length === 0 && pageOk ? (
            <EmptyState
              title={isSearch && query ? `No results for “${query}”` : 'Nothing here yet'}
              description={isSearch
                ? 'Try another search term or clear the filters.'
                : 'This source has no titles to show right now.'}
            />
          ) : null}

          {paging === 'auto' ? (
            <ul
              ref={listRef}
              data-testid="browse-list"
              data-view={mode}
              data-paging="auto"
              className="relative mt-3"
              style={{ height: Math.max(virtualizer.getTotalSize() - listOffset, 0) }}
            >
              {virtualizer.getVirtualItems().map((row) => {
                const rowItems = visible.slice(row.index * columns, row.index * columns + columns)
                return (
                  <li
                    key={row.key}
                    className={mode === 'grid' ? 'grid' : ''}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      transform: `translateY(${row.start - listOffset}px)`,
                      ...(mode === 'grid'
                        ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: rowGap }
                        : null)
                    }}
                  >
                    {rowItems.map((manga) => (
                      <div key={manga.id} data-testid={`browse-row-${manga.id}`}>
                        {mode === 'grid' ? <MangaTile manga={manga} /> : <MangaLine manga={manga} />}
                      </div>
                    ))}
                  </li>
                )
              })}
            </ul>
          ) : (
            <ul
              ref={listRef}
              data-testid="browse-list"
              data-view={mode}
              data-paging="pages"
              className={
                mode === 'grid'
                  ? 'mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4'
                  : 'mt-3 space-y-2'
              }
            >
              {visible.map((manga) => (
                <li key={manga.id} data-testid={`browse-row-${manga.id}`}>
                  {mode === 'grid' ? <MangaTile manga={manga} /> : <MangaLine manga={manga} />}
                </li>
              ))}
            </ul>
          )}

          {/* Pagination ----------------------------------------------------------------- */}
          {paging === 'pages' && pageOk && mangas.length > 0 ? (
            <div className="mt-6 flex items-center justify-between">
              <button
                type="button"
                data-testid="browse-page-prev"
                disabled={!canPrev}
                onClick={() => setPage((p) => p - 1)}
                className="hit-target cursor-pointer rounded-pill border border-border px-3 py-1.5 text-sm text-text-muted transition-colors disabled:opacity-50 hover:bg-hover-tint hover:text-text"
              >
                <ChevronLeft className="size-4 mr-1.5" aria-hidden="true" /> Prev
              </button>
              <span className="text-xs text-text-muted" data-testid="browse-page-number">
                Page {page}
              </span>
              <button
                type="button"
                data-testid="browse-page-next"
                disabled={!hasNext}
                onClick={() => setPage((p) => p + 1)}
                className="hit-target cursor-pointer rounded-pill border border-border px-3 py-1.5 text-sm text-text-muted transition-colors disabled:opacity-50 hover:bg-hover-tint hover:text-text"
              >
                Next <ChevronRight className="size-4 ml-1.5" aria-hidden="true" />
              </button>
            </div>
          ) : null}

          {/* Auto footer: the sentinel asks for the next page, the button is the manual route -- */}
          {paging === 'auto' && mangas.length > 0 ? (
            <div className="mt-4 flex flex-col items-center gap-2">
              {autoNextFailed ? (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-center gap-2 rounded-card border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-danger"
                >
                  <span>
                    Could not load the next page
                    {autoLast !== undefined && !autoLast.ok ? `: ${autoLast.error.message}` : '.'}
                  </span>
                  <button
                    type="button"
                    data-testid="browse-retry-more"
                    onClick={() => void auto.refetch()}
                    className="hit-target cursor-pointer rounded-pill border border-danger/60 px-3 py-1 font-medium hover:bg-danger/10"
                  >
                    Retry
                  </button>
                </div>
              ) : autoHasNext ? (
                <button
                  type="button"
                  data-testid="browse-load-more"
                  onClick={loadMore}
                  disabled={auto.isFetchingNextPage}
                  className="hit-target cursor-pointer rounded-pill border border-border px-4 py-1.5 text-xs text-text-muted transition-colors hover:border-accent hover:text-text disabled:cursor-wait disabled:opacity-60"
                >
                  {auto.isFetchingNextPage ? (
                    <span className="inline-flex items-center gap-1.5">
                      <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                      Loading more…
                    </span>
                  ) : (
                    'Load more'
                  )}
                </button>
              ) : null}
              <div ref={sentinelRef} aria-hidden="true" className="h-px w-full" />
            </div>
          ) : null}
          </TimeoutBoundary>
          )}
      </BrowseFrame>
    </div>
  )
}

/**
 * FR-BRW-06: the All sources body — one block per installed source, each owning its own loading,
 * empty and error + Retry state. The blocks are independent on purpose: a source that is slow or
 * down holds up only its own row, and its Retry re-runs only that source (FR-BRW-06).
 */
function GlobalSearchResults({
  targets,
  groups,
  kind,
  query,
  mode,
  onRetry
}: {
  targets: readonly GlobalSearchTarget[]
  groups: GlobalSearchGroups
  kind: BrowseKind
  query: string
  mode: 'grid' | 'list'
  onRetry: (target: GlobalSearchTarget) => void
}) {
  // Every source filtered out by the adult setting: say which switch to flip (FR-NSFW).
  if (targets.length === 0) {
    return (
      <EmptyState
        title="Nothing to search"
        description="Every installed source is NSFW and adult content is off. Turn on Show adult content in Settings to search them here."
      />
    )
  }
  // A fan-out for an empty query would ask every source for nothing; say what the box is for.
  if (kind === 'SEARCH' && query.trim() === '') {
    return (
      <EmptyState
        title="Search every source at once"
        description="Type a title above — one query fans out to all of them and each answers on its own."
      />
    )
  }
  return (
    <div data-testid="browse-global-search" className="flex flex-col gap-6">
      {targets.map((target) => (
        <GlobalSearchGroupView
          key={target.id}
          // A group can be missing for one render (targets and list settle at different times).
          group={groups[target.id] ?? loadingGroup(target.id)}
          target={target}
          mode={mode}
          onRetry={onRetry}
        />
      ))}
    </div>
  )
}

/** One source's block: header with a status line, then loading / error + Retry / empty / rows. */
function GlobalSearchGroupView({
  target,
  group,
  mode,
  onRetry
}: {
  target: GlobalSearchTarget
  group: GlobalSearchGroup
  mode: 'grid' | 'list'
  onRetry: (target: GlobalSearchTarget) => void
}) {
  const statusText =
    group.status === 'loading'
      ? 'Searching…'
      : group.status === 'error'
        ? 'Failed'
        : `${group.mangas.length} found`
  return (
    <section aria-label={target.name} className="flex flex-col gap-3">
      <header className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold">{target.name}</h2>
        <span className="text-xs text-text-muted">{statusText}</span>
      </header>

      {group.status === 'loading' ? (
        <p
          role="status"
          data-testid={`global-search-loading-${target.id}`}
          className="flex items-center gap-2 text-sm text-text-muted"
        >
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
          Searching {target.name}…
        </p>
      ) : group.status === 'error' ? (
        <div
          role="alert"
          data-testid={`global-search-error-${target.id}`}
          className="flex flex-wrap items-center gap-3 rounded-card border border-border bg-surface-raised px-4 py-3"
        >
          {/* The raw cause is for the log; this is the translated sentence (NFR-05). */}
          <p className="min-w-0 flex-1 text-sm text-text-muted">
            {describeFailure(group.error).message}
          </p>
          <button
            type="button"
            data-testid={`global-search-retry-${target.id}`}
            onClick={() => onRetry(target)}
            className="hit-target shrink-0 cursor-pointer rounded-pill border border-accent/60 px-3 py-1 text-xs text-accent transition-colors hover:bg-accent/10"
          >
            Retry
          </button>
        </div>
      ) : group.mangas.length === 0 ? (
        <p
          data-testid={`global-search-empty-${target.id}`}
          className="rounded-card border border-dashed border-border px-4 py-6 text-center text-sm text-text-muted"
        >
          Nothing found on {target.name}.
        </p>
      ) : (
        <ul
          className={
            mode === 'grid'
              ? 'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4'
              : 'flex flex-col gap-2'
          }
        >
          {group.mangas.map((manga) => (
            <li key={manga.id} data-testid={`global-search-row-${target.id}-${manga.id}`}>
              {mode === 'grid' ? <MangaTile manga={manga} /> : <MangaLine manga={manga} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/**
 * Discover's frame: banner, header, tab strip and one scrolling body. Every branch (loading,
 * error, empty, catalogue, sources) renders inside it so the page never swaps its chrome, and
 * the sources tab gets one scroll container for infinite scrolling and back-to-top.
 */
function BrowseFrame({
  tab,
  onTab,
  scrollRef,
  onScroll,
  actions,
  flush = false,
  children
}: {
  tab: BrowseTab
  onTab: (next: BrowseTab) => void
  scrollRef?: RefObject<HTMLDivElement | null>
  onScroll?: (event: UIEvent<HTMLDivElement>) => void
  actions?: ReactNode
  /** The catalogue brings its own padding (it bleeds full width); other bodies use the frame's. */
  flush?: boolean
  children: ReactNode
}) {
  const { visible: showBackToTop, handleScroll } = useBackToTop()
  const pane = useRef<HTMLDivElement | null>(null)
  /**
   * One scroll container serves the whole tab: the sources grid hands its node to the virtualizer,
   * and this frame needs the same node to take the reader back to the top.
   */
  const attachPane = useCallback(
    (node: HTMLDivElement | null) => {
      pane.current = node
      if (scrollRef) scrollRef.current = node
    },
    [scrollRef]
  )

  return (
    <div className="relative h-full">
      <div
        ref={attachPane}
        onScroll={(event) => {
          handleScroll(event)
          onScroll?.(event)
        }}
        data-browse-scroller=""
        className="relative isolate h-full overflow-y-auto"
      >
        <PageBanner heightClassName="h-[190px]" />
        {/* The banner takes the title bar's place; the frameless window still needs a drag strip. */}
        <WindowBar
          testid="browse-drag-bar"
          className="absolute inset-x-0 top-0 border-0 bg-transparent"
        >
          {null}
        </WindowBar>

        <div className="mx-auto w-full max-w-5xl px-6 pt-5">
          <ScreenHeader
            icon={<Compass aria-hidden="true" className="size-5" />}
            title="Discover"
            subtitle="Every title in one place. Read what you find in the sources you already trust."
            actions={actions}
          />
          {FEATURE_DISCOVER ? (
            <div className="mt-5">
              <BrowseTabs value={tab} onChange={onTab} />
            </div>
          ) : null}
        </div>

        <div className={`mx-auto w-full max-w-5xl ${flush ? '' : 'px-6 py-6'}`}>{children}</div>
      </div>

      {/* The rows can be twenty screens tall and the See-all page appends pages, so every Browse
          view gets the same way back, behind the same 400 px threshold as Extensions (owner). */}
      <BackToTop
        testid="browse-back-to-top"
        visible={showBackToTop}
        onBack={() => scrollToTop(pane.current)}
      />
    </div>
  )
}

/** The grid card: cover with the title over it. Used by both paging modes. */
function MangaTile({ manga }: { manga: BrowseManga }) {
  const navigate = useNavigate()
  const location = useLocation()
  const from = `${location.pathname}${location.search}`
  return (
    <button
      type="button"
      data-testid={`browse-open-${manga.id}`}
      data-tour="discover-title"
      onClick={() => {
        rememberListScroll()
        navigate(`/manga/${manga.id}`, { state: { from } })
      }}
      className="group relative block w-full cursor-pointer overflow-hidden rounded-card bg-surface-raised text-left transition-transform duration-150 hover:-translate-y-0.5 motion-reduce:hover:translate-y-0"
    >
      <MangaCover src={manga.thumbnailUrl} title={manga.title} className="aspect-[2/3] w-full" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent p-2.5 pt-10">
        <p className="line-clamp-2 text-xs font-medium leading-snug text-white">{manga.title}</p>
        {manga.inLibrary ? (
          <span className="mt-1 inline-block text-[10px] font-semibold uppercase tracking-wide text-accent">
            In library
          </span>
        ) : null}
      </div>
    </button>
  )
}

/** The list row: cover, title, and an explicit Open button. */
function MangaLine({ manga }: { manga: BrowseManga }) {
  const navigate = useNavigate()
  const location = useLocation()
  const from = `${location.pathname}${location.search}`
  return (
    <div className="flex items-center gap-3 rounded-card bg-surface-raised p-3">
      <MangaCover src={manga.thumbnailUrl} title={manga.title} className="h-14 w-10" />
      <div className="min-w-0 flex-1 pl-2">
        <p className="truncate text-sm font-medium" title={manga.title}>
          {manga.title}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {manga.inLibrary ? (
          <span className="chip px-2 py-0.5 text-[11px] text-accent">In library</span>
        ) : null}
      </div>
      <button
        type="button"
        data-testid={`browse-open-${manga.id}`}
        data-tour="discover-title"
        onClick={() => {
        rememberListScroll()
        navigate(`/manga/${manga.id}`, { state: { from } })
      }}
        className="hit-target shrink-0 cursor-pointer rounded-pill border border-accent/60 px-3 text-xs text-accent transition-colors hover:bg-accent/10"
      >
        Open
      </button>
    </div>
  )
}
