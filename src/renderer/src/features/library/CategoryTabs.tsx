import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'

import {
  tabMoveTarget,
  type CategoryTab,
  type CategoryTabId
} from '@shared/categories'

/** A press becomes a drag after this much movement; below it, the chip is still a click. */
const DRAG_THRESHOLD_PX = 6

interface CategoryTabsProps {
  /** `All` first, then one chip per category — the shape `categoryTabs` returns. */
  readonly tabs: readonly CategoryTab[]
  readonly active: CategoryTabId
  readonly onSelect: (id: CategoryTabId) => void
  /** Move the category at `from` to `to`, indexes into the category chips (All excluded). */
  readonly onReorder: (from: number, to: number) => void
  /** Extra chips in the same strip, e.g. the virtual Screenshots shelf. */
  readonly extraTabs?: ReactNode
}

/**
 * The shelf's category strip (FR-LIB-14).
 *
 * `All` is pinned first; the category chips after it can be dragged into the reader's own order,
 * or moved with `Alt` + arrows when one has focus. The order is stored locally — the engine has no
 * `order` field on `UpdateCategoryPatch`, so a drag here is a view choice, not a library edit.
 */
export function CategoryTabs({ tabs, active, onSelect, onReorder, extraTabs }: CategoryTabsProps) {
  const [press, setPress] = useState<{
    from: number
    x: number
    y: number
    pointerId: number
  } | null>(null)
  const [over, setOver] = useState<number | null>(null)
  // A finished drag must not also select the chip it was dropped on.
  const dragged = useRef(false)

  useEffect(() => {
    if (press === null) return

    function onPointerMove(event: globalThis.PointerEvent): void {
      if (press === null || event.pointerId !== press.pointerId) return
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < DRAG_THRESHOLD_PX) return
      dragged.current = true
      const slot = document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest<HTMLElement>('[data-category-slot]')
      const index = slot === null || slot === undefined ? Number.NaN : Number(slot.dataset.categorySlot)
      setOver(Number.isInteger(index) ? index : null)
    }

    function onPointerUp(event: globalThis.PointerEvent): void {
      if (press === null || event.pointerId !== press.pointerId) return
      const target = over
      setPress(null)
      setOver(null)
      // The click that follows this pointerup belongs to the drag, not to a selection.
      window.setTimeout(() => {
        dragged.current = false
      }, 0)
      if (target === null || target === press.from) return
      onReorder(press.from, target)
    }

    function cancel(): void {
      setPress(null)
      setOver(null)
    }

    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', cancel)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', cancel)
    }
  }, [press, over, onReorder])

  function chipKeyDown(event: KeyboardEvent<HTMLButtonElement>, categoryIndex: number): void {
    if (!event.altKey) return
    const move =
      event.key === 'ArrowLeft'
        ? 'left'
        : event.key === 'ArrowRight'
          ? 'right'
          : event.key === 'Home'
            ? 'top'
            : event.key === 'End'
              ? 'end'
              : null
    if (move === null) return
    const to = tabMoveTarget(categoryIndex, tabs.length - 1, move)
    if (to === null) return
    event.preventDefault()
    onReorder(categoryIndex, to)
  }

  return (
    <div
      role="tablist"
      aria-label="Categories"
      data-testid="library-category-tabs"
      className="mt-6 flex flex-wrap items-center gap-1.5 border-b border-white/5 pb-3"
    >
      {tabs.map((tab, index) => {
        if (tab.id === 'all') {
          return (
            <button
              key="all"
              type="button"
              role="tab"
              aria-selected={active === 'all'}
              data-testid="library-category-all"
              onClick={() => onSelect('all')}
              className={chipClass(active === 'all')}
            >
              All
              <span className="tabular-nums opacity-70">{tab.count}</span>
            </button>
          )
        }

        const categoryIndex = index - 1
        const dragging = press !== null && press.from === categoryIndex
        const dropping = over === categoryIndex && !dragging
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active === tab.id}
            data-testid={`library-category-${tab.id}`}
            data-category-slot={categoryIndex}
            onPointerDown={(event: PointerEvent<HTMLButtonElement>) => {
              if (event.button !== 0) return
              dragged.current = false
              setPress({
                from: categoryIndex,
                x: event.clientX,
                y: event.clientY,
                pointerId: event.pointerId
              })
            }}
            onClick={() => {
              if (dragged.current) return
              onSelect(tab.id)
            }}
            onKeyDown={(event) => chipKeyDown(event, categoryIndex)}
            title={`${tab.label} — ${tab.count === 1 ? '1 title' : `${tab.count} titles`}. Drag to reorder, or press Alt with the arrow keys.`}
            className={`${chipClass(active === tab.id)} cursor-grab active:cursor-grabbing ${
              dragging ? 'opacity-40' : ''
            } ${dropping ? 'ring-1 ring-accent/60' : ''}`}
          >
            <span className="max-w-40 truncate">{tab.label}</span>
            <span className="tabular-nums opacity-70">{tab.count}</span>
          </button>
        )
      })}
      {extraTabs}
    </div>
  )
}

function chipClass(selected: boolean): string {
  return `inline-flex items-center gap-1.5 rounded-pill border px-3 py-1 text-xs font-medium transition-colors ${
    selected
      ? 'border-accent/60 bg-accent/15 text-text'
      : 'border-border/70 text-text-muted hover:bg-hover-tint hover:text-text'
  }`
}
