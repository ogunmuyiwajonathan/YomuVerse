import {
  BookmarkMinus,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronsDown,
  ChevronsUp
} from 'lucide-react'
import { useEffect, useRef, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'

import { CARD_MOVES, cardMoveTarget, type CardMove } from '@shared/libraryOrder'

const MENU_WIDTH = 232
const MENU_HEIGHT = 336

const MOVE_ICONS = {
  top: ChevronsUp,
  up: ChevronUp,
  left: ChevronLeft,
  right: ChevronRight,
  down: ChevronDown,
  end: ChevronsDown
} as const

export interface ShelfCardMenuProps {
  readonly title: string
  readonly index: number
  readonly count: number
  readonly columns: number
  readonly point: { readonly x: number; readonly y: number }
  /** The card that was right-clicked; focus goes back to it when the menu closes. */
  readonly trigger: HTMLElement
  readonly onMove: (move: CardMove) => void
  readonly onRemove: () => void
  readonly onClose: () => void
}

/**
 * FR-LIB-15: the card's right-click menu, the Windows-Start way to place a cover.
 *
 * The six moves come from `CARD_MOVES`, and each is disabled exactly when `cardMoveTarget` says the
 * grid edge is already there — so "Move right" on the last card is greyed out rather than present
 * and inert. Removing the title lives here too because a card has nowhere else to put it.
 */
export function ShelfCardMenu({
  title,
  index,
  count,
  columns,
  point,
  trigger,
  onMove,
  onRemove,
  onClose
}: ShelfCardMenuProps) {
  const menu = useRef<HTMLDivElement>(null)
  const enabled = (move: CardMove): boolean => cardMoveTarget(index, count, columns, move) !== null

  // Clamp into the window before the first paint, so the menu never hangs off an edge.
  const left = Math.max(8, Math.min(point.x, window.innerWidth - MENU_WIDTH - 8))
  const top = Math.max(8, Math.min(point.y, window.innerHeight - MENU_HEIGHT - 8))

  useEffect(() => {
    const first = menu.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')
    first?.focus()
  }, [])

  useEffect(() => {
    function onPointerDown(event: PointerEvent): void {
      if (menu.current?.contains(event.target as Node) === true) return
      onClose()
    }
    function onDismiss(): void {
      onClose()
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('scroll', onDismiss, true)
    window.addEventListener('resize', onDismiss)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('scroll', onDismiss, true)
      window.removeEventListener('resize', onDismiss)
    }
  }, [onClose])

  // Closing always hands focus back to the card, including the card's new slot after a move.
  function close(): void {
    if (trigger.isConnected) trigger.focus({ preventScroll: true })
    onClose()
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault()
      close()
      return
    }
    if (
      event.key !== 'ArrowDown' &&
      event.key !== 'ArrowUp' &&
      event.key !== 'Home' &&
      event.key !== 'End'
    ) {
      return
    }
    const items = [
      ...(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ??
        [])
    ]
    if (items.length === 0) return
    event.preventDefault()
    const at = items.indexOf(document.activeElement as HTMLButtonElement)
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? items.length - 1
          : event.key === 'ArrowDown'
            ? (at + 1) % items.length
            : (at - 1 + items.length) % items.length
    items[next]?.focus()
  }

  return createPortal(
    <div
      ref={menu}
      role="menu"
      aria-label={`Actions for ${title}`}
      data-testid="library-card-menu"
      onKeyDown={onKeyDown}
      style={{ left, top, width: MENU_WIDTH }}
      className="fixed z-50 overflow-hidden rounded-lg border border-white/10 bg-surface-raised py-1 shadow-2xl"
    >
      {CARD_MOVES.map((option) => {
        const Icon = MOVE_ICONS[option.move]
        const disabled = !enabled(option.move)
        return (
          <button
            key={option.move}
            type="button"
            role="menuitem"
            disabled={disabled}
            data-testid={`library-card-move-${option.move}`}
            onClick={() => {
              onMove(option.move)
              close()
            }}
            className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-sm text-text transition-colors hover:bg-white/5 disabled:cursor-default disabled:text-text-subtle/40 disabled:hover:bg-transparent"
          >
            <Icon aria-hidden="true" className="size-3.5 shrink-0" />
            {option.label}
          </button>
        )
      })}
      <div role="separator" className="my-1 h-px bg-white/10" />
      <button
        type="button"
        role="menuitem"
        data-testid="library-card-remove"
        onClick={() => {
          onRemove()
          close()
        }}
        className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-sm text-text transition-colors hover:bg-white/5"
      >
        <BookmarkMinus aria-hidden="true" className="size-3.5 shrink-0" />
        Remove from library
      </button>
    </div>,
    document.body
  )
}
