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

    settings.set.mockClear()
    await service.addRepo('https://b.example/index.min.json')
    expect(settings.set).not.toHaveBeenCalled()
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
})
