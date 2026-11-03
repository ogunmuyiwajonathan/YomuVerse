/**
 * FR-RDR-06a: reader brightness is a black scrim over the page area only, as a percentage.
 * 100 % means no scrim. The floor is 30 % because below that the page stops being readable,
 * and the ceiling is 100 because the reader must never try to brighten an image.
 */

export const READER_BRIGHTNESS_MIN = 30
export const READER_BRIGHTNESS_MAX = 100
export const READER_BRIGHTNESS_DEFAULT = 100

/** Round to a whole percent and hold it inside 30..100; nonsense falls back to full brightness. */
export function clampBrightness(value: number): number {
  if (!Number.isFinite(value)) return READER_BRIGHTNESS_DEFAULT
  return Math.min(READER_BRIGHTNESS_MAX, Math.max(READER_BRIGHTNESS_MIN, Math.round(value)))
}

/** The opacity of the black scrim behind the chrome: 100 % → 0, 30 % → 0.7. */
export function dimOpacity(brightness: number): number {
  return (READER_BRIGHTNESS_MAX - clampBrightness(brightness)) / 100
}
