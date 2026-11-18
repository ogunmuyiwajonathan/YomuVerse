import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent
} from 'react'

import { cardMoveTarget, dropIndex, type CardMove } from '@shared/libraryOrder'

/** A press becomes a drag only after this much movement; below it, it is still a click. */
const DRAG_THRESHOLD_PX = 6

/** Swallow the click a finished drag would otherwise deliver to the card. */
function suppressNextClick(): void {
  const stop = (event: Event): void => {
    event.preventDefault()
    event.stopPropagation()
  }
  window.addEventListener('click', stop, { capture: true, once: true })
  window.setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 300)
}

interface DragState {
  readonly from: number
  readonly dx: number
  readonly dy: number
}

interface DropSide {
  readonly index: number
  readonly side: 'before' | 'after'
}

/** `Alt` + these keys does what the card menu does, so an arrangement needs no mouse. */
const KEY_MOVES: Readonly<Record<string, CardMove | undefined>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Home: 'top',
  End: 'end'
}

/** Props the screen spreads onto each card's wrapper. */
export interface ShelfSlotProps {
  'data-card-slot': number
  'data-dragging': boolean
  style?: CSSProperties
  onPointerDown: (event: PointerEvent<HTMLDivElement>) => void
  onContextMenu: (event: MouseEvent<HTMLDivElement>) => void
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void
}

interface UseShelfReorderOptions {
  /** The cards in the order the grid draws them, one entry per slot. */
  readonly visibleIds: readonly number[]
  /** The column count the grid actually rendered; up/down step by this. */
  readonly columns: () => number
  /** Commit a move between two visible indexes. */
  readonly onMove: (from: number, to: number) => void
  /** Open the card menu at a client point. */
  readonly onMenu: (index: number, point: { x: number; y: number }, trigger: HTMLElement) => void
}

/**
 * Always-on card dragging, with the same moves on the keyboard (FR-LIB-15).
 *
 * A press becomes a drag only after {@link DRAG_THRESHOLD_PX}, so a plain click still opens the
 * title. The dragged card follows the pointer and the card beneath it grows an edge marker on the
 * half the pointer is over; dropping there is the insertion point. `Alt` + arrows does the same
 * moves from the keyboard, and the card menu (right-click) is the third way in.
 */
export function useShelfReorder({
  visibleIds,
  columns,
  onMove,
  onMenu
}: UseShelfReorderOptions): { slotProps: (index: number) => ShelfSlotProps; dragging: boolean } {
  const [drag, setDrag] = useState<DragState | null>(null)
  const [over, setOver] = useState<DropSide | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const overRef = useRef<DropSide | null>(null)
  const press = useRef<{ index: number; x: number; y: number; pointerId: number } | null>(null)
  // The window listeners mount once, so they read the latest callbacks and cards from here.
  const live = useRef({ visibleIds, columns, onMove, onMenu })
  useEffect(() => {
    live.current = { visibleIds, columns, onMove, onMenu }
  })

  function paintDrag(next: DragState | null): void {
    dragRef.current = next
    setDrag(next)
  }

  function paintOver(next: DropSide | null): void {
    overRef.current = next
    setOver(next)
  }

  useEffect(() => {
    function onPointerMove(event: globalThis.PointerEvent): void {
      const start = press.current
      if (start === null || start.pointerId !== event.pointerId) return
      const dx = event.clientX - start.x
      const dy = event.clientY - start.y
      if (dragRef.current === null && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return
      paintDrag({ from: start.index, dx, dy })

      // The dragged slot is pointer-events:none, so this sees the card underneath it.
      const slot = document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest<HTMLElement>('[data-card-slot]')
      const index = slot === null || slot === undefined ? Number.NaN : Number(slot.dataset.cardSlot)
      if (slot === null || slot === undefined || !Number.isInteger(index)) {
        paintOver(null)
        return
      }
      const rect = slot.getBoundingClientRect()
      const side = event.clientX < rect.left + rect.width / 2 ? 'before' : 'after'
      const current = overRef.current
      if (current?.index !== index || current.side !== side) paintOver({ index, side })
    }

    function finish(event: globalThis.PointerEvent): void {
      const start = press.current
      if (start === null || start.pointerId !== event.pointerId) return
      const active = dragRef.current
      const target = overRef.current
      press.current = null
      paintDrag(null)
      paintOver(null)
      if (active === null) return
      // A finished drag must not also open the title the pointer was released over.
      suppressNextClick()
      if (target === null) return
      const to = dropIndex(live.current.visibleIds, active.from, target.index, target.side)
      if (to === null || to === active.from) return
      live.current.onMove(active.from, to)
    }

    function cancel(): void {
      press.current = null
      paintDrag(null)
      paintOver(null)
    }

    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('blur', cancel)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('blur', cancel)
    }
  }, [])

  function slotProps(index: number): ShelfSlotProps {
    const active = drag !== null && drag.from === index
    const target = drag !== null && over !== null && over.index === index && drag.from !== index
    const style: CSSProperties = {}

    if (active) {
      style.transform = `translate3d(${drag.dx}px, ${drag.dy}px, 0)`
      style.zIndex = 20
      style.pointerEvents = 'none'
    } else if (target) {
      style.boxShadow =
        over.side === 'before'
          ? 'inset 3px 0 0 var(--color-accent)'
          : 'inset -3px 0 0 var(--color-accent)'
    }

    return {
      'data-card-slot': index,
      'data-dragging': active,
      style: Object.keys(style).length > 0 ? style : undefined,
      onPointerDown: (event) => {
        // Left button only: a right-click opens the menu and never starts a drag.
        if (event.button !== 0) return
        press.current = { index, x: event.clientX, y: event.clientY, pointerId: event.pointerId }
      },
      onContextMenu: (event) => {
        event.preventDefault()
        live.current.onMenu(index, { x: event.clientX, y: event.clientY }, event.currentTarget)
      },
      onKeyDown: (event) => {
        if (!event.altKey) return
        const move = KEY_MOVES[event.key]
        if (move === undefined) return
        const to = cardMoveTarget(
          index,
          live.current.visibleIds.length,
          live.current.columns(),
          move
        )
        // A direction the grid cannot go in is disabled in the menu and ignored here.
        if (to === null) return
        event.preventDefault()
        live.current.onMove(index, to)
      }
    }
  }

  return { slotProps, dragging: drag !== null }
}
