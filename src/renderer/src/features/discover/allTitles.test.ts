import { describe, expect, it } from 'vitest'

import {
  allTargetHref,
  allTargetSubtitle,
  allTargetTitle,
  hasMoreTitles,
  parseAllOrigin,
  parseAllTarget
} from './allTitles'

const params = (query: string) => new URLSearchParams(query)

describe('parseAllTarget', () => {
  it('reads a ranked list', () => {
    expect(parseAllTarget(params('view=all&list=topRated'))).toEqual({
      kind: 'list',
      list: 'topRated'
    })
  })

  it('reads a genre and trims it', () => {
    expect(parseAllTarget(params('view=all&genre=%20Action%20'))).toEqual({
      kind: 'genre',
      genre: 'Action'
    })
  })

  it('ignores a page that is not the all-titles view', () => {
    expect(parseAllTarget(params('list=topRated'))).toBeNull()
    expect(parseAllTarget(params('view=all'))).toBeNull()
    expect(parseAllTarget(params('view=all&list=unknown'))).toBeNull()
    expect(parseAllTarget(params('view=all&genre=%20'))).toBeNull()
  })
})

describe('parseAllOrigin', () => {
  it('accepts a known chip and falls back to All', () => {
    expect(parseAllOrigin(params('origin=KR'))).toBe('KR')
    expect(parseAllOrigin(params('origin=OTHER'))).toBe('OTHER')
    expect(parseAllOrigin(params('origin=XX'))).toBe('ALL')
    expect(parseAllOrigin(params(''))).toBe('ALL')
  })
})

describe('allTargetHref', () => {
  it('builds the list href and carries the origin only when it is not All', () => {
    expect(allTargetHref({ kind: 'list', list: 'trending' }, 'ALL')).toBe(
      '/browse?view=all&list=trending'
    )
    expect(allTargetHref({ kind: 'list', list: 'popular' }, 'JP')).toBe(
      '/browse?view=all&list=popular&origin=JP'
    )
    expect(allTargetHref({ kind: 'genre', genre: 'Slice of Life' }, 'ALL')).toBe(
      '/browse?view=all&genre=Slice+of+Life'
    )
  })

  it('round-trips through the parser', () => {
    const href = allTargetHref({ kind: 'genre', genre: 'Sci-Fi' }, 'CN')
    const target = parseAllTarget(params(href.split('?')[1]))
    expect(target).toEqual({ kind: 'genre', genre: 'Sci-Fi' })
    expect(parseAllOrigin(params(href.split('?')[1]))).toBe('CN')
  })
})

describe('titles', () => {
  it('names the screen from the target', () => {
    expect(allTargetTitle({ kind: 'list', list: 'topRated' })).toBe('Top rated')
    expect(allTargetTitle({ kind: 'genre', genre: 'Action' })).toBe('Popular in Action')
    expect(allTargetSubtitle({ kind: 'list', list: 'trending' })).toContain('this week')
    expect(allTargetSubtitle({ kind: 'genre', genre: 'Action' })).toContain('Action')
  })
})

describe('hasMoreTitles', () => {
  it('treats a full page as "maybe more" and a short page as the end', () => {
    expect(hasMoreTitles(24)).toBe(true)
    expect(hasMoreTitles(23)).toBe(false)
    expect(hasMoreTitles(0)).toBe(false)
  })
})
