import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { ScreenHeader } from './ScreenHeader'

const iconAssertion = 'data-testid="icon"'
const icon = <svg data-testid="icon" />

describe('ScreenHeader', () => {
  it('renders the page title as the screen h1', () => {
    const html = renderToStaticMarkup(<ScreenHeader icon={icon} title="Extensions" />)

    // Exactly one h1 per screen: the banner art is decorative, the title is content.
    expect(html.match(/<h1/g)).toHaveLength(1)
    expect(html).toContain('>Extensions</h1>')
    expect(html).toContain(iconAssertion)
  })

  it('renders the optional copy lines and the count accessory', () => {
    const html = renderToStaticMarkup(
      <ScreenHeader
        icon={icon}
        title="Recent"
        subtitle="Continue where you left off."
        meta="Progress stays on this device"
        titleAccessory={<span>9 titles</span>}
      />
    )

    expect(html).toContain('Continue where you left off.')
    expect(html).toContain('Progress stays on this device')
    expect(html).toContain('9 titles')
  })

  it('leaves the copy rows out when a screen does not pass them', () => {
    const html = renderToStaticMarkup(<ScreenHeader icon={icon} title="Library" />)

    expect(html).not.toContain('<p')
    expect(html).not.toContain('flex items-center gap-2')
  })

  it('places actions in their own row after the identity block', () => {
    const html = renderToStaticMarkup(
      <ScreenHeader
        icon={icon}
        title="Statistics"
        actions={<button type="button">30 days</button>}
      />
    )

    expect(html.indexOf('30 days')).toBeGreaterThan(html.indexOf('Statistics'))
  })
})
