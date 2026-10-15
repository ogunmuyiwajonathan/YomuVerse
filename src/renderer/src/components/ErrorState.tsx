import { Link } from 'react-router-dom'

interface ErrorStateProps {
  title?: string
  message: string
  /** Hides the Retry button for errors a retry cannot fix. */
  onRetry?: () => void
  retryLabel?: string
  /** Rendered under the message, e.g. a route to Extensions for a missing source (FR-BRW-08). */
  actionLabel?: string
  actionTo?: string
}

/** Every failure a user sees is this, never a raw exception (NFR-05, FR-UI-01). */
export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
  retryLabel = 'Retry',
  actionLabel,
  actionTo
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      data-testid="error-state"
      className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center"
    >
      <div
        aria-hidden="true"
        className="grid size-16 place-items-center rounded-pill bg-surface-raised text-2xl text-danger"
      >
        ⚠
      </div>
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="max-w-md text-sm text-text-muted">{message}</p>
      <div className="flex items-center gap-2">
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="hit-target cursor-pointer rounded-pill bg-accent px-4 text-sm font-semibold text-bg transition-opacity hover:opacity-90"
          >
            {retryLabel}
          </button>
        ) : null}
        {actionLabel && actionTo ? (
          <Link
            to={actionTo}
            className="hit-target inline-flex items-center rounded-pill border border-border px-4 text-sm text-text-muted transition-colors hover:border-accent hover:text-text"
          >
            {actionLabel}
          </Link>
        ) : null}
      </div>
    </div>
  )
}
