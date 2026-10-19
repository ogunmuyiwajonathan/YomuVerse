/**
 * Auto-scroll speed curve (FR-RDR-11, FR-RDR-18).
 *
 * The floating bar's slider is 1..10 and maps **exponentially** between a configurable MIN and
 * MAX, so a step feels the same anywhere on the slider instead of crawling at position 2 and
 * flying at position 9. Defaults: 30 px/s at position 1, 400 px/s at position 10.
 *
 * The three "max-speed presets" (Normal 400 / Fast 800 / Turbo 1200) change the **MAX**, i.e.
 * the speed at position 10. MIN is untouched, so choosing Fast never makes slow reading fast.
 *
 * Every number lives here and nowhere else (FR-RDR-11: "constants live in one config file").
 * The measured headroom behind the presets is in `info/STAGES.md`: the bounded decoded-image
 * window (FR-RDR-23) held ~59 fps at 200, 400 and 800 px/s on the reference laptop; **Turbo
 * 1200 is the one speed still unmeasured** (`npm run spike -- --turbo`).
 */

/** Slowest reading speed, at slider position 1 (FR-RDR-11 default). */
export const READER_SPEED_MIN_PX_PER_S = 30

/** Default fastest reading speed, at slider position 10 (FR-RDR-11 default). */
export const READER_SPEED_MAX_PX_PER_S = 400

/** Slider positions are 1..10 inclusive. */
export const READER_SPEED_STEPS = 10

/** FR-RDR-11 max-speed presets: the slider's top speed, not a fixed rate. */
export const READER_SPEED_PRESETS = {
  normal: 400,
  fast: 800,
  turbo: 1200
} as const

export type ReaderSpeedPreset = keyof typeof READER_SPEED_PRESETS

/** Which preset a top speed corresponds to, or `null` when it is a custom max. */
export function presetForMaxSpeed(maxPxPerSecond: number): ReaderSpeedPreset | null {
  const found = (Object.keys(READER_SPEED_PRESETS) as ReaderSpeedPreset[]).find(
    (name) => READER_SPEED_PRESETS[name] === maxPxPerSecond
  )
  return found ?? null
}

/**
 * Slider position to px/s. Out-of-range or non-numeric input is clamped rather than thrown:
 * a value restored from disk must never break the reader (the settings layer already bounds
 * what it can, but this module stays safe on its own).
 */
export function clampSpeedStep(step: number): number {
  if (!Number.isFinite(step)) return 1
  return Math.min(READER_SPEED_STEPS, Math.max(1, Math.round(step)))
}

/**
 * The exponential mapping. Position 1 is MIN, position 10 is MAX, and every step multiplies by
 * the same factor: `min * (max / min) ^ ((step - 1) / 9)`.
 */
export function speedStepToPxPerSecond(
  step: number,
  maxPxPerSecond: number = READER_SPEED_MAX_PX_PER_S,
  minPxPerSecond: number = READER_SPEED_MIN_PX_PER_S
): number {
  const clamped = clampSpeedStep(step)
  const max = Number.isFinite(maxPxPerSecond) && maxPxPerSecond > 0 ? maxPxPerSecond : READER_SPEED_MAX_PX_PER_S
  const min = Number.isFinite(minPxPerSecond) && minPxPerSecond > 0 ? minPxPerSecond : READER_SPEED_MIN_PX_PER_S
  // A max at or below the min has no range to map; the slowest speed is the honest answer.
  if (max <= min) return min
  return min * Math.pow(max / min, (clamped - 1) / (READER_SPEED_STEPS - 1))
}

/** Up/Down while auto-scroll is active (FR-RDR-13): one position, clamped to the ends. */
export function shiftSpeedStep(step: number, delta: number): number {
  const move = Number.isFinite(delta) ? Math.trunc(delta) : 0
  return clampSpeedStep(clampSpeedStep(step) + move)
}
