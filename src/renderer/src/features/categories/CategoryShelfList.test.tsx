import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { CategoryShelfRow } from '@shared/categories'

import { CategoryShelfList } from './CategoryShelfList'

const rows: CategoryShelfRow[] = [
  { id: 7, name: 'Reading', count: 4 },
  { id: 9, name: 'Plan to read', count: 1 },
  { id: 11, name: 'Later', count: 0 }
]

function render(busy = false): string {
  return renderToStaticMarkup(
    <CategoryShelfList rows={rows} busy={busy} onMove={() => {}} onDelete={() => {}} />
  )
}

describe('CategoryShelfList (FR-LIB-06)', () => {
  it('lists every shelf with its name and count', () => {
    const html = render()
    expect(html).toContain('data-testid="categories-list"')
    expect(html.match(/data-testid="category-row"/g)).toHaveLength(3)
    expect(html).toContain('Reading')
    expect(html).toContain('4 titles')
    expect(html).toContain('Plan to read')
    expect(html).toContain('1 title')
    expect(html).toContain('No titles yet')
  })

  it('names every action with its shelf, so a screen reader hears which one moves', () => {
    const html = render()
    expect(html).toContain('aria-label="Move Reading up"')
    expect(html).toContain('aria-label="Move Reading down"')
    expect(html).toContain('aria-label="Delete Reading"')
    expect(html).toContain('aria-label="Delete Later"')
  })

  it('disables the move that would leave the row in place', () => {
    const html = render()
    // The first row cannot move up, the last cannot move down; the middle can do both.
    expect(html).toMatch(/aria-label="Move Reading up"[^>]*disabled=""/)
    expect(html).not.toMatch(/aria-label="Move Plan to read up"[^>]*disabled=""/)
    expect(html).not.toMatch(/aria-label="Move Plan to read down"[^>]*disabled=""/)
    expect(html).toMatch(/aria-label="Move Later down"[^>]*disabled=""/)
  })

  it('goes quiet while a write is in flight', () => {
    const html = render(true)
    expect(html.match(/disabled=""/g)?.length).toBe(rows.length * 3)
    expect(html).toMatch(/aria-label="Delete Plan to read"[^>]*disabled=""/)
  })

  it('renders each row with its engine id, so a write never names the wrong shelf', () => {
    const html = render()
    for (const row of rows) expect(html).toContain(`data-category-id="${row.id}"`)
  })
})
