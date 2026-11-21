/**
 * FR-RDR-46: three treatments for the artwork, sitting next to brightness in the Display section.
 * Each one is a CSS filter applied to the page images only. The top bar, the scrubber, the drawer,
 * the page number chips and the loading/broken tiles stay unfiltered — they are chrome, and a
 * vignette that inverts the "Page 12" label is not a feature.
 *
 * The treatments are exclusive rather than stacked: `invert` already rotates the hue back, so a
 * grayscale layer under it would only wash out the result.
 */
export const COLOUR_FILTERS = ['none', 'gray', 'invert', 'night'] as const

export type ColourFilter = (typeof COLOUR_FILTERS)[number]

/** None of them on: the pages keep the colours the site sent. */
export const COLOUR_FILTER_DEFAULT: ColourFilter = 'none'

const FILTER_CSS: Record<ColourFilter, string | undefined> = {
  none: undefined,
  /** Ink and paper only: takes the colour cast off scans without touching contrast. */
  gray: 'grayscale(1)',
  /**
   * Flips lightness but rotates the hue back, so a colour spread reads as a dark version of itself
   * instead of a photo negative. White pages go black, black ink goes white.
   */
  invert: 'invert(1) hue-rotate(180deg)',
  /** A warm, slightly dimmed page for reading at night; the sepia is what carries the warmth. */
  night: 'sepia(0.35) saturate(1.2) brightness(0.9)'
}

/** Anything that is not one of the four values is the shipped look, never a half-applied filter. */
export function clampColourFilter(value: unknown): ColourFilter {
  return COLOUR_FILTERS.includes(value as ColourFilter)
    ? (value as ColourFilter)
    : COLOUR_FILTER_DEFAULT
}

/**
 * The CSS to put on the page image. `none` is `undefined`, so the reader sets no `filter` property
 * at all and the common case keeps the cheapest paint path.
 */
export function colourFilterCss(value: unknown): string | undefined {
  return FILTER_CSS[clampColourFilter(value)]
}
