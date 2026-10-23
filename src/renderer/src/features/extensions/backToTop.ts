/** Scroll distance (px) after which the catalogue offers "Back to top". */
export const BACK_TO_TOP_AFTER = 400

/**
 * The catalogue is 1,435 rows deep, so the way back matters. 400 px is far enough that the
 * button never appears on a short list, and close enough that it arrives before the user has
 * lost their place.
 */
export function shouldShowBackToTop(scrollTop: number): boolean {
  return scrollTop >= BACK_TO_TOP_AFTER
}
