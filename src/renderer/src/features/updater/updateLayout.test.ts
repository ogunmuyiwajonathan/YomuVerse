/**
 * FR-ABOUT-05f/05h/05n/05o — the pure helpers every update surface binds to.
 *
 * Node environment, the real zustand store. The geometry and the key handler are pure functions,
 * and the two store-bound helpers are driven against the store they actually call: a spy that
 * merely agreed the store action ran would pass even if the action did nothing.
 */

import { afterEach, describe, expect, it, vi } from 'vitest'

import type { UpdaterRelease } from '@shared/updater/types'
import { resetUpdaterStoreForTests, useUpdaterStore } from '@/store/updater'
import {
  EDGE_MARGIN,
  FALLBACK_VIEWPORT,
  ICON_RING_RADIUS,
  ICON_RING_STROKE,
  ICON_SIZE,
  PANEL_GAP,
  nextFocusIndex,
  onEscapeKeyDown,
  panelPosition,
  pressOutsidePanel,
  pressRestart,
  readViewport,
  releaseHeader,
  restartWarningText,
  restartWarningVisible
} from './updateLayout'

const RELEASE: UpdaterRelease = {
  version: '0.1.0',
  currentVersion: '0.0.1',
  publishedAt: '2026-12-04T09:00:00.000Z',
  sizeBytes: 84_000_000,
  notes: '## What changed\n\n- Faster library search',
  critical: false,
  url: null
}

const VIEWPORT = { width: 1280, height: 800 }
const PANEL = { width: 360, height: 320 }

/** A finished download waiting to restart, with `downloadsInProgress` chapters still writing. */
function readyStore(downloadsInProgress: number): void {
  useUpdaterStore.setState((previous) => ({
    ...previous,
    phase: 'ready',
    release: RELEASE,
    progress: 100,
    downloadsInProgress
  }))
}

afterEach(() => {
  resetUpdaterStoreForTests()
  vi.unstubAllGlobals()
})

describe('icon size token', () => {
  it('is the 56px circle the owner asked for, with a ring that fits inside it', () => {
    expect(ICON_SIZE).toBe(56)
    // The stroke is centred on the radius line, so half of it must stay inside the circle edge.
    expect(ICON_RING_RADIUS + ICON_RING_STROKE / 2).toBeLessThan(ICON_SIZE / 2)
    expect(ICON_RING_STROKE).toBe(3)
  })
})

describe('panelPosition', () => {
  it('opens on the roomier side of the icon', () => {
    // The icon is one `ICON_SIZE` square; the panel takes the side with more room and keeps one gap.
    const nearRight = panelPosition({ x: VIEWPORT.width - ICON_SIZE, y: 380 }, VIEWPORT, PANEL)
    expect(nearRight.left + PANEL.width).toBe(VIEWPORT.width - ICON_SIZE - PANEL_GAP)

    const nearLeft = panelPosition({ x: 0, y: 380 }, VIEWPORT, PANEL)
    expect(nearLeft.left).toBe(ICON_SIZE + PANEL_GAP)

    const nearBottom = panelPosition(
      { x: 600, y: VIEWPORT.height - ICON_SIZE },
      VIEWPORT,
      PANEL
    )
    expect(nearBottom.top + PANEL.height).toBe(VIEWPORT.height - ICON_SIZE - PANEL_GAP)

    const nearTop = panelPosition({ x: 600, y: 0 }, VIEWPORT, PANEL)
    expect(nearTop.top).toBe(ICON_SIZE + PANEL_GAP)
  })

  const POINTS = [
    { x: 0, y: 0 },
    { x: VIEWPORT.width / 2, y: VIEWPORT.height / 2 },
    { x: VIEWPORT.width - ICON_SIZE, y: VIEWPORT.height - ICON_SIZE },
    { x: 0, y: VIEWPORT.height - ICON_SIZE },
    { x: VIEWPORT.width - ICON_SIZE, y: 0 }
  ] as const

  it('clamps the panel inside the viewport margins wherever the icon is', () => {
    for (const point of POINTS) {
      const placed = panelPosition(point, VIEWPORT, PANEL)
      expect(Number.isFinite(placed.left)).toBe(true)
      expect(Number.isFinite(placed.top)).toBe(true)
      expect(placed.left).toBeGreaterThanOrEqual(EDGE_MARGIN)
      expect(placed.top).toBeGreaterThanOrEqual(EDGE_MARGIN)
      expect(placed.left + PANEL.width).toBeLessThanOrEqual(VIEWPORT.width - EDGE_MARGIN)
      expect(placed.top + PANEL.height).toBeLessThanOrEqual(VIEWPORT.height - EDGE_MARGIN)
    }
  })

  it('keeps one margin and never returns NaN when the window is smaller than the panel', () => {
    const small = { width: 200, height: 150 }

    for (const point of POINTS) {
      expect(panelPosition(point, small, PANEL)).toEqual({ left: EDGE_MARGIN, top: EDGE_MARGIN })
    }
  })
})

describe('pressOutsidePanel', () => {
  // The default bottom-right spot in the 1280x800 fallback viewport.
  const icon = { x: VIEWPORT.width - ICON_SIZE, y: VIEWPORT.height - ICON_SIZE }

  it('leaves the panel and the icon their own presses', () => {
    // Inside the panel: the panel's own press.
    expect(pressOutsidePanel({ x: 900, y: 400 }, true, icon)).toBe(false)
    // Anywhere on the icon square: that press belongs to the button's `togglePanel()`, not to the
    // panel's dismissal listener — reacting twice would close and immediately reopen the panel.
    expect(pressOutsidePanel({ x: icon.x, y: icon.y }, false, icon)).toBe(false)
    expect(
      pressOutsidePanel({ x: icon.x + ICON_SIZE, y: icon.y + ICON_SIZE }, false, icon)
    ).toBe(false)
    expect(
      pressOutsidePanel({ x: icon.x + ICON_SIZE / 2, y: icon.y + ICON_SIZE / 2 }, false, icon)
    ).toBe(false)
  })

  it('dismisses a press anywhere else', () => {
    expect(pressOutsidePanel({ x: icon.x - 1, y: icon.y }, false, icon)).toBe(true)
    expect(pressOutsidePanel({ x: 200, y: 200 }, false, icon)).toBe(true)
  })
})

describe('onEscapeKeyDown', () => {
  it('closes on Escape only, once per press', () => {
    const close = vi.fn()

    expect(onEscapeKeyDown({ key: 'Enter' }, close)).toBe(false)
    expect(onEscapeKeyDown({ key: 'Esc' }, close)).toBe(false)
    expect(close).not.toHaveBeenCalled()

    expect(onEscapeKeyDown({ key: 'Escape' }, close)).toBe(true)
    expect(close).toHaveBeenCalledTimes(1)
  })
})

describe('pressRestart', () => {
  it('reports warned, then restarted, in the order the store allows', () => {
    // Nothing to restart yet: the helper asks the store, which refuses an idle phase.
    expect(pressRestart({ warned: false, warn: vi.fn() })).toBe('blocked')

    readyStore(2)
    const warn = vi.fn()

    expect(pressRestart({ warned: false, warn })).toBe('warned')
    expect(warn).toHaveBeenCalledTimes(1)
    expect(useUpdaterStore.getState().phase).toBe('ready')
    expect(useUpdaterStore.getState().release).toEqual(RELEASE)

    expect(pressRestart({ warned: true, warn })).toBe('restarted')
    expect(warn).toHaveBeenCalledTimes(1)
    expect(useUpdaterStore.getState().phase).toBe('idle')
    expect(useUpdaterStore.getState().release).toBeNull()
    expect(useUpdaterStore.getState().updatedTo).toBe(RELEASE.version)
  })

  it('reports blocked when the store refuses a restart it was not in a position to make', () => {
    // A waiting update (not a finished download) has no Restart; the confirmed press must not
    // pretend it relaunched.
    useUpdaterStore.setState((previous) => ({
      ...previous,
      phase: 'available',
      release: RELEASE,
      downloadsInProgress: 0
    }))

    expect(pressRestart({ warned: true, warn: vi.fn() })).toBe('blocked')
    expect(useUpdaterStore.getState().phase).toBe('available')
  })
})

describe('restartWarningText', () => {
  it('reads correctly for one download', () => {
    expect(restartWarningText(1)).toBe(
      '1 download in progress — it will resume after the restart.'
    )
  })

  it('reads correctly for several downloads', () => {
    expect(restartWarningText(3)).toBe(
      "3 downloads in progress — they'll resume after the restart."
    )
  })
})

describe('restartWarningVisible', () => {
  it('shows only while warned and downloads remain', () => {
    expect(restartWarningVisible(true, 2)).toBe(true)
    // The warned flag is sticky; once the last download finishes the panel must fall back to the
    // plain Restart button instead of saying "0 downloads in progress".
    expect(restartWarningVisible(true, 0)).toBe(false)
    expect(restartWarningVisible(false, 2)).toBe(false)
  })
})

describe('releaseHeader', () => {
  const base = {
    version: '0.2.0',
    currentVersion: '0.1.0',
    publishedAt: '2026-12-04T10:00:00Z',
    sizeBytes: 84_000_000
  }

  it('builds the version arrow and the date · size meta line', () => {
    expect(releaseHeader(base)).toEqual({
      versionLine: 'v0.1.0 → v0.2.0',
      meta: '4 Dec 2026 · 80.1 MB'
    })
  })

  it('drops the arrow for a blank running version', () => {
    expect(releaseHeader({ ...base, currentVersion: '   ' }).versionLine).toBe('v0.2.0')
  })

  it('drops a missing date but keeps the size', () => {
    expect(releaseHeader({ ...base, publishedAt: null })).toEqual({
      versionLine: 'v0.1.0 → v0.2.0',
      meta: '80.1 MB'
    })
  })

  it('has no meta when neither date nor size is present', () => {
    expect(releaseHeader({ ...base, publishedAt: null, sizeBytes: null }).meta).toBe('')
  })
})

describe('nextFocusIndex', () => {
  it('moves forward and wraps from the last control to the first', () => {
    expect(nextFocusIndex(1, 0, 3)).toBe(1)
    expect(nextFocusIndex(1, 2, 3)).toBe(0)
  })

  it('moves backward and wraps from the first control to the last', () => {
    expect(nextFocusIndex(-1, 0, 3)).toBe(2)
    expect(nextFocusIndex(-1, 2, 3)).toBe(1)
  })

  it('stays on the only control', () => {
    expect(nextFocusIndex(1, 0, 1)).toBe(0)
    expect(nextFocusIndex(-1, 0, 1)).toBe(0)
  })

  it('is safe when there are no controls', () => {
    expect(nextFocusIndex(1, 0, 0)).toBe(0)
    expect(nextFocusIndex(-1, 0, 0)).toBe(0)
  })
})

describe('readViewport', () => {
  it('falls back when there is no window', () => {
    expect(typeof window).toBe('undefined')
    expect(readViewport()).toEqual(FALLBACK_VIEWPORT)
  })

  it('reads the real window when there is one', () => {
    vi.stubGlobal('window', { innerWidth: 1024, innerHeight: 700 })

    expect(readViewport()).toEqual({ width: 1024, height: 700 })
  })

  it('treats a zero-sized window as the fallback, so nothing lands at 0,0', () => {
    vi.stubGlobal('window', { innerWidth: 0, innerHeight: 0 })

    expect(readViewport()).toEqual(FALLBACK_VIEWPORT)
  })
})
