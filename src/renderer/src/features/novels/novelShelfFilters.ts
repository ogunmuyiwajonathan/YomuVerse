/**
 * Novels shelf filtering and sorting (FR-NOV-01), mirrored on the Extensions toolbar.
 *
 * Pure so the rules can be tested without a renderer: the screen owns only the React state and
 * hands the rows and the current controls here.
 */

import type { NovelEntry } from '@shared/novel'

export type NovelSortKey = 'added' | 'title' | 'titleDesc' | 'updated' | 'author' | 'manual'
export type NovelSourceFilter = 'all' | 'local' | 'plugin' | 'no-cover'
/** The All-titles chips; reading state comes from the history rows the screen loads. */
export type NovelShelfFilter = 'all' | 'unread' | 'completed' | 'favourites'
export type NovelReadState = 'unread' | 'reading' | 'completed'

export const NOVEL_SORTS: readonly { readonly key: NovelSortKey; readonly label: string }[] = [
  { key: 'added', label: 'Recently added' },
  { key: 'title', label: 'Title A–Z' },
  { key: 'titleDesc', label: 'Title Z–A' },
  { key: 'updated', label: 'Recently updated' },
  { key: 'author', label: 'Author A–Z' },
  { key: 'manual', label: 'My order (drag to rearrange)' }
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
  /** Defaults to 'all'. */
  readonly shelfFilter?: NovelShelfFilter
  /** Per-novel reading state, derived from `novel:history:list-all`. */
  readonly readStateById?: ReadonlyMap<number, NovelReadState>
}

export function filterAndSortNovels(
  novels: readonly NovelEntry[],
  controls: NovelShelfControls
): NovelEntry[] {
  const needle = controls.query.trim().toLowerCase()
  let list = novels.filter((entry) => {
    const shelfFilter = controls.shelfFilter ?? 'all'
    if (shelfFilter === 'favourites' && !entry.favourite) return false
    if (shelfFilter !== 'all' && shelfFilter !== 'favourites') {
      const state = controls.readStateById?.get(entry.id) ?? 'unread'
      if (shelfFilter === 'unread' && state !== 'unread') return false
      if (shelfFilter === 'completed' && state !== 'completed') return false
    }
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
    case 'manual':
      list.sort((a, b) => a.sortOrder - b.sortOrder || b.addedAt - a.addedAt)
      break
    default:
      list.sort((a, b) => b.addedAt - a.addedAt)
  }
  return list
}
