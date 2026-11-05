import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Info, TriangleAlert } from 'lucide-react'

import offlineArt from '@/assets/offline.webp'
import offlineArt2x from '@/assets/offline@2x.webp'
import { errorArtFor, type ErrorArtwork } from './errorArt'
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
  /**
   * A decorative illustration above the heading. Same wrapper and sizing rules as the offline
   * artwork; a screen that has its own picture (the reader's missing chapter) passes one here
   * instead of growing a second error layout.
   */
  artwork?: ErrorArtwork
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
  /**
   * The same secondary button, for callers whose exit is an action rather than a route (the
   * reader goes back in history, it does not know the Details URL).
   */
  onSecondary?: () => void
}

/** One sizing rule for every error illustration, so two screens cannot drift apart. */
const ARTWORK_CLASS = 'mb-6 w-full max-w-[360px] object-contain select-none'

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
  artwork,
  onRetry,
  retryLabel = 'Retry',
  actionLabel,
  actionTo,
  secondaryActionLabel,
  secondaryActionTo,
  onSecondary
}: ErrorStateProps) {
  const friendly = cause === undefined ? null : describeFailure(cause)
  const heading = title ?? friendly?.title ?? 'Something went wrong'
  const body = friendly?.message ?? message ?? 'The action didn’t finish. Try again.'
  const offline = friendly?.kind === 'offline'

  // FR-UI-01: an offline panel is not a dead end. When the connection returns, clear it by
  // retrying the same action once; the Retry button stays for a manual attempt.
  useEffect(() => {
    if (friendly?.kind !== 'offline' || onRetry === undefined) return
    window.addEventListener('online', onRetry)
    return () => window.removeEventListener('online', onRetry)
  }, [friendly?.kind, onRetry])
  const accented = offline && heading.endsWith(ACCENT_WORD)
  const lead = accented ? heading.slice(0, heading.length - ACCENT_WORD.length) : heading

  const art: ErrorArtwork | null =
    artwork ??
    (offline
      ? {
          src: offlineArt,
          srcSet: `${offlineArt} 920w, ${offlineArt2x} 1536w`,
          sizes: '(min-width: 640px) 420px, 320px',
          width: 920,
          height: 613,
          className: 'mb-6 w-full max-w-[420px] object-contain select-none'
        }
      : friendly === null
        ? null
        : errorArtFor(friendly.kind))

  return (
    <div
      role="alert"
      data-testid="error-state"
      data-variant={offline ? 'offline' : 'error'}
      className={`flex flex-col items-center justify-center gap-3 px-6 text-center ${
        offline ? 'py-8' : 'py-16'
      }`}
    >
      {art ? (
        <img
          src={art.src}
          srcSet={art.srcSet}
          sizes={art.sizes}
          alt=""
          aria-hidden="true"
          draggable={false}
          width={art.width}
          height={art.height}
          className={art.className ?? ARTWORK_CLASS}
        />
      ) : (
        <div
          aria-hidden="true"
          className={`grid size-16 place-items-center rounded-pill ${
            friendly?.kind === 'bug'
              ? 'bg-danger/10 text-danger'
              : 'bg-surface-raised text-text-muted'
          }`}
        >
          {friendly?.kind === 'bug' ? (
            <TriangleAlert className="size-7" />
          ) : (
            <Info className="size-7" />
          )}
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
        ) : secondaryActionLabel && onSecondary ? (
          <button
            type="button"
            onClick={onSecondary}
            className="hit-target inline-flex cursor-pointer items-center rounded-pill border border-border px-4 text-sm text-text-muted transition-colors hover:border-accent hover:text-text"
          >
            {secondaryActionLabel}
          </button>
        ) : null}
      </div>
    </div>
  )
}
