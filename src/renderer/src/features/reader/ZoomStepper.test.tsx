import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { ZoomStepper } from './ZoomStepper'

const noop = (): void => {}

function render(zoom: number): string {
  return renderToStaticMarkup(
    <ZoomStepper zoom={zoom} onZoomIn={noop} onZoomOut={noop} onReset={noop} testId="reader-zoom" />
  )
}

describe('ZoomStepper (FR-RDR-04/53)', () => {
  it('is one labelled group, so it reads the same in the bar and in the settings panel', () => {
    const html = render(1)
    expect(html).toContain('data-testid="reader-zoom-group"')
    expect(html).toContain('role="group"')
    expect(html).toContain('aria-label="Zoom"')
    expect(html).toContain('aria-label="Zoom out"')
    expect(html).toContain('aria-label="Zoom in"')
    expect(html).toContain('aria-label="Reset zoom to 100%"')
    expect(html).toContain('>100%<')
  })

  it('moves in whole steps from the shared range and stops at both ends', () => {
    expect(render(0.5)).toContain('>50%<')
    expect(render(0.5)).toContain('data-testid="reader-zoom-out" disabled=""')
    expect(render(2)).toContain('>200%<')
    expect(render(2)).toContain('data-testid="reader-zoom-in" disabled=""')
    // Mid-range both ways stay live; the word "disabled" only appears here inside the styles.
    expect(render(1)).not.toContain(' disabled=""')
  })

  it('takes its test ids from the mount, because both copies can be on screen', () => {
    const panel = renderToStaticMarkup(
      <ZoomStepper
        zoom={1}
        onZoomIn={noop}
        onZoomOut={noop}
        onReset={noop}
        testId="reader-settings-zoom"
      />
    )
    expect(panel).toContain('data-testid="reader-settings-zoom"')
    expect(panel).toContain('data-testid="reader-settings-zoom-group"')
    expect(panel).not.toContain('data-testid="reader-zoom"')
  })
})
