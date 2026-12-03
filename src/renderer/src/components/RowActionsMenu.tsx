import { useEffect, useId, useRef } from 'react'
import { MoreVertical } from 'lucide-react'

/** One row of a chapter menu. The caller supplies the action, never business logic here. */
export interface RowActionItem {
  readonly id: string
  readonly label: string
  /** A second line explaining the action — how it works, or why it is unavailable. */
  readonly hint?: string
  readonly danger?: boolean
  /**
   * Kept focusable rather than `disabled`: a disabled button cannot explain itself, so the hint
   * under the label carries the reason instead.
   */
  readonly unavailable?: boolean
  readonly onSelect: () => void
}

export interface RowActionsMenuProps {
  /** What the menu acts on, for the accessible names ("Actions for Chapter 12"). */
  readonly label: string
  readonly items: readonly RowActionItem[]
  /**
   * The owner controls this so a right-click on the row can open the same menu. Click-away and
   * Escape report back through `onOpenChange`.
   */
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly buttonTestId: string
  /** Item test ids are `<prefix>-<item id>`, so each row's actions stay addressable. */
  readonly itemTestIdPrefix: string
}

/**
 * A chapter row's small actions, shared by the Details page and the Downloads page so the two
 * cannot drift apart. It is a button plus a popover rather than a portal: the row is already the
 * positioning context, and both lists are virtualised with `content-visibility`, where a menu that
 * escaped its row would be harder to keep aligned while rows are skipped.
 */
export function RowActionsMenu({
  label,
  items,
  open,
  onOpenChange,
  buttonTestId,
  itemTestIdPrefix
}: RowActionsMenuProps) {
  const wrapper = useRef<HTMLDivElement | null>(null)
  const button = useRef<HTMLButtonElement | null>(null)
  const menuId = useId()

  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent): void => {
      if (!wrapper.current?.contains(event.target as Node)) onOpenChange(false)
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      onOpenChange(false)
      button.current?.focus()
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, onOpenChange])

  return (
    <div ref={wrapper} className="relative shrink-0">
      <button
        ref={button}
        type="button"
        data-testid={buttonTestId}
        aria-label={`More actions for ${label}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => onOpenChange(!open)}
        className="hit-target grid size-7 cursor-pointer place-items-center rounded-pill text-text-subtle transition-colors hover:bg-hover-tint hover:text-text aria-expanded:bg-hover-tint aria-expanded:text-text"
      >
        <MoreVertical className="size-4" aria-hidden="true" />
      </button>

      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label={`Actions for ${label}`}
          className="absolute right-0 top-full z-30 mt-1 w-64 rounded-card border border-border bg-surface-raised p-1 shadow-lg"
        >
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              data-testid={`${itemTestIdPrefix}-${item.id}`}
              aria-disabled={item.unavailable}
              onClick={() => {
                if (item.unavailable) return
                onOpenChange(false)
                item.onSelect()
              }}
              className={`w-full rounded-[10px] px-3 py-2 text-left text-sm transition-colors ${
                item.unavailable
                  ? 'cursor-default text-text-subtle'
                  : item.danger
                    ? 'cursor-pointer text-warning hover:bg-warning/10'
                    : 'cursor-pointer text-text hover:bg-hover-tint'
              }`}
            >
              {item.label}
              {item.hint !== undefined ? (
                <span className="mt-0.5 block text-xs text-text-subtle">{item.hint}</span>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
