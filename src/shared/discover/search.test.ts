import { describe, expect, it } from 'vitest'

import {
  IDLE_ANSWER,
  keptMatchesLabel,
  matchesHeading,
  searchView,
  searchingLabel,
  type SearchAnswer
} from './search'
import type { DiscoverTitle } from './types'

function title(id: string): DiscoverTitle {
  return {
    id,
    title: `Title ${id}`,
    altTitles: [],
    cover: { tone: 'accent', glyph: id.slice(0, 2) },
    rating: 80,
    format: 'Manga',
    status: 'Ongoing',
    origin: 'JP',
    genres: ['Action'],
    tags: [],
    synopsis: 'A sample.',
    adult: false,
    links: []
  }
}

const overgeared = [title('1'), title('2')]

describe('searchView', () => {
  it('is idle when nothing is searched', () => {
    expect(searchView({ term: null, answer: IDLE_ANSWER, matches: null })).toEqual({ kind: 'idle' })
    expect(searchView({ term: '', answer: IDLE_ANSWER, matches: null })).toEqual({ kind: 'idle' })
  })

  it('never reads an unanswered term as empty — it is searching', () => {
    expect(searchView({ term: 'overgeared', answer: IDLE_ANSWER, matches: null })).toEqual({
      kind: 'searching',
      term: 'overgeared',
      matches: null
    })
  })

  it('keeps an answer for an older term out of the new heading', () => {
    const answer: SearchAnswer = { kind: 'ready', term: 'overg', results: overgeared }
    expect(searchView({ term: 'overgeared', answer, matches: null })).toEqual({
      kind: 'searching',
      term: 'overgeared',
      matches: null
    })
  })

  it('shows earlier results labelled with the term they answer', () => {
    const answer: SearchAnswer = { kind: 'ready', term: 'overg', results: overgeared }
    const matches = { term: 'overg', results: overgeared }
    expect(searchView({ term: 'overgeared', answer, matches })).toEqual({
      kind: 'searching',
      term: 'overgeared',
      matches
    })
  })

  it('drops the earlier copy once it is the same term being asked again', () => {
    const matches = { term: 'overgeared', results: overgeared }
    const answer: SearchAnswer = { kind: 'ready', term: 'overgeared', results: overgeared }
    expect(searchView({ term: 'overgeared', answer, matches }).kind).toBe('results')
    expect(
      searchView({ term: 'overgeared', answer: IDLE_ANSWER, matches: { ...matches, results: overgeared } })
        .kind
    ).toBe('searching')
  })

  it('reports results, then empty, for the same term', () => {
    const answer: SearchAnswer = { kind: 'ready', term: 'overgeared', results: overgeared }
    expect(searchView({ term: 'overgeared', answer, matches: null })).toEqual({
      kind: 'results',
      term: 'overgeared',
      results: overgeared
    })
    expect(
      searchView({
        term: 'overgeared',
        answer: { kind: 'ready', term: 'overgeared', results: [] },
        matches: null
      })
    ).toEqual({ kind: 'empty', term: 'overgeared' })
  })

  it('reports a failure only for the term that failed', () => {
    const answer: SearchAnswer = { kind: 'failed', term: 'overgeared', error: new Error('busy') }
    expect(searchView({ term: 'overgeared', answer, matches: null })).toMatchObject({
      kind: 'failed',
      term: 'overgeared'
    })
    expect(searchView({ term: 'solo', answer, matches: null }).kind).toBe('searching')
  })
})

describe('labels', () => {
  it('names the term in both the heading and the waiting state', () => {
    expect(matchesHeading('overgeared')).toBe('Results for “overgeared”')
    expect(searchingLabel('overgeared')).toContain('“overgeared”')
    expect(keptMatchesLabel('overg')).toContain('“overg”')
  })
})
