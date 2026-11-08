import type { CoverArt, CoverTone } from '@shared/discover/types'

/**
 * A generated cover for the fixture only (FR-DSC-12): a gradient built from the app's own colour
 * tokens plus a two-digit glyph. No real cover art, title or logo ships in the repo (SRS 8.3).
 *
 * The class map is written out in full rather than composed at runtime because Tailwind only keeps
 * classes it can see in the source. The real provider swaps the `<GeneratedCover>` for a cached
 * `data:` image in the same slot, so the card layout does not change.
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
  className = ''
}: {
  cover: CoverArt
  className?: string
}) {
  return (
    <div
      aria-hidden="true"
      data-testid="generated-cover"
      className={`relative overflow-hidden rounded-card border border-border bg-linear-to-br ${TONE_CLASS[cover.tone]} via-surface-raised to-bg select-none ${className}`}
    >
      <span className="absolute inset-x-0 bottom-3 text-center font-mono text-3xl font-semibold text-text/25">
        {cover.glyph}
      </span>
      <span className="absolute inset-x-0 top-3 text-center text-[0.625rem] tracking-[0.2em] text-text/30 uppercase">
        demo
      </span>
    </div>
  )
}
