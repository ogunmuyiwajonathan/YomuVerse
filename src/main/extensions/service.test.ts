import { describe, expect, it, vi } from 'vitest'

import type { Settings } from '@shared/settings'
import { DEFAULT_SETTINGS } from '@shared/settings'
import { repoUrlProblem } from '@shared/setup'
import { createExtensionsService, type ExtensionEngineClient } from './service'

const BASE_SETTINGS: Settings = {
  ...DEFAULT_SETTINGS,
  setupCompleted: true,
  setupStep: 5,
  repos: ['https://a.example/index.min.json']
}

function fakeClient(overrides: Partial<ExtensionEngineClient> = {}): ExtensionEngineClient {
  return {
    extensionStores: vi.fn(async () => [
      { indexUrl: 'https://a.example/index.min.json', name: 'Repo A', extensionCount: 2 }
    ]),
    extensions: vi.fn(async () => [
      {
        pkgName: 'eu.kanade.tachiyomi.extension.en.example',
        name: 'Example',
        lang: 'en',
        versionName: '1.2.3',
        isInstalled: false,
        hasUpdate: false,
        isObsolete: false,
        isNsfw: true,
        iconUrl: '/icon/example',
        storeIndexUrl: 'https://a.example/index.min.json',
        extensionStore: { name: 'Repo A' }
      }
    ]),
    updateExtension: vi.fn(async () => null),
    addExtensionStore: vi.fn(async () => undefined),
    removeExtensionStore: vi.fn(async () => undefined),
    fetchExtensions: vi.fn(async () => undefined),
    extensionIcon: vi.fn(async () => 'data:image/png;base64,AAAA'),
    ...overrides
  }
}

function fakeSettings(initial: Settings = BASE_SETTINGS) {
  let saved = initial
  return {
    get: vi.fn(async () => saved),
    set: vi.fn(async (patch: Partial<Settings>) => {
      saved = { ...saved, ...patch }
      return saved
    })
  }
}

describe('createExtensionsService', () => {
  it('maps the engine catalogue into the view, keeping install state and store name', async () => {
    const client = fakeClient()
    const service = createExtensionsService({
      withClient: (run) => run(client),
      settings: fakeSettings(),
      repoProblem: repoUrlProblem
    })

    const view = await service.list()

    expect(view.repos).toEqual([
      { indexUrl: 'https://a.example/index.min.json', name: 'Repo A', extensionCount: 2 }
    ])
    expect(view.extensions).toHaveLength(1)
    expect(view.extensions[0]).toMatchObject({
      pkgName: 'eu.kanade.tachiyomi.extension.en.example',
      isInstalled: false,
      isNsfw: true,
      storeName: 'Repo A'
    })
  })

  it('adds the repo to the engine before saving it, and never duplicates a saved URL', async () => {
    const client = fakeClient()
    const settings = fakeSettings({ ...BASE_SETTINGS, repos: [] })
    const service = createExtensionsService({
      withClient: (run) => run(client),
      settings,
      repoProblem: repoUrlProblem
    })

    await service.addRepo('https://b.example/index.min.json')
    expect(client.addExtensionStore).toHaveBeenCalledWith('https://b.example/index.min.json')
    expect(settings.set).toHaveBeenCalledWith({ repos: ['https://b.example/index.min.json'] })
    // V-16: the store is saved AND the inventory is rebuilt, so the repo is never shown at 0.
    expect(client.fetchExtensions).toHaveBeenCalledTimes(1)

    settings.set.mockClear()
    await service.addRepo('https://b.example/index.min.json')
    expect(settings.set).not.toHaveBeenCalled()
  })

  it('keeps the repo when the inventory sweep fails — the row says "not indexed yet"', async () => {
    const client = fakeClient({
      fetchExtensions: vi.fn(async () => {
        throw new Error('getaddrinfo ENOTFOUND raw.githubusercontent.com')
      })
    })
    const settings = fakeSettings({ ...BASE_SETTINGS, repos: [] })
    const log = vi.fn()
    const service = createExtensionsService({
      withClient: (run) => run(client),
      settings,
      repoProblem: repoUrlProblem,
      log
    })

    const view = await service.addRepo('https://b.example/index.min.json')

    expect(view.repos).toHaveLength(1)
    expect(client.fetchExtensions).toHaveBeenCalledTimes(1)
    expect(settings.set).toHaveBeenCalled()
    expect(log).toHaveBeenCalledWith(expect.stringContaining('ENOTFOUND'))
  })

  it('rejects a bad repo URL without touching the engine or settings', async () => {
    const client = fakeClient()
    const settings = fakeSettings()
    const service = createExtensionsService({
      withClient: (run) => run(client),
      settings,
      repoProblem: repoUrlProblem
    })

    await expect(service.addRepo('not a url')).rejects.toThrow()
    expect(client.addExtensionStore).not.toHaveBeenCalled()
    expect(settings.set).not.toHaveBeenCalled()
  })

  it('caches an extension icon, including the "no icon" answer', async () => {
    const client = fakeClient({
      extensionIcon: vi.fn(async (pkgName: string) =>
        pkgName === 'missing' ? null : 'data:image/png;base64,AAAA'
      )
    })
    const service = createExtensionsService({
      withClient: (run) => run(client),
      settings: fakeSettings(),
      repoProblem: repoUrlProblem
    })

    await expect(service.icon('eu.kanade.tachiyomi.extension.en.example')).resolves.toBe(
      'data:image/png;base64,AAAA'
    )
    await service.icon('eu.kanade.tachiyomi.extension.en.example')
    expect(client.extensionIcon).toHaveBeenCalledTimes(1)

    await expect(service.icon('missing')).resolves.toBeNull()
    await expect(service.icon('missing')).resolves.toBeNull()
    expect(client.extensionIcon).toHaveBeenCalledTimes(2)
  })

  it('removes the repo from the engine, then drops it from settings', async () => {
    const client = fakeClient()
    const settings = fakeSettings()
    const service = createExtensionsService({
      withClient: (run) => run(client),
      settings,
      repoProblem: repoUrlProblem
    })

    await service.removeRepo('https://a.example/index.min.json')

    expect(client.removeExtensionStore).toHaveBeenCalledWith('https://a.example/index.min.json')
    expect(settings.set).toHaveBeenCalledWith({ repos: [] })
  })

  it('runs the mutation and reads the catalogue again, so the returned view is fresh', async () => {
    const client = fakeClient()
    const service = createExtensionsService({
      withClient: (run) => run(client),
      settings: fakeSettings(),
      repoProblem: repoUrlProblem
    })

    await service.act('eu.kanade.tachiyomi.extension.en.example', 'install')

    expect(client.updateExtension).toHaveBeenCalledWith(
      'eu.kanade.tachiyomi.extension.en.example',
      'install'
    )
    expect(client.extensions).toHaveBeenCalledTimes(1)
    expect(client.extensionStores).toHaveBeenCalledTimes(1)
  })

  // V-16: adding a store fetches one index, but only `fetchExtensions` builds catalogue rows.
  // A profile that finished setup otherwise reads "0 extensions" for every repo until restart.
  it('heals an empty catalogue on the first read: fetches, then reads again', async () => {
    let fetched = false
    const client = fakeClient({
      extensions: vi.fn(async () =>
        fetched
          ? [
              {
                pkgName: 'eu.kanade.tachiyomi.extension.en.example',
                name: 'Example',
                lang: 'en',
                versionName: '1.2.3',
                isInstalled: false,
                hasUpdate: false,
                isObsolete: false,
                isNsfw: false,
                extensionStore: { name: 'Repo A' }
              }
            ]
          : []
      ),
      fetchExtensions: vi.fn(async () => {
        fetched = true
      })
    })
    const service = createExtensionsService({
      withClient: (run) => run(client),
      settings: fakeSettings(),
      repoProblem: repoUrlProblem
    })

    const view = await service.list()

    expect(client.fetchExtensions).toHaveBeenCalledTimes(1)
    expect(view.extensions).toHaveLength(1)
    expect(client.extensions).toHaveBeenCalledTimes(2)
  })

  it('does not pay for a fetch when the catalogue already has rows', async () => {
    const client = fakeClient()
    const service = createExtensionsService({
      withClient: (run) => run(client),
      settings: fakeSettings(),
      repoProblem: repoUrlProblem
    })

    await service.list()

    expect(client.fetchExtensions).not.toHaveBeenCalled()
  })

  it('does not fetch when no repo is configured — there is nothing to index', async () => {
    const client = fakeClient({
      extensionStores: vi.fn(async () => []),
      extensions: vi.fn(async () => [])
    })
    const service = createExtensionsService({
      withClient: (run) => run(client),
      settings: fakeSettings({ ...BASE_SETTINGS, repos: [] }),
      repoProblem: repoUrlProblem
    })

    await service.list()

    expect(client.fetchExtensions).not.toHaveBeenCalled()
  })

  it('sync always fetches, so the Refresh button can pick up new extensions and updates', async () => {
    const client = fakeClient()
    const service = createExtensionsService({
      withClient: (run) => run(client),
      settings: fakeSettings(),
      repoProblem: repoUrlProblem
    })

    const view = await service.sync()

    expect(client.fetchExtensions).toHaveBeenCalledTimes(1)
    expect(view.extensions).toHaveLength(1)
  })

  /**
   * SYS-11: settings own the repo list and the engine's copy is a cache. A wizard run that
   * finished while the repos were unreachable leaves settings full and the engine empty — that
   * state used to render as "No repos yet", which is a silent empty, not an answer.
   */
  it('re-adds the saved repos when the engine lost them, then reads the healed view', async () => {
    const stores: { indexUrl: string; name: string }[] = []
    const client = fakeClient({
      extensionStores: vi.fn(async () => [...stores]),
      addExtensionStore: vi.fn(async (indexUrl: string) => {
        stores.push({ indexUrl, name: 'Repo A' })
      })
    })
    const reconcile = vi.fn(async (repos: readonly string[]) => {
      for (const url of repos) await client.addExtensionStore(url)
      return []
    })
    const service = createExtensionsService({
      withClient: (run) => run(client),
      settings: fakeSettings(),
      repoProblem: repoUrlProblem,
      reconcile
    })

    const view = await service.list()

    expect(reconcile).toHaveBeenCalledWith(['https://a.example/index.min.json'])
    expect(view.repos).toHaveLength(1)
    expect(view.extensions).toHaveLength(1)
  })

  it('fails loudly when settings has repos and the engine still refuses them all', async () => {
    const client = fakeClient({
      extensionStores: vi.fn(async () => []),
      extensions: vi.fn(async () => [])
    })
    const log = vi.fn()
    const service = createExtensionsService({
      withClient: (run) => run(client),
      settings: fakeSettings(),
      repoProblem: repoUrlProblem,
      reconcile: async () => [
        { url: 'https://a.example/index.min.json', reason: 'unknown host' }
      ],
      log
    })

    await expect(service.list()).rejects.toThrow(/repos_unreachable/)
    // The detail belongs in the log, not on screen (NFR-05).
    expect(log).toHaveBeenCalledWith(expect.stringContaining('unknown host'))
  })

  it('sync reconciles first, so Retry after a failed load can actually recover', async () => {
    const stores: { indexUrl: string; name: string }[] = []
    const client = fakeClient({
      extensionStores: vi.fn(async () => [...stores]),
      addExtensionStore: vi.fn(async (indexUrl: string) => {
        stores.push({ indexUrl, name: 'Repo A' })
      })
    })
    const reconcile = vi.fn(async (repos: readonly string[]) => {
      for (const url of repos) await client.addExtensionStore(url)
      return []
    })
    const service = createExtensionsService({
      withClient: (run) => run(client),
      settings: fakeSettings(),
      repoProblem: repoUrlProblem,
      reconcile
    })

    const view = await service.sync()

    expect(reconcile).toHaveBeenCalledTimes(1)
    expect(view.repos).toHaveLength(1)
  })

  it('still reports an empty catalogue honestly when settings has no repos at all', async () => {
    const client = fakeClient({
      extensionStores: vi.fn(async () => []),
      extensions: vi.fn(async () => [])
    })
    const reconcile = vi.fn(async () => [])
    const service = createExtensionsService({
      withClient: (run) => run(client),
      settings: fakeSettings({ ...BASE_SETTINGS, repos: [] }),
      repoProblem: repoUrlProblem,
      reconcile
    })

    const view = await service.list()

    // Owner genuinely added nothing: "No repos yet" is the correct, honest answer.
    expect(view.repos).toEqual([])
    expect(reconcile).not.toHaveBeenCalled()
  })
})
