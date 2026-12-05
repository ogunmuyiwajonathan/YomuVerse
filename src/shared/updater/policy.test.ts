import { describe, expect, it } from 'vitest'

import type { UpdaterRelease, UpdaterState } from './types'
import { DEFAULT_UPDATER_STATE } from './types'
import type { LaunchContext } from './policy'
import {
  CARD_MAX_SHOWS,
  CHECK_INTERVAL_MS,
  DEFAULT_ICON_POSITION,
  ICON_MARGIN,
  asIconPosition,
  clampIconPoint,
  iconPositionToPixels,
  pixelsToIconPosition,
  cardBlockedBy,
  checkDue,
  clampProgress,
  formatBytes,
  formatReleaseDate,
  hasUpdate,
  iconDimmed,
  iconPulses,
  iconVisible,
  isSkipped,
  nextCardState,
  primaryAction,
  reconcileSkip,
  shouldNotify,
  shouldShowLaunchCard,
  shouldShowUpdatedCard
} from './policy'

const VIEWPORT = { width: 1000, height: 800 }
const SIZE = 50

const RELEASE: UpdaterRelease = {
  version: '0.2.0',
  currentVersion: '0.1.0',
  publishedAt: '2026-12-04T10:00:00Z',
  sizeBytes: 82_000_000,
  notes: 'Fixes',
  critical: false,
  url: 'https://github.com/example/yomuverse/releases/tag/v0.2.0'
}

function state(overrides: Partial<UpdaterState> = {}): UpdaterState {
  return { ...DEFAULT_UPDATER_STATE, phase: 'available', release: RELEASE, ...overrides }
}

const IDLE_CTX: LaunchContext = {
  online: true,
  tourActive: false,
  wizardActive: false,
  splashVisible: false,
  inReader: false,
  otherPopupOpen: false,
  onMainPage: true
}

function ctx(overrides: Partial<LaunchContext> = {}): LaunchContext {
  return { ...IDLE_CTX, ...overrides }
}

describe('constants with live consumers (FR-ABOUT-05l/05o)', () => {
  it('checks every four hours', () => {
    expect(CHECK_INTERVAL_MS).toBe(4 * 60 * 60 * 1000)
  })

  it('gives the launch card two shows per version', () => {
    expect(CARD_MAX_SHOWS).toBe(2)
  })

  // LAUNCH_CARD_DELAY_MS is not asserted here: the host's scheduler, which mounts in the next
  // slice, is its only consumer. Adding a value assertion now would pin copy the UI does not use.
})

describe('DEFAULT_ICON_POSITION (FR-ABOUT-05f)', () => {
  it('starts the icon in the bottom-right corner, inside the margin', () => {
    // Owner decision: the icon begins at the bottom-right. The stored value is the far corner;
    // clamping is what turns it into the visible pixel, with the margin respected.
    expect(DEFAULT_ICON_POSITION).toEqual({ x: 1, y: 1 })
    expect(iconPositionToPixels(DEFAULT_ICON_POSITION, SIZE, VIEWPORT)).toEqual({
      x: VIEWPORT.width - SIZE - ICON_MARGIN,
      y: VIEWPORT.height - SIZE - ICON_MARGIN
    })
  })
})

describe('hasUpdate (FR-ABOUT-05f)', () => {
  it('is true for the three phases that own an update', () => {
    for (const phase of ['available', 'downloading', 'ready'] as const) {
      expect(hasUpdate(state({ phase }))).toBe(true)
    }
  })

  it('is false when no release is held, whatever the phase', () => {
    expect(hasUpdate(state({ release: null }))).toBe(false)
    expect(hasUpdate(state({ phase: 'downloading', release: null }))).toBe(false)
  })

  it('is false for idle, checking, error and offline', () => {
    for (const phase of ['idle', 'checking', 'error', 'offline'] as const) {
      expect(hasUpdate(state({ phase }))).toBe(false)
    }
  })
})

describe('isSkipped (FR-ABOUT-05o)', () => {
  it('is true only for the skipped release version', () => {
    expect(isSkipped(state({ skippedVersion: '0.2.0' }))).toBe(true)
    expect(isSkipped(state({ skippedVersion: '0.1.0' }))).toBe(false)
    expect(isSkipped(state({ skippedVersion: null }))).toBe(false)
  })

  it('is false without a release to compare against', () => {
    expect(isSkipped(state({ release: null, skippedVersion: '0.2.0' }))).toBe(false)
  })
})

describe('iconVisible (FR-ABOUT-05f, FR-ABOUT-05q)', () => {
  it('shows while an update waits', () => {
    expect(iconVisible(state())).toBe(true)
  })

  it('hides after Later for this launch', () => {
    expect(iconVisible(state({ dismissedThisLaunch: true }))).toBe(false)
  })

  it('hides offline, even if a stale release is still in the store', () => {
    expect(iconVisible(state({ phase: 'offline' }))).toBe(false)
  })

  it('hides when there is no update', () => {
    expect(iconVisible(state({ phase: 'idle', release: null }))).toBe(false)
  })

  it('stays for a background re-check while a release is held (FR-ABOUT-05q)', () => {
    // A reconnect check goes through `checking` for the mock's 400 ms; unmounting the icon there
    // would blink the surface and strand the panel's focus.
    expect(iconVisible(state({ phase: 'checking' }))).toBe(true)
  })

  it('has nothing to show for a first check with no release', () => {
    expect(iconVisible(state({ phase: 'checking', release: null }))).toBe(false)
  })

  it('stays for a failed download so the panel Retry cannot be stranded (FR-ABOUT-05h)', () => {
    // Without this the icon vanishes in `error`, the panel cannot be reopened, and its Retry is
    // unreachable for the rest of the session.
    expect(iconVisible(state({ phase: 'error' }))).toBe(true)
  })

  it('has nothing to show for a failed check with no release', () => {
    expect(iconVisible(state({ phase: 'error', release: null }))).toBe(false)
  })

  it('still respects Later and Skip while in error', () => {
    expect(iconVisible(state({ phase: 'error', dismissedThisLaunch: true }))).toBe(false)
    expect(iconVisible(state({ phase: 'error', skippedVersion: '0.2.0' }))).toBe(false)
  })
})

describe('iconDimmed (FR-ABOUT-05o)', () => {
  it('dims a skipped version instead of removing it', () => {
    expect(iconDimmed(state({ skippedVersion: '0.2.0' }))).toBe(true)
    expect(iconDimmed(state())).toBe(false)
  })

  it('does not dim anything when there is no update', () => {
    expect(iconDimmed(state({ phase: 'idle', release: null, skippedVersion: '0.2.0' }))).toBe(false)
  })
})

describe('iconPulses (FR-ABOUT-05f)', () => {
  it('pulses while available and not yet opened', () => {
    expect(iconPulses(state())).toBe(true)
  })

  it('stops after the first open', () => {
    expect(iconPulses(state({ openedOnce: true }))).toBe(false)
  })

  it('never pulses for a skipped version', () => {
    expect(iconPulses(state({ skippedVersion: '0.2.0' }))).toBe(false)
  })

  it('does not pulse while downloading or ready', () => {
    expect(iconPulses(state({ phase: 'downloading' }))).toBe(false)
    expect(iconPulses(state({ phase: 'ready' }))).toBe(false)
  })

  it('does not pulse when the phase is available but no release is held', () => {
    expect(iconPulses(state({ phase: 'available', release: null }))).toBe(false)
  })
})

describe('primaryAction (FR-ABOUT-05h, FR-ABOUT-05l)', () => {
  it('follows the phase', () => {
    expect(primaryAction(state({ phase: 'available' }))).toBe('download')
    expect(primaryAction(state({ phase: 'downloading' }))).toBe('cancel')
    expect(primaryAction(state({ phase: 'ready' }))).toBe('restart')
    expect(primaryAction(state({ phase: 'error' }))).toBe('retry')
  })

  it('offers nothing while idle, checking or offline', () => {
    expect(primaryAction(state({ phase: 'idle', release: null }))).toBe('none')
    expect(primaryAction(state({ phase: 'checking' }))).toBe('none')
    expect(primaryAction(state({ phase: 'offline' }))).toBe('none')
  })
})

describe('checkDue (FR-ABOUT-05l)', () => {
  const checkedAt = '2026-12-04T00:00:00.000Z'
  const checkedMs = Date.parse(checkedAt)

  it('checks when nothing has been checked yet', () => {
    expect(checkDue(null, 1_000_000)).toBe(true)
  })

  it('checks when the stored timestamp is unreadable', () => {
    expect(checkDue('not-a-date', 1_000_000)).toBe(true)
  })

  it('checks exactly on the boundary, not one millisecond before', () => {
    expect(checkDue(checkedAt, checkedMs + CHECK_INTERVAL_MS - 1)).toBe(false)
    expect(checkDue(checkedAt, checkedMs + CHECK_INTERVAL_MS)).toBe(true)
    expect(checkDue(checkedAt, checkedMs + CHECK_INTERVAL_MS + 1)).toBe(true)
  })

  it('accepts a custom interval', () => {
    expect(checkDue(checkedAt, checkedMs + 999, 1000)).toBe(false)
    expect(checkDue(checkedAt, checkedMs + 1000, 1000)).toBe(true)
  })

  it('checks when the clock jumped backwards rather than silencing checks for hours', () => {
    expect(checkDue(checkedAt, checkedMs - 5000)).toBe(true)
  })
})

describe('cardBlockedBy (FR-ABOUT-05n)', () => {
  it('allows the card on an idle main page', () => {
    expect(cardBlockedBy(ctx())).toBeNull()
  })

  it('names each blocker in plain language', () => {
    expect(cardBlockedBy(ctx({ online: false }))).toBe('offline')
    expect(cardBlockedBy(ctx({ splashVisible: true }))).toBe('splash')
    expect(cardBlockedBy(ctx({ wizardActive: true }))).toBe('first-run wizard')
    expect(cardBlockedBy(ctx({ tourActive: true }))).toBe('tour')
    expect(cardBlockedBy(ctx({ inReader: true }))).toBe('reader')
    expect(cardBlockedBy(ctx({ otherPopupOpen: true }))).toBe('another popup')
    expect(cardBlockedBy(ctx({ onMainPage: false }))).toBe('not on a main page')
  })

  it('reports the first blocker in precedence order', () => {
    expect(cardBlockedBy(ctx({ online: false, splashVisible: true }))).toBe('offline')
    expect(cardBlockedBy(ctx({ splashVisible: true, wizardActive: true }))).toBe('splash')
    expect(cardBlockedBy(ctx({ wizardActive: true, tourActive: true }))).toBe('first-run wizard')
    expect(cardBlockedBy(ctx({ tourActive: true, inReader: true }))).toBe('tour')
    expect(cardBlockedBy(ctx({ inReader: true, otherPopupOpen: true }))).toBe('reader')
    expect(cardBlockedBy(ctx({ otherPopupOpen: true, onMainPage: false }))).toBe('another popup')
  })
})

describe('shouldShowLaunchCard (FR-ABOUT-05n, FR-ABOUT-05o)', () => {
  it('shows for a fresh available release on an idle page', () => {
    expect(shouldShowLaunchCard(state(), ctx())).toBe(true)
  })

  it('does not show when a blocker is present', () => {
    expect(shouldShowLaunchCard(state(), ctx({ tourActive: true }))).toBe(false)
    expect(shouldShowLaunchCard(state(), ctx({ online: false }))).toBe(false)
  })

  it('only shows while the update is merely available', () => {
    expect(shouldShowLaunchCard(state({ phase: 'downloading' }), ctx())).toBe(false)
    expect(shouldShowLaunchCard(state({ phase: 'ready' }), ctx())).toBe(false)
    expect(shouldShowLaunchCard(state({ phase: 'checking' }), ctx())).toBe(false)
  })

  it('never shows for a skipped version', () => {
    expect(shouldShowLaunchCard(state({ skippedVersion: '0.2.0' }), ctx())).toBe(false)
  })

  it('never competes with the post-update card', () => {
    expect(shouldShowLaunchCard(state({ updatedTo: '0.2.0' }), ctx())).toBe(false)
  })

  it('stops after the show cap for the same version', () => {
    expect(
      shouldShowLaunchCard(
        state({ lastCardShownVersion: '0.2.0', cardShownCount: CARD_MAX_SHOWS - 1 }),
        ctx()
      )
    ).toBe(true)
    expect(
      shouldShowLaunchCard(
        state({ lastCardShownVersion: '0.2.0', cardShownCount: CARD_MAX_SHOWS }),
        ctx()
      )
    ).toBe(false)
    expect(
      shouldShowLaunchCard(
        state({ lastCardShownVersion: '0.2.0', cardShownCount: CARD_MAX_SHOWS + 1 }),
        ctx()
      )
    ).toBe(false)
  })

  it('restarts the count for a different version', () => {
    expect(
      shouldShowLaunchCard(state({ lastCardShownVersion: '0.1.9', cardShownCount: 5 }), ctx())
    ).toBe(true)
  })

  it('does not show when the phase is available but no release is held', () => {
    expect(shouldShowLaunchCard(state({ phase: 'available', release: null }), ctx())).toBe(false)
  })
})

describe('shouldShowUpdatedCard (FR-ABOUT-05n)', () => {
  it('shows once an upgrade set the target version, on a main page', () => {
    expect(shouldShowUpdatedCard(state({ updatedTo: '0.2.0' }), ctx())).toBe(true)
    expect(shouldShowUpdatedCard(state(), ctx())).toBe(false)
  })

  it('is held back by the same launch exclusions as the normal card', () => {
    const upgraded = state({ updatedTo: '0.2.0' })
    expect(shouldShowUpdatedCard(upgraded, ctx({ splashVisible: true }))).toBe(false)
    expect(shouldShowUpdatedCard(upgraded, ctx({ inReader: true }))).toBe(false)
    expect(shouldShowUpdatedCard(upgraded, ctx({ online: false }))).toBe(false)
  })
})

describe('shouldNotify (FR-ABOUT-05p)', () => {
  const env = { windowFocused: false, notificationsSupported: true }

  it('notifies once for a new release while the window is unfocused', () => {
    expect(shouldNotify(state(), env)).toBe(true)
  })

  it('never notifies while the user is in the window', () => {
    expect(shouldNotify(state(), { ...env, windowFocused: true })).toBe(false)
  })

  it('never notifies without notification support', () => {
    expect(shouldNotify(state(), { ...env, notificationsSupported: false })).toBe(false)
  })

  it('never repeats for the same version', () => {
    expect(shouldNotify(state({ lastNotifiedVersion: '0.2.0' }), env)).toBe(false)
    expect(shouldNotify(state({ lastNotifiedVersion: '0.1.9' }), env)).toBe(true)
  })

  it('never notifies for a skipped version or without an update', () => {
    expect(shouldNotify(state({ skippedVersion: '0.2.0' }), env)).toBe(false)
    expect(shouldNotify(state({ phase: 'idle', release: null }), env)).toBe(false)
  })
})

describe('nextCardState (FR-ABOUT-05o)', () => {
  it('increments for the same version', () => {
    expect(nextCardState({ lastCardShownVersion: '0.2.0', cardShownCount: 1 }, '0.2.0')).toEqual({
      lastCardShownVersion: '0.2.0',
      cardShownCount: 2
    })
  })

  it('starts at one for a new version', () => {
    expect(nextCardState({ lastCardShownVersion: '0.2.0', cardShownCount: 2 }, '0.3.0')).toEqual({
      lastCardShownVersion: '0.3.0',
      cardShownCount: 1
    })
  })

  it('starts at one when nothing has been shown yet', () => {
    expect(nextCardState({ lastCardShownVersion: null, cardShownCount: 0 }, '0.2.0')).toEqual({
      lastCardShownVersion: '0.2.0',
      cardShownCount: 1
    })
  })
})

describe('reconcileSkip (FR-ABOUT-05o)', () => {
  it('keeps the skip for the version it names', () => {
    expect(reconcileSkip('0.2.0', '0.2.0')).toBe('0.2.0')
  })

  it('clears the skip for a newer or older release', () => {
    expect(reconcileSkip('0.2.0', '0.3.0')).toBeNull()
    expect(reconcileSkip('0.2.0', '0.1.0')).toBeNull()
  })

  it('clears when either side is missing', () => {
    expect(reconcileSkip(null, '0.2.0')).toBeNull()
    expect(reconcileSkip('0.2.0', null)).toBeNull()
  })
})

describe('clampProgress', () => {
  it('turns a missing number into zero', () => {
    expect(clampProgress(Number.NaN)).toBe(0)
  })

  it('clamps into 0..100', () => {
    expect(clampProgress(-5)).toBe(0)
    expect(clampProgress(104.6)).toBe(100)
    expect(clampProgress(0)).toBe(0)
    expect(clampProgress(100)).toBe(100)
  })

  it('rounds a real percentage', () => {
    expect(clampProgress(42)).toBe(42)
    expect(clampProgress(42.6)).toBe(43)
  })
})

describe('the icon position (FR-ABOUT-05f)', () => {
  it('places a fraction of the window and keeps a dropped position exact', () => {
    const point = { x: 400, y: 300 }
    const position = pixelsToIconPosition(point, SIZE, VIEWPORT)
    expect(position).toEqual({ x: 0.4, y: 0.375 })
    expect(iconPositionToPixels(position, SIZE, VIEWPORT)).toEqual(point)
  })

  it('keeps the relative place across a resize', () => {
    const position = pixelsToIconPosition({ x: 400, y: 300 }, SIZE, VIEWPORT)
    expect(iconPositionToPixels(position, SIZE, { width: 2000, height: 1600 })).toEqual({
      x: 800,
      y: 600
    })
  })

  it('clamps only to the margin, the caption strip and the sidebar', () => {
    const insets = { top: 58, left: 72 }
    expect(clampIconPoint({ x: -500, y: -500 }, SIZE, VIEWPORT, insets)).toEqual({
      x: ICON_MARGIN + 72,
      y: ICON_MARGIN + 58
    })
    expect(clampIconPoint({ x: 5000, y: 5000 }, SIZE, VIEWPORT, insets)).toEqual({
      x: VIEWPORT.width - SIZE - ICON_MARGIN,
      y: VIEWPORT.height - SIZE - ICON_MARGIN
    })
  })

  it('treats a corrupt or out-of-range stored position as absent', () => {
    expect(asIconPosition(null)).toBeNull()
    expect(asIconPosition({ x: Number.NaN, y: 0.5 })).toBeNull()
    expect(asIconPosition({ x: 1.5, y: 0.5 })).toBeNull()
    expect(asIconPosition({ x: 0.25, y: 0.75 })).toEqual({ x: 0.25, y: 0.75 })
  })

  it('never returns NaN for a corrupt fraction', () => {
    const pixels = iconPositionToPixels(
      { x: Number.NaN, y: Number.POSITIVE_INFINITY },
      SIZE,
      VIEWPORT
    )
    expect(Number.isFinite(pixels.x)).toBe(true)
    expect(Number.isFinite(pixels.y)).toBe(true)
  })

  it('keeps the icon on screen when the window is smaller than the reserved strips', () => {
    const point = clampIconPoint({ x: 10, y: 10 }, 100, { width: 60, height: 40 }, {
      top: 58,
      left: 72
    })
    expect(point.x).toBe(ICON_MARGIN + 72)
    expect(point.y).toBe(ICON_MARGIN + 58)
  })
})

describe('formatBytes (FR-ABOUT-05h)', () => {
  it('is empty when the release does not report a size', () => {
    expect(formatBytes(null)).toBe('')
  })

  it('formats zero and plain bytes', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(999)).toBe('999 B')
  })

  it('uses a binary scale with one decimal and no trailing .0', () => {
    expect(formatBytes(1024)).toBe('1 KB')
    expect(formatBytes(1536)).toBe('1.5 KB')
    expect(formatBytes(5 * 1024 ** 2)).toBe('5 MB')
    expect(formatBytes(3 * 1024 ** 3)).toBe('3 GB')
  })

  it('promotes a value that would round up to 1024 of a unit', () => {
    expect(formatBytes(1024 ** 2 - 1)).toBe('1 MB')
  })
})

describe('formatReleaseDate (FR-ABOUT-05h)', () => {
  it('is empty for a missing or unreadable date', () => {
    expect(formatReleaseDate(null)).toBe('')
    expect(formatReleaseDate('not-a-date')).toBe('')
  })

  it('renders the day, short month and year in UTC', () => {
    expect(formatReleaseDate('2026-12-04T10:00:00Z')).toBe('4 Dec 2026')
    expect(formatReleaseDate('2026-01-31')).toBe('31 Jan 2026')
  })

  it('keeps the UTC day late in the evening, so the date is the same on every machine', () => {
    expect(formatReleaseDate('2026-12-04T23:30:00Z')).toBe('4 Dec 2026')
  })

  it('accepts another locale', () => {
    expect(formatReleaseDate('2026-12-04T10:00:00Z', 'en-US')).toBe('Dec 4, 2026')
  })
})
