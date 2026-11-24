import { ArrowDown, ArrowUp, FolderOpen, Pencil, Trash2 } from 'lucide-react'

import { shelfCountLabel, type CategoryShelfRow } from '@shared/categories'
import type { LibraryEntry } from '@shared/library'

import { MangaCover } from '@/components/MangaCover'

export type ShelfMove = 'up' | 'down'

export interface CategoryShelfListProps {
  readonly rows: readonly CategoryShelfRow[]
  /** A few titles from each shelf, so a card reads as a shelf rather than a label. */
  readonly previews: ReadonlyMap<number, readonly LibraryEntry[]>
  /** A write is in flight: every row's actions go quiet rather than queueing a second one. */
  readonly busy: boolean
  readonly onMove: (id: number, move: ShelfMove) => void
  readonly onDelete: (row: CategoryShelfRow) => void
  readonly onOpen: (id: number) => void
  /** FR-LIB-06: inline-rename state. */
  readonly renamingId: number | null
  readonly renameValue: string
  readonly renameError: string | null
  readonly onRenameStart: (row: CategoryShelfRow) => void
  readonly onRenameChange: (value: string) => void
  readonly onRenameCommit: () => void
  readonly onRenameCancel: () => void
}

const MAX_PREVIEW = 4

/**
 * FR-LIB-06: the shelves themselves, as the Categories screen shows them.
 *
 * A row is a card with a few real covers and a direct route into the matching Library tab. The
 * pencil renames inline (Enter commits, Escape cancels), the star marks the default shelf for new
 * additions. Moves are buttons rather than a drag handle — the Library strip already offers
 * dragging for the same order, and a keyboard reader has no drag at all.
 */
export function CategoryShelfList({
  rows,
  previews,
  busy,
  onMove,
  onDelete,
  onOpen,
  renamingId,
  renameValue,
  renameError,
  onRenameStart,
  onRenameChange,
  onRenameCommit,
  onRenameCancel
}: CategoryShelfListProps) {
  return (
    <ul className="mt-6 grid gap-4 sm:grid-cols-2" data-testid="categories-list">
      {rows.map((row, index) => {
        const first = index === 0
        const last = index === rows.length - 1
        const covers = previews.get(row.id) ?? []
        const renaming = renamingId === row.id
        return (
          <li
            key={row.id}
            data-testid="category-row"
            data-category-id={row.id}
            className="group flex min-w-0 flex-col rounded-card border border-border bg-surface/60 p-4 transition duration-200 hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-lg motion-reduce:translate-y-0"
          >
            <div className="flex items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-pill bg-accent/12 text-accent">
                <FolderOpen aria-hidden="true" className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                {renaming ? (
                  <input
                    autoFocus
                    value={renameValue}
                    onChange={(event) => onRenameChange(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') onRenameCommit()
                      if (event.key === 'Escape') onRenameCancel()
                    }}
                    onBlur={onRenameCommit}
                    data-testid={`category-rename-input-${row.id}`}
                    aria-label={`Rename ${row.name}`}
                    className="w-full rounded border border-accent bg-bg px-2 py-0.5 text-sm font-semibold text-text"
                  />
                ) : (
                  <p className="truncate text-sm font-semibold text-text">{row.name}</p>
                )}
                <p className="text-xs text-text-subtle" data-testid="category-row-count">
                  {shelfCountLabel(row.count)}
                </p>
                {renaming && renameError !== null ? (
                  <p role="alert" className="text-xs text-danger">
                    {renameError}
                  </p>
                ) : null}
              </div>
              <div className="flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  data-testid={`category-row-rename-${row.id}`}
                  aria-label={`Rename ${row.name}`}
                  title={`Rename ${row.name}`}
                  disabled={busy}
                  onClick={() => onRenameStart(row)}
                  className="hit-target cursor-pointer rounded p-1.5 text-text-subtle transition-colors hover:text-text disabled:cursor-wait"
                >
                  <Pencil aria-hidden="true" className="size-4" />
                </button>
                <button
                  type="button"
                  data-testid="category-row-up"
                  aria-label={`Move ${row.name} up`}
                  title={`Move ${row.name} up`}
                  disabled={busy || first || renaming}
                  onClick={() => onMove(row.id, 'up')}
                  className="hit-target cursor-pointer rounded p-1.5 text-text-subtle transition-colors hover:text-text disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <ArrowUp aria-hidden="true" className="size-4" />
                </button>
                <button
                  type="button"
                  data-testid="category-row-down"
                  aria-label={`Move ${row.name} down`}
                  title={`Move ${row.name} down`}
                  disabled={busy || last || renaming}
                  onClick={() => onMove(row.id, 'down')}
                  className="hit-target cursor-pointer rounded p-1.5 text-text-subtle transition-colors hover:text-text disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <ArrowDown aria-hidden="true" className="size-4" />
                </button>
                <button
                  type="button"
                  data-testid="category-row-delete"
                  aria-label={`Delete ${row.name}`}
                  title={`Delete ${row.name}`}
                  disabled={busy || renaming}
                  onClick={() => onDelete(row)}
                  className="hit-target cursor-pointer rounded p-1.5 text-text-subtle transition-colors hover:text-danger disabled:cursor-wait"
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                </button>
              </div>
            </div>

            <div
              className="mt-4 flex min-h-[76px] items-center gap-2 overflow-hidden"
              data-testid="category-row-previews"
            >
              {covers.slice(0, MAX_PREVIEW).map((entry) => (
                <MangaCover
                  key={entry.id}
                  src={entry.thumbnailUrl}
                  title={entry.title}
                  width={80}
                  radiusClassName="rounded-sm"
                  className="h-[76px] w-[52px] shrink-0"
                />
              ))}
              {covers.length === 0 ? (
                <p className="text-xs text-text-subtle">No titles here yet.</p>
              ) : covers.length > MAX_PREVIEW ? (
                <span className="self-end pb-1 text-xs text-text-subtle">
                  +{covers.length - MAX_PREVIEW}
                </span>
              ) : null}
            </div>

            <button
              type="button"
              data-testid="category-row-open"
              aria-label={`View titles in ${row.name}`}
              onClick={() => onOpen(row.id)}
              className="hit-target mt-4 inline-flex cursor-pointer items-center justify-center gap-1.5 self-start rounded-pill border border-border px-3 py-1.5 text-xs font-medium text-text-muted transition-colors hover:border-accent hover:text-text"
            >
              View titles
              <span aria-hidden="true">→</span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
