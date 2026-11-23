import { ArrowDown, ArrowUp, FolderOpen, Trash2 } from 'lucide-react'

import { shelfCountLabel, type CategoryShelfRow } from '@shared/categories'

export type ShelfMove = 'up' | 'down'

export interface CategoryShelfListProps {
  readonly rows: readonly CategoryShelfRow[]
  /** A write is in flight: every row's actions go quiet rather than queueing a second one. */
  readonly busy: boolean
  readonly onMove: (id: number, move: ShelfMove) => void
  readonly onDelete: (row: CategoryShelfRow) => void
}

/**
 * FR-LIB-06: the shelves themselves, as the Categories screen lists them.
 *
 * Presentational on purpose: the screen owns the queries and the writes, this owns the rows and
 * their accessible names. Moves are buttons rather than a drag handle — the Library strip already
 * offers dragging for the same order, and a keyboard reader has no drag at all.
 */
export function CategoryShelfList({ rows, busy, onMove, onDelete }: CategoryShelfListProps) {
  return (
    <ul className="mt-6 space-y-2" data-testid="categories-list">
      {rows.map((row, index) => {
        const first = index === 0
        const last = index === rows.length - 1
        return (
          <li
            key={row.id}
            data-testid="category-row"
            data-category-id={row.id}
            className="flex items-center gap-3 rounded-card border border-border bg-surface/60 px-4 py-3"
          >
            <FolderOpen aria-hidden="true" className="size-4 shrink-0 text-accent" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-text">{row.name}</p>
              <p className="text-xs text-text-subtle" data-testid="category-row-count">
                {shelfCountLabel(row.count)}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                data-testid="category-row-up"
                aria-label={`Move ${row.name} up`}
                title={`Move ${row.name} up`}
                disabled={busy || first}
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
                disabled={busy || last}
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
                disabled={busy}
                onClick={() => onDelete(row)}
                className="hit-target cursor-pointer rounded p-1.5 text-text-subtle transition-colors hover:text-danger disabled:cursor-wait"
              >
                <Trash2 aria-hidden="true" className="size-4" />
              </button>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
