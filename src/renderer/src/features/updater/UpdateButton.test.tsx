import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * FR-ABOUT-05f: the floating update icon.
 *
 * This suite runs in vitest's node environment (the repo ships no DOM test library), so the store
 * is driven directly with `setState` and the real component is rendered with
 * `renderToStaticMarkup` — the same approach as the other feature tests.
 *
 * zustand v5 pins the server snapshot to `getInitialState()`, so a static render could only ever
 * show a store's creation-time state and every setState-then-render assertion would see the
 * defaults. The app never server-renders (client-only Electron), so this shim keeps the exact
 * zustand surface the store uses and serves live state for both snapshots.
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

import type { UpdaterRelease } from '@shared/updater/types'
import {
  resetUpdaterStoreForTests,
  useUpdaterStore,
  type UpdaterStore
} from '@/store/updater'
import { UpdateButton } from './UpdateButton'

const RELEASE: UpdaterRelease = {
  version: '0.1.0',
  currentVersion: '0.0.1',
  publishedAt: '2026-12-04T09:00:00.000Z',
  sizeBytes: 84_000_000,
  notes: "## What's new in 0.1.0",
  critical: false,
  url: null
}

function renderButton(props: { hidden?: boolean } = {}): string {
  return renderToStaticMarkup(<UpdateButton {...props} />)
}

/** Put an update on screen in the phase under test. */
function withRelease(patch: Partial<UpdaterStore> = {}): void {
  // The functional form also satisfies zustand v5's `setState`, which wants the whole state.
  useUpdaterStore.setState((previous) => ({
    ...previous,
    phase: 'available',
    release: RELEASE,
    ...patch
  }))
}

afterEach(() => {
  resetUpdaterStoreForTests()
})

describe('UpdateButton', () => {
  it('renders nothing while no update is waiting', () => {
    expect(renderButton()).toBe('')
  })

  it('renders nothing when the host hides it', () => {
    withRelease()
    expect(renderButton({ hidden: true })).toBe('')
  })

  it('announces the waiting version and pulses until the panel is opened', () => {
    withRelease()
    const html = renderButton()

    expect(html).toContain('Update available, version 0.1.0')
    expect(html).toContain('aria-expanded="false"')
    expect(html).toContain('aria-haspopup="dialog"')
    expect(html).toContain('title="Update available, version 0.1.0"')
    expect(html).toContain('animate-pulse')
    expect(html).toContain('fixed')
    expect(html).toContain('size-[var(--update-icon-size)]')
    expect(html).toContain('--update-icon-size:56px')
    expect(html).toContain('--update-icon-glyph:26px')
    expect(html).toContain('rounded-full')
    expect(html).toContain('touch-none')
  })

  it('stops pulsing once the panel has been opened', () => {
    withRelease({ openedOnce: true })

    expect(renderButton()).not.toContain('animate-pulse')
  })

  it('dims a skipped version instead of hiding it, and stops the pulse', () => {
    withRelease({ skippedVersion: RELEASE.version })
    const html = renderButton()

    expect(html).toContain('opacity-60')
    expect(html).not.toContain('animate-pulse')
    expect(html).toContain('Update available, version 0.1.0')
  })

  it('draws a progress ring instead of the plain border while downloading', () => {
    withRelease({ phase: 'downloading', progress: 42 })
    const html = renderButton()

    expect(html).toContain('<svg')
    expect(html).toContain('stroke-dasharray')
    expect(html).toContain('stroke-dashoffset')
    expect(html).toContain('-rotate-90')
    expect(html).not.toContain('animate-pulse')
    // The ring is the border while downloading, so the plain edge must not double-draw it.
    expect(html).not.toContain('border-border')
  })

  it('sits at the default bottom-right, inside the margin', () => {
    withRelease()
    const html = renderButton()

    // The 1280×800 fallback viewport, the 56px square, an 8px margin: the stored far corner (1/1)
    // clamps to 1216/736. The top strip and sidebar only raise the minimum, never this corner.
    expect(html).toMatch(/left:\s*1216px/)
    expect(html).toMatch(/top:\s*736px/)
  })

  it('renders nothing offline when no release is known', () => {
    useUpdaterStore.setState((previous) => ({ ...previous, phase: 'offline', release: null }))
    expect(renderButton()).toBe('')
  })
})
