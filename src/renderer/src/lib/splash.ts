/**
 * FR-NAV-14 (D-69): when the startup splash may appear.
 *
 * The splash is driven by engine status, never by "first launch". A wizard hand-over or a
 * reopened background engine is already `ready` on the first observation and must show nothing;
 * a cold start is `starting` first and gets the splash until `ready` plus the minimum dwell.
 */

import type { EngineStatusView } from '@shared/engine'

/** A near-instant boot still gets a beat, so the splash never flashes. */
export const SPLASH_MIN_MS = 1000
/** NFR-01: after this long, say so. The 60 s failure screen belongs to EngineGate. */
export const SPLASH_LONG_WAIT_MS = 20_000

export interface SplashInput {
  readonly hasBridge: boolean
  readonly e2e: boolean
  /** Engine was already ready the first time the shell looked: no splash, ever. */
  readonly readyOnFirstObservation: boolean
  /** A previous mount already ran it in this renderer session. */
  readonly seenThisSession: boolean
  readonly status: EngineStatusView['status'] | null
  readonly elapsedMs: number
}

export function shouldShowSplash(input: SplashInput): boolean {
  if (!input.hasBridge || input.e2e || input.seenThisSession || input.readyOnFirstObservation) {
    return false
  }
  // No answer yet: stay invisible rather than flash a splash we may have to cancel.
  if (input.status === null || input.status === 'failed') return false
  // EngineGate owns the failure screen; a crash after readiness never comes back here.
  if (input.status === 'ready') return input.elapsedMs < SPLASH_MIN_MS
  return true
}

/** True once the wait has run long enough to admit it. */
export function splashTakingLong(elapsedMs: number): boolean {
  return elapsedMs >= SPLASH_LONG_WAIT_MS
}

export interface Point {
  readonly x: number
  readonly y: number
}

/**
 * Where the centred logo mark must travel to land just inside the top-right corner, clear of
 * the native caption buttons. Pure so the landing math is testable at any window size.
 */
export function splashLandingDelta(
  markCenter: Point,
  viewport: { readonly width: number; readonly height: number }
): Point {
  const targetX = Math.max(80, viewport.width - 132)
  const targetY = 40
  return { x: targetX - markCenter.x, y: targetY - markCenter.y }
}

// Remounting a screen (or the shell) must not replay a splash the owner already saw.
let seenThisSession = false
export function markSplashSeen(): void {
  seenThisSession = true
}
export function splashSeenThisSession(): boolean {
  return seenThisSession
}
