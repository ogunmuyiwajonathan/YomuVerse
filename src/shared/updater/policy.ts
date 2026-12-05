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

/**
 * FR-ABOUT-05f: the icon's place as fractions of the window's width and height, measured to its
 * top-left corner. Fractions keep the relative place across a resize or a maximized window, and
 * there is no edge in the model, so nothing can snap to one.
 */
export interface IconPosition {
  readonly x: number
  readonly y: number
}

/** The square keeps this far from every edge and reserved strip (FR-ABOUT-05f). */
export const ICON_MARGIN = 8

/**
 * What the icon must stay clear of, in CSS pixels: the caption strip across the top (window
 * controls) and the sidebar's clickable rail on the left (FR-ABOUT-05f).
 */
export interface IconInsets {
  readonly top: number
  readonly left: number
}

export const NO_INSETS: IconInsets = { top: 0, left: 0 }

export interface LaunchContext {
  online: boolean
  tourActive: boolean
  wizardActive: boolean
  splashVisible: boolean
  inReader: boolean
  otherPopupOpen: boolean
  onMainPage: boolean
}

/**
 * Owner 2026-12-03: the icon starts at the bottom-right of the window. The far corner is stored
 * as 1/1 and `clampIconPoint` brings it inside the margin, so the default needs no viewport.
 */
export const DEFAULT_ICON_POSITION: IconPosition = { x: 1, y: 1 }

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

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback
}

/**
 * FR-ABOUT-05f: keep the square fully inside the safe area — the window minus the margin, the
 * caption strip and the sidebar rail. Clamping is the only correction: a dropped icon is never
 * moved anywhere it was not dropped, except back inside these bounds.
 */
export function clampIconPoint(
  point: { x: number; y: number },
  size: number,
  viewport: { width: number; height: number },
  insets: IconInsets = NO_INSETS
): { x: number; y: number } {
  const minX = ICON_MARGIN + finiteOr(insets.left, 0)
  const minY = ICON_MARGIN + finiteOr(insets.top, 0)
  // A window too small for the strips still leaves the icon on screen at the minimum.
  const maxX = Math.max(minX, viewport.width - size - ICON_MARGIN)
  const maxY = Math.max(minY, viewport.height - size - ICON_MARGIN)
  return {
    x: Math.min(Math.max(finiteOr(point.x, minX), minX), maxX),
    y: Math.min(Math.max(finiteOr(point.y, minY), minY), maxY)
  }
}

/** FR-ABOUT-05f: place a stored fraction inside the safe area. */
export function iconPositionToPixels(
  position: IconPosition,
  size: number,
  viewport: { width: number; height: number },
  insets: IconInsets = NO_INSETS
): { x: number; y: number } {
  return clampIconPoint(
    { x: position.x * viewport.width, y: position.y * viewport.height },
    size,
    viewport,
    insets
  )
}

/** FR-ABOUT-05f: the inverse, written only when a drag ends. */
export function pixelsToIconPosition(
  point: { x: number; y: number },
  size: number,
  viewport: { width: number; height: number },
  insets: IconInsets = NO_INSETS
): IconPosition {
  const clamped = clampIconPoint(point, size, viewport, insets)
  return {
    x: viewport.width > 0 ? clamped.x / viewport.width : 0,
    y: viewport.height > 0 ? clamped.y / viewport.height : 0
  }
}

/** A stored position is only a position: both fractions finite and inside 0..1. */
export function asIconPosition(value: unknown): IconPosition | null {
  if (value === null || typeof value !== 'object') return null
  const candidate = value as { x?: unknown; y?: unknown }
  if (typeof candidate.x !== 'number' || !Number.isFinite(candidate.x)) return null
  if (typeof candidate.y !== 'number' || !Number.isFinite(candidate.y)) return null
  if (candidate.x < 0 || candidate.x > 1 || candidate.y < 0 || candidate.y > 1) return null
  return { x: candidate.x, y: candidate.y }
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


