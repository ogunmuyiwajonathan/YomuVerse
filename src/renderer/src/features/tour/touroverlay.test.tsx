/**
 * FR-UI-09 / FR-RDR-50 tour overlay.
 *
 * Node environment (no DOM test library): interactive paths are asserted through the
 * pure placement helper and the tour store; the card itself renders with
 * renderToStaticMarkup and an injected `rect`.
 */
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { APP_TOUR_STEPS, READER_TOUR_STEPS } from './steps'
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

/** The first anchored step: the rail. The welcome card is index 0 and has no anchor. */
const rail = APP_TOUR_STEPS[1]
/** The welcome and finish cards are not counted in "Step N of M". */
const ANCHORED = APP_TOUR_STEPS.length - 2

/** The whole opening tag that contains `needle`, so a test can read its classes and style. */
function tagOf(html: string, needle: string): string {
  const at = html.indexOf(needle)
  return html.slice(html.lastIndexOf('<', at), html.indexOf('>', at) + 1)
}

function renderOverlay(overrides: Partial<Parameters<typeof TourOverlay>[0]> = {}): string {
  return renderToStaticMarkup(
    <TourOverlay
      step={rail}
      index={1}
      total={APP_TOUR_STEPS.length}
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
  it('renders the step card with its icon, progress and controls', () => {
    const html = renderOverlay()
    expect(html).toContain('data-testid="tour-card"')
    expect(html).toContain(rail.title)
    expect(html).toContain(`Step 1 of ${ANCHORED}`)
    expect(html).toContain('data-testid="tour-next"')
    expect(html).toContain('data-testid="tour-skip-tour"')
    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-modal="true"')
    // An info step has one primary and a quiet skip; Back appears from the second step and
    // Skip step belongs to action steps only.
    expect(html).not.toContain('data-testid="tour-back"')
    expect(html).not.toContain('data-testid="tour-skip-step"')
  })

  it('shows the shortcut as keycaps', () => {
    const html = renderOverlay()
    expect(html).toContain('data-testid="tour-keycaps"')
    expect(html).toContain('Ctrl')
    expect(html).toContain('B')
  })

  it('still renders the card when the rect is missing, so the tour is never invisible', () => {
    const html = renderOverlay({ rect: null })
    expect(html).toContain('data-testid="tour-card"')
    expect(html).toContain(rail.title)
    // No spotlight ring while the anchor is not measured.
    expect(html).not.toContain('data-testid="tour-spotlight"')
  })

  it('offers Back from the second anchored step', () => {
    const html = renderOverlay({ step: APP_TOUR_STEPS[3], index: 3 })
    expect(html).toContain('data-testid="tour-back"')
    expect(html).toContain(`Step 3 of ${ANCHORED}`)
  })

  it('hides Next on an action step and shows the "Your turn" hint with Skip step', () => {
    const action = APP_TOUR_STEPS[2]
    const html = renderOverlay({ step: action, index: 2 })
    expect(action.kind).toBe('click')
    expect(html).not.toContain('data-testid="tour-next"')
    expect(html).toContain('data-testid="tour-action-hint"')
    expect(html).toContain('Your turn')
    expect(html).toContain('data-testid="tour-skip-step"')
  })

  it('marks the success beat on the card and the spotlight', () => {
    const html = renderOverlay({ step: APP_TOUR_STEPS[2], index: 2, celebrate: true })
    expect(html).toContain('data-celebrate="true"')
    expect(html).toContain('Done')
    // A completed action step stops pulsing the ring.
    expect(html).not.toContain('motion-safe:animate-pulse')
  })

  it('welcomes with two choices and no step chrome', () => {
    const html = renderOverlay({ step: APP_TOUR_STEPS[0], index: 0 })
    expect(html).toContain('data-testid="tour-welcome"')
    expect(html).toContain('Welcome to YomuVerse')
    expect(html).toContain('Take the 1-minute tour')
    expect(html).toContain('data-testid="tour-skip-tour"')
    expect(html).not.toContain('data-testid="tour-back"')
    expect(html).not.toContain('data-testid="tour-progress"')
  })

  it('closes with next steps and where to replay', () => {
    const finish = APP_TOUR_STEPS[APP_TOUR_STEPS.length - 1]
    const html = renderOverlay({ step: finish, index: APP_TOUR_STEPS.length - 1 })
    expect(html).toContain('data-testid="tour-finish"')
    expect(html).toContain('You’re set')
    expect(html.match(/data-testid="tour-next-step"/g)).toHaveLength(3)
    expect(html).toContain('data-testid="tour-replay-note"')
    expect(html).toContain('Finish')
  })

  it('labels the last reader step Finish', () => {
    const last = READER_TOUR_STEPS[READER_TOUR_STEPS.length - 1]
    const html = renderOverlay({
      step: last,
      index: READER_TOUR_STEPS.length - 1,
      total: READER_TOUR_STEPS.length
    })
    expect(html).toContain('Finish')
    expect(html).toContain(`Step ${READER_TOUR_STEPS.length} of ${READER_TOUR_STEPS.length}`)
  })

  it('dims and blurs through one masked scrim, so the target stays crisp', () => {
    const html = renderOverlay()
    const scrim = tagOf(html, 'data-testid="tour-scrim"')
    // One element carries the dim AND the blur, and the same clip path cuts the target out of both.
    expect(scrim).toContain('bg-black/60')
    expect(scrim).toContain('backdrop-blur-[3px]')
    expect(scrim).toContain('clip-path:path(')
    // Regression: the target used to be blurred by a second, unmasked full-screen blur layer.
    expect(html.match(/backdrop-blur-\[3px\]/g)).toHaveLength(1)
    expect(html.match(/clip-path:/g)).toHaveLength(1)
    // The accent ring is drawn above the scrim, never under it.
    expect(html.indexOf('data-testid="tour-spotlight"')).toBeGreaterThan(
      html.indexOf('data-testid="tour-scrim"')
    )
  })

  it('keeps the scrim outline fixed, so a resize cannot animate uncovered bands', () => {
    const small = tagOf(renderOverlay(), 'data-testid="tour-scrim"')
    const big = tagOf(
      renderOverlay({
        rect: { ...fakeRect, width: 900, height: 300, right: 1000, bottom: 400 } as DOMRect
      }),
      'data-testid="tour-scrim"'
    )
    // The outer rectangle is a constant far outside any window; only the holes are interpolated.
    expect(small).toContain('M-9999,-9999H9999V9999H-9999Z')
    expect(big).toContain('M-9999,-9999H9999V9999H-9999Z')
    // Nothing window-sized is baked into the path, so a resize changes only the holes.
    expect(small.slice(small.indexOf('M-9999'))).toMatch(/^M-9999,-9999H9999V9999H-9999Z/)
  })

  it('punches a rounded hole with four corners, so the cut-out is not a hard box', () => {
    const html = renderOverlay()
    const scrim = tagOf(html, 'data-testid="tour-scrim"')
    const path = scrim.slice(scrim.indexOf('clip-path:path('))
    // The window rectangle plus one hole per slot, each hole rounded with four arcs.
    expect(path.match(/A[\d.]+,[\d.]+ 0 0 0 /g)?.length).toBe(8)
  })
})
