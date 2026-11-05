import type { ReactNode } from 'react'

interface EmptyStateProps {
  title: string
  description?: string
  /** Small text glyph standing in for artwork — no real cover art ships in the project (SRS 8.3). */
  glyph?: ReactNode
  /**
   * Optional illustration slot for a later pass (no art ships today). When provided it replaces
   * the glyph circle, so a screen can drop in a picture without changing layout or copy.
   */
  artwork?: ReactNode
  action?: ReactNode
}

/** "Nothing here yet" with an optional way out (FR-UI-01). */
export function EmptyState({ title, description, glyph, artwork, action }: EmptyStateProps) {
  return (
    <div
      role="status"
      data-testid="empty-state"
      className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center"
    >
      {artwork ? (
        <div aria-hidden="true" className="mb-1 flex max-w-sm justify-center">
          {artwork}
        </div>
      ) : (
        <div
          aria-hidden="true"
          className="grid size-16 place-items-center rounded-pill bg-surface-raised text-2xl text-accent"
        >
          {glyph ?? '◍'}
        </div>
      )}
      <h2 className="text-base font-semibold">{title}</h2>
      {description ? <p className="max-w-md text-sm text-text-muted">{description}</p> : null}
      {action}
    </div>
  )
}
