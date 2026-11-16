import { useEffect, useId, useRef, useState } from 'react'
import { MoreVertical } from 'lucide-react'

/**
 * A chapter row's small actions (FR-DET-11). One item today — "mark previous as read" — and the
 * one place a future per-chapter download or read toggle belongs, so the row itself stays a single
 * target that opens the chapter.
 *
 * The menu is a button plus a popover rather than a positioned portal: the row is already the
 * positioning context, and the list is virtualised with `content-visibility`, so a menu that
 * escaped the row would be harder to keep aligned while rows are skipped.
 */
export function ChapterMenu({
  chapterName,
  previousCount,
  onMarkPrevious
}: {
  chapterName: string
  /** Chapters before this one in reading order, already read or not. */
  previousCount: number
  onMarkPrevious: () => void
}) {
  const [open, setOpen] = useState(false)
  const wrapper = useRef<HTMLDivElement | null>(null)
  const button = useRef<HTMLButtonElement | null>(null)
  const menuId = useId()

  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      button.current?.focus()
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const nothingBefore = previousCount === 0

  return (
    <div ref={wrapper} className="relative shrink-0">
      <button
        ref={button}
        type="button"
        data-testid="details-chapter-menu"
        aria-label={`More actions for ${chapterName}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((value) => !value)}
        className="hit-target grid size-7 cursor-pointer place-items-center rounded-pill text-text-subtle transition-colors hover:bg-hover-tint hover:text-text aria-expanded:bg-hover-tint aria-expanded:text-text"
      >
        <MoreVertical className="size-4" aria-hidden="true" />
      </button>

      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label={`Actions for ${chapterName}`}
          className="absolute right-0 top-full z-30 mt-1 w-64 rounded-card border border-border bg-surface-raised p-1 shadow-lg"
        >
          <button
            type="button"
            role="menuitem"
            data-testid="details-mark-previous"
            // A disabled menuitem cannot explain itself on hover, so the row stays focusable and
            // the reason is printed under the label instead.
            aria-disabled={nothingBefore}
            onClick={() => {
              if (nothingBefore) return
              setOpen(false)
              onMarkPrevious()
            }}
            className={`w-full rounded-[10px] px-3 py-2 text-left text-sm transition-colors ${
              nothingBefore
                ? 'cursor-default text-text-subtle'
                : 'cursor-pointer text-text hover:bg-hover-tint'
            }`}
          >
            Mark previous as read
            <span className="mt-0.5 block text-xs text-text-subtle">
              {nothingBefore
                ? 'This is the first chapter.'
                : previousCount === 1
                  ? '1 chapter before this one.'
                  : `${previousCount} chapters before this one.`}
            </span>
          </button>
        </div>
      ) : null}
    </div>
  )
}
