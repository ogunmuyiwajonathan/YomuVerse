import { BookOpen, Trash2 } from 'lucide-react'
import { useEffect, useRef, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'

import {
  menuAnchor,
  menuFocusIndex,
  NOVEL_MENU_HEIGHT,
  NOVEL_MENU_WIDTH
} from '@/lib/novelCardMenu'

/**
 * The novel card's right-click menu (FR-NOV-01). Novels only exist because the user imported one
 * or added one from Browse, so there are exactly two real actions: open it, or delete it for good.
 * There is no manual order to move, and a "remove from library" item would either be a no-op on
 * this screen or leave the row unreachable.
 */
export interface NovelCardMenuProps {
  readonly title: string
  readonly point: { readonly x: number; readonly y: number }
  /** The card or row that was right-clicked; focus goes back to it when the menu closes. */
  readonly trigger: HTMLElement
  readonly onOpen: () => void
  readonly onDelete: () => void
  readonly onClose: () => void
}

/** The menu's rows, split out so the markup can be rendered without a portal. */
export function NovelCardMenuItems({
  onOpen,
  onDelete
}: {
  readonly onOpen: () => void
  readonly onDelete: () => void
}) {
  return (
    <>
      <button
        type="button"
        role="menuitem"
        data-testid="novel-card-open"
        onClick={onOpen}
        className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-sm text-text transition-colors hover:bg-white/5"
      >
        <BookOpen aria-hidden="true" className="size-3.5 shrink-0" />
        Open
      </button>
      <div role="separator" className="my-1 h-px bg-white/10" />
      <button
        type="button"
        role="menuitem"
        data-testid="novel-card-delete"
        onClick={onDelete}
        className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-sm text-danger transition-colors hover:bg-danger/10"
      >
        <Trash2 aria-hidden="true" className="size-3.5 shrink-0" />
        Delete novel…
      </button>
    </>
  )
}

export function NovelCardMenu({
  title,
  point,
  trigger,
  onOpen,
  onDelete,
  onClose
}: NovelCardMenuProps) {
  const menu = useRef<HTMLDivElement>(null)

  // Clamp into the window before the first paint, so the menu never hangs off an edge.
  const { left, top } = menuAnchor(
    point,
    { width: NOVEL_MENU_WIDTH, height: NOVEL_MENU_HEIGHT },
    { width: window.innerWidth, height: window.innerHeight }
  )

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

  // Closing always hands focus back to the card it was opened from.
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
    const items = [
      ...(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ??
        [])
    ]
    const next = menuFocusIndex(
      event.key,
      items.indexOf(document.activeElement as HTMLButtonElement),
      items.length
    )
    if (next === null) return
    event.preventDefault()
    items[next]?.focus()
  }

  return createPortal(
    <div
      ref={menu}
      role="menu"
      aria-label={`Actions for ${title}`}
      data-testid="novel-card-menu"
      onKeyDown={onKeyDown}
      style={{ left, top, width: NOVEL_MENU_WIDTH }}
      className="fixed z-50 overflow-hidden rounded-lg border border-white/10 bg-surface-raised py-1 shadow-2xl"
    >
      <NovelCardMenuItems
        onOpen={() => {
          onOpen()
          close()
        }}
        onDelete={() => {
          onDelete()
          close()
        }}
      />
    </div>,
    document.body
  )
}
