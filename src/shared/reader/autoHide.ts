/**
 * FR-RDR-37 (auto-hide): the decision behind hiding the manga reader's chrome while reading.
 *
 * The novel reader hides its bars after a timer and reveals them on edge hover. The manga reader
 * adds one intent the novel reader does not have: **scrolling back up reveals**, and reaching the
 * top of the chapter always reveals. The two share the same shape — a pure decision the screen
 * turns into a state change — but the manga rule is deliberately scroll-led.
 *
 * This module is pure: no timers, no DOM, no settings. The screen owns the idle timer and the
 * accumulated downward travel; it feeds both in here and applies the answer. Keeping the decision
 * here is what makes the behaviour testable without a browser (the project's tests run in Node).
 */

export type TopBarMode = 'always' | 'auto'

/** Reaching this edge of the viewport always reveals the chrome (same 72 px as the novel reader). */
export const AUTO_HIDE_TOP_EDGE_PX = 72

/** The chapter's first few pixels count as "the top" — a just-opened chapter shows its bar. */
export const AUTO_HIDE_CHAPTER_TOP_PX = 8

/** Downward travel required before hiding becomes eligible; ignores jitter and wheel noise. */
export const AUTO_HIDE_DOWN_PX = 24

/** An upward scroll of more than 2 px is an intent to reveal, not noise. */
export const AUTO_HIDE_UP_PX = 2

/** How long the reader must settle before an eligible hide actually happens. */
export const AUTO_HIDE_IDLE_MS = 1500

/**
 * A downward scroll while the bar is up is a deliberate "get out of the way" (owner, 2026-12-02):
 * waiting 1.5 s for it made the bar trail the page instead of stepping aside. Half a second was
 * still visible as a lag, and 200 ms reads as immediate without feeling like a twitch.
 */
export const AUTO_HIDE_SCROLL_MS = 200

/**
 * The delay an eligible hide waits out. Only a real scroll qualifies for the fast path: a forward
 * page turn has no scroll delta at all, so it keeps the calm idle timer instead of hiding the bar
 * the instant a fitted page changes.
 */
export function autoHideDelay(scrolledDown: boolean): number {
  return scrolledDown ? AUTO_HIDE_SCROLL_MS : AUTO_HIDE_IDLE_MS
}

export type AutoHideDecision = 'show' | 'hide' | 'keep'

export interface AutoHideInput {
  readonly mode: TopBarMode
  /** Scroll position in the reader scroller, in CSS px. */
  readonly scrollTop: number
  /** Downward travel accumulated since the last reveal, in CSS px. */
  readonly downTravel: number
  /** Pointer's viewport Y, or null when the pointer has not moved / has left the window. */
  readonly pointerY: number | null
  /** True while a menu, drawer, jump field, error tile or toast needs the chrome to stay. */
  readonly busy: boolean
  /** True while auto-scroll is running — the gear must stay reachable (owner decision). */
  readonly autoMoving: boolean
  /** True while `F` / Full screen focus mode owns visibility; auto-hide must not fight it. */
  readonly focusMode: boolean
  /**
   * Forward page turns since the last reveal. A fitted page can be taller than the viewport in
   * one mode and fit it in another; when it fits there is no scroll at all, so reading progress
   * has to arm the hide itself (owner report 2026-11-28: auto-hide dead in LTR and RTL).
   */
  readonly pageTurns: number
}

/**
 * `show` = reveal now, `hide` = eligible after `AUTO_HIDE_IDLE_MS`, `keep` = leave as-is.
 *
 * Order matters: explicit intents (always mode, focus mode, busy, auto-scroll, top of chapter,
 * top-edge hover, upward scroll) all beat the downward-travel rule, so a reader can never lose the
 * bar while doing something that needs it.
 */
export function autoHideDecision(input: AutoHideInput): AutoHideDecision {
  if (input.mode === 'always') return 'show'
  if (input.focusMode) return 'keep'
  if (input.busy || input.autoMoving) return 'show'
  if (input.pointerY !== null && input.pointerY <= AUTO_HIDE_TOP_EDGE_PX) return 'show'
  if (input.downTravel <= -AUTO_HIDE_UP_PX) return 'show'
  if (input.pageTurns > 0) return 'hide'
  if (input.scrollTop <= AUTO_HIDE_CHAPTER_TOP_PX) return 'show'
  if (input.downTravel >= AUTO_HIDE_DOWN_PX) return 'hide'
  return 'keep'
}
