/**
 * The `See all` target, as URL state (owner request, 2026-11-14).
 *
 * `See all` used to expand a row into a grid in place. That moved everything below it, and it
 * could only ever show the 24 titles one request returns. It is now a real screen:
 *
 *   /browse?view=all&list=topRated&origin=JP
 *   /browse?view=all&genre=Action
 *
 * It stays under `/browse` on purpose: the Discover tab and the sidebar keep their highlight, the
 * back stack is one entry, and Back returns to the exact scroll position.
 *
 * Pure so the parse and the href can be tested without a router or a window.
 */
import { CATALOGUE_PAGE_SIZE } from '@shared/discover/catalogue'
import { ORIGIN_LABELS, type DiscoverOrigin } from '@shared/discover/types'

export type AllList = 'trending' | 'popular' | 'topRated'

export type AllTarget =
  | { readonly kind: 'list'; readonly list: AllList }
  | { readonly kind: 'genre'; readonly genre: string }

const LIST_HEADINGS: Record<AllList, { readonly title: string; readonly subtitle: string }> = {
  trending: { title: 'Trending now', subtitle: 'What people are reading this week.' },
  popular: { title: 'Popular', subtitle: 'AniList popularity, most listed first.' },
  topRated: { title: 'Top rated', subtitle: 'The highest AniList scores.' }
}

function isList(value: string | null): value is AllList {
  return value === 'trending' || value === 'popular' || value === 'topRated'
}

/** `?view=all` plus one of `list`/`genre`; anything else is not this screen. */
export function parseAllTarget(params: URLSearchParams): AllTarget | null {
  if (params.get('view') !== 'all') return null
  const list = params.get('list')
  if (isList(list)) return { kind: 'list', list }
  const genre = params.get('genre')?.trim()
  return genre ? { kind: 'genre', genre } : null
}

export function parseAllOrigin(params: URLSearchParams): DiscoverOrigin | 'ALL' {
  const origin = params.get('origin')
  return origin !== null && origin in ORIGIN_LABELS ? (origin as DiscoverOrigin) : 'ALL'
}

/** The href for a `See all`, carrying the current country chip so the page opens filtered. */
export function allTargetHref(target: AllTarget, origin: DiscoverOrigin | 'ALL'): string {
  const query = new URLSearchParams({ view: 'all' })
  if (target.kind === 'list') query.set('list', target.list)
  else query.set('genre', target.genre)
  if (origin !== 'ALL') query.set('origin', origin)
  return `/browse?${query.toString()}`
}

export function allTargetTitle(target: AllTarget): string {
  return target.kind === 'list' ? LIST_HEADINGS[target.list].title : `Popular in ${target.genre}`
}

export function allTargetSubtitle(target: AllTarget): string {
  return target.kind === 'list'
    ? LIST_HEADINGS[target.list].subtitle
    : `AniList popularity, most listed first. Everything filed under ${target.genre}.`
}

/**
 * A page came back full, so there may be one after it. A short page is the end: the screen says
 * "That's everything" instead of offering a button that would return nothing.
 */
export function hasMoreTitles(pageLength: number): boolean {
  return pageLength >= CATALOGUE_PAGE_SIZE
}
