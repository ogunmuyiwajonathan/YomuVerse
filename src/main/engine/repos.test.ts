import { describe, expect, it } from 'vitest'

import type { EngineExtensionStore } from './client.js'
import { normalizeRepos, reconcileRepos, repoUrlProblem, type RepoStoreClient } from './repos.js'

const STORE_URL = 'https://raw.githubusercontent.com/keiyoushi/extensions/repo/index.pb'

function harness(initial: readonly string[] = [], addError?: Error): {
  client: RepoStoreClient
  added: string[]
  stores: EngineExtensionStore[]
} {
  const stores: EngineExtensionStore[] = initial.map((indexUrl) => ({ indexUrl, name: 'test' }))
  const added: string[] = []

  return {
    stores,
    added,
    client: {
      async extensionStores() {
        return [...stores]
      },
      async addExtensionStore(indexUrl) {
        if (addError) throw addError
        added.push(indexUrl)
        stores.push({ indexUrl, name: 'added' })
      }
    }
  }
}

describe('repoUrlProblem (FR-EXT-04a)', () => {
  it('accepts an https index URL', () => {
    expect(repoUrlProblem(STORE_URL)).toBeNull()
    expect(repoUrlProblem('  https://example.test/repo/index.pb  ')).toBeNull()
  })

  it('rejects http, other schemes, blanks and site roots', () => {
    expect(repoUrlProblem('http://example.test/repo/index.json')).toBe('must use https')
    expect(repoUrlProblem('file:///C:/repo/index.json')).toBe('must use https')
    expect(repoUrlProblem('not a url')).toBe('not a valid URL')
    expect(repoUrlProblem('   ')).toBe('empty URL')
    expect(repoUrlProblem('https://example.test/')).toBe(
      'must point at an index file, not a site root'
    )
  })
})

describe('normalizeRepos', () => {
  it('trims, drops blanks and collapses spelling duplicates while preserving order', () => {
    expect(
      normalizeRepos(['  https://a.test/repo/index.json ', '', 'https://a.test/repo/index.json', 'https://b.test/repo/index.pb'])
    ).toEqual(['https://a.test/repo/index.json', 'https://b.test/repo/index.pb'])
  })

  it('treats a default-port spelling as the same URL', () => {
    expect(normalizeRepos(['https://a.test:443/repo/index.json', 'https://a.test/repo/index.json'])).toEqual([
      'https://a.test:443/repo/index.json'
    ])
  })
})

describe('reconcileRepos', () => {
  it('adds only the missing store and leaves present ones alone', async () => {
    const { client, added } = harness(['https://present.test/repo/index.json'])
    const result = await reconcileRepos(client, ['https://present.test/repo/index.json', STORE_URL])

    expect(result).toMatchObject({ configured: 2, added: [STORE_URL], failed: [] })
    expect(result.alreadyPresent).toEqual(['https://present.test/repo/index.json'])
    expect(added).toEqual([STORE_URL])
  })

  it('restores a store that was deleted from the engine (the Stage 1a done-when)', async () => {
    const { client, added } = harness([])
    const first = await reconcileRepos(client, [STORE_URL])
    expect(first.added).toEqual([STORE_URL])

    const second = await reconcileRepos(client, [STORE_URL])
    expect(second.added).toEqual([])
    expect(second.alreadyPresent).toEqual([STORE_URL])
    expect(added).toEqual([STORE_URL])
  })

  it('reports an invalid URL and still processes the valid ones', async () => {
    const { client, added } = harness([])
    const result = await reconcileRepos(client, ['http://insecure.test/repo/index.json', STORE_URL])

    expect(result.failed).toEqual([
      { url: 'http://insecure.test/repo/index.json', reason: 'must use https' }
    ])
    expect(result.added).toEqual([STORE_URL])
    expect(added).toEqual([STORE_URL])
  })

  it('collects an add failure instead of aborting the rest', async () => {
    const { client, added } = harness([])
    client.addExtensionStore = async () => {
      throw new Error('engine said no')
    }

    const result = await reconcileRepos(client, [STORE_URL])
    expect(result.added).toEqual([])
    expect(result.failed).toEqual([{ url: STORE_URL, reason: 'engine said no' }])
    expect(added).toEqual([])
  })

  it('propagates a listing failure, because that means the engine is unusable', async () => {
    const client: RepoStoreClient = {
      extensionStores: async () => {
        throw new Error('401')
      },
      addExtensionStore: async () => undefined
    }
    await expect(reconcileRepos(client, [STORE_URL])).rejects.toThrow('401')
  })

  it('does nothing for an empty list', async () => {
    const { client, added } = harness(['https://present.test/repo/index.json'])
    const result = await reconcileRepos(client, [])
    expect(result).toEqual({ configured: 0, alreadyPresent: [], added: [], failed: [] })
    expect(added).toEqual([])
  })
})
