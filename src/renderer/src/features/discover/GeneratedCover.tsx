import { useEffect, useState } from 'react'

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
  className = ''
}: {
  cover: CoverArt
  url?: string | null
  width?: number
  className?: string
}) {
  const [src, setSrc] = useState<string | null>(null)

  useEffect(() => {
    if (!url) return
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
  }, [url, width])

  if (src !== null) {
    return (
      <img
        src={src}
        alt=""
        aria-hidden="true"
        data-testid="cover-image"
        className={`rounded-card border border-border object-cover select-none ${className}`}
      />
    )
  }

  return (
    <div
      aria-hidden="true"
      data-testid="generated-cover"
      className={`relative overflow-hidden rounded-card border border-border bg-linear-to-br ${TONE_CLASS[cover.tone]} via-surface-raised to-bg select-none ${className}`}
    >
      <span className="absolute inset-x-0 bottom-3 text-center font-mono text-3xl font-semibold text-text/25">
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
