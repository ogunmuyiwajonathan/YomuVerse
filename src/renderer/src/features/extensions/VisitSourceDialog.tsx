import { useEffect, useRef } from 'react'

import type { DiscoverySource } from '@shared/discovery'

interface VisitSourceDialogProps {
  open: boolean
  /** The extension the user pressed Visit on; only its sources are listed. */
  extensionName: string
  sources: readonly DiscoverySource[]
  onPick: (source: DiscoverySource) => void
  onCancel: () => void
}

/**
 * D-16: one extension can expose dozens of sources, so "Visit" cannot guess which one the user
 * means. The dialog only appears when there is a real choice; a single-source extension goes
 * straight to Browse.
 *
 * This is a picker, not a confirmation: nothing is destroyed, so the first source takes focus and
 * the buttons read as ordinary choices rather than the danger styling `ConfirmDialog` uses.
 */
export function VisitSourceDialog({
  open,
  extensionName,
  sources,
  onPick,
  onCancel
}: VisitSourceDialogProps) {
  const firstRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    firstRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onCancel()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onCancel])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-6"
      onClick={onCancel}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="visit-title"
        data-testid="visit-dialog"
        className="card w-full max-w-md p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="visit-title" className="text-base font-semibold">
          Visit a source
        </h2>
        <p className="mt-1 text-sm text-text-muted">
          {extensionName} provides {sources.length} sources. Browse opens on the one you pick.
        </p>

        <ul className="mt-4 max-h-72 space-y-1 overflow-y-auto">
          {sources.map((source, index) => (
            <li key={source.id}>
              <button
                ref={index === 0 ? firstRef : undefined}
                type="button"
                data-testid={`visit-source-${source.id}`}
                onClick={() => onPick(source)}
                className="hit-target flex w-full cursor-pointer items-center gap-2 rounded-card px-3 text-left text-sm text-text transition-colors hover:bg-hover-tint"
              >
                <span className="flex-1 truncate">{source.name}</span>
                <span className="text-xs text-text-subtle">{source.lang}</span>
              </button>
            </li>
          ))}
        </ul>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onCancel}
            className="hit-target cursor-pointer rounded-pill border border-border px-4 text-sm text-text-muted transition-colors hover:border-accent hover:text-text"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}
