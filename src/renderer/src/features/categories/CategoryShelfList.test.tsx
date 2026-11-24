import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { CategoryShelfRow } from '@shared/categories'
import type { LibraryEntry } from '@shared/library'

import { CategoryShelfList } from './CategoryShelfList'

const rows: CategoryShelfRow[] = [
  { id: 7, name: 'Reading', count: 4 },
  { id: 9, name: 'Plan to read', count: 1 },
  { id: 11, name: 'Later', count: 0 }
]

function entry(id: number, title: string): LibraryEntry {
  return {
    id,
    title,
    thumbnailUrl: null,
    unreadCount: 0,
    sourceId: '42',
    sourceName: 'Source',
    status: 'ONGOING',
    inLibraryAt: 1_700_000_000_000 + id,
    categories: []
  }
}

const previews = new Map<number, readonly LibraryEntry[]>([
  [7, [entry(1, 'First cover'), entry(2, 'Second cover')]],
  [9, []]
])

function render(busy = false, renamingId: number | null = null): string {
  return renderToStaticMarkup(
    <CategoryShelfList
      rows={rows}
      busy={busy}
      previews={previews}
      onMove={() => {}}
      onDelete={() => {}}
      onOpen={() => {}}
      renamingId={renamingId}
      renameValue="New name"
      renameError={renamingId === 7 ? 'That name is already in use.' : null}
      onRenameStart={() => {}}
      onRenameChange={() => {}}
      onRenameCommit={() => {}}
      onRenameCancel={() => {}}
    />
  )
}

describe('CategoryShelfList (FR-LIB-06)', () => {
  it('lists every shelf as a card with its name and count', () => {
    const html = render()
    expect(html).toContain('data-testid="categories-list"')
    expect(html.match(/data-testid="category-row"/g)).toHaveLength(3)
    expect(html).toContain('Reading')
    expect(html).toContain('4 titles')
    expect(html).toContain('Plan to read')
    expect(html).toContain('1 title')
    expect(html).toContain('No titles yet')
  })

  it('names every action with its shelf, so a screen reader hears which one acts', () => {
    const html = render()
    expect(html).toContain('aria-label="Move Reading up"')
    expect(html).toContain('aria-label="Move Reading down"')
    expect(html).toContain('aria-label="Delete Reading"')
    expect(html).toContain('aria-label="View titles in Reading"')
    expect(html).toContain('aria-label="Rename Reading"')
  })

  it('shows the rename control on each shelf', () => {
    const html = render()
    expect(html).toContain('data-testid="category-row-rename-7"')
  })

  it('swaps the name for an inline input while renaming, with its error', () => {
    const html = render(false, 7)
    expect(html).toContain('data-testid="category-rename-input-7"')
    expect(html).toContain('value="New name"')
    expect(html).toContain('That name is already in use.')
  })

  it('shows up to four real covers per shelf and an honest empty strip', () => {
    const html = render()
    expect(html).toContain('data-testid="category-row-previews"')
    expect(html.match(/h-\[76px\] w-\[52px\]/g)).toHaveLength(2)
    expect(html).toContain('No titles here yet.')
  })

  it('disables the move that would leave the row in place', () => {
    const html = render()
    expect(html).toMatch(/aria-label="Move Reading up"[^>]*disabled=""/)
    expect(html).not.toMatch(/aria-label="Move Plan to read up"[^>]*disabled=""/)
    expect(html).not.toMatch(/aria-label="Move Plan to read down"[^>]*disabled=""/)
    expect(html).toMatch(/aria-label="Move Later down"[^>]*disabled=""/)
  })

  it('goes quiet while a write is in flight', () => {
    const html = render(true)
    expect(html.match(/disabled=""/g)?.length).toBe(rows.length * 4)
    expect(html).toMatch(/aria-label="Delete Plan to read"[^>]*disabled=""/)
  })

  it('renders each row with its engine id, so a write never names the wrong shelf', () => {
    const html = render()
    for (const row of rows) expect(html).toContain(`data-category-id="${row.id}"`)
  })
})
