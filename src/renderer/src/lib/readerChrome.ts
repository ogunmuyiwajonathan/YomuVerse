import type { CSSProperties } from 'react'

import { controlsBlurPx, controlsBorderAlpha, controlsFillPercent } from '@shared/reader/controlsAlpha'

/**
 * FR-RDR-52: one alpha, painted from the theme's own colours.
 *
 * The surfaces are theme tokens (`--color-surface`, `--color-surface-raised`) and the alpha is a
 * percentage of them, so `color-mix` keeps the theme honest — a light theme inherits the fade
 * instead of getting a hard-coded navy.
 */

/** The two surfaces the reader's chrome is painted on. */
export type ReaderChromeSurface = '--color-surface' | '--color-surface-raised'

function surfaceColor(alpha: number, surface: ReaderChromeSurface): string {
  return `color-mix(in oklab, var(${surface}) ${controlsFillPercent(alpha)}%, transparent)`
}

/**
 * The bar's paint: fill, blur, and a border that fades with the fill so a 50 % bar is not a
 * floating line. Only the bar gets this — a pill keeps its border, because that border is also
 * its hover cue.
 */
export function readerChromeStyle(alpha: number): CSSProperties {
  return {
    backgroundColor: surfaceColor(alpha, '--color-surface'),
    borderColor: `color-mix(in oklab, var(--color-border) ${Math.round(
      controlsBorderAlpha(alpha) * 100
    )}%, transparent)`,
    backdropFilter: `blur(${controlsBlurPx(alpha)}px)`
  }
}

/**
 * The paint for a surface that floats as a small shape over the page — the scrubber's bubble,
 * the zoom and auto-scroll pills. Fill and blur only; their borders and hover cues stay class
 * driven, because an inline border would silently kill `hover:border-accent`.
 */
export function readerChromeFill(
  alpha: number,
  surface: ReaderChromeSurface = '--color-surface-raised'
): CSSProperties {
  return {
    backgroundColor: surfaceColor(alpha, surface),
    backdropFilter: `blur(${controlsBlurPx(alpha)}px)`
  }
}
