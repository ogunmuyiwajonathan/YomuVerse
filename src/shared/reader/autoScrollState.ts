/**
 * Auto-scroll lifecycle (FR-RDR-14, FR-RDR-34).
 *
 * Which reasons pause auto-scroll, and why a *set* of them is the honest model: a wheel turn
 * that happens while the window is blurred, or a missing page that stalls the scroll, are two
 * independent causes. Clearing one must not restart the scroll while the other still holds.
 * Space is the user's explicit "carry on", so it clears everything.
 *
 * Pure state, no timers and no DOM: the `useAutoScroll` hook owns rAF and calls these.
 */

import { clampSpeedStep } from './speed'

export type PauseReason =
  /** Mouse wheel while scrolling (FR-RDR-14). */
  | 'wheel'
  /** Scrollbar drag or text-selection drag (FR-RDR-14). */
  | 'drag'
  /** Key navigation - arrows, PageUp/PageDown, Home/End (FR-RDR-14). */
  | 'key'
  /** The window lost focus and "Pause when window loses focus" is on (FR-RDR-14). */
  | 'blur'
  /** The next page is not loaded yet (FR-RDR-34); cleared when it arrives. */
  | 'stalled'
  /** The end of the chapter was reached (FR-RDR-15). */
  | 'end'

export interface AutoScrollState {
  /** Space has started auto-scroll. */
  readonly running: boolean
  /** Every reason currently holding it paused; empty means it is actually moving. */
  readonly pausedBy: readonly PauseReason[]
  /** Slider position 1..10 (FR-RDR-11). */
  readonly speedStep: number
}

/** The SRS's default slider position for a fresh reader (`settings.reader.autoScrollSpeed`). */
export const DEFAULT_AUTO_SCROLL_SPEED_STEP = 4

export function createAutoScrollState(
  speedStep: number = DEFAULT_AUTO_SCROLL_SPEED_STEP
): AutoScrollState {
  return { running: false, pausedBy: [], speedStep: clampSpeedStep(speedStep) }
}

/** Space. Starting is an explicit act, so it also clears any pause that was holding it. */
export function toggleAutoScroll(state: AutoScrollState): AutoScrollState {
  return state.running
    ? { ...state, running: false, pausedBy: [] }
    : { ...state, running: true, pausedBy: [] }
}

/** Add a pause cause. Idempotent, and a no-op while stopped (there is nothing to pause). */
export function pauseAutoScroll(state: AutoScrollState, reason: PauseReason): AutoScrollState {
  if (!state.running || state.pausedBy.includes(reason)) return state
  return { ...state, pausedBy: [...state.pausedBy, reason] }
}

/**
 * Remove one cause - the wheel stopped, the window regained focus, or the missing page arrived
 * (FR-RDR-34's automatic resume). Other causes keep their hold.
 */
export function clearPause(state: AutoScrollState, reason: PauseReason): AutoScrollState {
  if (!state.pausedBy.includes(reason)) return state
  return { ...state, pausedBy: state.pausedBy.filter((held) => held !== reason) }
}

/** Space while paused: the reader asked for motion, so every cause is cleared at once. */
export function resumeAutoScroll(state: AutoScrollState): AutoScrollState {
  return { ...state, running: true, pausedBy: [] }
}

/** End of chapter, mode change, or leaving the reader: stop, do not leave a reason behind. */
export function stopAutoScroll(state: AutoScrollState): AutoScrollState {
  return { ...state, running: false, pausedBy: [] }
}

/** Up/Down (FR-RDR-13): the slider position, clamped to 1..10. */
export function setAutoScrollSpeed(state: AutoScrollState, speedStep: number): AutoScrollState {
  const next = clampSpeedStep(speedStep)
  return next === state.speedStep ? state : { ...state, speedStep: next }
}

/** True only when it is actually moving - every extra `pausedBy` reason stops the scroll. */
export function isAutoScrolling(state: AutoScrollState): boolean {
  return state.running && state.pausedBy.length === 0
}

/** Whether a specific cause currently holds the scroll (for the "waiting for page" indicator). */
export function isPausedBy(state: AutoScrollState, reason: PauseReason): boolean {
  return state.pausedBy.includes(reason)
}
