import { BookOpen } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'

interface MangaCoverProps {
  /** Absolute engine thumbnail URL, or null when the source ships no cover. */
  src: string | null
  title: string
  /** Sizing/rounding classes from the caller; the box owns the aspect ratio. */
  className?: string
  /** Large hero placement: a book glyph reads better than an initial at 200px. */
  icon?: boolean
  /**
   * How many CSS pixels wide the box is (times 2 for HiDPI). Main resizes to this, so a grid
   * card and the Details hero ask for different files instead of every screen paying for the
   * largest one.
   */
  width?: number
  /** Tint for the letter fallback; Recent gives each title a stable hue. */
  fallbackStyle?: CSSProperties
  /** Corner radius; the card default is 12px, Recent's small rows use 8px. */
  radiusClassName?: string
}

/**
 * A manga cover, resized in main and cached on disk (FR-BRW-05).
 *
 * The engine serves the source's original image — 2000×2700 and larger — into a box the size of
 * a playing card. `coverThumbnail` asks main for a ~360 px JPEG instead: one fetch, cached in
 * memory and on disk, so the renderer decodes a 30 KB image and a repeat visit is instant.
 *
 * Nothing is requested until the box is near the viewport, so a 20-row page does not queue 20
 * resizes at once. If main cannot produce a thumbnail (engine restarting, source gone) the
 * plain URL is used unchanged — Chromium's header injector carries the credentials there (D-01)
 * — and a real 404 falls back to the letter/glyph without retrying.
 *
 * The cached copy is not allowed to gate the pixels. A warm cache answers in single-digit
 * milliseconds, but a cold one has to wait for the engine to download the original from the
 * source, and one unreachable title can hold that open for the whole budget. So the plain engine
 * URL is painted after {@link GRACE_MS} of silence, and the cached copy replaces it whenever it
 * arrives; the grid is never a wall of empty pulse blocks waiting on the slowest cover.
 */
const GRACE_MS = 700

export function MangaCover({
  src,
  title,
  className = '',
  icon = false,
  width = 320,
  fallbackStyle,
  radiusClassName = 'rounded-card'
}: MangaCoverProps) {
  const [failed, setFailed] = useState(false)
  const [thumb, setThumb] = useState<string | null>(null)
  const [direct, setDirect] = useState(false)
  const box = useRef<HTMLSpanElement>(null)
  /** Read inside async callbacks, where `thumb` state would still be the old value. */
  const thumbRef = useRef<string | null>(null)

  const usable = src !== null && src !== ''

  useEffect(() => {
    if (!usable) return undefined
    const element = box.current
    const bridge = window.api
    // Plain-browser preview: no main process, so the URL is the only option.
    if (!bridge?.coverThumbnail || element === null) {
      setDirect(true)
      return undefined
    }

    let active = true
    let grace = 0
    thumbRef.current = null
    setThumb(null)
    setDirect(false)
    setFailed(false)

    const request = (): void => {
      grace = window.setTimeout(() => {
        if (active && thumbRef.current === null) setDirect(true)
      }, GRACE_MS)

      void bridge
        .coverThumbnail(src, width, title)
        .then((value) => {
          if (!active) return
          if (value) {
            thumbRef.current = value
            setThumb(value)
            // A plain-URL attempt may have failed while this was being built; the cached copy
            // now has the pixels, so the failure state is no longer true.
            setFailed(false)
          } else {
            setDirect(true)
          }
        })
        .catch(() => {
          if (active) setDirect(true)
        })
    }

    // Start a little before the box scrolls in, so a fast scroll finds covers already decoded.
    if (typeof IntersectionObserver === 'undefined') {
      request()
      return () => {
        active = false
        window.clearTimeout(grace)
      }
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        observer.disconnect()
        request()
      },
      { rootMargin: '400px' }
    )
    observer.observe(element)

    return () => {
      active = false
      observer.disconnect()
      window.clearTimeout(grace)
    }
  }, [src, usable, width, title])

  const shown = thumb ?? (direct ? src : null)
  const showImage = usable && shown !== null && !failed
  const waiting = usable && shown === null && !failed

  return (
    <span
      ref={box}
      aria-hidden="true"
      data-loaded={showImage}
      data-thumb={thumb !== null}
      style={!showImage && !waiting ? fallbackStyle : undefined}
      className={`relative grid shrink-0 place-items-center overflow-hidden bg-surface-raised text-sm font-semibold text-text-muted ${radiusClassName} ${className}`}
    >
      {showImage ? (
        <img
          src={shown ?? undefined}
          alt=""
          loading="lazy"
          decoding="async"
          fetchPriority={icon ? 'high' : 'auto'}
          draggable={false}
          className="size-full object-cover"
          onError={() => {
            // A failed plain URL must not blank the card once the cached copy lands.
            if (thumbRef.current === null) setFailed(true)
          }}
        />
      ) : waiting ? (
        // A quiet block beats a letter flashing for 150 ms and then being covered by the cover.
        <span className="absolute inset-0 animate-pulse bg-surface-raised" />
      ) : icon ? (
        <BookOpen className="size-16" aria-hidden="true" />
      ) : (
        title.slice(0, 1).toUpperCase()
      )}
    </span>
  )
}
