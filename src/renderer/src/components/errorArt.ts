import genericArt from '@/assets/errors/generic-error.png'
import titleArt from '@/assets/errors/title-not-found.png'
import type { FailureKind } from '@/lib/errors'

export interface ErrorArtwork {
  readonly src: string
  readonly srcSet?: string
  readonly sizes?: string
  readonly width: number
  readonly height: number
  readonly className?: string
}

/**
 * One mapping from a failure to its artwork (owner scope 2026-11-03). Screens still pass their own
 * picture where the failure is specific (the reader's missing chapter); everything else is decided
 * here so no screen keeps its own copy of the rules.
 *
 * Deliberately empty:
 * - `offline` — ErrorState already owns the Browse offline artwork and its 1x/2x sources.
 * - `engine`  — the engine gate keeps its current look; a picture there would soften a hard stop.
 * - empty states, toasts and inline row errors never render an ErrorState picture.
 */
export function errorArtFor(kind: FailureKind): ErrorArtwork | null {
  switch (kind) {
    case 'not_found':
      return { src: titleArt, width: 900, height: 600 }
    case 'timeout':
    case 'source':
    case 'bug':
    case 'unknown':
      return { src: genericArt, width: 900, height: 600 }
    case 'offline':
    case 'engine':
      return null
  }
}
