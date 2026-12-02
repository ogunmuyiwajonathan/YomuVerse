import { clampZoom, DEFAULT_ZOOM } from './fit'

/**
 * FR-RDR-04 (revised by the owner, 2026-12-02): **zoom is a remembered preference**, the same way
 * fit mode is. Leaving the reader and opening the title again — or another title — must come back
 * at the zoom it was read at; the earlier per-session reset made "60 %" feel like a bug because it
 * survived nothing.
 *
 * It is one value for the whole app, not one per title: a reader who prefers 60 % prefers it
 * everywhere, and a title that needs a different zoom can be changed on the spot.
 *
 * The stored value is untrusted (`settings.json` can be old or hand-edited): a non-number falls
 * back to 100 %, and a number outside the supported range is clamped rather than rejected, so a
 * stale `400` cannot break the layout.
 */
export function savedZoom(stored?: unknown): number {
  if (typeof stored !== 'number' || !Number.isFinite(stored)) return DEFAULT_ZOOM
  return clampZoom(stored)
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
