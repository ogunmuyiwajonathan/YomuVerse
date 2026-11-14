import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { ToolbarButton } from './ToolbarButton'

describe('ToolbarButton (D-56 recipe, glass variant)', () => {
  it('renders the glass variant with a frosted surface and the reduced-transparency fallback', () => {
    const html = renderToStaticMarkup(
      <ToolbarButton variant="glass" label="Refresh" testId="refresh">
        Refresh
      </ToolbarButton>
    )
    expect(html).toContain('backdrop-blur-md')
    expect(html).toContain('bg-surface/60')
    expect(html).toContain('prefers-reduced-transparency')
    expect(html).toContain('forced-colors:bg-Canvas')
    expect(html).toContain('data-testid="refresh"')
    expect(html).toContain('aria-label="Refresh"')
  })

  it('keeps aria-pressed on the grid/list toggle and marks the selected one with the accent tint', () => {
    const on = renderToStaticMarkup(
      <ToolbarButton variant="glass" square label="Grid view" pressed>
        grid
      </ToolbarButton>
    )
    const off = renderToStaticMarkup(
      <ToolbarButton variant="glass" square label="List view" pressed={false}>
        list
      </ToolbarButton>
    )
    expect(on).toContain('aria-pressed="true"')
    expect(on).toContain('bg-accent/25')
    expect(off).toContain('aria-pressed="false"')
    expect(off).toContain('bg-surface/60')
  })

  it('defaults to the plain bordered look', () => {
    const html = renderToStaticMarkup(<ToolbarButton label="Refresh">Refresh</ToolbarButton>)
    expect(html).toContain('border-border')
    expect(html).not.toContain('backdrop-blur-md')
    expect(html).not.toContain('aria-pressed')
  })
})
