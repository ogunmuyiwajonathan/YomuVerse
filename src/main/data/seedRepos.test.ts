import { describe, expect, it } from 'vitest'

import { parseSeedRepos } from './seedRepos.js'

describe('parseSeedRepos (FR-SETUP-04)', () => {
  it('reads the documented object shape and trims entries', () => {
    expect(parseSeedRepos('{"seedRepos":[" https://a.test/index.json ", 7, ""]}')).toEqual([
      'https://a.test/index.json'
    ])
  })

  it('accepts a bare array', () => {
    expect(parseSeedRepos('["https://a.test/index.json"]')).toEqual(['https://a.test/index.json'])
  })

  it('returns an empty list for a missing file, bad JSON or an unknown shape', () => {
    expect(parseSeedRepos('not json')).toEqual([])
    expect(parseSeedRepos('{"repos":["https://a.test"]}')).toEqual([])
    expect(parseSeedRepos('null')).toEqual([])
  })
})
