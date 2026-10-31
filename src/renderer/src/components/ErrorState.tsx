import { Link } from 'react-router-dom'

import offlineArt from '@/assets/offline.webp'
import offlineArt2x from '@/assets/offline@2x.webp'
import { describeFailure } from '@/lib/errors'

interface ErrorStateProps {
  title?: string
  /** Ignored when `cause` is given: the shared translator owns the wording. */
  message?: string
  /**
   * The thrown value. Screens pass the raw cause and this component renders the translated
   * sentence — an IPC string like "Error invoking remote method ..." never reaches the owner.
   */
  cause?: unknown
  /** Hides the Retry button for errors a retry cannot fix. */
  onRetry?: () => void
  retryLabel?: string
  /** Rendered under the message, e.g. a route to Extensions for a missing source (FR-BRW-08). */
  actionLabel?: string
  actionTo?: string
  /**
   * A second route for the cases with two honest exits: a missing source is answered either by
   * reinstalling the extension or by browsing a different one, and picking one for the user would
   * be guessing.
   */
  secondaryActionLabel?: string
  secondaryActionTo?: string
}

/** The last word of the heading gets the brand gradient, as in the offline artwork. */
const ACCENT_WORD = 'Connection'

/**
 * Every failure a user sees is this, never a raw exception (NFR-05, FR-UI-01).
 *
 * Losing the network deserves a picture rather than a warning triangle: nothing here is broken,
 * the connection is simply missing. The illustration is cropped from the design with its baked
 * caption removed, so the words stay real text — translatable, selectable, announced once by the
 * screen reader, and able to grow with the user's font size. The image is decorative (`alt=""`)
 * because the heading right below says exactly the same thing.
 *
 * The artwork's background is blended down to `--color-bg` at export time, so its vignette fades
 * into the page instead of sitting in a dark rectangle. That makes it dark-theme art: the light
 * theme (Stage 7) needs its own export.
 */
export function ErrorState({
  title,
  message,
  cause,
  onRetry,
  retryLabel = 'Retry',
  actionLabel,
  actionTo,
  secondaryActionLabel,
  secondaryActionTo
}: ErrorStateProps) {
  const friendly = cause === undefined ? null : describeFailure(cause)
  const heading = title ?? friendly?.title ?? 'Something went wrong'
  const body = friendly?.message ?? message ?? 'The action didn’t finish. Try again.'
  const offline = friendly?.kind === 'offline'
  const accented = offline && heading.endsWith(ACCENT_WORD)
  const lead = accented ? heading.slice(0, heading.length - ACCENT_WORD.length) : heading

  return (
    <div
      role="alert"
      data-testid="error-state"
      data-variant={offline ? 'offline' : 'error'}
      className={`flex flex-col items-center justify-center gap-3 px-6 text-center ${
        offline ? 'py-8' : 'py-16'
      }`}
    >
      {offline ? (
        <img
          src={offlineArt}
          srcSet={`${offlineArt} 480w, ${offlineArt2x} 960w`}
          sizes="(min-width: 640px) 460px, 300px"
          alt=""
          aria-hidden="true"
          draggable={false}
          width={480}
          height={270}
          className="offline-art mb-2 w-full max-w-[300px] select-none sm:max-w-[460px]"
        />
      ) : (
        <div
          aria-hidden="true"
          className="grid size-16 place-items-center rounded-pill bg-surface-raised text-2xl text-danger"
        >
          ⚠
        </div>
      )}
      <h2 className={offline ? 'text-xl font-semibold' : 'text-base font-semibold'}>
        {accented ? (
          <>
            {lead}
            <span className="bg-linear-to-r from-accent to-accent-purple bg-clip-text text-transparent">
              {ACCENT_WORD}
            </span>
          </>
        ) : (
          heading
        )}
      </h2>
      <p className="max-w-md text-sm text-text-muted">{body}</p>
      <div className="flex items-center gap-2">
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="hit-target btn-primary cursor-pointer rounded-pill px-4 text-sm font-semibold"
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
        {secondaryActionLabel && secondaryActionTo ? (
          <Link
            to={secondaryActionTo}
            className="hit-target inline-flex items-center rounded-pill border border-border px-4 text-sm text-text-muted transition-colors hover:border-accent hover:text-text"
          >
            {secondaryActionLabel}
          </Link>
        ) : null}
      </div>
    </div>
  )
}
