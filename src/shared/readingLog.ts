/**
 * FR-STAT-05: the reading clock.
 *
 * The app has no session timer and `settings.json` has no clock, so the honest way to fill
 * `reading_time` is to accrue time while the reader is genuinely being read and to stop the moment
 * it is not. Three rules, all decided here so the hook stays thin:
 *
 * 1. Only a focused, visible window accrues. A reader left open behind a game is not reading.
 * 2. Interaction within `IDLE_LIMIT_MS` — or a running auto-scroll — keeps the clock going; two
 *    idle minutes stop it until the next pointer or key event (auto-scroll still counts, because
 *    the pages are moving under the reader's eyes).
 * 3. A single tick never counts more than `MAX_SEGMENT_MS`. A suspended process (lid closed, OS
 *    sleep, a debugger pause) returns one huge gap; charging it would invent hours nobody read.
 *
 * Everything is a pure function of `(clock, now)`, so the rules are testable without timers, and
 * the sub-second remainder survives every flush instead of being rounded away every 15 seconds.
 */

/** Two idle minutes stop the clock (FR-STAT-05). */
export const IDLE_LIMIT_MS = 2 * 60 * 1000

/** A longer single gap is a suspension, not reading. */
export const MAX_SEGMENT_MS = 30 * 1000

/** Send whole seconds only once this many have accrued; smaller writes would be chatter. */
export const FLUSH_SECONDS = 15

export interface ReadingClock {
  /** Accrued milliseconds not yet sent: always less than a whole second after a flush. */
  readonly accruedMs: number
  /** When the clock was last ticked, so the next tick knows the gap. */
  readonly lastAt: number
}

export function createReadingClock(now: number): ReadingClock {
  return { accruedMs: 0, lastAt: now }
}

/**
 * Move the clock to `now`, accruing the gap only when `active`. `lastAt` always moves forward so an
 * idle stretch is spent, not banked for later.
 */
export function tickReadingClock(
  clock: ReadingClock,
  now: number,
  active: boolean
): ReadingClock {
  const gap = now - clock.lastAt
  if (!active || gap <= 0) return { accruedMs: clock.accruedMs, lastAt: now }
  const counted = Math.min(gap, MAX_SEGMENT_MS)
  return { accruedMs: clock.accruedMs + counted, lastAt: now }
}

/** Whole seconds sitting in the clock, without consuming them. */
export function wholeSeconds(clock: ReadingClock): number {
  return Math.floor(clock.accruedMs / 1000)
}

/** Take the whole seconds out and keep the remainder; the caller sends what it gets. */
export function takeWholeSeconds(clock: ReadingClock): {
  readonly seconds: number
  readonly clock: ReadingClock
} {
  const seconds = wholeSeconds(clock)
  return {
    seconds,
    clock: { accruedMs: clock.accruedMs - seconds * 1000, lastAt: clock.lastAt }
  }
}

/** Whether a pointer, key or scroll happened recently enough to call the reader awake. */
export function isInteractionFresh(lastInteractionAt: number, now: number): boolean {
  const idle = now - lastInteractionAt
  return idle >= 0 && idle < IDLE_LIMIT_MS
}

/**
 * The local calendar day, `YYYY-MM-DD`. Local, not UTC: a save at 23:50 belongs to the day the
 * reader saw, which is the same rule the statistics screen already uses.
 */
export function localDayKey(now: number): string {
  const date = new Date(now)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}
