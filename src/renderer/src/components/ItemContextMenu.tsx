import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { clampMenuPoint, itemMenuSize } from './itemContextMenuGeometry'

/** One row of the menu; the caller supplies the action and the wording, never business logic here. */
export interface ItemContextMenuItem {
  readonly id: string
  readonly label: string
  readonly icon?: ReactNode
  readonly danger?: boolean
  readonly onSelect: () => void
}

export interface ItemContextMenuProps {
  readonly title: string
  readonly point: { readonly x: number; readonly y: number }
  /** The card that was right-clicked; focus returns to it when the menu closes. */
  readonly trigger: HTMLElement
  readonly items: readonly ItemContextMenuItem[]
  readonly onClose: () => void
}

/**
 * A small, themed menu for cards whose actions already exist: the screen passes its own handlers,
 * so a right-click and the visible buttons can never drift apart. Dismissed by click-away, scroll,
 * resize, Escape or Tab; arrow keys, Home and End move between rows.
 */
export function ItemContextMenu({ title, point, trigger, items, onClose }: ItemContextMenuProps) {
  const menu = useRef<HTMLDivElement>(null)
  const size = itemMenuSize(items.length)
  const { left, top } = clampMenuPoint(point, size, {
    width: window.innerWidth,
    height: window.innerHeight
  })

  useEffect(() => {
    menu.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus()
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
    const rows = [
      ...(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])
    ]
    if (rows.length === 0) return
    event.preventDefault()
    const at = rows.indexOf(document.activeElement as HTMLButtonElement)
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? rows.length - 1
          : event.key === 'ArrowDown'
            ? (at + 1) % rows.length
            : (at - 1 + rows.length) % rows.length
    rows[next]?.focus()
  }

  return createPortal(
    <div
      ref={menu}
      role="menu"
      aria-label={`Actions for ${title}`}
      data-testid="item-context-menu"
      onKeyDown={onKeyDown}
      style={{ left, top, width: size.width }}
      className="fixed z-50 overflow-hidden rounded-lg border border-white/10 bg-surface-raised py-1 shadow-2xl"
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="menuitem"
          data-testid={`context-menu-${item.id}`}
          onClick={() => {
            item.onSelect()
            close()
          }}
          className={`flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-sm transition-colors hover:bg-white/5 ${
            item.danger ? 'text-warning' : 'text-text'
          }`}
        >
          {item.icon ? (
            <span aria-hidden="true" className="shrink-0 [&>svg]:size-3.5">
              {item.icon}
            </span>
          ) : null}
          {item.label}
        </button>
      ))}
    </div>,
    document.body
  )
}
