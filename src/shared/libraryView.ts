/**
 * The Library's controls as pure rules (FR-LIB-13).
 *
 * Sort and filter are decisions about rows the engine already sent, so they live here rather than
 * inside the screen: the tests can state what "unread" or "last read" means without a window, and
 * the screen only has to render the answer.
 *
 * Two of the four sorts need data the shelf row does not carry. "Date added" therefore comes from
 * the engine's own `inLibraryAt` (on `LibraryEntry`), and "Last read" is joined from the reading
 * history the reader already writes — nothing new is stored for either.
 */

import type { LibraryEntry } from './library'
import { orderedEntries } from './libraryOrder'

/**
 * How the shelf is ordered. `added` is the engine's own order, `manual` is the arrangement the
 * reader built by dragging cards (FR-LIB-15).
 */
export type LibrarySort = 'added' | 'title' | 'lastRead' | 'latest' | 'unread' | 'manual'

/** What the grid shows. `downloaded` stays inert until Stage 5 owns the download store. */
export type LibraryFilter = 'all' | 'unread' | 'completed' | 'favourites' | 'downloaded'

export function favouriteKey(sourceId: string | null, id: number): string {
  return `${sourceId ?? ''}:${id}`
}

/** The same `source:manga` key progress and events use; a deep link has no source. */
export function libraryMangaKey(entry: LibraryEntry): string {
  return favouriteKey(entry.sourceId, entry.id)
}

export interface LibrarySortOption {
  readonly value: LibrarySort
  readonly label: string
}

export interface LibraryFilterOption {
  readonly value: LibraryFilter
  readonly label: string
  /** Shown as the chip's tooltip when the filter needs a sentence the label cannot carry. */
  readonly hint?: string
}

export const LIBRARY_SORT_OPTIONS: readonly LibrarySortOption[] = [
  { value: 'added', label: 'Date added' },
  { value: 'title', label: 'Title' },
  { value: 'lastRead', label: 'Last read' },
  { value: 'latest', label: 'Latest chapter' },
  { value: 'unread', label: 'Unread count' },
  { value: 'manual', label: 'My order' }
]

export const LIBRARY_FILTERS: readonly LibraryFilterOption[] = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread', hint: 'Titles with at least one unread chapter' },
  {
    value: 'completed',
    label: 'Completed',
    hint: 'Series the source marks as completed'
  },
  { value: 'favourites', label: 'Favourites', hint: 'Titles you starred on their details page' },
  { value: 'downloaded', label: 'Downloaded', hint: 'Downloads arrive in Stage 5' }
]

/**
 * "Completed" is the **series' own state**, not how far the reader has got: the filter keeps rows
 * whose source marks the manga `COMPLETED`. That distinction is measured, not stylistic — the
 * engine's read state is never written by this app (its `unreadCount` stayed at 349 on Overgeared
 * after local chapters were read), so a reading-based filter could not match anything. Unread, by
 * contrast, reads the engine's `unreadCount` — the same number the card's badge already prints.
 */

/** Grid sizes are step values, not column counts: 6 is the largest card the shelf allows. */
export const LIBRARY_GRID_SIZES = ['2', '3', '4', '5', '6'] as const

export type LibraryGridSize = (typeof LIBRARY_GRID_SIZES)[number]

/**
 * The shipped card size — the largest one. The owner's rule: a cover may never be bigger than the
 * 2026-11 shelf, so the slider only makes cards smaller from here.
 */
export const DEFAULT_LIBRARY_GRID_SIZE: LibraryGridSize = '6'

/**
 * The card width behind each grid size, in px.
 *
 * The grid is `repeat(auto-fill, minmax(<this>px, 1fr))`, so the number of columns follows the
 * pane. The widths are spaced so that every step is a whole column at the width the shelf actually
 * gets: `max-w-5xl` minus its padding, minus the page's 8 px scrollbar gutter, measured at **968
 * px**. `GRID_REFERENCE_WIDTH` keeps one scrollbar's margin below that, so a step never silently
 * loses a column. The ladder is 9, 8, 7, 6 and 5 covers per row; 168 px reproduces the shipped
 * five-column shelf, and the steps below it only ever add columns — the owner's rule is that a
 * cover may never grow past today's size.
 */
const GRID_REFERENCE_WIDTH = 960
const GRID_GAP = 20

const GRID_MIN_WIDTH: Readonly<Record<LibraryGridSize, number>> = {
  '2': 88,
  '3': 102,
  '4': 119,
  '5': 143,
  '6': 168
}

export function libraryGridMinWidth(size: LibraryGridSize): number {
  return GRID_MIN_WIDTH[size]
}

/** Columns a size produces at the reference width: 9 at the densest, 5 at the shipped size. */
export function libraryGridColumns(size: LibraryGridSize): number {
  return Math.max(
    1,
    Math.floor((GRID_REFERENCE_WIDTH + GRID_GAP) / (libraryGridMinWidth(size) + GRID_GAP))
  )
}

/** What a fresh grid should be when the stored value is missing or unrecognised. */
export function isLibraryGridSize(value: unknown): value is LibraryGridSize {
  return typeof value === 'string' && (LIBRARY_GRID_SIZES as readonly string[]).includes(value)
}

/** Card badge copy: the shelf caps at 99+ so a big count cannot widen a cover. */
export function unreadBadge(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return ''
  return count > 99 ? '99+' : String(Math.floor(count))
}

/** The section heading follows the filter, so "All titles" is never printed over a filtered grid. */
export function libraryFilterHeading(filter: LibraryFilter): string {
  switch (filter) {
    case 'unread':
      return 'Unread titles'
    case 'completed':
      return 'Completed titles'
    case 'favourites':
      return 'Favourite titles'
    case 'downloaded':
      return 'Downloaded titles'
    default:
      return 'All titles'
  }
}

/** Copy for the card that replaces the grid when a filter matches nothing. */
export function libraryFilterEmptyCopy(filter: LibraryFilter): { title: string; description: string } {
  switch (filter) {
    case 'unread':
      return {
        title: 'Nothing unread',
        description: 'Every title on the shelf has been read to the last known chapter.'
      }
    case 'completed':
      return {
        title: 'Nothing completed yet',
        description: 'Titles appear here once their source marks the series as completed.'
      }
    case 'favourites':
      return {
        title: 'No favourites yet',
        description: 'Star a title on its details page and it will wait for you here.'
      }
    case 'downloaded':
      return {
        title: 'Nothing downloaded',
        description: 'Downloads arrive in Stage 5; until then the shelf reads from the engine.'
      }
    default:
      return {
        title: 'No titles yet',
        description: 'Titles you add will appear here.'
      }
  }
}

/**
 * Sort a copy of the shelf.
 *
 * `lastReadByManga` maps an engine manga id to the ISO timestamp of its most recent read — the
 * same `updatedAt` Recent prints — and is only consulted by the `lastRead` sort. Titles that were
 * never opened come after the read ones (they have no last read to order by) and keep the
 * date-added order among themselves, so the tail of the list is stable rather than arbitrary.
 */
export function sortLibraryEntries(
  entries: readonly LibraryEntry[],
  sort: LibrarySort,
  lastReadByManga: ReadonlyMap<number, string> = new Map(),
  cardOrder: readonly number[] = []
): LibraryEntry[] {
  const rows = [...entries]

  // FR-LIB-15: the arrangement the reader built. Ids the arrangement has never seen keep their
  // engine order after it, so a newly added title lands at the end instead of inside the shelf.
  if (sort === 'manual') return orderedEntries(entries, cardOrder)

  if (sort === 'title') {
    rows.sort(titleOrder)
    return rows
  }

  if (sort === 'unread') {
    rows.sort((a, b) => b.unreadCount - a.unreadCount || titleOrder(a, b))
    return rows
  }

  if (sort === 'lastRead') {
    const stamp = (entry: LibraryEntry): number | null => {
      const raw = lastReadByManga.get(entry.id)
      if (raw === undefined) return null
      const at = Date.parse(raw)
      return Number.isNaN(at) ? null : at
    }
    rows.sort((a, b) => {
      const at = stamp(a)
      const bt = stamp(b)
      if (at !== null && bt !== null) return bt - at || addedOrder(a, b)
      if (at !== null) return -1
      if (bt !== null) return 1
      return addedOrder(a, b)
    })
    return rows
  }

  // FR-LIB-16: the newest chapter first. A title the engine has no chapters for yet has
  // nothing to order by, so it goes after the known ones instead of pretending to be oldest.
  if (sort === 'latest') {
    rows.sort((a, b) => {
      const an = a.latestChapterNumber
      const bn = b.latestChapterNumber
      if (an === null && bn === null) return titleOrder(a, b)
      if (an === null) return 1
      if (bn === null) return -1
      return bn - an || titleOrder(a, b)
    })
    return rows
  }

  rows.sort(addedOrder)
  return rows
}

/**
 * Apply one filter. `downloaded` has no rows to offer until Stage 5, and answering `[]` is the
 * honest result: the UI disables the chip rather than pretending a download store exists.
 */
export function filterLibraryEntries(
  entries: readonly LibraryEntry[],
  filter: LibraryFilter,
  favouriteKeys: ReadonlySet<string> = new Set()
): LibraryEntry[] {
  switch (filter) {
    case 'unread':
      return entries.filter((entry) => entry.unreadCount > 0)
    case 'completed':
      return entries.filter((entry) => entry.status === 'COMPLETED')
    case 'favourites':
      return entries.filter((entry) => favouriteKeys.has(libraryMangaKey(entry)))
    case 'downloaded':
      return []
    default:
      return [...entries]
  }
}

/** The number a filter chip prints: how many titles the shelf would show if it were pressed. */
export function libraryFilterCount(
  entries: readonly LibraryEntry[],
  filter: LibraryFilter,
  favouriteKeys: ReadonlySet<string> = new Set()
): number {
  return filterLibraryEntries(entries, filter, favouriteKeys).length
}

function addedAt(entry: LibraryEntry): number {
  return entry.inLibraryAt ?? 0
}

function addedOrder(a: LibraryEntry, b: LibraryEntry): number {
  return addedAt(b) - addedAt(a) || titleOrder(a, b)
}

function titleOrder(a: LibraryEntry, b: LibraryEntry): number {
  return (
    a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }) || a.id - b.id
  )
}
