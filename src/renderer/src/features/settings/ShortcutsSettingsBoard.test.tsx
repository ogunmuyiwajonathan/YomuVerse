/**
 * FR-SET-03 A2 — the Shortcuts rebind board.
 *
 * The suite runs in vitest's node environment: this repo ships no DOM test library, so the
 * board's real keydown handler and its zustand stores are driven directly with synthetic
 * key events, while every UI assertion renders the real component with
 * renderToStaticMarkup — the same approach the other settings/feature tests use.
 */
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { appKeyRows } from '@/lib/appKeys'
import { GLOBAL_SHORTCUTS, resolveShortcuts } from '@/lib/shortcuts'
import { useSettings } from '@/store/settings'
import {
  onBoardKeydown,
  rebindAnyway,
  resetAllShortcuts,
  resetOneShortcut,
  ShortcutsSettingsBoard,
  useShortcutCapture,
  type CaptureKeyContext,
  type CaptureKeyEvent
} from './ShortcutsSettingsBoard'

// zustand v5 pins the server snapshot to `getInitialState()`, so renderToStaticMarkup can
// only ever show a store's creation-time state and every setState-then-render assertion
// would see the defaults. The real app never server-renders (client-only Electron), so this
// shim keeps the exact zustand API surface the stores use and serves live state for both
// snapshots — markup assertions then see what the handlers just wrote, as the client would.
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
    const useBoundStore = <S,>(selector: (current: T) => S): S =>
      React.useSyncExternalStore(
        subscribe,
        () => selector(state),
        () => selector(state)
      )
    return Object.assign(useBoundStore, { setState, getState, subscribe, getInitialState })
  }

  return { create }
})

// `settings.ts` persists through `window.api` the moment an action runs, so the fake
// window is installed by `vi.hoisted` — that runs before the static imports below.
const harness = vi.hoisted(() => {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const api = {
    settingsSet: vi.fn(() => Promise.resolve({})),
    logError: vi.fn(() => Promise.resolve(undefined))
  }
  ;(globalThis as unknown as { window: unknown }).window = { api }
  return { api, previousWindow }
})

function keyEvent(
  key: string,
  mods: { ctrl?: boolean; shift?: boolean; alt?: boolean } = {}
): CaptureKeyEvent {
  return {
    key,
    ctrlKey: mods.ctrl === true,
    shiftKey: mods.shift === true,
    altKey: mods.alt === true
  }
}

function context(
  resolved = resolveShortcuts({}),
  setShortcut = useSettings.getState().setShortcut
): CaptureKeyContext {
  return { resolved, setShortcut }
}

function captureSpy(): (id: string, binding: string | null) => Promise<void> {
  return vi.fn(() => Promise.resolve())
}

beforeEach(() => {
  harness.api.settingsSet.mockClear()
  useSettings.setState({ shortcuts: {} })
  useShortcutCapture.setState({ id: null, notice: null, pending: null })
})

afterAll(() => {
  if (harness.previousWindow === undefined) {
    delete (globalThis as { window?: unknown }).window
  } else {
    Object.defineProperty(globalThis, 'window', harness.previousWindow)
  }
})

describe('ShortcutsSettingsBoard (FR-SET-03)', () => {
  it('renders every registry action with its default chord when nothing is overridden', () => {
    const html = renderToStaticMarkup(<ShortcutsSettingsBoard />)
    const resolved = resolveShortcuts({})

    expect(resolved).toHaveLength(GLOBAL_SHORTCUTS.length)
    for (const shortcut of resolved) {
      expect(html).toContain(`settings-shortcuts-row-${shortcut.id}`)
      expect(html).toContain(`settings-shortcuts-chord-${shortcut.id}`)
      expect(html).toContain(`>${shortcut.label}<`)
    }
    for (const row of appKeyRows(resolved)) {
      expect(html).toContain(row.action)
    }
    expect(html).not.toContain('custom')
    // No overrides: Reset to defaults is present but has nothing to do.
    // Match the real attribute (`disabled=""` right after the testid), not the
    // always-present `disabled:` utility classes.
    expect(html).toMatch(/settings-shortcuts-reset-all" disabled/)
  })

  it('captures Ctrl+Shift+P and saves the serialized binding', async () => {
    useShortcutCapture.setState({ id: 'nav.quickSearch' })

    onBoardKeydown(keyEvent('P', { ctrl: true, shift: true }), context())

    expect(useSettings.getState().shortcuts['nav.quickSearch']).toBe('Ctrl+Shift+P')
    expect(useShortcutCapture.getState().id).toBeNull()
    expect(useShortcutCapture.getState().notice).toBeNull()
    await vi.waitFor(() =>
      expect(harness.api.settingsSet).toHaveBeenCalledWith({
        shortcuts: { 'nav.quickSearch': 'Ctrl+Shift+P' }
      })
    )
  })

  it('refuses a chord another action already holds, names it, and does not save', () => {
    const setShortcut = captureSpy()
    useShortcutCapture.setState({ id: 'nav.library' })

    onBoardKeydown(keyEvent('b', { ctrl: true }), context(resolveShortcuts({}), setShortcut))

    expect(setShortcut).not.toHaveBeenCalled()
    const capture = useShortcutCapture.getState()
    expect(capture.id).toBe('nav.library')
    expect(capture.notice).toEqual({
      text: 'Ctrl+B is already used by Collapse or expand the sidebar.',
      kind: 'error'
    })
    // Ctrl+B is the toggle's default, so clearing it would not free the chord.
    expect(capture.pending).toBeNull()

    const html = renderToStaticMarkup(<ShortcutsSettingsBoard />)
    expect(html).toContain('Ctrl+B is already used by Collapse or expand the sidebar.')
    expect(html).not.toContain('Rebind anyway')
  })

  it('offers Rebind anyway only when clearing the other row frees the chord', async () => {
    useSettings.setState({ shortcuts: { 'nav.toggleSidebar': 'Ctrl+Shift+Z' } })
    useShortcutCapture.setState({ id: 'nav.library' })
    const ctx = context(resolveShortcuts(useSettings.getState().shortcuts))

    onBoardKeydown(keyEvent('z', { ctrl: true, shift: true }), ctx)

    expect(useSettings.getState().shortcuts['nav.library']).toBeUndefined()
    const capture = useShortcutCapture.getState()
    expect(capture.notice?.kind).toBe('error')
    expect(capture.notice?.text).toContain('Collapse or expand the sidebar')
    expect(capture.pending).toEqual({ binding: 'Ctrl+Shift+Z', conflictId: 'nav.toggleSidebar' })
    const html = renderToStaticMarkup(<ShortcutsSettingsBoard />)
    expect(html).toContain('settings-shortcuts-rebind-anyway')

    await rebindAnyway(ctx)

    // The other row falls back to its default; the new chord lands on the requested row.
    expect(useSettings.getState().shortcuts).toEqual({ 'nav.library': 'Ctrl+Shift+Z' })
    expect(useShortcutCapture.getState().id).toBeNull()
    await vi.waitFor(() =>
      expect(harness.api.settingsSet).toHaveBeenCalledWith({
        shortcuts: { 'nav.library': 'Ctrl+Shift+Z' }
      })
    )
  })

  it('shows the modifier hint and keeps waiting when a bare key is pressed', () => {
    const setShortcut = captureSpy()
    useShortcutCapture.setState({ id: 'nav.library' })

    onBoardKeydown(keyEvent('k'), context(resolveShortcuts({}), setShortcut))

    expect(setShortcut).not.toHaveBeenCalled()
    const capture = useShortcutCapture.getState()
    expect(capture.id).toBe('nav.library')
    expect(capture.notice).toEqual({ text: 'Include Ctrl, Alt or Shift', kind: 'hint' })
    expect(capture.pending).toBeNull()
  })

  it('ignores a lone modifier press while waiting', () => {
    const setShortcut = captureSpy()
    useShortcutCapture.setState({ id: 'nav.library' })

    onBoardKeydown(keyEvent('Control', { ctrl: true }), context(resolveShortcuts({}), setShortcut))

    expect(setShortcut).not.toHaveBeenCalled()
    const capture = useShortcutCapture.getState()
    expect(capture.id).toBe('nav.library')
    expect(capture.notice).toBeNull()
  })

  it('cancels capture on Escape without writing anything', () => {
    const setShortcut = captureSpy()
    useShortcutCapture.setState({
      id: 'nav.library',
      notice: { text: 'Include Ctrl, Alt or Shift', kind: 'hint' }
    })

    onBoardKeydown(keyEvent('Escape'), context(resolveShortcuts({}), setShortcut))

    expect(setShortcut).not.toHaveBeenCalled()
    expect(useShortcutCapture.getState()).toMatchObject({ id: null, notice: null, pending: null })
    expect(useSettings.getState().shortcuts).toEqual({})
    expect(harness.api.settingsSet).not.toHaveBeenCalled()
  })

  it('resets one row to its default through the store', async () => {
    useSettings.setState({
      shortcuts: { 'nav.quickSearch': 'Ctrl+Shift+P', 'nav.library': 'Ctrl+9' }
    })

    resetOneShortcut('nav.quickSearch')

    expect(useSettings.getState().shortcuts).toEqual({ 'nav.library': 'Ctrl+9' })
    await vi.waitFor(() =>
      expect(harness.api.settingsSet).toHaveBeenCalledWith({
        shortcuts: { 'nav.library': 'Ctrl+9' }
      })
    )
  })

  it('resets every override in one write', async () => {
    useSettings.setState({
      shortcuts: { 'nav.quickSearch': 'Ctrl+Shift+P', 'nav.library': 'Ctrl+9' }
    })

    resetAllShortcuts()

    expect(useSettings.getState().shortcuts).toEqual({})
    await vi.waitFor(() => expect(harness.api.settingsSet).toHaveBeenCalledWith({ shortcuts: {} }))
  })

  it('marks a rebound row and offers per-row and whole-table resets', () => {
    useSettings.setState({ shortcuts: { 'nav.quickSearch': 'Ctrl+Shift+P' } })

    const html = renderToStaticMarkup(<ShortcutsSettingsBoard />)

    expect(html).toContain('>Ctrl+Shift+P<')
    expect(html).toContain('custom')
    expect(html).toContain('settings-shortcuts-reset-nav.quickSearch')
    expect(html).not.toContain('settings-shortcuts-reset-nav.library')
    // The untouched row still shows its default chord.
    expect(html).toContain('>Ctrl+B<')
    // With an override the header reset is enabled — no `disabled` attribute
    // (only the always-present `disabled:` utility classes).
    expect(html).not.toMatch(/settings-shortcuts-reset-all" disabled/)
  })

  it('announces capture politely while the row listens', () => {
    useShortcutCapture.setState({ id: 'nav.library' })

    const html = renderToStaticMarkup(<ShortcutsSettingsBoard />)

    expect(html).toMatch(/aria-live="polite"/)
    expect(html).toContain('Press a new shortcut for Library')
    expect(html).toContain('Press a key…')
  })
})
