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
