import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Blocks, LayoutGrid, List, LoaderCircle } from 'lucide-react'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { ENGINE_BOOT_TIMEOUT_MS, SCREEN_LOAD_TIMEOUT_MS } from '@shared/config'
import { repoHost } from '@shared/discovery'
import type { DiscoveryResult, DiscoverySource } from '@shared/discovery'
import type { ExtensionAction, ExtensionSummary, ExtensionsView, RepoSummary } from '@shared/extensions'
import { repoUrlProblem } from '@shared/setup'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Badge } from '@/components/Badge'
import { ErrorState } from '@/components/ErrorState'
import { PageBanner } from '@/components/PageBanner'
import { ScreenHeader } from '@/components/ScreenHeader'
import { ToolbarButton } from '@/components/ToolbarButton'
import { SelectMenu } from '@/components/SelectMenu'
import { TimeoutBoundary } from '@/components/TimeoutBoundary'
import { WindowBar } from '@/components/WindowBar'
import { describeFailure, reportFailure } from '@/lib/errors'
import { countVisibleUpdates } from '@/lib/extensionUpdates'
import { invalidateSourceQueries } from '@/lib/sourceQueries'
import { useEngineStatus } from '@/lib/useEngineStatus'
import { useViewPref } from '@/lib/useViewPref'
import { useSettings } from '@/store/settings'
import { toast } from '@/store/toasts'
import { notifyTourAction, TOUR_ACTION_STEPS } from '@/features/tour/actionBridge'
import { BackToTop } from '@/components/BackToTop'
import { scrollToTop, useBackToTop } from '@/lib/backToTop'
import { ExtensionIcon } from './ExtensionIcon'
import { ExtensionsSkeleton } from './ExtensionsSkeleton'
import { repoState } from './repoStatus'
import { VisitSourceDialog } from './VisitSourceDialog'

type SortKey = 'az' | 'za' | 'store' | 'lang'

/** Filtering by install state is transient like the text filter, so it is not a view preference. */
type InstallFilter = 'all' | 'installed' | 'available' | 'updates'

const INSTALL_FILTER_LABELS: Record<InstallFilter, string> = {
  all: 'All',
  installed: 'Installed',
  available: 'Not installed',
  updates: 'Updates available'
}

/** 1,435 rows at once is heavy even before icons; 60 at a time stays instant. */
const PAGE_SIZE = 60

const SORT_LABELS: Record<SortKey, string> = {
  az: 'A–Z',
  za: 'Z–A',
  store: 'By store',
  lang: 'By language'
}

function compare(a: ExtensionSummary, b: ExtensionSummary, key: SortKey): number {
  if (key === 'store') {
    return (a.storeName ?? '').localeCompare(b.storeName ?? '') || a.name.localeCompare(b.name)
  }
  if (key === 'lang') {
    return a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name)
  }
  return a.name.localeCompare(b.name)
}

/**
 * Stage 2: the catalogue and the repo list (FR-EXT-01..04).
 *
 * Two owners meet here: the engine decides what is installed, `settings.json` remembers the
 * repos the owner chose. Every action answers with a fresh `ExtensionsView`, so the screen
 * never guesses what the engine did. The repo list is editable after setup; removing one warns
 * first because the engine deletes that store's extensions with it (D-57).
 *
 * The two jobs are split into tabs because five repo cards used to push the catalogue — the
 * daily job (install/update) — below the fold. Counts sit in the tab labels so neither side is
 * hidden while the other is open.
 */
export function ExtensionsScreen() {
  const api = window.api
  const queryClient = useQueryClient()
  const showAdultContent = useSettings((state) => state.showAdultContent)

  const [tab, setTab] = useViewPref('extensionsTab')
  const [mode, setMode] = useViewPref('extensionsView')
  const [sort, setSort] = useViewPref('extensionsSort')
  const [filter, setFilter] = useState('')
  const [installFilter, setInstallFilter] = useState<InstallFilter>('all')
  const [shown, setShown] = useState(PAGE_SIZE)
  const { visible: showBackToTop, handleScroll: onPaneScroll } = useBackToTop()
  const scrollRef = useRef<HTMLDivElement>(null)

  const [url, setUrl] = useState('')
  const [addError, setAddError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [syncError, setSyncError] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [busy, setBusy] = useState<string | null>(null)
  const [confirmUninstall, setConfirmUninstall] = useState<ExtensionSummary | null>(null)
  const [confirmRepo, setConfirmRepo] = useState<RepoSummary | null>(null)
  /** Set between Add and the untrusted-code confirmation (FR-EXT-02). */
  const [pendingRepoUrl, setPendingRepoUrl] = useState<string | null>(null)
  /** Set only when Visit has a real choice to offer; a single-source extension goes straight on. */
  const [visit, setVisit] = useState<{
    extension: ExtensionSummary
    sources: readonly DiscoverySource[]
  } | null>(null)
  const [, setBrowseSource] = useViewPref('browseSource')
  const navigate = useNavigate()

  const catalogue = useQuery<ExtensionsView>({
    queryKey: ['extensions'],
    queryFn: () => api.extensionsList(),
    retry: false
  })

  const view = catalogue.data
  const installed = useMemo(
    () => (view?.extensions ?? []).filter((extension) => extension.isInstalled),
    [view]
  )
  const updates = useMemo(
    () => countVisibleUpdates(view, showAdultContent),
    [view, showAdultContent]
  )

  /**
   * D-17: with adult content off, NSFW extensions are hidden; MIXED-rated content stays visible
   * with its badge. The engine still returns every row — this is a display gate, not a fetch
   * filter, so switching the setting on needs no round trip.
   */
  const hiddenNsfw = useMemo(
    () => (view?.extensions ?? []).filter((extension) => extension.isNsfw).length,
    [view]
  )

  const matches = useMemo(() => {
    const needle = filter.trim().toLowerCase()
    const rows = (view?.extensions ?? []).filter(
      (row) =>
        (showAdultContent || !row.isNsfw) &&
        (installFilter === 'all' ||
          (installFilter === 'installed'
            ? row.isInstalled
            : installFilter === 'updates'
              ? row.isInstalled && row.hasUpdate
              : !row.isInstalled))
    )
    if (needle === '') return rows
    return rows.filter(
      (row) =>
        row.name.toLowerCase().includes(needle) ||
        row.pkgName.toLowerCase().includes(needle) ||
        row.lang.toLowerCase().includes(needle) ||
        (row.storeName ?? '').toLowerCase().includes(needle)
    )
  }, [view, filter, showAdultContent, installFilter])

  const sorted = useMemo(() => {
    const rows = [...matches]
    rows.sort((a, b) => compare(a, b, sort))
    if (sort === 'za') rows.reverse()
    // "All" is a working list, so what you already have sits at the top and the rest is one
    // scroll away. `sort` is stable, so the chosen order survives inside each group.
    if (installFilter === 'all') {
      rows.sort((a, b) => Number(b.isInstalled) - Number(a.isInstalled))
    }
    return rows
  }, [matches, sort, installFilter])

  const visible = sorted.slice(0, shown)

  // A long fetch must look alive: the engine gives no progress, so the screen counts seconds.
  useEffect(() => {
    if (!syncing) return
    const started = Date.now()
    const timer = setInterval(() => setElapsed(Math.round((Date.now() - started) / 1000)), 500)
    return () => clearInterval(timer)
  }, [syncing])

  function apply(next: ExtensionsView): void {
    queryClient.setQueryData(['extensions'], next)
  }

  /**
   * Refresh is not a re-read: the engine only rebuilds the catalogue when `fetchExtensions`
   * runs, which is where new repos and updates actually arrive. It walks every repo, so the
   * button carries its own visible "Fetching…" state.
   */
  async function sync(): Promise<void> {
    setSyncing(true)
    setElapsed(0)
    setSyncError(false)
    try {
      apply(await api.extensionsSync())
    } catch (cause) {
      reportFailure('extensions:sync', cause)
      setSyncError(true)
      toast.error('Could not refresh the catalogue', describeFailure(cause).message)
    } finally {
      setSyncing(false)
    }
  }

  async function runAction(extension: ExtensionSummary, action: ExtensionAction): Promise<void> {
    setBusy(extension.pkgName)
    try {
      const next = await api.extensionsAct(extension.pkgName, action)
      apply(next)
      // Every cached page, detail and source list may name the extension that just changed: an
      // install adds a source, an uninstall removes one, an update can renumber it. None of the
      // old answers is still trustworthy, so they are all marked stale here rather than in each
      // screen's own copy of this handler.
      void invalidateSourceQueries(queryClient)
      if (action === 'install') {
        toast.success('Extension installed', extension.name)
        notifyTourAction(TOUR_ACTION_STEPS.extensionInstalled)
      } else if (action === 'update') toast.success('Extension updated', extension.name)
      else toast.info('Extension uninstalled', extension.name)
    } catch (cause) {
      reportFailure('extensions:act', cause)
      const failure = describeFailure(cause)
      // A 404 means the cached index names a jar version the repo has retired. Refreshing the
      // catalogue fetches the current index; offer that and one retry rather than a dead end.
      if (action === 'install' && failure.kind === 'not_found') {
        toast.error(`Could not install ${extension.name}`, failure.message, {
          label: 'Refresh sources',
          run: () => void refreshAndRetry(extension)
        })
      } else {
        toast.error(`Could not ${action} ${extension.name}`, failure.message)
      }
    } finally {
      setBusy(null)
      setConfirmUninstall(null)
    }
  }

  /** Rebuild the extension catalogue, then retry one install with the fresh jar URLs. */
  async function refreshAndRetry(extension: ExtensionSummary): Promise<void> {
    setSyncing(true)
    setBusy(extension.pkgName)
    try {
      apply(await api.extensionsSync())
      const next = await api.extensionsAct(extension.pkgName, 'install')
      apply(next)
      void invalidateSourceQueries(queryClient)
      toast.success('Extension installed', extension.name)
      notifyTourAction(TOUR_ACTION_STEPS.extensionInstalled)
    } catch (cause) {
      reportFailure('extensions:refreshAndRetry', cause)
      toast.error('Still could not install that extension', describeFailure(cause).message)
    } finally {
      setSyncing(false)
      setBusy(null)
    }
  }

  /**
   * FR-BRW-01 / D-16: Visit opens Browse on a source this extension provides. One extension can
   * expose dozens of sources, so the source has to be chosen rather than guessed; a
   * single-source extension has nothing to ask.
   *
   * The source list comes from the same `['browse','sources']` entry Browse itself reads, so a
   * visit costs no round trip when Browse has already been opened. A stale entry is refetched:
   * an extension installed a second ago would otherwise look like it has no sources.
   */
  async function openVisit(extension: ExtensionSummary): Promise<void> {
    const cached = queryClient.getQueryData<DiscoveryResult<readonly DiscoverySource[]>>([
      'browse',
      'sources'
    ])
    const fromCache = cached?.ok
      ? cached.data.filter((source) => source.extension.pkgName === extension.pkgName)
      : []

    // The cache is only trusted when it already knows this extension. An extension installed a
    // second ago is absent from a list fetched a minute ago (the key is invalidated, not deleted),
    // and "no sources" would be the wrong answer, so that case asks the engine once more.
    let mine: readonly DiscoverySource[] = fromCache
    if (mine.length === 0) {
      try {
        const fresh = await queryClient.fetchQuery<DiscoveryResult<readonly DiscoverySource[]>>({
          queryKey: ['browse', 'sources'],
          queryFn: () => api.discoverySources(),
          staleTime: 0
        })
        if (!fresh.ok) {
          toast.error('Could not open Browse', fresh.error.message)
          return
        }
        mine = fresh.data.filter((source) => source.extension.pkgName === extension.pkgName)
      } catch (cause) {
        reportFailure('extensions:visit', cause)
        toast.error('Could not open Browse', describeFailure(cause).message)
        return
      }
    }

    if (mine.length === 0) {
      toast.info(
        'No sources yet',
        `${extension.name} did not register a source. Try Refresh, or reinstall it.`
      )
      return
    }
    if (mine.length === 1) {
      goToSource(mine[0].id)
      return
    }
    setVisit({ extension, sources: mine })
  }

  function goToSource(sourceId: string): void {
    setVisit(null)
    // Browse reads the same view preference, so setting it first means the screen opens on the
    // chosen source instead of briefly rendering whatever was selected last.
    setBrowseSource(sourceId)
    // The Sources tab, not whatever tab the catalogue was left on (owner, 2026-11-15): Visit is
    // about the source this extension installed. The tab is a URL parameter, so the preference
    // alone would still land on Discover.
    navigate('/browse?tab=sources')
  }

  /**
   * FR-EXT-02: a repo is third-party code, so adding one is a decision the user makes knowingly,
   * not a side effect of pressing Add. The URL is validated first (an invalid one should fail in
   * the form, not behind a dialog), then the host is named in the confirmation.
   */
  function addRepo(): void {
    const trimmed = url.trim()
    const problem = repoUrlProblem(trimmed)
    if (problem !== null) {
      setAddError(problem)
      return
    }
    setPendingRepoUrl(trimmed)
  }

  async function commitAddRepo(trimmed: string): Promise<void> {
    setPendingRepoUrl(null)
    setAdding(true)
    setAddError(null)
    try {
      const next = await api.extensionsAddRepo(trimmed)
      apply(next)
      setUrl('')
      notifyTourAction(TOUR_ACTION_STEPS.repoAdded)
      toast.success('Repo added', 'Its extensions are in the catalogue now.')
    } catch (cause) {
      reportFailure('extensions:addRepo', cause)
      setAddError(`Could not add that repo. ${describeFailure(cause).message}`)
    } finally {
      setAdding(false)
    }
  }

  async function removeRepo(repo: RepoSummary): Promise<void> {
    setBusy(`repo:${repo.indexUrl}`)
    try {
      const next = await api.extensionsRemoveRepo(repo.indexUrl)
      apply(next)
      toast.info('Repo removed', `${repo.name} and its extensions were removed.`)
    } catch (cause) {
      reportFailure('extensions:removeRepo', cause)
      toast.error(`Could not remove ${repo.name}`, describeFailure(cause).message)
    } finally {
      setBusy(null)
      setConfirmRepo(null)
    }
  }

  const repoCount = view?.repos.length ?? 0
  const total = view?.extensions.length ?? 0

  /**
   * The catalogue call throws `engine_unavailable` for the first seconds of a cold start. That
   * is the boot, not a failure: it belongs on the skeleton, with one Retry only once the wait
   * has actually become unreasonable (FR-UI-01, SYS-09).
   */
  const engine = useEngineStatus()
  const engineReady = engine?.status === 'ready'
  const engineBooting =
    engine !== null && engine.status !== 'ready' && engine.status !== 'failed'
  const warming =
    catalogue.isError && engineBooting && describeFailure(catalogue.error).kind === 'engine'
  const waitingForCatalogue = catalogue.isLoading || warming
  const waitBudget = engineReady ? SCREEN_LOAD_TIMEOUT_MS : ENGINE_BOOT_TIMEOUT_MS

  const wasReady = useRef(engineReady)
  useEffect(() => {
    if (engineReady && !wasReady.current && (catalogue.isError || !catalogue.data)) {
      void catalogue.refetch()
    }
    wasReady.current = engineReady
  }, [engineReady, catalogue])

  // Never offer the way back on Repos, while loading or failed, or on an empty catalogue.
  const canScroll = tab === 'extensions' && !waitingForCatalogue && !catalogue.isError && sorted.length > 0

  return (
    <div className="relative h-full">
      <div
        ref={scrollRef}
        onScroll={onPaneScroll}
        data-testid="extensions-scroll"
        className="relative isolate h-full overflow-y-auto"
      >
        <PageBanner heightClassName="h-[190px]" />
        {/* No title bar here any more, but the frameless window still needs a drag strip. */}
        <WindowBar
          testid="extensions-drag-bar"
          className="absolute inset-x-0 top-0 border-0 bg-transparent"
        >
          {null}
        </WindowBar>

        <div className="mx-auto w-full max-w-5xl px-6 pt-5 pb-6">
          <ScreenHeader
            icon={<Blocks aria-hidden="true" className="size-5" />}
            title="Extensions"
            subtitle="A repo is an extension store. Install the sources you read from; updates arrive with the next refresh."
            actions={
              <ToolbarButton
                variant="glass"
                testId="extensions-refresh"
                label="Refresh"
                onClick={() => void sync()}
                disabled={catalogue.isFetching || syncing}
                className="text-sm"
              >
                {syncing ? 'Fetching…' : catalogue.isFetching ? 'Refreshing…' : 'Refresh'}
              </ToolbarButton>
            }
          />

          <div
            role="tablist"
            aria-label="Extensions sections"
            className="mt-6 flex items-center gap-1 border-b border-border"
          >
            <button
              type="button"
              role="tab"
              id="extensions-tab-extensions"
              aria-selected={tab === 'extensions'}
              aria-controls="extensions-panel"
              data-testid="extensions-tab-extensions"
              data-tour="extensions-list-tab"
              onClick={() => setTab('extensions')}
              className={`hit-target -mb-px cursor-pointer rounded-t-card border-b-2 px-4 text-sm font-medium transition-colors ${
                tab === 'extensions'
                  ? 'border-accent text-text'
                  : 'border-transparent text-text-muted hover:text-text'
              }`}
            >
              Extensions
              <span
                className="ml-2 inline-flex items-center gap-1.5 text-xs text-text-subtle"
                data-testid="extensions-tab-count"
              >
                {view ? total.toLocaleString() : '…'}
                <Badge
                  variant="dot"
                  count={updates}
                  label={
                    updates === 1
                      ? 'extension update available'
                      : 'extension updates available'
                  }
                  tone="notify"
                />
              </span>
            </button>
            <button
              type="button"
              role="tab"
              id="extensions-tab-repos"
              aria-selected={tab === 'repos'}
              aria-controls="extensions-panel"
              data-testid="extensions-tab-repos"
              data-tour="extensions-repos-tab"
              onClick={() => setTab('repos')}
              className={`hit-target -mb-px cursor-pointer rounded-t-card border-b-2 px-4 text-sm font-medium transition-colors ${
                tab === 'repos'
                  ? 'border-accent text-text'
                  : 'border-transparent text-text-muted hover:text-text'
              }`}
            >
              Repos
              <span className="ml-2 text-xs text-text-subtle" data-testid="extensions-repo-count">
                {view ? repoCount : '…'}
              </span>
            </button>
          </div>

          {syncing ? (
            <div
              role="status"
              aria-live="polite"
              data-testid="extensions-indexing"
              className="mt-4 flex flex-wrap items-center gap-3 rounded-card border border-accent/40 bg-accent/10 px-4 py-3 text-sm text-text"
            >
              <span aria-hidden="true" className="size-2 animate-pulse rounded-full bg-accent" />
              <span>
                Fetching extension indexes from {repoCount === 1 ? '1 repo' : `${repoCount} repos`}…{' '}
                {elapsed}s
              </span>
              <span className="text-xs text-text-muted">
                The engine re-checks every repo. Big stores take about ten seconds.
              </span>
            </div>
          ) : null}

          {catalogue.isError && !warming ? (
            <div className="mt-5 rounded-card border border-border bg-surface-raised">
              <ErrorState
                cause={catalogue.error}
                onRetry={() => void sync()}
                retryLabel="Try again"
              />
            </div>
          ) : null}

          <div role="tabpanel" id="extensions-panel" aria-labelledby={`extensions-tab-${tab}`}>
            {tab === 'extensions' ? (
              <section className="mt-5" aria-label="Extensions">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p
                    className="flex flex-wrap items-center gap-1.5 text-xs text-text-muted"
                    data-testid="extensions-counts"
                  >
                    {view ? (
                      <>
                        <span>
                          {total.toLocaleString()} available · {installed.length} installed ·
                        </span>
                        {updates > 0 ? (
                          <button
                            type="button"
                            data-testid="extensions-updates-filter"
                            aria-pressed={installFilter === 'updates'}
                            aria-label={`Show only the ${updates} ${
                              updates === 1 ? 'extension that has an update' : 'extensions that have updates'
                            }`}
                            onClick={() => {
                              setInstallFilter(installFilter === 'updates' ? 'all' : 'updates')
                              setShown(PAGE_SIZE)
                            }}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-pill px-1.5 py-0.5 font-medium text-text transition-colors hover:bg-hover-tint"
                          >
                            <Badge
                              variant="dot"
                              count={updates}
                              label={
                                updates === 1
                                  ? 'extension update available'
                                  : 'extension updates available'
                              }
                              tone="notify"
                              decorative
                            />
                            {updates} {updates === 1 ? 'update' : 'updates'}
                          </button>
                        ) : (
                          <span>0 updates</span>
                        )}
                      </>
                    ) : (
                      'Loading…'
                    )}
                  </p>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pr-2">
                    <div className="flex flex-nowrap items-center gap-1.5">
                      <label className="sr-only" htmlFor="extensions-filter">
                        Filter extensions
                      </label>
                      <input
                        id="extensions-filter"
                        data-testid="extensions-filter"
                        value={filter}
                        onChange={(event) => {
                          setFilter(event.target.value)
                          setShown(PAGE_SIZE)
                        }}
                        placeholder="Filter name, language or store"
                        className="w-64 rounded-pill border border-border bg-surface px-4 py-2 text-sm text-text placeholder:text-text-subtle focus:border-accent focus:outline-none"
                      />

                      <SelectMenu
                        testId="extensions-sort"
                        label="Sort extensions"
                        value={sort}
                        onChange={setSort}
                        options={(Object.keys(SORT_LABELS) as SortKey[]).map((key) => ({
                          value: key,
                          label: SORT_LABELS[key]
                        }))}
                      />

                      <SelectMenu
                        testId="extensions-status"
                        label="Installation status"
                        value={installFilter}
                        onChange={(next) => {
                          setInstallFilter(next)
                          setShown(PAGE_SIZE)
                        }}
                        options={(Object.keys(INSTALL_FILTER_LABELS) as InstallFilter[]).map(
                          (key) => ({ value: key, label: INSTALL_FILTER_LABELS[key] })
                        )}
                      />
                    </div>

                    <div className="flex items-center gap-1" role="group" aria-label="Layout">
                      <button
                        type="button"
                        data-testid="extensions-view-grid"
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
                        data-testid="extensions-view-list"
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
                  </div>
                </div>

                {hiddenNsfw > 0 && !showAdultContent ? (
                  <div
                    role="status"
                    data-testid="extensions-nsfw-notice"
                    className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-card border border-border bg-surface-raised px-4 py-3 text-sm"
                  >
                    <span className="font-medium">
                      {hiddenNsfw.toLocaleString()} extensions hidden
                    </span>
                    <span className="text-text-muted">
                      because 18+ is off — enable “Show adult content” in Setup or Settings.
                    </span>
                  </div>
                ) : null}

                {waitingForCatalogue ? (
                  <div className="mt-4">
                    <TimeoutBoundary
                      waiting
                      skeleton={<ExtensionsSkeleton mode={mode} />}
                      timeoutMs={waitBudget}
                      onRetry={() => void sync()}
                      timeoutTitle={
                        engineReady ? 'The catalogue didn’t load' : 'The engine is still starting'
                      }
                      timeoutMessage={
                        engineReady
                          ? 'The engine has every repo but has not listed them yet. Retry to ask again.'
                          : 'A cold start takes a while on this machine. Retry if it looks stuck.'
                      }
                    >
                      {null}
                    </TimeoutBoundary>
                  </div>
                ) : null}

                {!waitingForCatalogue && view && total === 0 ? (
                  repoCount === 0 ? (
                    <div className="mt-4 rounded-card border border-dashed border-border px-4 py-8 text-center">
                      <p className="text-sm font-medium">No repos yet</p>
                      <p className="mx-auto mt-1 max-w-md text-sm text-text-muted">
                        An extension repo lists the sources you can install. Add one to fill the
                        catalogue.
                      </p>
                      <button
                        type="button"
                        data-testid="extensions-empty-add"
                        onClick={() => setTab('repos')}
                        className="btn-primary hit-target mt-4 cursor-pointer rounded-pill px-4 text-sm font-semibold"
                      >
                        Add a repo
                      </button>
                    </div>
                  ) : (
                    <div className="mt-4 rounded-card border border-dashed border-border px-4 py-8 text-center">
                      <p className="text-sm font-medium">
                        Your repos are added, but they haven’t been listed yet.
                      </p>
                      <p className="mx-auto mt-1 max-w-md text-sm text-text-muted">
                        Fetching the indexes reads each repo once and fills the catalogue.
                      </p>
                      <button
                        type="button"
                        data-testid="extensions-empty-sync"
                        onClick={() => void sync()}
                        disabled={syncing}
                        className="btn-primary hit-target mt-4 cursor-pointer rounded-pill px-4 text-sm font-semibold disabled:opacity-50"
                      >
                        {syncing ? 'Fetching…' : 'Refresh'}
                      </button>
                    </div>
                  )
                ) : null}

                {!waitingForCatalogue &&
                total > 0 &&
                sorted.length === 0 &&
                (filter.trim() !== '' || installFilter !== 'all') ? (
                  <p className="mt-4 text-sm text-text-muted">
                    {filter.trim() !== ''
                      ? `No extension matches “${filter}”.`
                      : installFilter === 'updates'
                        ? 'Every installed extension is up to date.'
                        : installFilter === 'installed'
                          ? 'No extensions are installed yet.'
                          : 'Every extension in the catalogue is installed.'}
                  </p>
                ) : null}

                {sorted.length > 0 ? (
                  <p className="mt-4 text-xs text-text-subtle">
                    Showing {Math.min(shown, sorted.length).toLocaleString()} of{' '}
                    {sorted.length.toLocaleString()}
                    {filter.trim() === '' ? '' : ' matching'}
                  </p>
                ) : null}

                <ul
                  data-testid="extensions-list"
                  data-view={mode}
                  className={
                    mode === 'grid'
                      ? 'mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3'
                      : 'mt-3 space-y-2'
                  }
                >
                  {visible.map((extension, index) => {
                    const pending = busy === extension.pkgName
                    const previous = visible[index - 1]
                    const startsInstalled = extension.isInstalled && previous?.isInstalled !== true
                    const startsAvailable =
                      !extension.isInstalled && previous?.isInstalled === true
                    return (
                      <Fragment key={extension.pkgName}>
                        {installFilter === 'all' && startsInstalled ? (
                          <li className="col-span-full px-1 pt-1 text-[11px] font-semibold uppercase tracking-wide text-text-subtle">
                            Installed
                          </li>
                        ) : null}
                        {installFilter === 'all' && startsAvailable ? (
                          <li className="col-span-full px-1 pt-3 text-[11px] font-semibold uppercase tracking-wide text-text-subtle">
                            Not installed
                          </li>
                        ) : null}
                      <li
                        data-testid={`extensions-row-${extension.pkgName}`}
                        className={`flex rounded-card bg-surface-raised ${
                          mode === 'grid' ? 'flex-col gap-4 p-4' : 'items-center gap-3 p-3'
                        }`}
                      >
                        <ExtensionIcon
                          pkgName={extension.pkgName}
                          name={extension.name}
                          className={mode === 'grid' ? 'size-14 text-lg' : 'size-9 text-sm'}
                        />

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate text-sm font-medium" title={extension.pkgName}>
                              {extension.name}
                            </p>
                            {extension.isNsfw ? (
                              <span className="chip border border-warning/40 px-2 py-0.5 text-[11px] text-warning">
                                18+
                              </span>
                            ) : null}
                            {extension.isObsolete ? (
                              <span className="chip px-2 py-0.5 text-[11px] text-text-subtle">
                                Obsolete
                              </span>
                            ) : null}
                            {extension.hasUpdate ? (
                              <span className="chip px-2 py-0.5 text-[11px] text-accent">Update</span>
                            ) : null}
                          </div>
                          <p className="mt-0.5 truncate text-xs text-text-muted">
                            {[
                              extension.lang.toUpperCase(),
                              extension.versionName,
                              extension.storeName ?? extension.storeIndexUrl ?? 'Unknown repo'
                            ]
                              .filter((part) => part !== '')
                              .join(' · ')}
                          </p>
                        </div>

                        <div
                          className={`flex shrink-0 items-center gap-2 ${
                            mode === 'grid' ? 'mt-1 w-full justify-end' : ''
                          }`}
                        >
                          {!extension.isInstalled ? (
                            <button
                              type="button"
                              data-testid={`extensions-action-${extension.pkgName}`}
                              data-tour="extension-install"
                              disabled={busy !== null}
                              onClick={() => void runAction(extension, 'install')}
                              className="btn-primary hit-target cursor-pointer rounded-pill px-4 text-sm font-semibold disabled:opacity-50"
                            >
                              {pending ? 'Installing…' : 'Install'}
                            </button>
                          ) : (
                            <>
                              {extension.hasUpdate ? (
                                <button
                                  type="button"
                                  data-testid={`extensions-update-${extension.pkgName}`}
                                  disabled={busy !== null}
                                  onClick={() => void runAction(extension, 'update')}
                                  className="hit-target cursor-pointer rounded-pill border border-accent/60 px-4 text-sm text-accent transition-colors hover:bg-accent/10 disabled:opacity-50"
                                >
                                  {pending ? 'Updating…' : 'Update'}
                                </button>
                              ) : (
                                <span className="text-xs text-text-subtle">Installed</span>
                              )}
                              <button
                                type="button"
                                data-testid={`extensions-visit-${extension.pkgName}`}
                                disabled={busy !== null}
                                onClick={() => void openVisit(extension)}
                                className="hit-target cursor-pointer rounded-pill border border-border px-3 text-xs text-text-muted transition-colors hover:border-accent hover:text-text disabled:opacity-50"
                              >
                                Visit
                              </button>
                              <button
                                type="button"
                                data-testid={`extensions-uninstall-${extension.pkgName}`}
                                disabled={busy !== null}
                                onClick={() => setConfirmUninstall(extension)}
                                className="hit-target cursor-pointer rounded-pill border border-border px-3 text-xs text-text-muted transition-colors hover:border-danger hover:text-danger disabled:opacity-50"
                              >
                                Uninstall
                              </button>
                            </>
                          )}
                        </div>
                      </li>
                      </Fragment>
                    )
                  })}
                </ul>

                {shown < sorted.length ? (
                  <div className="mt-4 flex justify-center">
                    <button
                      type="button"
                      data-testid="extensions-show-more"
                      onClick={() => setShown((current) => current + PAGE_SIZE)}
                      className="hit-target cursor-pointer rounded-pill border border-border px-5 text-sm text-text-muted transition-colors hover:border-accent hover:text-text"
                    >
                      Show {Math.min(PAGE_SIZE, sorted.length - shown)} more
                    </button>
                  </div>
                ) : null}
              </section>
            ) : (
              <section className="mt-5" aria-label="Repos">
                <form
                  className="flex flex-col gap-2 rounded-card bg-surface-raised p-3 sm:flex-row"
                  data-tour="repos-add"
                  onSubmit={(event) => {
                    event.preventDefault()
                    addRepo()
                  }}
                >
                  <label className="sr-only" htmlFor="extensions-repo-url">
                    Repo URL
                  </label>
                  <input
                    id="extensions-repo-url"
                    data-testid="extensions-add-input"
                    value={url}
                    onChange={(event) => {
                      setUrl(event.target.value)
                      if (addError !== null) setAddError(null)
                    }}
                    placeholder="https://example.com/repo/index.min.json"
                    spellCheck={false}
                    className="min-w-0 flex-1 rounded-pill border border-border bg-surface px-4 py-2 font-mono text-xs text-text placeholder:text-text-subtle focus:border-accent focus:outline-none"
                  />
                  <button
                    type="submit"
                    data-testid="extensions-add-submit"
                    disabled={adding || url.trim() === ''}
                    className="btn-primary hit-target cursor-pointer rounded-pill px-5 text-sm font-semibold disabled:opacity-50"
                  >
                    {adding ? 'Fetching index…' : 'Add repo'}
                  </button>
                </form>
                {adding ? (
                  <p className="mt-2 text-xs text-text-muted" role="status">
                    The engine is fetching this repo’s index. Large stores take about ten seconds.
                  </p>
                ) : null}
                {addError !== null ? (
                  <p data-testid="extensions-add-error" role="alert" className="mt-2 text-xs text-danger">
                    {addError}
                  </p>
                ) : null}

                <div className="mt-4 space-y-2">
                  {view?.repos.map((repo, index) => {
                    const state = repoState({
                      count: repo.extensionCount,
                      catalogueTotal: total,
                      syncing,
                      syncFailed: syncError
                    })
                    return (
                    <div
                      key={repo.indexUrl}
                      data-testid={`extensions-repo-${index}`}
                      className="flex items-start justify-between gap-3 rounded-card bg-surface-raised p-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium" title={repo.name}>
                          {repo.name}
                        </p>
                        <p
                          className="mt-0.5 truncate font-mono text-xs text-text-subtle"
                          title={repo.indexUrl}
                        >
                          {repo.indexUrl}
                        </p>
                        <p
                          data-testid={`extensions-repo-status-${index}`}
                          data-status={state.kind}
                          className={`mt-1 flex flex-wrap items-center gap-1.5 text-xs ${
                            state.kind === 'failed'
                              ? 'text-danger'
                              : state.kind === 'not-indexed'
                                ? 'text-warning'
                                : 'text-text-muted'
                          }`}
                        >
                          {state.kind === 'fetching' ? (
                            <LoaderCircle aria-hidden="true" className="size-3 animate-spin" />
                          ) : null}
                          {state.label}
                          {state.kind === 'failed' ? (
                            <button
                              type="button"
                              data-testid={`extensions-repo-retry-${index}`}
                              onClick={() => void sync()}
                              className="hit-target cursor-pointer rounded-pill border border-danger/50 px-2 text-[11px] text-danger hover:bg-danger/10"
                            >
                              Retry
                            </button>
                          ) : null}
                        </p>
                      </div>
                      <button
                        type="button"
                        data-testid={`extensions-repo-remove-${index}`}
                        disabled={busy !== null}
                        onClick={() => setConfirmRepo(repo)}
                        className="hit-target shrink-0 cursor-pointer rounded-pill border border-border px-3 text-xs text-text-muted transition-colors hover:border-danger hover:text-danger disabled:opacity-50"
                      >
                        {busy === `repo:${repo.indexUrl}` ? 'Removing…' : 'Remove'}
                      </button>
                    </div>
                    )
                  })}

                  {view && view.repos.length === 0 ? (
                    <p className="rounded-card border border-dashed border-border px-3 py-4 text-sm text-text-muted">
                      No repos yet. Add one above, or re-run setup.
                    </p>
                  ) : null}
                </div>
              </section>
            )}
          </div>
        </div>
      </div>

      {canScroll ? (
        <BackToTop
          testid="extensions-back-to-top"
          visible={showBackToTop}
          onBack={() => scrollToTop(scrollRef.current)}
        />
      ) : null}

      <ConfirmDialog
        open={confirmUninstall !== null}
        title={`Uninstall ${confirmUninstall?.name ?? 'this extension'}?`}
        description="The extension is removed from the engine. Chapters you already downloaded stay on disk. You can install it again from this screen."
        confirmLabel="Uninstall"
        destructive
        onCancel={() => setConfirmUninstall(null)}
        onConfirm={() => {
          if (confirmUninstall) void runAction(confirmUninstall, 'uninstall')
        }}
      />

      <VisitSourceDialog
        open={visit !== null}
        extensionName={visit?.extension.name ?? ''}
        sources={visit?.sources ?? []}
        onCancel={() => setVisit(null)}
        onPick={(source) => goToSource(source.id)}
      />

      <ConfirmDialog
        open={confirmRepo !== null}
        title={`Remove ${confirmRepo?.name ?? 'this repo'}?`}
        description="Every extension this repo provides is deleted with it. This cannot be undone; add the repo again to bring them back."
        confirmLabel="Remove repo"
        destructive
        onCancel={() => setConfirmRepo(null)}
        onConfirm={() => {
          if (confirmRepo) void removeRepo(confirmRepo)
        }}
      />

      {/* FR-EXT-02: extensions are third-party code with the app's own reach, so the host is named
          before anything is fetched from it. */}
      <ConfirmDialog
        open={pendingRepoUrl !== null}
        title={`Add ${pendingRepoUrl ? repoHost(pendingRepoUrl) : 'this repo'}?`}
        description="Extensions are code written by someone else and run with the app's own permissions: an untrusted one can read your library and use your network. Only add repos you trust."
        confirmLabel="Add repo"
        onCancel={() => setPendingRepoUrl(null)}
        onConfirm={() => {
          if (pendingRepoUrl) void commitAddRepo(pendingRepoUrl)
        }}
      />
    </div>
  )
}
