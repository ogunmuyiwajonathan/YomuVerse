import { SelectMenu } from '@/components/SelectMenu'
import {
  LIBRARY_FILTERS,
  LIBRARY_GRID_SIZES,
  LIBRARY_SORT_OPTIONS,
  isLibraryGridSize,
  libraryGridColumns,
  type LibraryFilter,
  type LibraryGridSize,
  type LibrarySort
} from '@shared/libraryView'

interface LibraryControlsProps {
  /** The filter the grid is showing, and the setter that remembers the choice. */
  readonly filter: LibraryFilter
  readonly onFilter: (next: LibraryFilter) => void
  readonly sort: LibrarySort
  readonly onSort: (next: LibrarySort) => void
  readonly gridSize: LibraryGridSize
  readonly onGridSize: (next: LibraryGridSize) => void
  /** How many titles each chip would show, so a filter never hides rows without warning. */
  readonly counts: Readonly<Record<LibraryFilter, number>>
  /** FR-LIB-08: the shelf's own incognito switch, and whether it is currently on. */
  readonly incognito: boolean
  readonly onIncognito: (on: boolean) => void
}

const SORT_OPTIONS = LIBRARY_SORT_OPTIONS.map((option) => ({
  value: option.value,
  label: option.label
}))

/**
 * FR-LIB-13: the shelf's controls.
 *
 * Three layout choices, all remembered through the FR-UI-04 registry by the screen that owns
 * them. The chips carry their own counts — pressing a filter should never be a surprise — and
 * Downloaded stays disabled and says why, because there is no download store until Stage 5.
 */
export function LibraryControls({
  filter,
  onFilter,
  sort,
  onSort,
  gridSize,
  onGridSize,
  counts,
  incognito,
  onIncognito
}: LibraryControlsProps) {
  return (
    <div
      data-testid="library-controls"
      className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3"
    >
      <div
        role="group"
        aria-label="Filter library"
        data-testid="library-filters"
        className="inline-flex items-center rounded-pill border border-border p-0.5"
      >
        {LIBRARY_FILTERS.map((option) => {
          const inert = option.value === 'downloaded'
          const pressed = !inert && filter === option.value
          return (
            <button
              key={option.value}
              type="button"
              data-testid={`library-filter-${option.value}`}
              disabled={inert}
              aria-pressed={pressed}
              title={option.hint}
              onClick={() => onFilter(option.value)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-pill px-2.5 py-1 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                pressed ? 'bg-accent/15 text-accent' : 'text-text-muted hover:text-text'
              }`}
            >
              {option.label}
              <span className="tabular-nums opacity-70" data-testid={`library-filter-count-${option.value}`}>
                {counts[option.value]}
              </span>
            </button>
          )
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label
          className="flex items-center gap-2 text-xs text-text-muted"
          title="Cards get smaller to the left; the right end is the shipped shelf size"
        >
          <span>Cards</span>
          <input
            type="range"
            min={Number(LIBRARY_GRID_SIZES[0])}
            max={Number(LIBRARY_GRID_SIZES[LIBRARY_GRID_SIZES.length - 1])}
            step={1}
            value={Number(gridSize)}
            aria-label="Card size"
            aria-valuetext={`${libraryGridColumns(gridSize)} covers per row on a wide window`}
            data-testid="library-grid-size"
            onChange={(event) => {
              const next = event.target.value
              if (isLibraryGridSize(next)) onGridSize(next)
            }}
            className="w-24 cursor-pointer accent-[var(--color-accent)]"
          />
        </label>

        <button
          type="button"
          aria-pressed={incognito}
          data-testid="library-incognito"
          title={
            incognito
              ? 'Incognito is on: reading writes no progress, Recent entry or statistics'
              : 'Read incognito: no progress, Recent entry or statistics is written'
          }
          onClick={() => onIncognito(!incognito)}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-pill border px-2.5 py-1 text-xs transition-colors ${
            incognito
              ? 'border-accent/50 bg-accent/15 text-accent'
              : 'border-border text-text-muted hover:text-text'
          }`}
        >
          <span
            aria-hidden="true"
            className={`size-1.5 rounded-full ${incognito ? 'bg-accent' : 'bg-text-subtle/60'}`}
          />
          Incognito
        </button>

        <SelectMenu
          value={sort}
          options={SORT_OPTIONS}
          onChange={onSort}
          label="Sort library by"
          testId="library-sort"
          triggerClassName="py-1.5 text-xs"
        />
      </div>
    </div>
  )
}
