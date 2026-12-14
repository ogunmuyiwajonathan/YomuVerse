import { describe, expect, it } from 'vitest'

import { suggestExtensions, type ExtensionSummary } from './extensions'

function ext(overrides: Partial<ExtensionSummary> & Pick<ExtensionSummary, 'name'>): ExtensionSummary {
  return {
    pkgName: `pkg.${overrides.name}`,
    lang: 'en',
    versionName: '1.0.0',
    isInstalled: false,
    hasUpdate: false,
    isObsolete: false,
    isNsfw: false,
    iconUrl: null,
    storeIndexUrl: null,
    storeName: null,
    ...overrides
  }
}

describe('suggestExtensions (FR-DSC-19)', () => {
  const catalogue = [
    ext({ name: 'Zeta Scans' }),
    ext({ name: 'Alpha Comics' }),
    ext({ name: 'Installed One', isInstalled: true }),
    ext({ name: 'Gone', isObsolete: true }),
    ext({ name: 'Adult Only', isNsfw: true }),
    ext({ name: 'Mid Source' })
  ]

  it('offers only extensions that are not installed or obsolete, sorted by name', () => {
    expect(suggestExtensions(catalogue, { adult: false }).map((e) => e.name)).toEqual([
      'Alpha Comics',
      'Mid Source',
      'Zeta Scans'
    ])
  })

  it('hides NSFW entries until the 18+ switch is on', () => {
    expect(suggestExtensions(catalogue, { adult: false }).some((e) => e.isNsfw)).toBe(false)
    expect(suggestExtensions(catalogue, { adult: true }).some((e) => e.isNsfw)).toBe(true)
  })

  it('caps the list', () => {
    expect(suggestExtensions(catalogue, { adult: true, limit: 2 })).toHaveLength(2)
  })
})
