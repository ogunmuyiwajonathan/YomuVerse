/**
 * NovelHub panel rules (pure).
 *
 * The panel has three jobs: turn whatever the owner pastes into a novelId, keep 18+ shelves
 * behind the existing adult switch, and flatten the API's three catalogue groups into labelled
 * shelves. All of it lives here so the rules are testable without a renderer.
 */

import type { NovelHubBook, NovelHubCatalog, NovelHubSection } from '@shared/novel'

/** Genres that only show once the owner has confirmed the 18+ notice (FR-NSFW-01). */
const MATURE_GENRE = /(^|\b)(adult|mature|smut|erotic\w*|nsfw|explicit|18\+)(\b|$)/i

/** How many books one shelf row renders; the API can return far more than fits. */
export const SHELF_LIMIT = 20

export function isMatureBook(book: NovelHubBook): boolean {
  return (book.genres ?? []).some((genre) => MATURE_GENRE.test(genre))
}

/**
 * Accept a bare id or a link that carries one (`?novelId=…`, `/novel/…`), because the panel's
 * field is also where people paste a NovelHub URL. Returns null when there is no usable id.
 */
export function parseNovelId(input: string): string | null {
  const value = input.trim()
  if (value === '') return null
  if (/^\d{6,}$/.test(value)) return value
  const fromQuery = /[?&]novelId=(\d{6,})/i.exec(value)?.[1]
  if (fromQuery !== undefined) return fromQuery
  return /\/(\d{6,})(?:[/?#]|$)/.exec(value)?.[1] ?? null
}

export function bookCoverUrl(book: NovelHubBook): string | null {
  const cover = book.cover
  if (typeof cover === 'string') return cover.trim() === '' ? null : cover
  const url = cover?.url?.trim() ?? ''
  return url === '' ? null : url
}

export interface NovelHubShelf {
  readonly key: string
  readonly title: string
  readonly books: readonly NovelHubBook[]
}

function shelfFrom(
  group: string,
  section: NovelHubSection,
  index: number,
  showAdult: boolean
): NovelHubShelf | null {
  const raw = section.contentList ?? section.list ?? []
  const seen = new Set<string>()
  const books: NovelHubBook[] = []
  for (const book of raw) {
    if (books.length >= SHELF_LIMIT) break
    if (!showAdult && isMatureBook(book)) continue
    if (seen.has(book.novelId)) continue
    seen.add(book.novelId)
    books.push(book)
  }
  if (books.length === 0) return null
  const title = section.title?.trim()
  return {
    key: `${group.toLowerCase()}-${index}`,
    title: title === undefined || title === '' ? group : title,
    books
  }
}

/**
 * Flatten home, rankings and genres into the shelf chips the panel shows. Empty shelves (and
 * shelves emptied by the 18+ gate) are dropped rather than rendered as a blank row.
 */
export function buildShelves(catalog: NovelHubCatalog, showAdult: boolean): NovelHubShelf[] {
  const groups: ReadonlyArray<readonly [string, readonly NovelHubSection[]]> = [
    ['Home', catalog.home],
    ['Rankings', catalog.rankings],
    ['Genres', catalog.genres]
  ]
  const shelves: NovelHubShelf[] = []
  for (const [group, sections] of groups) {
    sections.forEach((section, index) => {
      const shelf = shelfFrom(group, section, index, showAdult)
      if (shelf !== null) shelves.push(shelf)
    })
  }
  return shelves
}
