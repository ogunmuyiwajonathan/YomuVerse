import type { DiscoverTitle } from './types'

/**
 * What the search area shows (FR-DSC-21).
 *
 * Search used to be two unrelated pieces of state — a result list and a `loading` flag that only
 * ever meant "first paint" — so the screen had no way to say "this answer is not in yet". Typing
 * `overgeared` therefore painted **No matches** the instant the term settled, then replaced it
 * with the titles a few seconds later when AniList answered (owner report, 2026-11-16). The same
 * hole showed yesterday's titles under today's heading when a second search started.
 *
 * These rules make the answer itself carry the term it belongs to. A finished answer can only be
 * shown under the term it answered; anything else is *searching*, never *empty*.
 */

export interface SearchMatches {
  readonly term: string
  readonly results: readonly DiscoverTitle[]
}

/** A completed search, or idle when nothing has been answered yet. */
export type SearchAnswer =
  | { readonly kind: 'idle' }
  | { readonly kind: 'ready'; readonly term: string; readonly results: readonly DiscoverTitle[] }
  | { readonly kind: 'failed'; readonly term: string; readonly error: unknown }

export type SearchView =
  | { readonly kind: 'idle' }
  | {
      readonly kind: 'searching'
      readonly term: string
      /** Earlier results worth keeping on screen, labelled with the term they answer. */
      readonly matches: SearchMatches | null
    }
  | { readonly kind: 'results'; readonly term: string; readonly results: readonly DiscoverTitle[] }
  | { readonly kind: 'empty'; readonly term: string }
  | { readonly kind: 'failed'; readonly term: string; readonly error: unknown }

export const IDLE_ANSWER: SearchAnswer = { kind: 'idle' }

/**
 * `term` is the settled search text (already trimmed), or `null` when the screen is not searching.
 * `matches` is the last non-empty ready answer the screen still holds — only used while a new term
 * is being asked, and only labelled with its own term.
 */
export function searchView({
  term,
  answer,
  matches
}: {
  readonly term: string | null
  readonly answer: SearchAnswer
  readonly matches: SearchMatches | null
}): SearchView {
  if (term === null || term === '') return { kind: 'idle' }

  // The answer has to be the one this term asked for. A late reply for an older term is not an
  // answer to what the reader is looking at.
  if (answer.kind !== 'idle' && answer.term === term) {
    if (answer.kind === 'failed') return { kind: 'failed', term, error: answer.error }
    return answer.results.length > 0
      ? { kind: 'results', term, results: answer.results }
      : { kind: 'empty', term }
  }

  return {
    kind: 'searching',
    term,
    matches: matches !== null && matches.term !== term ? matches : null
  }
}

/** The heading a set of results prints — always the term those results answer. */
export function matchesHeading(term: string): string {
  return `Results for “${term}”`
}

export function searchingLabel(term: string): string {
  return `Searching AniList for “${term}”…`
}

/** Earlier results stay on screen with their own heading, never under the new term. */
export function keptMatchesLabel(term: string): string {
  return `Still showing results for “${term}” while the new search runs.`
}
