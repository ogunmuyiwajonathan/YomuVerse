import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { CoverGlow } from './CoverGlow'

/**
 * The glow is a background layer only: nothing renders without a cover, and with one it is a
 * hidden, non-interactive layer that starts transparent until the cover image has loaded.
 */
describe('CoverGlow (ambient cover light)', () => {
  it('renders nothing when the source ships no cover', () => {
    expect(renderToStaticMarkup(<CoverGlow src={null} title="No cover" />)).toBe('')
    expect(renderToStaticMarkup(<CoverGlow src="" title="No cover" />)).toBe('')
  })

  it('renders a hidden, non-interactive layer that starts transparent before load', () => {
    const html = renderToStaticMarkup(
      <CoverGlow src="https://example.test/cover.jpg" title="Cover" />
    )
    expect(html).toContain('data-testid="details-glow"')
    expect(html).toContain('data-loaded="false"')
    expect(html).toContain('aria-hidden="true"')
    expect(html).toContain('pointer-events-none')
    expect(html).toContain('opacity:0')
    expect(html).toContain('src="https://example.test/cover.jpg"')
    expect(html).toContain('alt=""')
  })
})
