import { describe, expect, it } from 'vitest'
import type { ExtensionSummary, ExtensionsView } from '@shared/extensions'
import { countVisibleUpdates } from './extensionUpdates'

const extension = (patch: Partial<ExtensionSummary>): ExtensionSummary =>
  ({
    pkgName: 'pkg',
    name: 'Name',
    lang: 'en',
    versionName: '1.0',
    isInstalled: true,
    hasUpdate: false,
    isObsolete: false,
    isNsfw: false,
    iconUrl: null,
    storeIndexUrl: null,
    storeName: null,
    ...patch
  }) as ExtensionSummary

const view = (...extensions: ExtensionSummary[]): ExtensionsView => ({
  repos: [],
  extensions
})

describe('countVisibleUpdates', () => {
  it('counts installed extensions that have an update, and nothing else', () => {
    const catalogue = view(
      extension({ pkgName: 'a', isInstalled: true, hasUpdate: true }),
      extension({ pkgName: 'b', isInstalled: true, hasUpdate: false }),
      // A catalogue row that is not installed cannot be updated yet.
      extension({ pkgName: 'c', isInstalled: false, hasUpdate: true })
    )

    expect(countVisibleUpdates(catalogue, false)).toBe(1)
  })

  it('hides NSFW updates while adult content is off, so the number matches the list', () => {
    const catalogue = view(
      extension({ pkgName: 'safe', hasUpdate: true }),
      extension({ pkgName: 'adult', hasUpdate: true, isNsfw: true })
    )

    expect(countVisibleUpdates(catalogue, false)).toBe(1)
    expect(countVisibleUpdates(catalogue, true)).toBe(2)
  })

  it('answers zero before the catalogue has loaded', () => {
    expect(countVisibleUpdates(undefined, true)).toBe(0)
  })
})
