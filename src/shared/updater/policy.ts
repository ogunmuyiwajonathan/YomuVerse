/**
 * Update UI rules (FR-ABOUT-05f–05q), kept pure so every branch is testable in Node.
 *
 * The icon, dots, panel, launch card and notifications all read one store (FR-ABOUT-05j); these
 * helpers are the only place that decides what each of them should do, so the surfaces cannot
 * disagree about whether an update exists, whether it may be announced, or whether the launch card
 * has used up its two shows.
 */

import type { UpdaterState } from './types'

/** A `latest.yml` request is tiny, so a few hours is cheap (FR-ABOUT-05l). */
export const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000

/** Later may hide the launch card twice per version; after that the icon is the only prompt (FR-ABOUT-05o). */
export const CARD_MAX_SHOWS = 2

/** The card waits for the splash to finish and the app to settle, not for a fixed long delay (FR-ABOUT-05n). */
export const LAUNCH_CARD_DELAY_MS = 2500

/** One silent check when the connection returns; the debounce stops a flickering link from storming the server (FR-ABOUT-05q). */
export const RECONNECT_DEBOUNCE_MS = 1500

export type SnappedEdge = 'left' | 'right' | 'top' | 'bottom'

export interface IconSpot {
  edge: SnappedEdge
  along: number // 0..1 of that edge
}

export interface LaunchContext {
  online: boolean
  tourActive: boolean
  wizardActive: boolean
  splashVisible: boolean
  inReader: boolean
  otherPopupOpen: boolean
  onMainPage: boolean
}

/** Owner 2026-12-03: the icon starts at the bottom-right of the window, flush with the corner. */
export const DEFAULT_ICON_SPOT: IconSpot = { edge: 'right', along: 1 }

export function hasUpdate(state: UpdaterState): boolean {
  if (state.release === null) return false
  return state.phase === 'available' || state.phase === 'downloading' || state.phase === 'ready'
}

export function isSkipped(state: UpdaterState): boolean {
  const release = state.release
  if (release === null) return false
  return state.skippedVersion === release.version
}

/**
 * FR-ABOUT-05f: the icon exists only while an update waits. "Later" hides it until the next
 * launch; offline is a normal state, so the icon simply is not there (FR-ABOUT-05q).
 *
 * FR-ABOUT-05h: a failed check or download is not "nothing to see". When a release is still held
 * the icon stays, because the panel's error state is the only place its Retry lives — hiding the
 * icon would make that Retry unreachable for the rest of the session.
 */
export function iconVisible(state: UpdaterState): boolean {
  if (state.dismissedThisLaunch) return false
  if (state.phase === 'offline') return false
  // A background re-check while a release is already held must not blink the icon away
  // (FR-ABOUT-05q): keep the surface mounted across the check so focus and the panel survive.
  if (state.phase === 'checking') return state.release !== null
  if (state.phase === 'error') return state.release !== null && !isSkipped(state)
  return hasUpdate(state)
}

/** FR-ABOUT-05o: a skipped version dims the icon instead of removing it, so a manual update stays one click away. */
export function iconDimmed(state: UpdaterState): boolean {
  return hasUpdate(state) && isSkipped(state)
}

/** FR-ABOUT-05f: pulse until the panel has been opened once, then stay static. */
export function iconPulses(state: UpdaterState): boolean {
  // Guard structurally: with no release there is nothing to pulse, whatever the phase says.
  if (!hasUpdate(state)) return false
  return state.phase === 'available' && !state.openedOnce && !isSkipped(state)
}

/**
 * FR-ABOUT-05h: the panel's primary button follows the phase. Cancel-then-Download is the accepted
 * recovery; there is no custom resume queue (FR-ABOUT-05l).
 */
export function primaryAction(
  state: UpdaterState
): 'download' | 'cancel' | 'restart' | 'retry' | 'none' {
  switch (state.phase) {
    case 'available':
      return 'download'
    case 'downloading':
      return 'cancel'
    case 'ready':
      return 'restart'
    case 'error':
      return 'retry'
    default:
      return 'none'
  }
}

/**
 * FR-ABOUT-05l: automatic checks run on launch and then every few hours. An unreadable timestamp
 * counts as due, and a clock that jumped backwards must not silence checks for hours.
 */
export function checkDue(
  lastCheckedAt: string | null,
  nowMs: number,
  intervalMs: number = CHECK_INTERVAL_MS
): boolean {
  if (lastCheckedAt === null) return true
  const checkedAt = Date.parse(lastCheckedAt)
  if (Number.isNaN(checkedAt)) return true
  const elapsed = nowMs - checkedAt
  return elapsed < 0 || elapsed >= intervalMs
}

/**
 * FR-ABOUT-05n: the launch card must not interrupt the splash, the wizard, a tour, reading or
 * another popup. The order is the order the user would hit them, so the log line names the first
 * real blocker rather than an incidental one.
 */
export function cardBlockedBy(ctx: LaunchContext): string | null {
  if (!ctx.online) return 'offline'
  if (ctx.splashVisible) return 'splash'
  if (ctx.wizardActive) return 'first-run wizard'
  if (ctx.tourActive) return 'tour'
  if (ctx.inReader) return 'reader'
  if (ctx.otherPopupOpen) return 'another popup'
  if (!ctx.onMainPage) return 'not on a main page'
  return null
}

/** FR-ABOUT-05n/05o: at most two shows per version, and never for a skipped version or right after an upgrade. */
export function shouldShowLaunchCard(state: UpdaterState, ctx: LaunchContext): boolean {
  if (cardBlockedBy(ctx) !== null) return false
  if (!hasUpdate(state)) return false
  if (state.phase !== 'available') return false
  const release = state.release
  if (release === null) return false
  if (isSkipped(state)) return false
  if (state.updatedTo !== null) return false
  const usedAllShows =
    state.lastCardShownVersion === release.version && state.cardShownCount >= CARD_MAX_SHOWS
  return !usedAllShows
}

/**
 * FR-ABOUT-05n: "Updated to X, here's what changed" is shown once after restarting into a new
 * version — under the same launch exclusions as the normal card, so it cannot land on the splash,
 * the wizard, a tour, the reader or another popup.
 */
export function shouldShowUpdatedCard(state: UpdaterState, ctx: LaunchContext): boolean {
  if (cardBlockedBy(ctx) !== null) return false
  return state.updatedTo !== null
}

/**
 * FR-ABOUT-05p: a native notification is the only signal that reaches a minimised app. Once per
 * release, never while the window has focus, never for a skipped version.
 */
export function shouldNotify(
  state: UpdaterState,
  env: { windowFocused: boolean; notificationsSupported: boolean }
): boolean {
  const release = state.release
  if (release === null) return false
  if (!hasUpdate(state)) return false
  if (isSkipped(state)) return false
  if (env.windowFocused) return false
  if (!env.notificationsSupported) return false
  return state.lastNotifiedVersion !== release.version
}

/** FR-ABOUT-05o: the show count belongs to a version, so a newer release starts the two shows again. */
export function nextCardState(
  prev: { lastCardShownVersion: string | null; cardShownCount: number },
  version: string
): { lastCardShownVersion: string; cardShownCount: number } {
  if (prev.lastCardShownVersion === version) {
    return { lastCardShownVersion: version, cardShownCount: prev.cardShownCount + 1 }
  }
  return { lastCardShownVersion: version, cardShownCount: 1 }
}

/** FR-ABOUT-05o: a skip only applies to the version it named; a newer release clears it. */
export function reconcileSkip(
  skippedVersion: string | null,
  version: string | null
): string | null {
  if (skippedVersion === null || version === null) return null
  return skippedVersion === version ? skippedVersion : null
}

/** Progress arrives as a fraction of an unknown total, so guard the number before it reaches the bar. */
export function clampProgress(value: number): number {
  if (Number.isNaN(value)) return 0
  return Math.round(Math.min(100, Math.max(0, value)))
}

/**
 * FR-ABOUT-05f: on release the icon snaps to the nearest edge and the position is persisted.
 * Distances are measured from the icon's centre so a drag near a corner picks the edge it is
 * actually closest to, and `along` is the icon's top-left fraction so `spotToPixels` can invert it
 * exactly. Ties (an exact corner) resolve left, right, top, bottom in that order.
 */
export function snapToEdge(
  x: number,
  y: number,
  size: number,
  viewport: { width: number; height: number }
): IconSpot {
  const { width, height } = viewport
  const centreX = x + size / 2
  const centreY = y + size / 2
  const candidates: Array<{ edge: SnappedEdge; distance: number }> = [
    { edge: 'left', distance: centreX },
    { edge: 'right', distance: width - centreX },
    { edge: 'top', distance: centreY },
    { edge: 'bottom', distance: height - centreY }
  ]
  let nearest = candidates[0]
  for (const candidate of candidates) {
    if (candidate.distance < nearest.distance) nearest = candidate
  }
  const along =
    nearest.edge === 'left' || nearest.edge === 'right'
      ? fractionInside(y, size, height)
      : fractionInside(x, size, width)
  return { edge: nearest.edge, along }
}

/** FR-ABOUT-05f: the inverse of `snapToEdge`, used to place the persisted icon on launch. */
export function spotToPixels(
  spot: IconSpot,
  size: number,
  viewport: { width: number; height: number }
): { x: number; y: number } {
  const { width, height } = viewport
  if (spot.edge === 'left' || spot.edge === 'right') {
    return {
      x: spot.edge === 'left' ? 0 : Math.max(0, width - size),
      y: offsetInside(spot.along * height, size, height)
    }
  }
  return {
    x: offsetInside(spot.along * width, size, width),
    y: spot.edge === 'top' ? 0 : Math.max(0, height - size)
  }
}

/**
 * FR-ABOUT-05h: the panel shows the download size, and releases may omit it. Binary scale because
 * installer sizes are reported that way by electron-builder.
 */
export function formatBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) return ''
  if (bytes === 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB'] as const
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  let rounded = Math.round(value * 10) / 10
  // 1048575 bytes must read "1 MB", not "1024 KB".
  if (rounded >= 1024 && unit < units.length - 1) {
    rounded = Math.round((rounded / 1024) * 10) / 10
    unit += 1
  }
  if (unit === 0) return `${Math.round(rounded)} B`
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)} ${units[unit]}`
}

/**
 * FR-ABOUT-05h: the release date line. GitHub publishes in UTC, and formatting in the local zone
 * would shift the day for users east or west of it, so the date is rendered in UTC too.
 */
export function formatReleaseDate(iso: string | null, locale = 'en-GB'): string {
  if (iso === null) return ''
  const time = Date.parse(iso)
  if (Number.isNaN(time)) return ''
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(time)
}

/** Position as a 0..1 fraction, clamped so the square stays fully inside the edge it snaps to. */
function fractionInside(position: number, size: number, extent: number): number {
  if (extent <= size) return 0
  const along = position / extent
  return Math.min(Math.max(along, 0), 1 - size / extent)
}

/** Pixel offset from `along`, clamped so an out-of-range or corrupt persisted spot cannot push the icon outside. */
function offsetInside(along: number, size: number, extent: number): number {
  // A NaN from a corrupted stored spot would otherwise reach the transform as `NaN`.
  const safe = Number.isFinite(along) ? along : 0
  const max = Math.max(0, extent - size)
  return Math.min(Math.max(safe, 0), max)
}
