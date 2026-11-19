/**
 * FR-RDR-52 (owner ask 2026-11-17): the reader's chrome floats over the artwork, so the owner
 * asked to let the page read through it. One alpha drives every surface that floats over the
 * pages — the top bar, the scrubber, its bubble, the page counter and the status pills — and
 * nothing that has to be read while it is open (the drawer, the chapter list, a toast).
 *
 * The ladder is four steps, not a free slider. Each step has to stay legible over a white page,
 * and legibility comes from **blur**, not from spending more of the surface: as the alpha drops,
 * the blur rises. That is the rule this module encodes, so the reader and the Display slider
 * cannot disagree about it.
 */

export const CONTROLS_ALPHA_STEPS = [100, 85, 70, 50] as const

export type ControlsAlpha = (typeof CONTROLS_ALPHA_STEPS)[number]

/** The shipped look: a 90 % surface over the page. */
export const CONTROLS_ALPHA_DEFAULT: ControlsAlpha = 100

/**
 * The surface as shipped — `bg-surface/90`. Alpha is a share of *this*, so 100 % is the bar
 * exactly as it shipped and 50 % is half of it. A fresh setting never changes the shipped look.
 */
export const CHROME_BASE_FILL = 0.9

/** Nearest step, ties going to the more solid one. Nonsense falls back to the shipped look. */
export function clampControlsAlpha(value: number): ControlsAlpha {
  if (!Number.isFinite(value)) return CONTROLS_ALPHA_DEFAULT

  let best: ControlsAlpha = CONTROLS_ALPHA_STEPS[0]
  for (const step of CONTROLS_ALPHA_STEPS) {
    const distance = Math.abs(step - value)
    if (distance < Math.abs(best - value)) best = step
  }
  return best
}

/** 0.9 at 100 %, 0.45 at 50 % — the fill behind every floating surface. */
export function controlsFill(alpha: number): number {
  return CHROME_BASE_FILL * (clampControlsAlpha(alpha) / 100)
}

/**
 * The border fades faster than the fill so a 50 % bar is not a floating line: at half alpha the
 * edge is a hint, not an outline.
 */
export function controlsBorderAlpha(alpha: number): number {
  return Math.round(clampControlsAlpha(alpha)) / 100
}

/**
 * Blur climbs as the fill drops, because a see-through bar over a white page stays readable by
 * blurring what is behind it rather than by paying more opacity: 100 % → 8 px (the shipped
 * `backdrop-blur`), 50 % → 16 px.
 */
export function controlsBlurPx(alpha: number): number {
  switch (clampControlsAlpha(alpha)) {
    case 85:
      return 10
    case 70:
      return 13
    case 50:
      return 16
    default:
      return 8
  }
}

/** The share of the surface colour, as the whole percent CSS `color-mix` wants. */
export function controlsFillPercent(alpha: number): number {
  return Math.round(controlsFill(alpha) * 100)
}
