import { describe, expect, it } from 'vitest'

import { mergeSeedRepos, parseSeedRepos } from './seedRepos.js'

const DEFAULTS = ['https://a.test/repo/index.pb', 'https://b.test/repo/index.pb'] as const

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

describe('mergeSeedRepos (FR-SETUP-04)', () => {
  it('keeps the built-in default stores even without a local file', () => {
    expect(mergeSeedRepos([], DEFAULTS)).toEqual([...DEFAULTS])
  })

  it('appends local extras after the defaults and drops canonical duplicates', () => {
    const merged = mergeSeedRepos(
      ['https://b.test/repo/index.pb', 'https://c.test/repo/index.pb', '  ', 'https://c.test/repo/../repo/index.pb'],
      DEFAULTS
    )
    expect(merged).toEqual([...DEFAULTS, 'https://c.test/repo/index.pb'])
  })
})
