import { useQuery, useQueryClient } from '@tanstack/react-query'
import { LibraryBig } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'

import { ConfirmDialog } from '@/components/ConfirmDialog'
import { EmptyState } from '@/components/EmptyState'
import { ErrorState } from '@/components/ErrorState'
import { MangaCover } from '@/components/MangaCover'
import { PageBanner } from '@/components/PageBanner'
import { ScreenHeader } from '@/components/ScreenHeader'
import { Skeleton } from '@/components/Skeleton'
import { WindowBar } from '@/components/WindowBar'
import { LIBRARY_EMPTY_STATE } from '@/features/empty-states'
import { ContinueRow } from '@/features/library/ContinueRow'
import { BookmarksRow } from '@/features/library/BookmarksRow'
import { CategoryTabs } from '@/features/library/CategoryTabs'
import { LibraryControls } from '@/features/library/LibraryControls'
import { ScreenshotGrid } from '@/features/library/ScreenshotShelf'
import { useScreenshotCount } from '@/features/library/useScreenshotCount'
import { ShelfCardMenu } from '@/features/library/ShelfCardMenu'
import { useShelfReorder } from '@/features/library/useShelfReorder'
import { useViewPref } from '@/lib/useViewPref'
import { useSettings } from '@/store/settings'
import { useFavourites } from '@/lib/useFavourites'
import { toast } from '@/store/toasts'
import { libraryCountLabel, type LibraryEntry } from '@shared/library'
import {
  MIN_CATEGORY_TABS,
  categoryTabs,
  formatCategoryOrder,
  moveCategoryTab,
  parseCategoryOrder,
  resolveCategory,
  shelfCategories,
  shelfForCategory,
  type CategoryTabId
} from '@shared/categories'
import {
  cardMoveTarget,
  formatCardOrder,
  normalizeCardOrder,
  parseCardOrder,
  reorderShelfOrder
} from '@shared/libraryOrder'
import {
  LIBRARY_SORT_OPTIONS,
  filterLibraryEntries,
  libraryFilterCount,
  libraryFilterEmptyCopy,
  libraryFilterHeading,
  libraryGridMinWidth,
  sortLibraryEntries,
  unreadBadge,
  type LibraryFilter
} from '@shared/libraryView'
import { recentEntries } from '@shared/recent'
import { hasMissingSource, loadedSourceIds } from '@shared/libraryAvailability'
import { bulkSetLibrary, bulkToggleSummary } from '@shared/libraryBulk'

/**
 * The shelf grid is `auto-fill` from the chosen card width, not a fixed column count: the slider
 * sets how large a cover is, and the pane decides how many fit. `gap-x-5` / `gap-y-8` match the
 * 2026-11 shelf, so the default five columns look unchanged.
 */
const SHELF_GRID = 'grid gap-x-5 gap-y-8'

/**
 * Stage 4: the shelf (FR-LIB-01, FR-LIB-10, FR-LIB-13).
 *
 * The rows are the engine's own `inLibrary` titles, so the screen has nothing to keep in sync:
 * adding from Details, reading a chapter or removing a title all change the same rows the next
 * visit asks for. Loading, failure and empty are three different screens — an empty shelf is
 * never an error, and an error never pretends the shelf is empty.
 *
 * Sort, filter and card size are layout choices, so they go through the FR-UI-04 registry rather
 * than component state: navigating away and back should not reset how the shelf was arranged.
 * "Last read" is joined from the reading history the reader already writes; nothing new is stored.
 */
export function LibraryScreen() {
  const api = window.api
  const navigate = useNavigate()
  const location = useLocation()
  const queryClient = useQueryClient()
  const [sort, setSort] = useViewPref('librarySort')
  const [filter, setFilter] = useViewPref('libraryFilter')
  const [gridSize, setGridSize] = useViewPref('libraryGridSize')
  // FR-LIB-15: the arrangement the reader built by dragging, stored like the other view choices.
  const [cardOrderRaw, setCardOrder] = useViewPref('libraryCardOrder')
  // FR-LIB-14: the category strip is component state, not a stored pref — a category id the engine
  // later deletes must not come back as an empty shelf on the next launch. The Categories screen
  // can deep-link straight into one (`/library?category=7`); `resolveCategory` below still falls
  // back to All when that id is no longer there.
  const [category, setCategory] = useState<CategoryTabId>(() => {
    const id = Number(new URLSearchParams(location.search).get('category'))
    return Number.isSafeInteger(id) && id >= 0 ? id : 'all'
  })
  const [categoryOrderRaw, setCategoryOrder] = useViewPref('libraryCategoryOrder')
  // The virtual Screenshots shelf sits in the category strip; it is a local view, not an engine category.
  const [showScreenshots, setShowScreenshots] = useState(false)
  const shotCount = useScreenshotCount()
  const reading = useSettings((state) => state.reading)
  const incognito = useSettings((state) => state.incognito)
  const setIncognito = useSettings((state) => state.setIncognito)
  const favourites = useFavourites()
  const gridRef = useRef<HTMLDivElement>(null)
  const [menu, setMenu] = useState<{
    entry: LibraryEntry
    index: number
    point: { x: number; y: number }
    trigger: HTMLElement
  } | null>(null)

  const library = useQuery({
    queryKey: ['library'],
    queryFn: () => api.libraryList(),
    // The shelf is a snapshot of engine rows that change elsewhere (Details, the reader), so a
    // visit always asks again rather than trusting the global 30 s window.
    staleTime: 0,
    retry: false
  })

  // FR-LIB-11: the engine's loaded source list. A source appears here only while its extension is
  // installed, so a shelf row whose sourceId is absent is unopenable. A slow or failed answer means
  // "unknown", not "everything is missing": the shelf keeps its normal look until the list arrives.
  const sources = useQuery({
    queryKey: ['browse', 'sources'],
    queryFn: () => api.discoverySources(),
    staleTime: 30_000,
    retry: false
  })
  const loaded = useMemo(
    () => (sources.data?.ok ? loadedSourceIds(sources.data.data) : null),
    [sources.data]
  )
  // FR-LIB-11: opening a title whose source is gone is refused and routed to Extensions instead of
  // navigating into an engine error.
  const [blocked, setBlocked] = useState<LibraryEntry | null>(null)
  // FR-LIB-09: selection mode for library-wide actions. Selecting turns card clicks into toggles
  // and suspends drag-reorder, so a drag can never fight a selection.
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<readonly number[]>([])
  const [removing, setRemoving] = useState(false)

  const result = library.data
  const entries = useMemo(() => (result?.ok ? result.data : []), [result])
  const failed = library.isError || (result !== undefined && !result.ok)

  // One timestamp per title: the newest read wins when two sources have progress for the same id.
  const lastReadByManga = useMemo(() => {
    const map = new Map<number, string>()
    for (const row of recentEntries(reading, 500)) {
      if (row.updatedAt !== null && !map.has(row.mangaId)) map.set(row.mangaId, row.updatedAt)
    }
    return map
  }, [reading])

  // FR-LIB-14: the strip is built from the shelf itself, so a tab count never needs a second
  // request and can never disagree with the grid it filters.
  const categories = useMemo(
    () => shelfCategories(entries, parseCategoryOrder(categoryOrderRaw)),
    [entries, categoryOrderRaw]
  )
  const tabs = useMemo(
    () => categoryTabs(entries, parseCategoryOrder(categoryOrderRaw)),
    [entries, categoryOrderRaw]
  )
  // A category the engine removed while the strip was open falls back to All, not to no rows.
  const activeCategory = resolveCategory(category, categories)
  const tabbed = useMemo(() => shelfForCategory(entries, activeCategory), [entries, activeCategory])

  // The sort runs over the whole tab and the filter runs second: a filtered grid shows the chosen
  // order with holes in it, never an order of its own.
  const ordered = useMemo(
    () => sortLibraryEntries(tabbed, sort, lastReadByManga, parseCardOrder(cardOrderRaw)),
    [tabbed, sort, lastReadByManga, cardOrderRaw]
  )

  const visible = useMemo(
    () => filterLibraryEntries(ordered, filter, favourites.keys),
    [ordered, filter, favourites.keys]
  )
  const narrowed = filter !== 'all' || activeCategory !== 'all'

  const counts = useMemo(
    () => ({
      all: tabbed.length,
      unread: libraryFilterCount(tabbed, 'unread'),
      completed: libraryFilterCount(tabbed, 'completed'),
      favourites: libraryFilterCount(tabbed, 'favourites', favourites.keys),
      downloaded: libraryFilterCount(tabbed, 'downloaded')
    }),
    [tabbed, favourites.keys]
  )

  const gridStyle = useMemo(
    () => ({
      gridTemplateColumns: `repeat(auto-fill, minmax(${libraryGridMinWidth(gridSize)}px, 1fr))`
    }),
    [gridSize]
  )

  /** The columns the grid actually drew — an up/down move needs that number, not the slider step. */
  const columnCountRef = useRef(1)
  const [columnCount, setColumnCount] = useState(1)
  const columnsForMove = useCallback((): number => columnCountRef.current, [])

  useEffect(() => {
    const node = gridRef.current
    if (node === null) return
    const measure = (): void => {
      const tracks = getComputedStyle(node).gridTemplateColumns
      const count = tracks.split(' ').filter((part) => part !== '').length || 1
      columnCountRef.current = count
      setColumnCount(count)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [gridSize, visible.length])

  const moveVisible = useCallback(
    (from: number, to: number) => {
      const next = normalizeCardOrder(
        reorderShelfOrder({
          allIds: ordered.map((row) => row.id),
          visibleIds: visible.map((row) => row.id),
          from,
          to
        }),
        entries
      )
      setCardOrder(formatCardOrder(next))
      // A hand arrangement is not the automatic sort any more, and the menu has to say so.
      if (sort !== 'manual') setSort('manual')
    },
    [entries, ordered, visible, setCardOrder, setSort, sort]
  )

  const openMenu = useCallback(
    (index: number, point: { x: number; y: number }, trigger: HTMLElement) => {
      const entry = visible[index]
      if (entry === undefined) return
      setMenu({ entry, index, point, trigger })
    },
    [visible]
  )

  const closeMenu = useCallback(() => setMenu(null), [])

  /** A tab drag is stored locally: the engine's category patch has no `order` field to call. */
  const reorderTabs = useCallback(
    (from: number, to: number) => {
      const next = moveCategoryTab(parseCategoryOrder(categoryOrderRaw), categories, from, to)
      setCategoryOrder(formatCategoryOrder(next))
    },
    [categories, categoryOrderRaw, setCategoryOrder]
  )

  const reorder = useShelfReorder({
    visibleIds: useMemo(() => visible.map((row) => row.id), [visible]),
    columns: columnsForMove,
    onMove: moveVisible,
    onMenu: openMenu
  })

  const removeTitle = useCallback(
    async (entry: LibraryEntry) => {
      const removed = await api.librarySet({ mangaId: entry.id, inLibrary: false })
      if (!removed.ok) {
        toast.error('Could not remove that title', removed.error.message)
        return
      }
      void queryClient.invalidateQueries({ queryKey: ['library'] })
      if (cardOrderRaw !== '') {
        setCardOrder(
          formatCardOrder(parseCardOrder(cardOrderRaw).filter((id) => id !== entry.id))
        )
      }
      toast.success('Removed from library', entry.title, {
        label: 'Undo',
        run: () => {
          void (async () => {
            const restored = await api.librarySet({ mangaId: entry.id, inLibrary: true })
            if (restored.ok) void queryClient.invalidateQueries({ queryKey: ['library'] })
            else toast.error('Could not put that title back', restored.error.message)
          })()
        }
      })
    },
    [api, cardOrderRaw, queryClient, setCardOrder]
  )

  /**
   * FR-LIB-09: remove every selected title, one engine write each, then one Undo that puts back
   * exactly the ids that landed. A refusal never aborts the batch and is named in the toast.
   */
  const bulkRemove = useCallback(async () => {
    if (selected.length === 0 || removing) return
    setRemoving(true)
    const ids = [...selected]
    const toggle = (mangaId: number, inLibrary: boolean) => api.librarySet({ mangaId, inLibrary })
    try {
      const outcome = await bulkSetLibrary(ids, false, toggle)
      void queryClient.invalidateQueries({ queryKey: ['library'] })
      if (cardOrderRaw !== '') {
        setCardOrder(
          formatCardOrder(parseCardOrder(cardOrderRaw).filter((id) => !outcome.landed.includes(id)))
        )
      }
      setSelected([])
      setSelecting(false)
      if (outcome.landed.length === 0) {
        toast.error('Could not remove those titles', outcome.failed[0]?.message ?? 'The engine refused.')
        return
      }
      toast.success(
        bulkToggleSummary(outcome, 'Removed'),
        outcome.failed.length > 0
          ? `${outcome.failed.length} refused: ${outcome.failed[0].message}`
          : 'Undo puts them all back.',
        {
          label: 'Undo',
          run: () => {
            void (async () => {
              const back = await bulkSetLibrary(outcome.landed, true, toggle)
              void queryClient.invalidateQueries({ queryKey: ['library'] })
              if (back.failed.length > 0) {
                toast.error('Could not put some titles back', back.failed[0].message)
              }
            })()
          }
        }
      )
    } finally {
      setRemoving(false)
    }
  }, [api, cardOrderRaw, queryClient, removing, selected, setCardOrder])

  const toggleSelect = useCallback((id: number) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }, [])

  const heading =
    activeCategory === 'all'
      ? libraryFilterHeading(filter)
      : (categories.find((row) => row.id === activeCategory)?.name ?? libraryFilterHeading(filter))
  const sortLabel =
    LIBRARY_SORT_OPTIONS.find((option) => option.value === sort)?.label.toLowerCase() ?? 'date added'

  return (
    <div className="relative h-full">
      <div className="relative isolate h-full overflow-y-auto">
        <PageBanner heightClassName="h-[190px]" />
        {/* No title bar here any more, but the frameless window still needs a drag strip. */}
        <WindowBar
          testid="library-drag-bar"
          className="absolute inset-x-0 top-0 border-0 bg-transparent"
        >
          {null}
        </WindowBar>
        <div className="mx-auto w-full max-w-5xl px-6 pt-5 pb-12">
          <ScreenHeader
            icon={<LibraryBig aria-hidden="true" className="size-5" />}
            title="Library"
            titleAccessory={
              entries.length > 0 ? (
                <span
                  data-testid="library-count"
                  className="rounded-pill border border-border/70 bg-surface/70 px-2.5 py-0.5 text-xs font-medium text-text-muted tabular-nums"
                >
                  {narrowed
                    ? `${visible.length} of ${tabbed.length}`
                    : libraryCountLabel(entries.length)}
                </span>
              ) : undefined
            }
            subtitle={
              entries.length > 0
                ? `Sorted by ${sortLabel}.`
                : 'Your shelf, ready when you are.'
            }
          />

          {library.isPending ? (
            <LibrarySkeleton gridStyle={gridStyle} />
          ) : failed ? (
            <div className="mt-8">
              {result !== undefined && !result.ok ? (
                <ErrorState
                  title="Your library didn’t load"
                  message={result.error.message}
                  onRetry={() => void library.refetch()}
                />
              ) : (
                <ErrorState
                  title="Your library didn’t load"
                  cause={library.error}
                  onRetry={() => void library.refetch()}
                />
              )}
            </div>
          ) : entries.length === 0 ? (
            <div className="mt-6">
              {/* Bookmarks are explicit saves, shelf or not — they stay visible above the empty state. */}
              <BookmarksRow />
              <EmptyState
                title={LIBRARY_EMPTY_STATE.title}
                description={LIBRARY_EMPTY_STATE.description}
                glyph={<LibraryBig aria-hidden="true" className="size-7" />}
                action={
                  <button
                    type="button"
                    data-tour="library-start"
                    onClick={() => navigate(LIBRARY_EMPTY_STATE.actionTo)}
                    className="hit-target btn-primary cursor-pointer rounded-pill px-4 text-sm font-semibold"
                  >
                    {LIBRARY_EMPTY_STATE.actionLabel}
                  </button>
                }
              />
            </div>
          ) : (
            <>
              {/* The continue row answers "pick up where I left off"; a filter or a category is a
                  question about the shelf, so the row would sit above a grid with a title that is
                  not in it. It comes back with All on both. */}
              {tabs.length >= MIN_CATEGORY_TABS || shotCount > 0 ? (
                <CategoryTabs
                  tabs={tabs}
                  active={activeCategory}
                  onSelect={(id) => {
                    setCategory(id)
                    setShowScreenshots(false)
                  }}
                  onReorder={reorderTabs}
                  extraTabs={
                    shotCount > 0 ? (
                      <button
                        type="button"
                        role="tab"
                        aria-selected={showScreenshots}
                        data-testid="library-category-screenshots"
                        onClick={() => setShowScreenshots(true)}
                        className={`inline-flex items-center gap-1.5 rounded-pill border px-3 py-1 text-xs font-medium transition-colors ${
                          showScreenshots
                            ? 'border-accent/60 bg-accent/15 text-text'
                            : 'border-border/70 text-text-muted hover:bg-hover-tint hover:text-text'
                        }`}
                      >
                        Screenshots
                        <span className="tabular-nums opacity-70">{shotCount}</span>
                      </button>
                    ) : null
                  }
                />
              ) : null}
              {filter === 'all' && activeCategory === 'all' && !showScreenshots ? (
                <>
                  <ContinueRow shelf={entries} />
                  <BookmarksRow />
                </>
              ) : null}
              {showScreenshots ? (
                <section className="mt-8" data-testid="library-section" data-category="screenshots">
                  <div className="flex items-center justify-between border-b border-white/5 pb-2">
                    <h2 className="text-sm font-semibold text-text">Screenshots</h2>
                    <span className="text-xs text-text-subtle tabular-nums">
                      {shotCount} {shotCount === 1 ? 'image' : 'images'}
                    </span>
                  </div>
                  <div className="mt-5">
                    <ScreenshotGrid />
                  </div>
                </section>
              ) : (
              <section
                aria-label={heading}
                data-testid="library-section"
                data-tour="library-start"
                data-filter={filter}
                data-category={activeCategory}
                className="mt-8"
              >
                <div className="flex items-center justify-between border-b border-white/5 pb-2">
                  <h2 className="text-sm font-semibold text-text">{heading}</h2>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      data-testid="library-select-toggle"
                      aria-pressed={selecting}
                      onClick={() => {
                        setSelecting((on) => !on)
                        setSelected([])
                      }}
                      className="hit-target cursor-pointer rounded-pill border border-border px-3 py-1 text-xs font-medium text-text-muted transition-colors hover:border-accent hover:text-text"
                    >
                      {selecting ? 'Cancel selection' : 'Select'}
                    </button>
                    <span className="text-xs text-text-subtle tabular-nums">
                      {narrowed
                        ? `${visible.length} of ${tabbed.length}`
                        : libraryCountLabel(tabbed.length)}
                    </span>
                  </div>
                </div>

                <LibraryControls
                  filter={filter}
                  onFilter={(next: LibraryFilter) => {
                    // Downloaded is inert until Stage 5; a click can never store it.
                    if (next !== 'downloaded') setFilter(next)
                  }}
                  sort={sort}
                  onSort={setSort}
                  gridSize={gridSize}
                  onGridSize={setGridSize}
                  counts={counts}
                  incognito={incognito}
                  onIncognito={(on) => void setIncognito(on)}
                />

                {/* FR-LIB-09: the library-wide action bar. Only Remove is wired today; mark-all-read
                    and download-unread need engine calls this app does not have yet. */}
                {selecting ? (
                  <div
                    data-testid="library-select-bar"
                    className="mt-4 flex flex-wrap items-center gap-2 rounded-card border border-accent/40 bg-accent/10 px-3 py-2"
                  >
                    <p className="text-sm font-medium text-text" data-testid="library-select-count">
                      {selected.length} selected
                    </p>
                    <button
                      type="button"
                      data-testid="library-select-all"
                      onClick={() => setSelected(visible.map((entry) => entry.id))}
                      className="hit-target cursor-pointer rounded-pill border border-border px-3 py-1 text-xs font-medium text-text-muted transition-colors hover:border-accent hover:text-text"
                    >
                      Select all shown
                    </button>
                    <button
                      type="button"
                      data-testid="library-bulk-remove"
                      disabled={selected.length === 0 || removing}
                      onClick={() => void bulkRemove()}
                      className="hit-target cursor-pointer rounded-pill bg-danger px-3 py-1 text-xs font-semibold text-bg transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {removing ? 'Removing…' : 'Remove from library'}
                    </button>
                    <button
                      type="button"
                      data-testid="library-select-done"
                      onClick={() => {
                        setSelecting(false)
                        setSelected([])
                      }}
                      className="hit-target cursor-pointer rounded-pill border border-border px-3 py-1 text-xs font-medium text-text-muted transition-colors hover:border-accent hover:text-text"
                    >
                      Done
                    </button>
                  </div>
                ) : null}

                {visible.length === 0 ? (
                  <FilteredEmpty
                    filter={filter}
                    onShowAll={() => setFilter('all')}
                  />
                ) : (
                  <div
                    ref={gridRef}
                    className={`mt-5 select-none ${SHELF_GRID}`}
                    style={gridStyle}
                    data-testid="library-grid"
                    data-grid-size={gridSize}
                    data-dragging={reorder.dragging}
                  >
                    {visible.map((entry, index) => (
                      <div
                        key={entry.id}
                        className="min-w-0"
                        {...(selecting ? {} : reorder.slotProps(index))}
                      >
                        <LibraryCard
                          entry={entry}
                          missing={hasMissingSource(entry, loaded)}
                          selecting={selecting}
                          selected={selected.includes(entry.id)}
                          onOpen={() => {
                            if (selecting) {
                              toggleSelect(entry.id)
                              return
                            }
                            if (hasMissingSource(entry, loaded)) {
                              setBlocked(entry)
                              return
                            }
                            navigate(`/manga/${entry.id}`, { state: { from: '/library' } })
                          }}
                        />
                      </div>
                    ))}
                  </div>
                )}

                {menu !== null ? (
                  <ShelfCardMenu
                    title={menu.entry.title}
                    index={menu.index}
                    count={visible.length}
                    columns={columnCount}
                    point={menu.point}
                    trigger={menu.trigger}
                    onMove={(move) => {
                      const to = cardMoveTarget(menu.index, visible.length, columnCount, move)
                      if (to !== null) moveVisible(menu.index, to)
                    }}
                    onRemove={() => void removeTitle(menu.entry)}
                    onClose={closeMenu}
                  />
                ) : null}
              </section>
              )}
            </>
          )}
        </div>
      </div>

      {/* FR-LIB-11: a title whose extension is uninstalled keeps its shelf row and progress, but
          opening it routes to Extensions instead of an engine error (FR-BRW-08). */}
      <ConfirmDialog
        open={blocked !== null}
        title="Source unavailable — install the extension"
        description={
          blocked === null
            ? ''
            : `${blocked.sourceName ?? 'This source'} is no longer installed. Your unread counts and reading progress are kept, and come back when you reinstall the extension.`
        }
        confirmLabel="Open Extensions"
        cancelLabel="Not now"
        onConfirm={() => {
          setBlocked(null)
          navigate('/extensions')
        }}
        onCancel={() => setBlocked(null)}
      />
    </div>
  )
}

/**
 * A filter that matches nothing is not an empty library: the way out is one click, and the card
 * says which filter is hiding the rows instead of asking the reader to work it out.
 */
function FilteredEmpty({ filter, onShowAll }: { filter: LibraryFilter; onShowAll: () => void }) {
  const copy = libraryFilterEmptyCopy(filter)
  return (
    <div data-testid="library-filter-empty" className="mt-4 rounded-card border border-border/60">
      <EmptyState
        title={copy.title}
        description={copy.description}
        glyph={<LibraryBig aria-hidden="true" className="size-7" />}
        action={
          <button
            type="button"
            data-testid="library-show-all"
            onClick={onShowAll}
            className="hit-target cursor-pointer rounded-pill border border-border px-4 text-sm font-medium text-text-muted transition-colors hover:bg-hover-tint hover:text-text"
          >
            Show all titles
          </button>
        }
      />
    </div>
  )
}

/**
 * One shelf card. The art lifts and picks up an accent edge on hover, the way Discover's
 * posters do; the unread count sits on the art where it is read at a glance, never in the
 * title line where it would be mistaken for part of the name.
 */
function LibraryCard({
  entry,
  missing,
  selecting,
  selected,
  onOpen
}: {
  entry: LibraryEntry
  missing: boolean
  selecting: boolean
  selected: boolean
  onOpen: () => void
}) {
  return (
    <button
      type="button"
      data-testid={`library-open-${entry.id}`}
      aria-pressed={selecting ? selected : undefined}
      onClick={onOpen}
      className="group block w-full cursor-pointer text-left"
    >
      <span
        className={`relative block overflow-hidden rounded-card bg-surface-raised transition duration-200 group-hover:-translate-y-1 group-hover:shadow-lg motion-reduce:group-hover:translate-y-0 ${
          selecting && selected
            ? 'ring-2 ring-accent'
            : 'ring-1 ring-white/5 group-hover:ring-accent/40'
        }`}
      >
        <MangaCover
          src={entry.thumbnailUrl}
          title={entry.title}
          width={360}
          className="aspect-[2/3] w-full"
        />
        {/* A faint foot shadow keeps the art readable against the card's own dark edge. */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/35 to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100"
        />
        {entry.unreadCount > 0 ? (
          <span
            data-testid={`library-unread-${entry.id}`}
            className="absolute right-2 top-2 inline-flex min-w-7 items-center justify-center rounded-pill bg-accent px-2 py-0.5 text-[11px] font-semibold leading-tight text-bg shadow-[0_1px_5px_rgba(0,0,0,0.4)]"
            title={`${entry.unreadCount} unread ${entry.unreadCount === 1 ? 'chapter' : 'chapters'}`}
          >
            {unreadBadge(entry.unreadCount)}
          </span>
        ) : null}
        {/* FR-LIB-11: the title is kept, but its source extension is gone. The badge says so on the
            cover; clicking opens the Extensions route instead of an engine error. */}
        {missing ? (
          <span
            data-testid={`library-missing-${entry.id}`}
            className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-pill bg-amber-500/90 px-2 py-0.5 text-[10px] font-semibold leading-tight text-bg shadow-[0_1px_5px_rgba(0,0,0,0.4)]"
            title="The source extension is no longer installed"
          >
            <span aria-hidden="true">⚠</span>
            Missing extension
          </span>
        ) : null}
        {/* FR-LIB-09: in selection mode the card is a checkbox, not a link. */}
        {selecting ? (
          <span
            data-testid={`library-select-${entry.id}`}
            aria-hidden="true"
            className={`absolute bottom-2 left-2 grid size-6 place-items-center rounded border text-sm font-bold transition-colors ${
              selected
                ? 'border-accent bg-accent text-bg'
                : 'border-white/40 bg-black/40 text-transparent'
            }`}
          >
            ✓
          </span>
        ) : null}
      </span>
      <span className="mt-3 block">
        <span className="line-clamp-2 min-h-[38.5px] text-sm font-medium leading-snug text-text">
          {entry.title}
        </span>
        {entry.sourceName !== null ? (
          <span className="mt-1 flex items-center gap-1.5 text-xs text-text-subtle">
            <span aria-hidden="true" className="size-1 shrink-0 rounded-full bg-accent/70" />
            <span className="truncate">{entry.sourceName}</span>
          </span>
        ) : null}
      </span>
    </button>
  )
}

/** The same card geometry, so the shelf does not jump when the rows arrive. */
function LibrarySkeleton({ gridStyle }: { gridStyle: { gridTemplateColumns: string } }) {
  return (
    <section aria-label="All titles" className="mt-8" data-testid="library-loading">
      <div className="flex items-baseline justify-between border-b border-white/5 pb-2">
        <h2 className="text-sm font-semibold text-text">All titles</h2>
      </div>
      <div className={`mt-5 ${SHELF_GRID}`} style={gridStyle}>
        {Array.from({ length: 10 }, (_, index) => (
          <div key={index}>
            <Skeleton className="aspect-[2/3] w-full" height="auto" radius="card" />
            <Skeleton className="mt-3 w-4/5" height={14} />
            <Skeleton className="mt-2 w-2/5" height={10} />
          </div>
        ))}
      </div>
    </section>
  )
}
