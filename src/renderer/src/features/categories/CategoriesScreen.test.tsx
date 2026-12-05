import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import type { LibraryCategory, LibraryEntry } from '@shared/library'

import { CategoriesScreen } from './CategoriesScreen'

function entry(id: number, categories: ReadonlyArray<{ id: number; name: string }>): LibraryEntry {
  return {
    id,
    title: `Title ${id}`,
    thumbnailUrl: null,
    unreadCount: 0,
    sourceId: '42',
    sourceName: 'Source',
    status: 'ONGOING',
    inLibraryAt: 1_700_000_000_000 + id,
    categories,
    latestChapterNumber: null
  }
}

const reading: LibraryCategory = { id: 7, name: 'Reading' }
const later: LibraryCategory = { id: 9, name: 'Later' }

function render(seed: {
  categories?: readonly LibraryCategory[]
  shelf?: readonly LibraryEntry[]
  categoriesFailed?: boolean
}): string {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(
    ['categories'],
    seed.categoriesFailed
      ? { ok: false, error: { kind: 'failed', message: 'Engine offline' } }
      : { ok: true, data: seed.categories ?? [] }
  )
  client.setQueryData(['library'], { ok: true, data: seed.shelf ?? [] })
  return renderToStaticMarkup(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <CategoriesScreen />
      </QueryClientProvider>
    </MemoryRouter>
  )
}

describe('CategoriesScreen (FR-LIB-06)', () => {
  it('keeps the designed empty state, and its button now opens the create form', () => {
    const html = render({})
    expect(html).toContain('No categories yet')
    expect(html).toContain('data-testid="categories-empty-add"')
    expect(html).toContain('Add a category')
    // The old stub answered the button with a toast instead of a form; that copy is gone.
    expect(html).not.toContain('Categories arrive with your library')
  })

  it('lists real shelves with the titles filed under each one', () => {
    const html = render({
      categories: [reading, later],
      shelf: [entry(1, [reading]), entry(2, [reading]), entry(3, [later]), entry(4, [])]
    })
    expect(html).toContain('data-testid="categories-list"')
    expect(html).toContain('Reading')
    expect(html).toContain('2 titles')
    expect(html).toContain('Later')
    expect(html).toContain('1 title')
    expect(html).toContain('2 shelves')
    expect(html).toContain('data-testid="categories-new-button"')
    expect(html).not.toContain('No categories yet')
  })

  it('shows an empty shelf, because that is the one the reader came here to delete', () => {
    const html = render({ categories: [reading], shelf: [] })
    expect(html).toContain('Reading')
    expect(html).toContain('No titles yet')
  })

  it('keeps the screen header and drag strip', () => {
    const html = render({})
    expect(html).toContain('data-testid="categories-drag-bar"')
    expect(html).toContain('Sort your library into shelves.')
  })

  it('says the categories did not load rather than pretending there are none', () => {
    const html = render({ categoriesFailed: true })
    expect(html).toContain('Your categories didn’t load')
    expect(html).not.toContain('No categories yet')
  })
})
