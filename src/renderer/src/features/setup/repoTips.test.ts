import { describe, expect, it } from 'vitest'

import { DEFAULT_SEED_REPOS } from '@shared/setup'

import { isVerifiedRepo, orderRepos, repoTip, repoTipText } from './repoTips'

const SEEDS = [
  ...DEFAULT_SEED_REPOS,
  'https://raw.githubusercontent.com/yuzono/cursed-manga-repo/repo/index.pb',
  'https://raw.githubusercontent.com/Kareadita/tach-extension/repo/index.min.json',
  'https://raw.githubusercontent.com/Suwayomi/tachiyomi-extension/repo/index.pb'
] as const

const UNVERIFIED = new Set([
  'https://raw.githubusercontent.com/yuzono/cursed-manga-repo/repo/index.pb',
  'https://raw.githubusercontent.com/Kareadita/tach-extension/repo/index.min.json',
  'https://raw.githubusercontent.com/Suwayomi/tachiyomi-extension/repo/index.pb'
])

describe('repo tips (FR-SETUP-04)', () => {
  it('ships three built-in stores that are all verified and tipped', () => {
    expect(DEFAULT_SEED_REPOS).toHaveLength(3)
    for (const url of DEFAULT_SEED_REPOS) {
      expect(repoTip(url), url).toBeDefined()
      expect(isVerifiedRepo(url), url).toBe(true)
    }
  })

  it('has a tip for every preloaded seed', () => {
    for (const url of SEEDS) expect(repoTip(url), url).toBeDefined()
  })

  it('marks exactly the three unconfirmed claims', () => {
    const marked = SEEDS.filter((url) => repoTip(url)?.unverified === true)
    expect(new Set(marked)).toEqual(UNVERIFIED)
  })

  it('moves the "(unverified)" suffix out of the prose and into the chip', () => {
    for (const url of UNVERIFIED) {
      const tip = repoTip(url)
      expect(tip).toBeDefined()
      expect(repoTipText(tip!)).not.toContain('(unverified)')
      expect(tip!.tip).toContain('(unverified)')
    }
  })

  it('leaves confirmed tips untouched', () => {
    const tip = repoTip(SEEDS[0])
    expect(tip?.unverified).toBeUndefined()
    expect(repoTipText(tip!)).toBe('Main actively-maintained store, broadest source coverage — good default')
  })

  it('gives a typed URL no tip rather than guessing', () => {
    expect(repoTip('https://example.test/repo/index.json')).toBeUndefined()
    expect(repoTip('not a url')).toBeUndefined()
  })

  it('locks exactly the verified seeds and leaves the rest toggleable', () => {
    for (const url of SEEDS) {
      expect(isVerifiedRepo(url), url).toBe(!UNVERIFIED.has(url))
    }
    expect(isVerifiedRepo('https://example.test/repo/index.json')).toBe(false)
  })

  it('puts the unverified stores under the verified ones and keeps order inside each group', () => {
    const ordered = orderRepos(SEEDS)
    expect(ordered).toEqual([
      SEEDS[0],
      SEEDS[1],
      SEEDS[2],
      SEEDS[3],
      SEEDS[4],
      SEEDS[5]
    ])
  })

  it('keeps a typed URL in the second group instead of promoting it', () => {
    const typed = 'https://example.test/repo/index.json'
    const ordered = orderRepos([...SEEDS, typed])
    expect(ordered[0]).toBe(SEEDS[0])
    expect(ordered.at(-1)).toBe(typed)
    expect(ordered).toHaveLength(SEEDS.length + 1)
  })

  it('preserves the seed order inside the unverified group', () => {
    const ordered = orderRepos(SEEDS)
    expect(ordered.slice(3)).toEqual([SEEDS[3], SEEDS[4], SEEDS[5]])
  })
})
