import { DEFAULT_ZOOM } from './fit'

/**
 * FR-RDR-04 (revised 2026-11-03): **zoom is per-session**. Fit mode is remembered because it is a
 * layout choice; zoom is not, because a value like 400 % restored on the next chapter looks like a
 * broken screen. The reader therefore starts every mount and every chapter at 100 % and only the
 * current session keeps a zoom.
 *
 * A value already sitting in `settings.json` is deliberately ignored here — `sessionZoom` never
 * reads its argument — so a stale row can never throw or leak into the page again.
 */
export function sessionZoom(stored?: unknown): number {
  void stored
  return DEFAULT_ZOOM
}

/** One Ctrl+wheel step must not fire more than this often (trackpads emit a burst). */
export const WHEEL_ZOOM_INTERVAL_MS = 150
/** Trackpad noise and sub-pixel deltas are not a deliberate pinch. */
export const WHEEL_ZOOM_MIN_DELTA = 4

export interface WheelZoomInput {
  readonly ctrlKey: boolean
  readonly deltaY: number
  /** Event time, `performance.now()`. */
  readonly now: number
  /** When the previous accepted step fired, or null for the first one. */
  readonly lastAt: number | null
}

/**
 * 1 = zoom in, -1 = zoom out, 0 = ignore this event. Ctrl must be held, the delta must be a real
 * gesture, and two accepted steps must be at least `WHEEL_ZOOM_INTERVAL_MS` apart.
 */
export function wheelZoomStep(input: WheelZoomInput): 1 | 0 | -1 {
  if (!input.ctrlKey) return 0
  if (Math.abs(input.deltaY) < WHEEL_ZOOM_MIN_DELTA) return 0
  if (input.lastAt !== null && input.now - input.lastAt < WHEEL_ZOOM_INTERVAL_MS) return 0
  return input.deltaY < 0 ? 1 : -1
}
