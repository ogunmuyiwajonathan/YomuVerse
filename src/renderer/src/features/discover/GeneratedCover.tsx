import { useCallback, useEffect, useRef, useState } from 'react'

import type { CoverArt, CoverTone } from '@shared/discover/types'

/**
 * A cover slot that prefers real art (FR-DSC-03) and falls back to the generated gradient.
 *
 * `url` is AniList's cover URL. The renderer never loads it directly — `coverThumbnail` asks main
 * to fetch and cache it and hands back a `data:` URL, so the CSP keeps seeing loopback only. While
 * that runs (or if it fails) the gradient keeps the card's layout stable.
 *
 * The gradient is also the fixture's whole cover (FR-DSC-12): invented tones and a glyph, no real
 * art, no logo. It says "demo" only when there is no real cover behind it.
 */
const TONE_CLASS: Record<CoverTone, string> = {
  accent: 'from-accent/50',
  purple: 'from-accent-purple/50',
  teal: 'from-success/45',
  amber: 'from-warning/45',
  rose: 'from-danger/40',
  slate: 'from-border'
}

export function GeneratedCover({
  cover,
  url = null,
  width = 320,
  emphasis = 'card',
  className = ''
}: {
  cover: CoverArt
  url?: string | null
  width?: number
  /**
   * `hero` is the title page's standing cover, seen at 192 x 288 rather than on a 140 px card:
   * the same fallback, with the glyph centred and stronger so an art-less title reads as a cover
   * instead of an empty panel (owner, 2026-11-15).
   */
  emphasis?: 'card' | 'hero'
  className?: string
}) {
  const [src, setSrc] = useState<string | null>(null)
  const [visible, setVisible] = useState(false)
  const watching = useRef(false)

  /**
   * Covers are fetched when their card is near the viewport, not when it is built: a lazy row
   * that renders 20 cards must not queue 20 image requests for cards nobody has scrolled to.
   * The gradient is the placeholder either way, so the layout never moves.
   */
  const attach = useCallback((node: HTMLElement | null) => {
    if (!node || watching.current) return
    if (typeof IntersectionObserver === 'undefined') {
      watching.current = true
      setVisible(true)
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        watching.current = true
        observer.disconnect()
        setVisible(true)
      },
      { rootMargin: '200px' }
    )
    observer.observe(node)
  }, [])

  useEffect(() => {
    if (!url || !visible) return
    let cancelled = false
    void window.api
      .coverThumbnail(url, width)
      .then((value) => {
        if (!cancelled) setSrc(value)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [url, width, visible])

  if (src !== null) {
    return (
      <img
        ref={attach}
        src={src}
        alt=""
        aria-hidden="true"
        draggable={false}
        data-testid="cover-image"
        className={`rounded-card border border-border object-cover select-none ${className}`}
      />
    )
  }

  return (
    <div
      ref={attach}
      aria-hidden="true"
      data-testid="generated-cover"
      className={`relative overflow-hidden rounded-card border border-border bg-linear-to-br ${TONE_CLASS[cover.tone]} via-surface-raised to-bg select-none ${className}`}
    >
      <span
        className={
          emphasis === 'hero'
            ? 'absolute inset-0 grid place-items-center font-mono text-6xl font-semibold text-text/45 select-none'
            : 'absolute inset-x-0 bottom-3 text-center font-mono text-3xl font-semibold text-text/25'
        }
      >
        {cover.glyph}
      </span>
      {url === null ? (
        <span className="absolute inset-x-0 top-3 text-center text-[0.625rem] tracking-[0.2em] text-text/30 uppercase">
          demo
        </span>
      ) : null}
    </div>
  )
}
