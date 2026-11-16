import { describe, expect, it } from 'vitest'

import {
  applyResult,
  cancelCheck,
  checkOutcome,
  foundCandidates,
  isLocalSourcePackage,
  startCheck,
  withoutEmptyLocalRows
} from './panel'
import type { SourceMatchResult } from './types'

const FOUND: SourceMatchResult = {
  sourceId: 's1',
  sourceName: 'Sample Source',
  status: 'found',
  candidates: [
    {
      sourceId: 's1',
      sourceName: 'Sample Source',
      sourceMangaKey: 'sample-key-1',
      title: 'Sample Title 1',
      chapterCount: 42,
      progressChapter: 12
    }
  ]
}

const EMPTY: SourceMatchResult = {
  sourceId: 's2',
  sourceName: 'Another Source',
  status: 'not-found',
  candidates: []
}

const FAILED: SourceMatchResult = {
  sourceId: 's3',
  sourceName: 'Slow Source',
  status: 'error',
  candidates: [],
  message: "This source didn't answer in time."
}

describe('the where-to-read check', () => {
  it('starts idle-looking but checking, with every source pending', () => {
    const state = startCheck(['s1', 's2', 's3'])
    expect(state).toEqual({ status: 'checking', results: [], pending: 3 })
    expect(checkOutcome(state)).toBe('checking')
  })

  it('is immediately done when there is no source to ask', () => {
    const state = startCheck([])
    expect(state).toEqual({ status: 'done', results: [], pending: 0 })
    expect(checkOutcome(state)).toBe('not-found')
  })

  it('applies answers one at a time without waiting for the slow source', () => {
    let state = startCheck(['s1', 's2', 's3'])
    state = applyResult(state, FOUND)

    // One slow source is still out, but the panel already has something to show.
    expect(state.pending).toBe(2)
    expect(state.status).toBe('checking')
    expect(checkOutcome(state)).toBe('found')
    expect(foundCandidates(state)).toHaveLength(1)

    state = applyResult(state, EMPTY)
    expect(state.pending).toBe(1)
    expect(checkOutcome(state)).toBe('found')

    state = applyResult(state, FAILED)
    expect(state.pending).toBe(0)
    expect(state.status).toBe('done')
    expect(checkOutcome(state)).toBe('found')
    expect(state.results).toHaveLength(3)
  })

  it('says not found only when every source answered and none has it', () => {
    let state = startCheck(['s2'])
    state = applyResult(state, EMPTY)
    expect(state.status).toBe('done')
    expect(checkOutcome(state)).toBe('not-found')
  })

  it('says error when every source failed', () => {
    let state = startCheck(['s3'])
    state = applyResult(state, FAILED)
    expect(checkOutcome(state)).toBe('error')
  })

  it('replaces a repeated answer instead of counting it twice', () => {
    let state = startCheck(['s1', 's2'])
    state = applyResult(state, EMPTY)
    state = applyResult(state, { ...EMPTY, status: 'found', candidates: FOUND.candidates })
    expect(state.pending).toBe(1)
    expect(state.results).toHaveLength(1)
    expect(checkOutcome(state)).toBe('found')
  })

  it('cancel settles the panel without inventing a result', () => {
    const state = cancelCheck(startCheck(['s1', 's2']))
    expect(state.status).toBe('done')
    expect(state.pending).toBe(0)
    expect(state.results).toEqual([])
  })
})

describe('local library rows', () => {
  it('recognises the engine local source package', () => {
    expect(isLocalSourcePackage('eu.kanade.tachiyomi.source.local')).toBe(true)
    expect(isLocalSourcePackage('eu.kanade.tachiyomi.extension.en.asurascans')).toBe(false)
  })

  it('hides an empty local row and keeps every other row', () => {
    const localEmpty: SourceMatchResult = { ...EMPTY, sourceId: '0', sourceName: 'Local source' }
    const visible = withoutEmptyLocalRows([FOUND, EMPTY, localEmpty], new Set(['0']))
    expect(visible.map((result) => result.sourceId)).toEqual(['s1', 's2'])
  })

  it('keeps a local row that has a candidate', () => {
    const localFound: SourceMatchResult = {
      ...FOUND,
      sourceId: '0',
      sourceName: 'Local source'
    }
    const visible = withoutEmptyLocalRows([localFound], new Set(['0']))
    expect(visible).toHaveLength(1)
  })
})
