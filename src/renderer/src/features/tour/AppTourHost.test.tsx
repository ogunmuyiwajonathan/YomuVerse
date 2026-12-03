/**
 * AppTourHost (FR-UI-09): only mounts the app-tour overlay; card markup is covered
 * by touroverlay.test (injected rect). Auto-start needs a live DOM (SetupGate already
 * guarantees setup is done before this host mounts).
 */
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'

import { useSettings } from '@/store/settings'
import { AppTourHost } from './AppTourHost'
import { useTour } from './tourstore'

function renderHost(): string {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={['/library']}>
      <AppTourHost />
    </MemoryRouter>
  )
}

beforeEach(() => {
  useTour.setState({ activeTour: null, stepIndex: 0 })
  useSettings.setState({
    loaded: true,
    tours: { app: false, reader: false }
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
    // Static markup has no document, so TourOverlay measures null and renders nothing;
    // the host still returns the overlay element tree without throwing.
    useTour.setState({ activeTour: 'app', stepIndex: 0 })
    expect(() => renderHost()).not.toThrow()
  })
})
