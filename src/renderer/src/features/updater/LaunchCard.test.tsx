/**
 * FR-ABOUT-05n/05o — the launch card.
 *
 * Node environment, no DOM test library: the real store is driven with `setState` and the card is
 * rendered with `renderToStaticMarkup`. The card does not portal, so the markup is the real markup;
 * Escape and the button actions are exported handlers, driven directly the way the settings board's
 * keydown handler is. zustand v5's server snapshot is pinned to `getInitialState()`, so the same
 * shim the other feature suites use keeps a static render honest.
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

import { iconDimmed, iconVisible, type LaunchContext } from '@shared/updater/policy'
import type { UpdaterRelease } from '@shared/updater/types'
import {
  resetUpdaterStoreForTests,
  useUpdaterStore,
  type UpdaterStore
} from '@/store/updater'
import { LaunchCard } from './LaunchCard'
import { cardActions, onEscapeKeyDown, recordCardShow } from './updateLayout'

const RELEASE: UpdaterRelease = {
  version: '0.1.0',
  currentVersion: '0.0.1',
  publishedAt: '2026-12-04T09:00:00.000Z',
  sizeBytes: 84_000_000,
  notes: '## What changed\n\n- Faster library search',
  critical: false,
  url: null
}

const BASE_CONTEXT: LaunchContext = {
  online: true,
  tourActive: false,
  wizardActive: false,
  splashVisible: false,
  inReader: false,
  otherPopupOpen: false,
  onMainPage: true
}

function ctx(patch: Partial<LaunchContext> = {}): LaunchContext {
  return { ...BASE_CONTEXT, ...patch }
}

function renderCard(context: LaunchContext = ctx()): string {
  return renderToStaticMarkup(<LaunchCard context={context} />)
}

/** Put the normal card on screen; the store's own open flag is part of the gate. */
function withCard(patch: Partial<UpdaterStore> = {}): void {
  useUpdaterStore.setState((previous) => ({
    ...previous,
    phase: 'available',
    release: RELEASE,
    cardOpen: true,
    updatedTo: null,
    skippedVersion: null,
    lastCardShownVersion: null,
    cardShownCount: 0,
    ...patch
  }))
}

afterEach(() => {
  resetUpdaterStoreForTests()
})

describe('LaunchCard (FR-ABOUT-05n/05o)', () => {
  it('stays away during a tour, inside the reader and over another popup', () => {
    withCard()

    expect(renderCard(ctx({ tourActive: true }))).toBe('')
    expect(renderCard(ctx({ inReader: true }))).toBe('')
    expect(renderCard(ctx({ otherPopupOpen: true }))).toBe('')
    expect(renderCard(ctx({ online: false }))).toBe('')
  })

  it('renders nothing until the store has opened the card', () => {
    withCard({ cardOpen: false })

    expect(renderCard()).toBe('')
  })

  it('announces the waiting version with its notes and the three actions', () => {
    withCard()
    const html = renderCard()

    expect(html).toContain('YomuVerse 0.1.0 is available')
    expect(html).toContain('v0.0.1 → v0.1.0')
    expect(html).toContain('4 Dec 2026')
    expect(html).toContain('80.1 MB')
    expect(html).toContain('Faster library search')
    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-modal="true"')
    // A modal backdrop exists (z-[45] behind the z-50 card); its opacity is a styling detail.
    expect(html).toContain('data-testid="updater-card-backdrop"')
    expect(html).toContain('Download')
    expect(html).toContain('Later')
    expect(html).toContain('Skip this version')
    expect(html).toContain('aria-label="Close"')
  })

  it('Later closes the card and counts it, without hiding the icon or ending the launch', () => {
    withCard()

    cardActions().later()

    const state = useUpdaterStore.getState()
    expect(state.cardOpen).toBe(false)
    expect(state.dismissedCount).toBe(1)
    // The card's Later is not the icon's Later (FR-ABOUT-05o): the icon still offers the update and
    // the launch has not been "dismissed", so a second appearance is still allowed by policy.
    expect(state.dismissedThisLaunch).toBe(false)
    expect(iconVisible(state.state())).toBe(true)
  })

  it('Skip remembers the version and closes the card, leaving the icon visible but dimmed', () => {
    withCard()

    cardActions().skip()

    const state = useUpdaterStore.getState()
    expect(state.skippedVersion).toBe(RELEASE.version)
    expect(state.cardOpen).toBe(false)
    expect(iconVisible(state.state())).toBe(true)
    expect(iconDimmed(state.state())).toBe(true)
  })

  it('Download starts the transfer and closes the card, with the appearance counted once', () => {
    withCard()
    // The component records the show when the card appears; the test drives the same helper.
    recordCardShow()
    expect(useUpdaterStore.getState().lastCardShownVersion).toBe(RELEASE.version)
    expect(useUpdaterStore.getState().cardShownCount).toBe(1)

    cardActions().download()

    const state = useUpdaterStore.getState()
    expect(state.phase).toBe('downloading')
    expect(state.cardOpen).toBe(false)
    // Downloading does not open a second appearance, so the count must not move again.
    expect(state.cardShownCount).toBe(1)
  })

  it('closes on Escape only, through the store action the card binds', () => {
    withCard()
    const closeCard = useUpdaterStore.getState().closeCard

    expect(onEscapeKeyDown({ key: 'Tab' }, closeCard)).toBe(false)
    expect(useUpdaterStore.getState().cardOpen).toBe(true)

    expect(onEscapeKeyDown({ key: 'Escape' }, closeCard)).toBe(true)
    expect(useUpdaterStore.getState().cardOpen).toBe(false)
  })

  it('shows the post-update variant once, with no Download, Later or Skip', () => {
    // `restart()` clears the release and sets `updatedTo`, so the card has no release to describe.
    withCard({ phase: 'idle', release: null, updatedTo: '0.2.0', cardOpen: false })
    const html = renderCard()

    expect(html).toContain('Updated to 0.2.0')
    expect(html).toContain('Close')
    expect(html).not.toContain('Skip this version')
    expect(html).not.toContain('Download')
    expect(html).not.toContain('Later')
  })
})
