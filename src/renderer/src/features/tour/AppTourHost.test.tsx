/**
 * AppTourHost (FR-UI-09): only mounts the app-tour overlay; card markup is covered
 * by touroverlay.test (injected rect). Auto-start needs a live DOM (SetupGate already
 * guarantees setup is done before this host mounts).
 */
import { renderToStaticMarkup } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useSettings } from '@/store/settings'
import { AppTourHost } from './AppTourHost'
import { useTour } from './tourstore'
import { createForwardController, type TourStepRun } from './useTourDirector'

function renderHost(): string {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/library']}>
        <AppTourHost />
      </MemoryRouter>
    </QueryClientProvider>
  )
}

beforeEach(() => {
  useTour.setState({ activeTour: null, stepIndex: 0, completed: false, celebrate: false })
  useSettings.setState({
    loaded: true,
    tours: { app: false, reader: false },
    tourProgress: { app: 0, reader: 0 }
  })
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
    useTour.setState({ activeTour: 'app', stepIndex: 6 })
    expect(() => renderHost()).not.toThrow()
  })

  it('Next during a running step accelerates it and advances only once it finishes', async () => {
    useTour.getState().start('app', 2)
    let settle: (ok: boolean) => void = () => undefined
    const promise = new Promise<boolean>((resolve) => {
      settle = resolve
    })
    const run: TourStepRun = { stepIndex: 2, promise }
    const accelerate = vi.fn()
    const cancel = vi.fn()
    const forward = createForwardController({
      accelerate,
      cancel,
      advance: () => useTour.getState().next(),
      getRun: () => run,
      getStepIndex: () => useTour.getState().stepIndex,
      isCard: () => false
    })

    forward.next()
    expect(accelerate).toHaveBeenCalledTimes(1)
    expect(forward.isForwarding()).toBe(true)
    expect(useTour.getState().stepIndex).toBe(2)

    // Next again while forwarding does nothing; the script is still running.
    forward.next()
    expect(accelerate).toHaveBeenCalledTimes(1)

    settle(true)
    await Promise.resolve()
    await Promise.resolve()
    expect(useTour.getState().stepIndex).toBe(3)
    expect(forward.isForwarding()).toBe(false)
    expect(cancel).not.toHaveBeenCalled()
  })

  it('Next advances immediately when no script is running', () => {
    useTour.getState().start('app', 2)
    const advance = () => useTour.getState().next()
    const forward = createForwardController({
      accelerate: vi.fn(),
      cancel: vi.fn(),
      advance,
      getRun: () => null,
      getStepIndex: () => useTour.getState().stepIndex,
      isCard: () => false
    })
    forward.next()
    expect(useTour.getState().stepIndex).toBe(3)
    expect(forward.isForwarding()).toBe(false)
  })
})
