import { useQuery, useQueryClient } from '@tanstack/react-query'
import { LibraryBig } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { EmptyState } from '@/components/EmptyState'
import { ErrorState } from '@/components/ErrorState'
import { MangaCover } from '@/components/MangaCover'
import { PageBanner } from '@/components/PageBanner'
import { ScreenHeader } from '@/components/ScreenHeader'
import { Skeleton } from '@/components/Skeleton'
import { WindowBar } from '@/components/WindowBar'
import { LIBRARY_EMPTY_STATE } from '@/features/empty-states'
import { ContinueRow } from '@/features/library/ContinueRow'
import { CategoryTabs } from '@/features/library/CategoryTabs'
import { LibraryControls } from '@/features/library/LibraryControls'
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
  type LibraryFilter
} from '@shared/libraryView'
import { recentEntries } from '@shared/recent'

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
  const queryClient = useQueryClient()
  const [sort, setSort] = useViewPref('librarySort')
  const [filter, setFilter] = useViewPref('libraryFilter')
  const [gridSize, setGridSize] = useViewPref('libraryGridSize')
  // FR-LIB-15: the arrangement the reader built by dragging, stored like the other view choices.
  const [cardOrderRaw, setCardOrder] = useViewPref('libraryCardOrder')
  // FR-LIB-14: the category strip is component state, not a stored pref — a category id the engine
  // later deletes must not come back as an empty shelf on the next launch.
  const [category, setCategory] = useState<CategoryTabId>('all')
  const [categoryOrderRaw, setCategoryOrder] = useViewPref('libraryCategoryOrder')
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
              <EmptyState
                title={LIBRARY_EMPTY_STATE.title}
                description={LIBRARY_EMPTY_STATE.description}
                glyph={<LibraryBig aria-hidden="true" className="size-7" />}
                action={
                  <button
                    type="button"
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
              {tabs.length >= MIN_CATEGORY_TABS ? (
                <CategoryTabs
                  tabs={tabs}
                  active={activeCategory}
                  onSelect={setCategory}
                  onReorder={reorderTabs}
                />
              ) : null}
              {filter === 'all' && activeCategory === 'all' ? <ContinueRow shelf={entries} /> : null}
              <section
                aria-label={heading}
                data-testid="library-section"
                data-filter={filter}
                data-category={activeCategory}
                className="mt-8"
              >
                <div className="flex items-baseline justify-between border-b border-white/5 pb-2">
                  <h2 className="text-sm font-semibold text-text">{heading}</h2>
                  <span className="text-xs text-text-subtle tabular-nums">
                    {narrowed
                      ? `${visible.length} of ${tabbed.length}`
                      : libraryCountLabel(tabbed.length)}
                  </span>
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
                      <div key={entry.id} className="min-w-0" {...reorder.slotProps(index)}>
                        <LibraryCard
                          entry={entry}
                          onOpen={() =>
                            navigate(`/manga/${entry.id}`, { state: { from: '/library' } })
                          }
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
            </>
          )}
        </div>
      </div>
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
function LibraryCard({ entry, onOpen }: { entry: LibraryEntry; onOpen: () => void }) {
  return (
    <button
      type="button"
      data-testid={`library-open-${entry.id}`}
      onClick={onOpen}
      className="group block w-full cursor-pointer text-left"
    >
      <span className="relative block overflow-hidden rounded-card bg-surface-raised ring-1 ring-white/5 transition duration-200 group-hover:-translate-y-1 group-hover:shadow-lg group-hover:ring-accent/40 motion-reduce:group-hover:translate-y-0">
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
            {entry.unreadCount > 99 ? '99+' : entry.unreadCount}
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
