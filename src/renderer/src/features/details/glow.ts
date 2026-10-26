/**
 * Colour maths for the Details ambient glow.
 *
 * The glow is a blurred copy of the cover, so a pale cover emits far more light than a dark
 * one at the same opacity. Scaling the layer by the cover's mean luminance keeps a mostly-white
 * cover quiet instead of washing the chapter list out, without needing a per-title setting.
 *
 * Both functions are pure so the curve is testable without a DOM or a canvas.
 */

/** Opacity of the glow layer for a mid-tone cover, before the luminance multiplier. */
export const GLOW_BASE_OPACITY = 0.3

/**
 * Multiplier applied to {@link GLOW_BASE_OPACITY}, from the cover's mean luminance (0-255).
 *
 * A black cover keeps the full glow; a pure white one is halved. Mid-grey lands at 0.75.
 * Anything that is not a finite number falls back to the mid-tone value rather than throwing,
 * because this runs inside an image `onLoad` handler where a bad pixel read must not surface.
 */
export function glowStrength(luminance: number): number {
  const clamped = Number.isFinite(luminance) ? Math.min(255, Math.max(0, luminance)) : 128
  return 1 - (0.5 * clamped) / 255
}

/**
 * Rec. 709 mean luminance of RGBA bytes, ignoring alpha. A trailing partial pixel is ignored.
 * An empty buffer answers the mid-tone fallback, which is what an unreadable canvas gives us.
 */
export function meanLuminance(pixels: ArrayLike<number>): number {
  let total = 0
  let count = 0

  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const red = pixels[i] ?? 0
    const green = pixels[i + 1] ?? 0
    const blue = pixels[i + 2] ?? 0
    total += 0.2126 * red + 0.7152 * green + 0.0722 * blue
    count += 1
  }

  return count === 0 ? 128 : total / count
}
