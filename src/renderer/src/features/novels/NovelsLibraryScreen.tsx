/**
 * Novels Library (FR-NOV-01).
 *
 * The content pane under the shared Novels header: a slim toolbar (search, sort,
 * grid/list, category chips) and the novel card grid / list. No banner and no
 * header of its own — the layout owns those — and no Import button: the primary
 * action lives in the header's right slot on this tab.
 * Novel cards follow the manga card geometry so the shelf feels like part of the app.
 */

import { LayoutGrid, List, Plus, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { ConfirmDialog } from '@/components/ConfirmDialog'
import { EmptyState } from '@/components/EmptyState'
import { SelectMenu } from '@/components/SelectMenu'
import { NovelCardMenu } from './NovelCardMenu'
import { NovelCover } from './NovelCover'
import {
  filterAndSortNovels,
  NOVEL_SORTS,
  NOVEL_SOURCE_FILTERS,
  type NovelSortKey,
  type NovelSourceFilter
} from './novelShelfFilters'
import { Skeleton } from '@/components/Skeleton'
import { useSettings } from '@/store/settings'
import { toast } from '@/store/toasts'
import { importFiles } from './importFiles'
import type { NovelCategory, NovelEntry } from '@shared/novel'

const SHELF_GRID = 'grid gap-x-5 gap-y-8'

/** Five columns on a wide window; the pane decides how many fit, matching the manga shelf. */
const GRID_MIN_WIDTH_PX = 168

type ViewMode = 'grid' | 'list'

/** Where the right-click menu is anchored, and the card that should get focus back. */
interface NovelMenuState {
  entry: NovelEntry
  point: { x: number; y: number }
  trigger: HTMLElement
}

export function NovelsLibraryScreen() {
  const navigate = useNavigate()
  const novelsEnabled = useSettings((state) => state.novelsEnabled)
  const [novels, setNovels] = useState<NovelEntry[]>([])
  const [categories, setCategories] = useState<NovelCategory[]>([])
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<NovelSortKey>('added')
  const [sourceFilter, setSourceFilter] = useState<NovelSourceFilter>('all')
  const [view, setView] = useState<ViewMode>('grid')
  const [category, setCategory] = useState<number | null>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  /** True while files are being dragged anywhere over the window. */
  const [dragging, setDragging] = useState(false)
  /** The right-click menu, or null when it is closed. */
  const [menu, setMenu] = useState<NovelMenuState | null>(null)
  /** The novel the delete confirmation is asking about. */
  const [deleting, setDeleting] = useState<NovelEntry | null>(null)
  /** A guard so a double-click on Delete cannot fire two deletes for one novel. */
  const removePending = useRef(false)

  const refresh = async (): Promise<void> => {
    try {
      const result = await window.api.novelsList()
      if (result.ok) setNovels([...result.data])
      else toast.error('Your novels didn’t load', result.error.message)
    } catch (error) {
      toast.error('Your novels didn’t load', error instanceof Error ? error.message : String(error))
    }
  }

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const result = await window.api.novelsList()
        if (!active) return
        if (result.ok) {
          setNovels([...result.data])
        } else {
          toast.error('Your novels didn’t load', result.error.message)
        }
      } catch (error) {
        if (!active) return
        toast.error('Your novels didn’t load', error instanceof Error ? error.message : String(error))
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [])

  // Category chips: a failed load just leaves the chip row empty.
  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const result = await window.api.novelsCategories()
        if (active && result.ok) setCategories([...result.data])
      } catch {
        // chips are optional decoration; ignore
      }
    })()
    return () => {
      active = false
    }
  }, [])

  // The header owns the import button; this screen just refreshes when one finishes.
  useEffect(() => {
    const unsubscribe = window.api.onNovelsImportProgress((progress) => {
      if (progress.kind === 'done') void refresh()
    })
    return unsubscribe
  }, [])

  // Track the drag on the window rather than on this screen's own box. A counter
  // on dragenter/dragleave can only stay ahead of the browser if every enter has a
  // matching leave, and it does not: the overlay appearing under the pointer makes
  // Chromium fire an enter for the new element without a leave for the old one, so
  // the hint stuck on for good. `relatedTarget === null` is the one leave that means
  // "the drag left the window", and a drop or a cancelled drag ends it too.
  useEffect(() => {
    const hasFiles = (event: DragEvent): boolean => event.dataTransfer?.types.includes('Files') ?? false
    const onDragOver = (event: DragEvent): void => {
      event.preventDefault()
      if (hasFiles(event)) setDragging(true)
    }
    const onDragLeave = (event: DragEvent): void => {
      if (event.relatedTarget === null) setDragging(false)
    }
    const onDrop = (event: DragEvent): void => {
      event.preventDefault()
      setDragging(false)
    }
    const onDragEnd = (): void => setDragging(false)
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('dragleave', onDragLeave)
    window.addEventListener('drop', onDrop)
    window.addEventListener('dragend', onDragEnd)
    window.addEventListener('blur', onDragEnd)
    return () => {
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('dragleave', onDragLeave)
      window.removeEventListener('drop', onDrop)
      window.removeEventListener('dragend', onDragEnd)
      window.removeEventListener('blur', onDragEnd)
    }
  }, [])

  const visible = useMemo(
    () => filterAndSortNovels(novels, { query, category, sourceFilter, sort }),
    [novels, query, sort, category, sourceFilter]
  )

  const needsCoverCount = useMemo(
    () => novels.filter((entry) => entry.source === 'local' && !entry.thumbnail).length,
    [novels]
  )

  const pickFiles = (): void => {
    fileInputRef.current?.click()
  }

  const onFileInputChange = async (event: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const files = event.target.files
    if (files) {
      void importFiles(Array.from(files))
    }
    event.target.value = ''
  }

  const onDrop = async (event: React.DragEvent): Promise<void> => {
    event.preventDefault()
    setDragging(false)
    const files = event.dataTransfer.files
    if (files.length > 0) {
      void importFiles(Array.from(files))
    }
  }

  const openMenu = (entry: NovelEntry, point: { x: number; y: number }, trigger: HTMLElement): void => {
    setMenu({ entry, point, trigger })
  }

  // Deleting is permanent (FR-UI-02/FR-UI-06): the menu asks first, then this runs once.
  const confirmDelete = async (): Promise<void> => {
    const target = deleting
    if (target === null || removePending.current) return
    removePending.current = true
    try {
      const result = await window.api.novelsDelete(target.id)
      if (!result.ok) {
        toast.error('Could not delete that novel', result.error.message)
        setDeleting(null)
        return
      }
      setDeleting(null)
      await refresh()
      toast.success('Novel deleted', target.title)
    } catch (error) {
      toast.error(
        'Could not delete that novel',
        error instanceof Error ? error.message : String(error)
      )
      setDeleting(null)
    } finally {
      removePending.current = false
    }
  }

  if (!novelsEnabled) {
    return (
      <div className="pb-10">
        <EmptyState
          title="Novels are turned off"
          description="Turn on “Enable Novels” in Settings → Content to see your novels library."
          glyph={<Plus aria-hidden="true" className="size-7" />}
        />
      </div>
    )
  }

  return (
    <div
      className="pb-10 relative"
      data-testid="novels-library"
      onDrop={onDrop}
    >
      {/* Hidden file input backing the "+" button and drag-and-drop. */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".epub,.txt,.md,.markdown,.html,.htm,.docx"
        className="hidden"
        onChange={onFileInputChange}
      />
      {dragging && (
        <div
          className="absolute inset-0 z-10 flex flex-col items-center justify-center pointer-events-none"
          aria-label="Drop to import"
          aria-live="polite"
        >
          <div
            className="border-2 border-dashed border-accent rounded-card bg-accent/5 p-12 flex flex-col items-center gap-2"
            aria-hidden="true"
          >
            <span className="text-accent font-semibold text-sm">Drop to import</span>
          </div>
        </div>
      )}
      {/* Slim toolbar — the header above owns the banner and the Import action. */}
      <div
        className="flex flex-wrap items-center gap-2 border-b border-white/5 pb-3"
        data-testid="novels-toolbar"
      >
        <label className="sr-only" htmlFor="novels-search">
          Search novels
        </label>
        <div className="relative w-48 min-w-0 sm:w-64">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-text-subtle"
          />
          <input
            id="novels-search"
            data-testid="novels-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter title or author"
            className="w-full rounded-pill border border-border bg-surface py-2 pr-3 pl-9 text-sm text-text placeholder:text-text-subtle focus:border-accent focus:outline-none"
          />
        </div>

        <SelectMenu
          testId="novels-sort"
          label="Sort novels"
          value={sort}
          onChange={setSort}
          options={NOVEL_SORTS.map((option) => ({ value: option.key, label: option.label }))}
          align="left"
        />

        <SelectMenu
          testId="novels-source-filter"
          label="Novel source and cover filter"
          value={sourceFilter}
          onChange={setSourceFilter}
          options={NOVEL_SOURCE_FILTERS.map((option) => ({
            value: option.key,
            label: option.key === 'no-cover' ? `${option.label} (${needsCoverCount})` : option.label
          }))}
          align="left"
        />

        <div
          role="group"
          aria-label="View mode"
          className="flex items-center rounded-pill border border-border bg-surface p-0.5"
        >
          <button
            type="button"
            aria-label="Grid view"
            aria-pressed={view === 'grid'}
            data-testid="novels-view-grid"
            onClick={() => setView('grid')}
            className={`hit-target grid size-7 cursor-pointer place-items-center rounded-pill transition-colors ${
              view === 'grid' ? 'bg-accent text-bg' : 'text-text-muted hover:text-text'
            }`}
          >
            <LayoutGrid aria-hidden="true" className="size-4" />
          </button>
          <button
            type="button"
            aria-label="List view"
            aria-pressed={view === 'list'}
            data-testid="novels-view-list"
            onClick={() => setView('list')}
            className={`hit-target grid size-7 cursor-pointer place-items-center rounded-pill transition-colors ${
              view === 'list' ? 'bg-accent text-bg' : 'text-text-muted hover:text-text'
            }`}
          >
            <List aria-hidden="true" className="size-4" />
          </button>
        </div>

        {categories.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5" data-testid="novels-category-chips">
            <CategoryChip
              label="All"
              selected={category === null}
              onClick={() => setCategory(null)}
            />
            {categories.map((entry) => (
              <CategoryChip
                key={entry.id}
                label={entry.name}
                color={entry.color}
                selected={category === entry.id}
                onClick={() => setCategory(category === entry.id ? null : entry.id)}
              />
            ))}
          </div>
        ) : null}
      </div>

      {loading ? (
        <LibrarySkeleton view={view} />
      ) : novels.length === 0 ? (
        <div className="mt-10">
          <EmptyState
            title="Your novels library is empty"
            description="Import an EPUB, TXT, Markdown, HTML or DOCX file, or drop it here."
            glyph={<Plus aria-hidden="true" className="size-7" />}
            action={
              <button
                type="button"
                aria-label="Import novels"
                onClick={() => void pickFiles()}
                className="mt-6 hit-target inline-flex cursor-pointer items-center justify-center size-10 rounded-full bg-accent text-bg hover:bg-accent/90 focus:outline-none focus:ring-2 focus:ring-accent/50 transition-colors"
                data-testid="novels-library-import-button"
              >
                <Plus aria-hidden="true" className="size-5" />
                <span className="sr-only">Import novels</span>
              </button>
            }
          />
        </div>
      ) : visible.length === 0 ? (
        <div className="mt-10">
          <EmptyState
            title={sourceFilter === 'no-cover' ? 'No novels need a cover' : 'No novels match'}
            description={
              sourceFilter === 'no-cover'
                ? 'Every local novel has a cover already.'
                : 'Try a different search, source or category filter.'
            }
            glyph={<Search aria-hidden="true" className="size-7" />}
          />
        </div>
      ) : (
        <section aria-label="All novels" className="mt-6">
          <div className="flex items-baseline justify-between border-b border-white/5 pb-2">
            <h2 className="text-sm font-semibold text-text">All novels</h2>
            <span className="text-xs text-text-subtle tabular-nums">
              {visible.length === 1 ? '1 novel' : `${visible.length} novels`}
            </span>
          </div>
          {view === 'grid' ? (
            <div
              ref={gridRef}
              className={`mt-5 ${SHELF_GRID} select-none`}
              style={{
                gridTemplateColumns: `repeat(auto-fill, minmax(${GRID_MIN_WIDTH_PX}px, 1fr))`
              }}
              data-testid="novels-grid"
            >
              {visible.map((entry) => (
                <NovelCard key={entry.id} entry={entry} onMenu={openMenu} />
              ))}
            </div>
          ) : (
            <div className="mt-3 flex flex-col" data-testid="novels-list">
              {visible.map((entry) => (
                <NovelRow key={entry.id} entry={entry} onMenu={openMenu} />
              ))}
            </div>
          )}
        </section>
      )}
      {menu !== null ? (
        <NovelCardMenu
          title={menu.entry.title}
          point={menu.point}
          trigger={menu.trigger}
          onOpen={() => {
            navigate(`/novels/novel/${menu.entry.id}`)
            setMenu(null)
          }}
          onDelete={() => {
            setDeleting(menu.entry)
            setMenu(null)
          }}
          onClose={() => setMenu(null)}
        />
      ) : null}
      <ConfirmDialog
        open={deleting !== null}
        destructive
        title={`Delete “${deleting?.title ?? ''}”?`}
        description="This removes the novel, its chapters and your reading progress for it. It cannot be undone."
        confirmLabel="Delete novel"
        cancelLabel="Keep novel"
        onCancel={() => setDeleting(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  )
}

function CategoryChip({
  label,
  color,
  selected,
  onClick
}: {
  label: string
  color?: string | null
  selected: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`hit-target cursor-pointer rounded-pill border px-3 py-1 text-xs transition-colors ${
        selected
          ? 'border-accent bg-accent/15 text-accent'
          : 'border-border bg-surface text-text-muted hover:text-text'
      }`}
    >
      {color !== null && color !== undefined ? (
        <span
          aria-hidden="true"
          className="mr-1.5 inline-block size-2 rounded-full align-middle"
          style={{ backgroundColor: color }}
        />
      ) : null}
      {label}
    </button>
  )
}

type NovelMenuOpener = (
  entry: NovelEntry,
  point: { x: number; y: number },
  trigger: HTMLElement
) => void

/** Right-click and the keyboard menu key both open the card's menu at the same anchor. */
function menuHandlers(entry: NovelEntry, onMenu: NovelMenuOpener) {
  return {
    onContextMenu: (event: React.MouseEvent<HTMLButtonElement>): void => {
      event.preventDefault()
      onMenu(entry, { x: event.clientX, y: event.clientY }, event.currentTarget)
    },
    onKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>): void => {
      if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return
      event.preventDefault()
      const rect = event.currentTarget.getBoundingClientRect()
      onMenu(entry, { x: rect.left + 8, y: rect.top + 8 }, event.currentTarget)
    }
  }
}

function NovelCard({ entry, onMenu }: { entry: NovelEntry; onMenu: NovelMenuOpener }) {
  const navigate = useNavigate()
  return (
    <button
      type="button"
      data-testid={`novel-open-${entry.id}`}
      onClick={() => navigate(`/novels/novel/${entry.id}`)}
      {...menuHandlers(entry, onMenu)}
      className="group block w-full cursor-pointer text-left"
    >
      <span className="relative block overflow-hidden rounded-card bg-surface-raised ring-1 ring-white/5 transition duration-200 group-hover:-translate-y-1 group-hover:shadow-lg group-hover:ring-accent/40 motion-reduce:group-hover:translate-y-0">
        <NovelCover
          src={entry.thumbnail}
          title={entry.title}
          author={entry.author}
          className="aspect-[2/3] w-full"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/35 to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100"
        />
      </span>
      <span className="mt-3 block">
        <span className="line-clamp-2 min-h-[38.5px] text-sm font-medium leading-snug text-text">
          {entry.title}
        </span>
        {entry.author !== null ? (
          <span className="mt-1 flex items-center gap-1.5 text-xs text-text-subtle">
            <span aria-hidden="true" className="size-1 shrink-0 rounded-full bg-accent/70" />
            <span className="truncate">{entry.author}</span>
          </span>
        ) : null}
        <span className="mt-1 flex items-center gap-1.5 text-xs text-text-subtle">
          <span className="rounded-full bg-accent/70 px-1.5 py-0 text-[10px] font-semibold text-bg">
            {entry.source}
          </span>
        </span>
      </span>
    </button>
  )
}

function NovelRow({ entry, onMenu }: { entry: NovelEntry; onMenu: NovelMenuOpener }) {
  const navigate = useNavigate()
  return (
    <button
      type="button"
      data-testid={`novel-open-${entry.id}`}
      onClick={() => navigate(`/novels/novel/${entry.id}`)}
      {...menuHandlers(entry, onMenu)}
      className="group flex w-full cursor-pointer items-center gap-4 border-b border-white/5 px-1 py-3 text-left transition-colors hover:bg-white/5"
    >
      <span className="w-10 shrink-0 overflow-hidden rounded-card bg-surface-raised ring-1 ring-white/5">
        <NovelCover
          src={entry.thumbnail}
          title={entry.title}
          author={entry.author}
          className="aspect-[2/3] w-full"
        />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-text">{entry.title}</span>
        {entry.author !== null ? (
          <span className="mt-0.5 block truncate text-xs text-text-subtle">{entry.author}</span>
        ) : null}
      </span>
      <span className="hidden shrink-0 rounded-full bg-accent/70 px-2 py-0.5 text-[10px] font-semibold text-bg sm:block">
        {entry.source}
      </span>
      <span className="hidden w-28 shrink-0 text-right text-xs text-text-subtle md:block">
        {entry.status === 'UNKNOWN' ? '—' : entry.status.replaceAll('_', ' ').toLowerCase()}
      </span>
    </button>
  )
}

function LibrarySkeleton({ view }: { view: ViewMode }) {
  if (view === 'list') {
    return (
      <section aria-label="All novels" className="mt-6" data-testid="novels-loading">
        {Array.from({ length: 6 }, (_, index) => (
          <div key={index} className="flex items-center gap-4 border-b border-white/5 px-1 py-3">
            <Skeleton className="w-10 shrink-0" height={60} radius="card" />
            <div className="flex-1">
              <Skeleton className="w-1/3" height={14} />
              <Skeleton className="mt-2 w-1/5" height={10} />
            </div>
          </div>
        ))}
      </section>
    )
  }
  return (
    <section aria-label="All novels" className="mt-6" data-testid="novels-loading">
      <div className="flex items-baseline justify-between border-b border-white/5 pb-2">
        <h2 className="text-sm font-semibold text-text">All novels</h2>
      </div>
      <div className={`mt-5 ${SHELF_GRID}`}>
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
