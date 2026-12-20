/**
 * FR-NAV-14 (D-69/D-100): when the startup splash may appear, what it says, and where it lands.
 *
 * The splash is driven by engine status, never by "first launch". A wizard hand-over or a
 * reopened background engine is already `ready` on the first observation and must show nothing;
 * a cold start is `starting` first and gets the splash until `ready` plus the full intro dwell.
 * On hand-off the splash simply fades out (owner request, 2026-12-17): the centred mark never
 * travels to the sidebar.
 */

import type { EngineStatusView } from '@shared/engine'

/** The staged intro needs its full beat even when the engine is already up. */
export const SPLASH_MIN_MS = 1800
/** The honest status line changes at these points (NFR-01). */
export const SPLASH_SLOW_MS = 8000
export const SPLASH_LONG_WAIT_MS = 30_000
export const SPLASH_TIP_MS = 4500

export const SPLASH_TAGLINE = 'Your library, your way.'

/** Every tip is true of the shipped app; verified against the shortcuts and settings screens. */
export const SPLASH_TIPS: readonly string[] = [
  'Press Ctrl+K to search your library, instantly.',
  'Press Ctrl+B to collapse the sidebar for more room.',
  'Ctrl+1 through Ctrl+6 jump between the main screens.',
  'Find new series on the Discover tab.',
  'Recent picks up exactly where you stopped reading.',
  'Turn on the 18+ switch in Settings → Content when you want it.',
  'Drop an EPUB or TXT into Novels to add it to your shelf.'
]

export interface SplashInput {
  readonly hasBridge: boolean
  readonly e2e: boolean
  /** Advert capture mode: never show the splash, footage stays clean. */
  readonly capture?: boolean
  /** Engine was already ready the first time the shell looked: no splash, ever. */
  readonly readyOnFirstObservation: boolean
  /** A previous mount already ran it in this renderer session. */
  readonly seenThisSession: boolean
  readonly status: EngineStatusView['status'] | null
  readonly elapsedMs: number
}

export function shouldShowSplash(input: SplashInput): boolean {
  if (!input.hasBridge || input.e2e || input.capture || input.seenThisSession || input.readyOnFirstObservation) {
    return false
  }
  // No answer yet: stay invisible rather than flash a splash we may have to cancel.
  if (input.status === null || input.status === 'failed') return false
  if (input.status === 'ready') return input.elapsedMs < SPLASH_MIN_MS
  return true
}

/** One honest status line, never a percentage and never engine jargon. */
export function splashStatusLine(elapsedMs: number): string {
  if (elapsedMs >= SPLASH_LONG_WAIT_MS) return 'This is taking longer than usual.'
  if (elapsedMs >= SPLASH_SLOW_MS) return 'Getting your sources ready...'
  return 'Opening your library...'
}

/** Tips rotate on a fixed cadence; this stays pure so the rotation is testable. */
export function splashTipIndex(elapsedMs: number): number {
  return Math.floor(Math.max(0, elapsedMs) / SPLASH_TIP_MS) % SPLASH_TIPS.length
}

// Remounting a screen (or the shell) must not replay a splash the owner already saw.
let seenThisSession = false
export function markSplashSeen(): void {
  seenThisSession = true
}
export function splashSeenThisSession(): boolean {
  return seenThisSession
}
