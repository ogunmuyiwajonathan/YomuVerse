/**
 * FR-UI-09 / FR-RDR-50 tour overlay.
 *
 * Node environment (no DOM test library): interactive paths are asserted through the
 * pure placement helper and the tour store; the card itself renders with
 * renderToStaticMarkup and an injected `rect`.
 */
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { APP_TOUR_STEPS } from './steps'
import { TourOverlay } from './touroverlay'

const fakeRect = {
  top: 100,
  left: 100,
  bottom: 140,
  right: 200,
  width: 100,
  height: 40,
  x: 100,
  y: 100,
  toJSON: () => ({})
} as DOMRect

const base = APP_TOUR_STEPS[0]

function renderOverlay(overrides: Partial<Parameters<typeof TourOverlay>[0]> = {}): string {
  return renderToStaticMarkup(
    <TourOverlay
      step={base}
      index={0}
      total={5}
      onNext={vi.fn()}
      onBack={vi.fn()}
      onSkipStep={vi.fn()}
      onFinish={vi.fn()}
      onEndTour={vi.fn()}
      onPause={vi.fn()}
      rect={fakeRect}
      {...overrides}
    />
  )
}

describe('TourOverlay', () => {
  it('renders the card with title, progress and controls', () => {
    const html = renderOverlay()
    expect(html).toContain('data-testid="tour-card"')
    expect(html).toContain(base.title)
    expect(html).toContain('1 of 5')
    expect(html).toContain('data-testid="tour-next"')
    expect(html).toContain('data-testid="tour-skip-step"')
    expect(html).toContain('data-testid="tour-back"')
    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-modal="true"')
  })

  it('still renders the card when the rect is missing, so the tour is never invisible', () => {
    const html = renderOverlay({ rect: null })
    expect(html).toContain('data-testid="tour-card"')
    expect(html).toContain(base.title)
    // No spotlight ring while the anchor is not measured.
    expect(html).not.toContain('motion-safe:animate-pulse')
  })

  it('hides Next on an action step and shows the action hint', () => {
    const action = APP_TOUR_STEPS[4]
    const html = renderOverlay({ step: action, index: 4 })
    expect(html).not.toContain('data-testid="tour-next"')
    expect(html).toContain('data-testid="tour-action-hint"')
    expect(html).toContain('data-testid="tour-skip-step"')
  })

  it('labels the last info step Done', () => {
    const html = renderOverlay({ index: 0, total: 1 })
    expect(html).toContain('Done')
  })

  it('starts with Back disabled on the first step', () => {
    const html = renderOverlay()
    expect(html).toMatch(/disabled=""[^>]*data-testid="tour-back"/)
  })
})
