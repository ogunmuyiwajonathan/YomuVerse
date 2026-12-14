/**
 * Stage 7 (FR-NAV-13): window memory, validated against the work area.
 *
 * A saved rect is a cache, never a command: monitors change, taskbars auto-hide and displays get
 * unplugged. Restore only a rect that fits wholly on its current work area; otherwise use the
 * default. A maximized window restores its size but not its position until it is unmaximized.
 */

export interface WindowRect {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export interface WorkArea {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export const DEFAULT_WINDOW: WindowRect = { x: 0, y: 0, width: 1280, height: 800 }
export const MIN_WINDOW_WIDTH = 1100
export const MIN_WINDOW_HEIGHT = 700

/**
 * FR-NAV-04: decide whether a window event needs a work-area refit.
 *
 * A maximize is never a refit: Windows gives a hidden-titlebar window the whole monitor rect,
 * so it looks like it overflows the work area, but calling unmaximize there would cancel the
 * owner's maximize on every click. Only an unmaximized window that actually overflows is clamped.
 */
export function needsWorkAreaRefit(maximized: boolean, fits: boolean): boolean {
  return !maximized && !fits
}

/** True when a rect lies entirely inside the given work area. */
export function fitsWorkArea(rect: WindowRect, area: WorkArea): boolean {
  return (
    rect.x >= area.x &&
    rect.y >= area.y &&
    rect.x + rect.width <= area.x + area.width &&
    rect.y + rect.height <= area.y + area.height
  )
}

/** A stored rect is usable only when finite, large enough and fully visible on the current display. */
export function restoreWindowRect(
  saved: WindowRect | null | undefined,
  area: WorkArea
): WindowRect {
  if (saved === null || saved === undefined) return DEFAULT_WINDOW
  const values = [saved.x, saved.y, saved.width, saved.height]
  if (values.some((value) => !Number.isFinite(value))) return DEFAULT_WINDOW
  if (saved.width < MIN_WINDOW_WIDTH || saved.height < MIN_WINDOW_HEIGHT) return DEFAULT_WINDOW
  if (!fitsWorkArea(saved, area)) return DEFAULT_WINDOW
  return saved
}
