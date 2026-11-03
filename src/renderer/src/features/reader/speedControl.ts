import { clampSpeedStep } from '@shared/reader/speed'

/**
 * FR-RDR-11: the reader-bar slider is 1..10, but the browser hands back a string and a
 * detached range input can report "" while the reader is dragging. Falling back to the
 * current step keeps the speed steady instead of snapping to 1.
 */
export function speedFromSliderInput(raw: string, current: number): number {
  const value = Number(raw)
  if (raw.trim() === '' || !Number.isFinite(value)) return clampSpeedStep(current)
  return clampSpeedStep(value)
}

/**
 * FR-RDR-11: the UI shows the speed as a percentage of the Fast cap (position 10 = 100%)
 * instead of the raw px/s, which means nothing to a reader. 1..100 keeps the label useful at
 * the slow end, where the default curve is under 4% of the cap.
 */
export function speedPercent(pxPerSecond: number, maxPxPerSecond: number): number {
  if (!Number.isFinite(pxPerSecond) || !Number.isFinite(maxPxPerSecond) || maxPxPerSecond <= 0) {
    return 0
  }
  const percent = Math.round((pxPerSecond / maxPxPerSecond) * 100)
  return Math.max(1, Math.min(100, percent))
}
