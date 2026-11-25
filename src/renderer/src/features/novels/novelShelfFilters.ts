/**
 * Novels shelf filtering and sorting (FR-NOV-01), mirrored on the Extensions toolbar.
 *
 * Pure so the rules can be tested without a renderer: the screen owns only the React state and
 * hands the rows and the current controls here.
 */

import type { NovelEntry } from '@shared/novel'

export type NovelSortKey = 'added' | 'title' | 'titleDesc' | 'updated' | 'author'
export type NovelSourceFilter = 'all' | 'local' | 'plugin' | 'no-cover'

export const NOVEL_SORTS: readonly { readonly key: NovelSortKey; readonly label: string }[] = [
  { key: 'added', label: 'Recently added' },
  { key: 'title', label: 'Title A–Z' },
  { key: 'titleDesc', label: 'Title Z–A' },
  { key: 'updated', label: 'Recently updated' },
  { key: 'author', label: 'Author A–Z' }
]

export const NOVEL_SOURCE_FILTERS: readonly {
  readonly key: NovelSourceFilter
  readonly label: string
}[] = [
  { key: 'all', label: 'All novels' },
  { key: 'local', label: 'Local imports' },
  { key: 'plugin', label: 'Plugin sources' },
  { key: 'no-cover', label: 'Need a cover' }
]

export interface NovelShelfControls {
  readonly query: string
  readonly category: number | null
  readonly sourceFilter: NovelSourceFilter
  readonly sort: NovelSortKey
}

export function filterAndSortNovels(
  novels: readonly NovelEntry[],
  controls: NovelShelfControls
): NovelEntry[] {
  const needle = controls.query.trim().toLowerCase()
  let list = novels.filter((entry) => {
    if (controls.sourceFilter === 'local' && entry.source !== 'local') return false
    if (controls.sourceFilter === 'plugin' && entry.source === 'local') return false
    if (controls.sourceFilter === 'no-cover' && (entry.source !== 'local' || entry.thumbnail)) {
      return false
    }
    if (controls.category !== null) {
      const wanted = String(controls.category)
      if (!entry.categoryIds.split(',').includes(wanted)) return false
    }
    if (needle.length > 0) {
      const haystack = `${entry.title} ${entry.author ?? ''}`.toLowerCase()
      if (!haystack.includes(needle)) return false
    }
    return true
  })

  list = [...list]
  switch (controls.sort) {
    case 'title':
      list.sort((a, b) => a.title.localeCompare(b.title))
      break
    case 'titleDesc':
      list.sort((a, b) => b.title.localeCompare(a.title))
      break
    case 'updated':
      list.sort((a, b) => b.updatedAt - a.updatedAt)
      break
    case 'author':
      list.sort(
        (a, b) =>
          (a.author ?? '').localeCompare(b.author ?? '') || a.title.localeCompare(b.title)
      )
      break
    default:
      list.sort((a, b) => b.addedAt - a.addedAt)
  }
  return list
}
