import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Filter, ChevronLeft, ChevronRight, LayoutGrid, List } from 'lucide-react'

import { ENGINE_BOOT_TIMEOUT_MS, SCREEN_LOAD_TIMEOUT_MS } from '@shared/config'
import type {
  BrowseKind,
  BrowseRequest,
  DiscoveryResult,
  DiscoverySource,
  SourceFilter
} from '@shared/discovery'
import { buildFilterChanges, countActiveFilters, isFilterControl } from '@shared/discovery'
import { EmptyState } from '@/components/EmptyState'
import { ErrorState } from '@/components/ErrorState'
import { MangaCover } from '@/components/MangaCover'
import { SelectMenu } from '@/components/SelectMenu'
import { TimeoutBoundary } from '@/components/TimeoutBoundary'
import { TopBar } from '@/components/TopBar'
import { useEngineStatus } from '@/lib/useEngineStatus'
import { sourceStillInstalled } from '@/lib/sourceStillInstalled'
import { useViewPref } from '@/lib/useViewPref'
import { readBrowseMemory, writeBrowseMemory } from './browseMemory'
import { BrowseSkeleton } from './BrowseSkeleton'

/** Filter values are primitives, strings or `{index, ascending}` objects, so a value compare is enough. */
function sameFilterValues(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  const keys = Object.keys(a)
  if (keys.length !== Object.keys(b).length) return false
  return keys.every((key) => JSON.stringify(a[key]) === JSON.stringify(b[key]))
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
  // Where the reader was when they opened a title: page, search text and the filter form.
  const remembered = useMemo(() => readBrowseMemory(), [])
  /**
   * Both the search box and the filter panel are forms, not live controls. `query` and
   * `filterValues` are what the page on screen was asked for; the drafts are what the user is
   * editing. Typing a title must not fire a request per keystroke, and a filter pick must not
   * refetch twenty cards the user is still choosing.
   */
  const [query, setQuery] = useState(remembered?.query ?? '')
  const [queryDraft, setQueryDraft] = useState(remembered?.query ?? '')
  const [page, setPage] = useState(remembered?.page ?? 1)
  const [filterValues, setFilterValues] = useState<Record<string, unknown>>(
    remembered?.filterValues ?? {}
  )
  const [filterDraft, setFilterDraft] = useState<Record<string, unknown>>(
    remembered?.filterValues ?? {}
  )
  const [filtersOpen, setFiltersOpen] = useState(remembered?.filtersOpen ?? false)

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

  const submitSearch = useCallback(
    (event: FormEvent) => {
      event.preventDefault()
      setQuery(queryDraft.trim())
      resetPage()
    },
    [queryDraft, resetPage]
  )

  const browse = useQuery<DiscoveryResult<import('@shared/discovery').BrowsePage>>({
    queryKey: ['browse', 'page', source?.id ?? null, kind, query, page, JSON.stringify(filterValues)],
    queryFn: async () => {
      if (!source) throw new Error('Choose a source first.')
      const filters = buildFilterChanges(source.filters, filterValues as never)
      const request: BrowseRequest = {
        sourceId: source.id,
        kind,
        page,
        ...(kind === 'SEARCH' ? { query: query.trim() || undefined } : {}),
        ...(filters.length > 0 ? { filters } : {})
      }
      return api.discoveryBrowse(request)
    },
    enabled: sourcesOk && Boolean(source),
    retry: false
  })

  const pageData = browse.data
  const pageOk = pageData?.ok === true
  const mangas = pageOk ? pageData.data.mangas : []
  const hasNext = pageOk ? pageData.data.hasNextPage : false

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
    await browse.refetch()
  }, [sources, sourceId, source, browse])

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
  const pageWaiting = !pageOk && !sources.isError && (browse.isLoading || engineBooting)
  /** The boot is slower than the data budget, so it gets the longer one. */
  const waitBudget = engineReady ? SCREEN_LOAD_TIMEOUT_MS : ENGINE_BOOT_TIMEOUT_MS

  // A cold start answers the first calls with engine_unavailable. When the engine finishes
  // booting, ask again on its behalf instead of leaving the owner on a Retry button.
  const wasReady = useRef(engineReady)
  useEffect(() => {
    if (engineReady && !wasReady.current) {
      void sources.refetch()
      if (sourcesOk) void browse.refetch()
    }
    wasReady.current = engineReady
  }, [engineReady, sources, browse, sourcesOk])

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

  const visible = useMemo(() => {
    return [...mangas]
  }, [mangas, source])

  const errorObj = sources.error || browse.error

  const filterCount = activeFilters

  if (sourcesWaiting) {
    return (
      <div className="flex h-full flex-col">
        <TopBar title="Browse" />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-5xl px-6 py-6">
            <TimeoutBoundary
              waiting
              skeleton={<BrowseSkeleton mode={mode} />}
              timeoutMs={waitBudget}
              onRetry={() => void retryPage()}
              timeoutTitle={
                engineReady ? 'The catalogue didn’t load' : 'The engine is still starting'
              }
              timeoutMessage={
                engineReady
                  ? 'The engine is listing your sources but has not answered yet. Retry to ask again.'
                  : 'A cold start takes a while on this machine. Retry if it looks stuck.'
              }
            >
              {null}
            </TimeoutBoundary>
          </div>
        </div>
      </div>
    )
  }

  if (sources.isError || browse.isError) {
    return (
      <div className="flex h-full flex-col">
        <TopBar title="Browse" />
        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          <ErrorState
            title="Could not load the catalogue"
            cause={errorObj}
            onRetry={() => void retryPage()}
          />
        </div>
      </div>
    )
  }

  if (!sourcesOk) {
    return (
      <div className="flex h-full flex-col">
        <TopBar title="Browse" />
        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          <ErrorState
            title="The catalogue is not available"
            cause={view?.ok === false ? view.error.message : 'The engine is not reachable.'}
            onRetry={() => void sources.refetch()}
          />
        </div>
      </div>
    )
  }

  if (!sourceList.length) {
    return (
      <div className="flex h-full flex-col">
        <TopBar title="Browse" />
        <div className="min-h-0 flex-1 overflow-y-auto p-6">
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
        </div>
      </div>
    )
  }

  const isSearch = kind === 'SEARCH'
  const canPrev = page > 1

  return (
    <div className="flex h-full flex-col">
      <TopBar title="Browse">
        <div className="flex items-center gap-1">
          <button
            type="button"
            data-testid="browse-view-grid"
            aria-pressed={mode === 'grid'}
            title="Grid view"
            onClick={() => setMode('grid')}
            className={`hit-target grid size-9 cursor-pointer place-items-center rounded-pill border transition-colors ${
              mode === 'grid'
                ? 'border-accent bg-accent/10 text-accent'
                : 'border-border text-text-muted hover:text-text'
            }`}
          >
            <LayoutGrid aria-hidden="true" className="size-4" />
          </button>
          <button
            type="button"
            data-testid="browse-view-list"
            aria-pressed={mode === 'list'}
            title="List view"
            onClick={() => setMode('list')}
            className={`hit-target grid size-9 cursor-pointer place-items-center rounded-pill border transition-colors ${
              mode === 'list'
                ? 'border-accent bg-accent/10 text-accent'
                : 'border-border text-text-muted hover:text-text'
            }`}
          >
            <List aria-hidden="true" className="size-4" />
          </button>
        </div>
        <button
          type="button"
          data-testid="browse-refresh"
          onClick={() => {
            void sources.refetch()
            void browse.refetch()
          }}
          disabled={browse.isFetching}
          className="hit-target cursor-pointer rounded-pill border border-border px-4 text-sm text-text-muted transition-colors hover:border-accent hover:text-text disabled:opacity-50"
        >
          {browse.isFetching ? 'Refreshing…' : 'Refresh'}
        </button>
      </TopBar>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-5xl px-6 py-6">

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
                align="left"
                value={source?.id ?? ''}
                options={sourceList.map((s: DiscoverySource) => ({
                  value: s.id,
                  label: `${s.name} — ${s.extension.name} (${s.lang})`
                }))}
                onChange={(next) => {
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

              <div className="flex gap-1">
                {['POPULAR', 'LATEST', 'SEARCH'].map((k) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={kind === k}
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
                    value={queryDraft}
                    onChange={(e) => setQueryDraft(e.target.value)}
                    placeholder="Search titles…"
                    className="w-full min-w-0 rounded-pill border border-border bg-surface px-4 py-2 text-sm text-text focus:border-accent focus:outline-none md:w-72"
                  />
                  <button
                    type="submit"
                    data-testid="browse-search-submit"
                    className="btn-primary hit-target shrink-0 cursor-pointer rounded-pill px-4 text-sm font-semibold"
                  >
                    Search
                  </button>
                </form>
              ) : null}
            </div>
          </section>

          {/* Filters ----------------------------------------------------------------- */}
          {source && source.filters.length > 0 && (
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
          <TimeoutBoundary
            waiting={pageWaiting}
            skeleton={<BrowseSkeleton mode={mode} />}
            timeoutMs={waitBudget}
            onRetry={() => void retryPage()}
            timeoutTitle={
              engineReady ? 'This source didn’t answer' : 'The engine is still starting'
            }
            timeoutMessage={
              engineReady
                ? 'The source may be slow or offline. Retry to ask again.'
                : 'A cold start takes a while on this machine. Retry if it looks stuck.'
            }
          >
          {pageData?.ok === false ? (
            pageData.error.kind === 'source_unavailable' ? (
              <ErrorState
                title="This source is no longer installed"
                message="Pick another source above, or reinstall its extension."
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

          <ul
            data-testid="browse-list"
            data-view={mode}
            className={
              mode === 'grid'
                ? 'mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4'
                : 'mt-3 space-y-2'
            }
          >
            {visible.map((manga) =>
              mode === 'grid' ? (
                <li key={manga.id} data-testid={`browse-row-${manga.id}`}>
                  <button
                    type="button"
                    data-testid={`browse-open-${manga.id}`}
                    onClick={() => navigate(`/manga/${manga.id}`, { state: { from: '/browse' } })}
                    className="group relative block w-full cursor-pointer overflow-hidden rounded-card bg-surface-raised text-left transition-transform duration-150 hover:-translate-y-0.5 motion-reduce:hover:translate-y-0"
                  >
                    <MangaCover
                      src={manga.thumbnailUrl}
                      title={manga.title}
                      className="aspect-[2/3] w-full"
                    />
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent p-2.5 pt-10">
                      <p className="line-clamp-2 text-xs font-medium leading-snug text-white">
                        {manga.title}
                      </p>
                      {manga.inLibrary ? (
                        <span className="mt-1 inline-block text-[10px] font-semibold uppercase tracking-wide text-accent">
                          In library
                        </span>
                      ) : null}
                    </div>
                  </button>
                </li>
              ) : (
                <li
                  key={manga.id}
                  data-testid={`browse-row-${manga.id}`}
                  className="flex items-center gap-3 rounded-card bg-surface-raised p-3"
                >
                  <MangaCover
                    src={manga.thumbnailUrl}
                    title={manga.title}
                    className="h-14 w-10"
                  />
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
                    onClick={() => navigate(`/manga/${manga.id}`, { state: { from: '/browse' } })}
                    className="hit-target shrink-0 cursor-pointer rounded-pill border border-accent/60 px-3 text-xs text-accent transition-colors hover:bg-accent/10"
                  >
                    Open
                  </button>
                </li>
              )
            )}
          </ul>

          {/* Pagination ----------------------------------------------------------------- */}
          {pageOk && mangas.length > 0 && (
            <div className="mt-6 flex items-center justify-between">
              <button
                type="button"
                disabled={!canPrev}
                onClick={() => setPage((p) => p - 1)}
                className="hit-target cursor-pointer rounded-pill border border-border px-3 py-1.5 text-sm text-text-muted transition-colors disabled:opacity-50 hover:bg-hover-tint hover:text-text"
              >
                <ChevronLeft className="size-4 mr-1.5" aria-hidden="true" /> Prev
              </button>
              <span className="text-xs text-text-muted">Page {page}</span>
              <button
                type="button"
                disabled={!hasNext}
                onClick={() => setPage((p) => p + 1)}
                className="hit-target cursor-pointer rounded-pill border border-border px-3 py-1.5 text-sm text-text-muted transition-colors disabled:opacity-50 hover:bg-hover-tint hover:text-text"
              >
                Next <ChevronRight className="size-4 ml-1.5" aria-hidden="true" />
              </button>
            </div>
          )}
          </TimeoutBoundary>
        </div>
      </div>
    </div>
  )
}
