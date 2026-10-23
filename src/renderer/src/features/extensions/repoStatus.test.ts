import { describe, expect, it } from 'vitest'

import { countLabel, repoState } from './repoStatus'

describe('repoState', () => {
  it('shows a spinner label while the sweep is in flight, even for an indexed repo', () => {
    expect(
      repoState({ count: 1425, catalogueTotal: 1435, syncing: true, syncFailed: false })
    ).toEqual({ kind: 'fetching', label: 'Fetching…' })
  })

  it('shows the count once the store is indexed', () => {
    expect(
      repoState({ count: 1425, catalogueTotal: 1435, syncing: false, syncFailed: false })
    ).toEqual({ kind: 'indexed', label: '1425 extensions' })
    expect(countLabel(1)).toBe('1 extension')
  })

  it('never shows a bare zero: an empty catalogue means "not indexed yet"', () => {
    expect(
      repoState({ count: 0, catalogueTotal: 0, syncing: false, syncFailed: false })
    ).toEqual({
      kind: 'not-indexed',
      label: 'Not indexed yet — refresh to fetch this store’s list'
    })
  })

  it('a true zero after indexing is a different sentence', () => {
    expect(
      repoState({ count: 0, catalogueTotal: 1435, syncing: false, syncFailed: false })
    ).toEqual({ kind: 'empty', label: 'No extensions in this store' })
  })

  it('reports a failed sweep instead of pretending the store is empty', () => {
    expect(
      repoState({ count: 0, catalogueTotal: 0, syncing: false, syncFailed: true })
    ).toEqual({ kind: 'failed', label: 'Couldn’t fetch this repo — try again' })
  })
})
