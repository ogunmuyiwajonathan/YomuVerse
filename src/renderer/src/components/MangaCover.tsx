import { BookOpen } from 'lucide-react'
import { useState } from 'react'

interface MangaCoverProps {
  /** Absolute engine thumbnail URL, or null when the source ships no cover. */
  src: string | null
  title: string
  /** Sizing/rounding classes from the caller; the box owns the aspect ratio. */
  className?: string
  /** Large hero placement: a book glyph reads better than an initial at 200px. */
  icon?: boolean
}

/**
 * A manga cover with a designed fallback (FR-BRW-05).
 *
 * The URL is normalised to the engine origin by the main process, so this is a plain `<img>`:
 * Chromium's request-header injector carries the BASIC_AUTH (D-01) and the CSP already trusts
 * that origin. `loading="lazy"` keeps a 20-row page from fetching every cover at once; a real
 * 404 falls back to the letter/glyph instead of a broken-image icon, and never retries.
 */
export function MangaCover({ src, title, className = '', icon = false }: MangaCoverProps) {
  const [failed, setFailed] = useState(false)
  const showImage = src !== null && src !== '' && !failed

  return (
    <span
      aria-hidden="true"
      data-loaded={showImage}
      className={`grid shrink-0 place-items-center overflow-hidden rounded-card bg-surface-raised text-sm font-semibold text-text-muted ${className}`}
    >
      {showImage ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          className="size-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : icon ? (
        <BookOpen className="size-16" aria-hidden="true" />
      ) : (
        title.slice(0, 1).toUpperCase()
      )}
    </span>
  )
}
