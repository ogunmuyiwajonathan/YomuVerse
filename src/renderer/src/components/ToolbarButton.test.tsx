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
    expect(html).toContain('bg-surface/80')
    expect(html).toContain('text-text')
    expect(html).toContain('ring-white/15')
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
    expect(off).toContain('bg-surface/80')
  })

  it('gives the primary banner action an accent border and tint, and a distinct disabled look', () => {
    const primary = renderToStaticMarkup(
      <ToolbarButton variant="glass-primary" label="Check now" testId="check">
        Check now
      </ToolbarButton>
    )
    expect(primary).toContain('border-accent')
    expect(primary).toContain('bg-surface/85')
    expect(primary).toContain('backdrop-blur-md')

    const disabled = renderToStaticMarkup(
      <ToolbarButton variant="glass" label="Refresh" disabled>
        Refresh
      </ToolbarButton>
    )
    expect(disabled).toContain('disabled:text-text-subtle')
    expect(disabled).toContain('disabled:opacity-100')
    expect(disabled).not.toContain('disabled:opacity-50')
  })

  it('defaults to the plain bordered look', () => {
    const html = renderToStaticMarkup(<ToolbarButton label="Refresh">Refresh</ToolbarButton>)
    expect(html).toContain('border-border')
    expect(html).not.toContain('backdrop-blur-md')
    expect(html).not.toContain('aria-pressed')
  })

  it('uses the themed tooltip instead of the native title popup', () => {
    const html = renderToStaticMarkup(
      <ToolbarButton label="Refresh" testId="refresh" variant="glass">
        Refresh
      </ToolbarButton>
    )
    expect(html).toContain('role="tooltip"')
    expect(html).toContain('group-hover/tt:opacity-100')
    expect(html).toContain('Refresh')
    expect(html).not.toContain('title="Refresh"')
  })
})
