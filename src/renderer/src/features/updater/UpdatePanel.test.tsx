/**
 * FR-ABOUT-05h — the update panel.
 *
 * This suite runs in vitest's node environment (the repo ships no DOM test library), so the real
 * store is driven with `setState` and the panel is rendered with `renderToStaticMarkup`. The panel
 * portals in a browser; with no `document` it returns the same markup inline, which is what these
 * assertions read. Effects (focus, dismissal listeners, height measurement) need a DOM, so the
 * dismissal and restart rules live in exported handlers that are driven directly here.
 *
 * zustand v5 pins the server snapshot to `getInitialState()`, so a static render could only show a
 * store's creation-time state. The app never server-renders (client-only Electron), so this shim
 * keeps the exact zustand surface the store uses and serves live state for both snapshots.
 */
vi.mock('zustand', async () => {
  const React = await import('react')

  type Setter<T> = (partial: Partial<T> | ((state: T) => Partial<T>)) => void

  function create<T extends object>(init: (set: Setter<T>, get: () => T) => T) {
    let state: T
    const listeners = new Set<() => void>()
    const getState = (): T => state
    const setState: Setter<T> = (partial) => {
      const patch = typeof partial === 'function' ? partial(state) : partial
      state = { ...state, ...patch }
      for (const listener of listeners) listener()
    }
    const subscribe = (listener: () => void): (() => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }
    state = init(setState, getState)
    const getInitialState = (): T => state
    function useBoundStore<S>(selector: (current: T) => S): S {
      return React.useSyncExternalStore(
        subscribe,
        () => selector(state),
        () => selector(state)
      )
    }
    return Object.assign(useBoundStore, { setState, getState, subscribe, getInitialState })
  }

  return { create }
})

import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { UpdaterRelease } from '@shared/updater/types'
import {
  resetUpdaterStoreForTests,
  useUpdaterStore,
  type UpdaterStore
} from '@/store/updater'
import { UpdatePanel } from './UpdatePanel'
import {
  EDGE_MARGIN,
  onEscapeKeyDown,
  panelPosition,
  pressRestart,
  restartWarningText,
  restartWarningVisible
} from './updateLayout'

const RELEASE: UpdaterRelease = {
  version: '0.1.0',
  currentVersion: '0.0.1',
  publishedAt: '2026-12-04T09:00:00.000Z',
  sizeBytes: 84_000_000,
  notes: '## What changed\n\n- Faster library search\n- Fixed a reader crash',
  critical: false,
  url: null
}

function renderPanel(): string {
  return renderToStaticMarkup(<UpdatePanel />)
}

/** Put the panel on screen in the state under test. */
function openPanel(patch: Partial<UpdaterStore> = {}): void {
  useUpdaterStore.setState((previous) => ({
    ...previous,
    panelOpen: true,
    phase: 'available',
    release: RELEASE,
    progress: null,
    error: null,
    skippedVersion: null,
    downloadsInProgress: 0,
    ...patch
  }))
}

afterEach(() => {
  resetUpdaterStoreForTests()
})

describe('UpdatePanel (FR-ABOUT-05h)', () => {
  it('renders nothing while the panel is closed', () => {
    useUpdaterStore.setState((previous) => ({ ...previous, phase: 'available', release: RELEASE }))

    expect(renderPanel()).toBe('')
  })

  it('opens with the title, the version arrow, the release date and the size', () => {
    openPanel()
    const html = renderPanel()

    expect(html).toContain('Update available')
    expect(html).toContain('v0.0.1 → v0.1.0')
    expect(html).toContain('4 Dec 2026')
    expect(html).toContain('80.1 MB')
    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-labelledby="update-panel-title"')
    expect(html).toContain('id="update-panel-title"')
    expect(html).toContain('Download')
    expect(html).toContain('Later')
    expect(html).toContain('Skip this version')
    expect(html).toContain('Your library, downloads and settings are not touched by an update.')
  })

  it('stays mounted during a re-check and says so instead of an empty body', () => {
    // A release is held, so a reconnect check must not unmount the panel; it shows a quiet line.
    openPanel({ phase: 'checking' })
    const html = renderPanel()

    expect(html).toContain('Checking for updates…')
    expect(html).toContain('v0.0.1 → v0.1.0')
    // The checking phase offers no primary action, so the Download button is gone.
    expect(html).not.toContain('>Download<')
  })

  it('renders the release body through ReleaseNotes', () => {
    openPanel({ release: { ...RELEASE, notes: '# What changed\n\nA short paragraph.' } })
    const html = renderPanel()

    // ReleaseNotes maps a level-1 markdown heading to h4, below the panel's own h2.
    expect(html).toMatch(/<h4[^>]*>What changed<\/h4>/)
    expect(html).toContain('A short paragraph.')
    expect(html).toContain('max-h-64')
  })

  it('shows the progress bar and the byte counts while downloading', () => {
    openPanel({ phase: 'downloading', progress: 42 })
    const html = renderPanel()

    expect(html).toContain('role="progressbar"')
    expect(html).toContain('aria-valuenow="42"')
    expect(html).toContain('width:42%')
    expect(html).toContain('42%')
    expect(html).toContain('33.6 MB of 80.1 MB')
    expect(html).toContain('Cancel')
    // The progressbar's own aria-label says "Download progress"; only the button must be gone.
    expect(html).not.toContain('>Download<')
  })

  it('explains a failed download and offers Retry', () => {
    openPanel({ phase: 'error', error: 'The download stopped. Check your connection.' })
    const html = renderPanel()

    expect(html).toContain('The download stopped. Check your connection.')
    expect(html).toContain('Retry')
    // The panel keeps its header and notes after a failure, so the reason has context.
    expect(html).toContain('v0.0.1 → v0.1.0')
  })

  it('adds the Important update chip for a critical release and never promises a silent restart', () => {
    openPanel({ release: { ...RELEASE, critical: true } })
    const html = renderPanel()

    expect(html).toContain('Important update')
    expect(html).toContain('bg-accent/15')
    expect(html).toContain('nothing restarts on its own')
    expect(html).not.toContain('will restart automatically')
  })

  it('blocks the first Restart press while chapters download and spends it on the second', () => {
    openPanel({ phase: 'ready', progress: 100, downloadsInProgress: 2 })
    const warn = vi.fn()
    const store = (): UpdaterStore => useUpdaterStore.getState()

    expect(pressRestart({ warned: false, warn })).toBe('warned')
    expect(warn).toHaveBeenCalledTimes(1)
    // The warning press changed nothing: the panel still holds the finished download and offers Restart.
    expect(store().phase).toBe('ready')
    expect(store().release).toEqual(RELEASE)

    expect(pressRestart({ warned: true, warn })).toBe('restarted')
    expect(warn).toHaveBeenCalledTimes(1)
    // Read the store's own post-restart state rather than a value this test supplied: the real
    // `restart(force)` clears the release and records the version it restarted into.
    expect(store().phase).not.toBe('ready')
    expect(store().release).toBeNull()
    expect(store().updatedTo).toBe(RELEASE.version)
  })

  it("states how many downloads will resume, in the helper's copy", () => {
    // The panel's warning branch is component state a static render cannot reach, so this asserts
    // the exported helper's copy; the branch itself is proven through `restartWarningVisible`.
    expect(restartWarningText(3)).toBe(
      "3 downloads in progress — they'll resume after the restart."
    )
    openPanel({ phase: 'ready', progress: 100, downloadsInProgress: 1 })
    // An unconfirmed Restart still shows the plain button, not the warning.
    expect(renderPanel()).toContain('Restart to update')
    expect(renderPanel()).not.toContain('downloads in progress')
  })

  it('falls back to the plain Restart button when the warned download finishes', () => {
    // A confirmed warning with two downloads, then the downloads finish: the sticky flag must not
    // render "0 downloads in progress".
    expect(restartWarningVisible(true, 2)).toBe(true)
    expect(restartWarningVisible(true, 0)).toBe(false)

    openPanel({ phase: 'ready', progress: 100, downloadsInProgress: 0 })
    expect(renderPanel()).toContain('Restart to update')
    expect(renderPanel()).not.toContain('downloads in progress')
  })

  it('hides Skip this version once the version is skipped', () => {
    openPanel({ skippedVersion: RELEASE.version })

    expect(renderPanel()).not.toContain('Skip this version')
    expect(renderPanel()).toContain('Later')
  })

  it('closes on Escape only, through the store action the panel binds', () => {
    openPanel()
    const closePanel = useUpdaterStore.getState().closePanel

    expect(onEscapeKeyDown({ key: 'Enter' }, closePanel)).toBe(false)
    expect(useUpdaterStore.getState().panelOpen).toBe(true)

    expect(onEscapeKeyDown({ key: 'Escape' }, closePanel)).toBe(true)
    expect(useUpdaterStore.getState().panelOpen).toBe(false)
  })

  it('only links to GitHub when the release has a URL', () => {
    openPanel()
    expect(renderPanel()).not.toContain('View on GitHub')

    openPanel({ release: { ...RELEASE, url: 'https://github.com/example/yomuverse/releases' } })
    const html = renderPanel()
    expect(html).toContain('View on GitHub')
    expect(html).toContain('href="https://github.com/example/yomuverse/releases"')
    expect(html).toContain('rel="noreferrer noopener"')
  })

  it('places the panel on the far side of the icon and clamps it into the viewport', () => {
    const viewport = { width: 1280, height: 800 }
    const size = { width: 360, height: 320 }

    // A right-edge icon puts the panel to its left (icon x = 1240). Vertically it is centred on the
    // icon (620) and then clamped to the 12px bottom margin, because 620 + 320 overflows 800.
    const right = panelPosition({ edge: 'right', along: 1 }, viewport, size)
    expect(right).toEqual({ left: 868, top: 468 })
    // The panel's right edge stops one gap short of the icon: the far side, never over the anchor.
    expect(right.left + size.width).toBe(1240 - 12)
    // A left-edge icon puts the panel to its right, under the same vertical clamp.
    const left = panelPosition({ edge: 'left', along: 1 }, viewport, size)
    expect(left).toEqual({ left: 52, top: 468 })
    expect(left.left).toBe(0 + 40 + 12)
    // A bottom-edge icon puts the panel above it, and the horizontal centring is clamped.
    const bottom = panelPosition({ edge: 'bottom', along: 0 }, viewport, size)
    expect(bottom).toEqual({ left: 12, top: 428 })
    expect(bottom.top + size.height).toBe(760 - 12)
    // A top-edge icon puts the panel below it.
    expect(panelPosition({ edge: 'top', along: 1 }, viewport, size)).toEqual({
      left: 908,
      top: 52
    })
    // A viewport shorter than the panel still keeps the 12px margin.
    expect(panelPosition({ edge: 'bottom', along: 0 }, { width: 1280, height: 200 }, size)).toEqual({
      left: 12,
      top: 12
    })

    // Whatever the edge, the result is never inside the margin (the panel would hang off-screen) and
    // never NaN (a NaN `left` drops the absolutely-positioned panel at 0,0).
    for (const edge of ['left', 'right', 'top', 'bottom'] as const) {
      for (const along of [0, 0.5, 1]) {
        const placed = panelPosition({ edge, along }, viewport, size)
        expect(Number.isFinite(placed.left)).toBe(true)
        expect(Number.isFinite(placed.top)).toBe(true)
        expect(placed.left).toBeGreaterThanOrEqual(EDGE_MARGIN)
        expect(placed.top).toBeGreaterThanOrEqual(EDGE_MARGIN)
        expect(placed.left + size.width).toBeLessThanOrEqual(viewport.width - EDGE_MARGIN)
        expect(placed.top + size.height).toBeLessThanOrEqual(viewport.height - EDGE_MARGIN)
      }
    }
  })
})

