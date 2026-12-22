// @vitest-environment jsdom
/**
 * AppTourHost (FR-UI-09): mounts the app-tour overlay, enters/leaves demo mode and owns the
 * closing card's next steps. The real overlay's own keyboard/pointer paths are covered in
 * touroverlay.test; here its props are surfaced through a minimal fake so host actions can be
 * driven directly.
 */
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AppShortcutOverlay } from '@/components/AppShortcutOverlay'
import { useSettings } from '@/store/settings'
import { useShortcutOverlay } from '@/store/shortcutOverlay'
import { AppTourHost } from './AppTourHost'
import { stepsFor } from './steps'
import { useTour } from './tourstore'

vi.mock('./touroverlay', async () => {
  const React = await import('react')
  return {
    TourOverlay: (props: { onEndTour: () => void; onFinishStep?: (action: string) => void }) =>
      React.createElement(
        'div',
        { 'data-testid': 'fake-tour-overlay' },
        React.createElement(
          'button',
          {
            type: 'button',
            'data-testid': 'fake-finish-shortcuts',
            onClick: () => props.onFinishStep?.('shortcuts')
          },
          'See all shortcuts'
        ),
        React.createElement(
          'button',
          {
            type: 'button',
            'data-testid': 'fake-end-tour',
            onClick: () => props.onEndTour()
          },
          'End tour'
        )
      )
  }
})

function renderHost(): string {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/library']}>
        <AppTourHost />
      </MemoryRouter>
    </QueryClientProvider>
  )
}

function ShortcutsHost() {
  const open = useShortcutOverlay((state) => state.open)
  const setOpen = useShortcutOverlay((state) => state.setOpen)
  return <AppShortcutOverlay open={open} onClose={() => setOpen(false)} />
}

let root: Root | null = null
let container: HTMLDivElement | null = null
let api: {
  demoEnter: ReturnType<typeof vi.fn>
  demoExit: ReturnType<typeof vi.fn>
  demoSnapshot: ReturnType<typeof vi.fn>
  demoRestore: ReturnType<typeof vi.fn>
  settingsSet: ReturnType<typeof vi.fn>
  settingsGet: ReturnType<typeof vi.fn>
}

function setWindowApi(): void {
  api = {
    demoEnter: vi.fn().mockResolvedValue({ ok: true, data: true }),
    demoExit: vi.fn().mockResolvedValue({ ok: true, data: true }),
    demoSnapshot: vi.fn().mockResolvedValue({ ok: true, data: '' }),
    demoRestore: vi.fn().mockResolvedValue({ ok: true, data: true }),
    settingsSet: vi.fn().mockResolvedValue({ ok: true }),
    settingsGet: vi.fn().mockResolvedValue({ ok: true, data: {} })
  }
  Object.defineProperty(window, 'api', {
    configurable: true,
    writable: true,
    value: api
  })
}

function mountHost(): { container: HTMLDivElement; client: QueryClient } {
  useSettings.setState({
    loaded: true,
    tours: { app: true, reader: false },
    tourProgress: { app: 0, reader: 0 }
  })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  act(() => {
    root?.render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/library']}>
          <AppTourHost />
          <ShortcutsHost />
        </MemoryRouter>
      </QueryClientProvider>
    )
  })
  return { container, client }
}

beforeEach(() => {
  useTour.setState({ activeTour: null, stepIndex: 0, completed: false, celebrate: false })
  useShortcutOverlay.setState({ open: false })
  useSettings.setState({
    loaded: true,
    tours: { app: false, reader: false },
    tourProgress: { app: 0, reader: 0 }
  })
  setWindowApi()
})

afterEach(() => {
  if (root !== null) {
    act(() => root?.unmount())
    root = null
  }
  container?.remove()
  container = null
})

describe('AppTourHost', () => {
  it('renders nothing while no tour is active', () => {
    expect(renderHost()).toBe('')
  })

  it('does not mount the reader tour from this host', () => {
    useTour.setState({ activeTour: 'reader', stepIndex: 0 })
    expect(renderHost()).toBe('')
  })

  it('attempts to mount when the app tour is active', () => {
    // zustand's server snapshot is the initial state, so a store-driven tour cannot render in
    // static markup. The never-empty guarantee is asserted directly on TourOverlay (rect=null
    // still renders the card); here we only prove the host mounts without throwing.
    useTour.setState({ activeTour: 'app', stepIndex: 0 })
    expect(() => renderHost()).not.toThrow()
  })

  it('mounts on the closing card too, so a resumed tour always has a card', () => {
    useTour.setState({ activeTour: 'app', stepIndex: stepsFor('app').length - 1 })
    expect(() => renderHost()).not.toThrow()
  })

  it('finishStep("shortcuts") opens the shortcut overlay through shared state', async () => {
    useTour.setState({ activeTour: 'app', stepIndex: 0, completed: false, celebrate: false })
    const mounted = mountHost()
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    const button = mounted.container.querySelector<HTMLButtonElement>(
      '[data-testid="fake-finish-shortcuts"]'
    )
    expect(button).not.toBeNull()
    await act(async () => {
      button?.click()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(useShortcutOverlay.getState().open).toBe(true)
    expect(mounted.container.querySelector('[data-testid="app-shortcut-overlay"]')).not.toBeNull()
    expect(useTour.getState().activeTour).toBeNull()
    expect(api.demoExit).toHaveBeenCalled()
  })

  it('exits demo mode when the tour ends while demoEnter is still pending', async () => {
    let settleEnter: (value: { ok: boolean; data: boolean }) => void = () => undefined
    const pendingEnter = new Promise<{ ok: boolean; data: boolean }>((resolve) => {
      settleEnter = resolve
    })
    api.demoEnter.mockReturnValueOnce(pendingEnter)
    useTour.setState({ activeTour: 'app', stepIndex: 0, completed: false, celebrate: false })
    const mounted = mountHost()
    const end = mounted.container.querySelector<HTMLButtonElement>('[data-testid="fake-end-tour"]')
    expect(end).not.toBeNull()
    await act(async () => {
      end?.click()
      await Promise.resolve()
    })
    // demoEnteredRef is still false while demoEnter is pending, so teardown cannot exit yet.
    expect(api.demoExit).not.toHaveBeenCalled()
    await act(async () => {
      settleEnter({ ok: true, data: true })
      await pendingEnter
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(api.demoExit).toHaveBeenCalledTimes(1)
  })
})
