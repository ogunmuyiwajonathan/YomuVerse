/**
 * Stage 2: the extension catalogue and repo management (FR-EXT-01..08, SYS-11/SYS-12).
 *
 * The engine owns what is installed; `settings.json` owns which repos the user chose. This
 * service is the only place the two are written together, so the list can never silently
 * drift: add a repo only after the engine accepted it, remove it only after the engine did.
 */

import type { ExtensionAction, ExtensionsView, ExtensionSummary, RepoSummary } from '@shared/extensions'
import type { Settings } from '@shared/settings'

/** The slice of `EngineClient` this service needs; a fake satisfies it in tests. */
export interface ExtensionEngineClient {
  extensionStores(): Promise<
    readonly { readonly indexUrl: string; readonly name: string; readonly extensionCount?: number | null }[]
  >
  extensions(): Promise<
    readonly {
      readonly pkgName: string
      readonly name: string
      readonly lang: string
      readonly versionName: string
      readonly isInstalled: boolean
      readonly hasUpdate: boolean
      readonly isObsolete: boolean
      readonly isNsfw: boolean
      readonly contentWarning?: string | null
      readonly iconUrl?: string | null
      readonly storeIndexUrl?: string | null
      readonly extensionStore?: { readonly name: string } | null
    }[]
  >
  updateExtension(pkgName: string, action: ExtensionAction): Promise<unknown>
  addExtensionStore(indexUrl: string): Promise<void>
  removeExtensionStore(indexUrl: string): Promise<void>
}

export interface ExtensionsServiceOptions {
  withClient<T>(run: (client: ExtensionEngineClient) => Promise<T>): Promise<T>
  settings: {
    get(): Promise<Settings>
    set(patch: Partial<Settings>): Promise<Settings>
  }
  /** Shared with the setup wizard: one URL rule for both entry points. */
  repoProblem(url: string): string | null
}

export interface ExtensionsService {
  list(): Promise<ExtensionsView>
  act(pkgName: string, action: ExtensionAction): Promise<ExtensionsView>
  addRepo(url: string): Promise<ExtensionsView>
  removeRepo(indexUrl: string): Promise<ExtensionsView>
}

function repoSummary(store: {
  indexUrl: string
  name: string
  extensionCount?: number | null
}): RepoSummary {
  return {
    indexUrl: store.indexUrl,
    name: store.name,
    extensionCount: store.extensionCount ?? 0
  }
}

function extensionSummary(extension: {
  pkgName: string
  name: string
  lang: string
  versionName: string
  isInstalled: boolean
  hasUpdate: boolean
  isObsolete: boolean
  isNsfw: boolean
  iconUrl?: string | null
  storeIndexUrl?: string | null
  extensionStore?: { name: string } | null
}): ExtensionSummary {
  return {
    pkgName: extension.pkgName,
    name: extension.name,
    lang: extension.lang,
    versionName: extension.versionName,
    isInstalled: extension.isInstalled,
    hasUpdate: extension.hasUpdate,
    isObsolete: extension.isObsolete,
    isNsfw: extension.isNsfw,
    iconUrl: extension.iconUrl ?? null,
    storeIndexUrl: extension.storeIndexUrl ?? null,
    storeName: extension.extensionStore?.name ?? null
  }
}

export function createExtensionsService(options: ExtensionsServiceOptions): ExtensionsService {
  async function read(client: ExtensionEngineClient): Promise<ExtensionsView> {
    // Both queries are independent and cheap after the engine has warmed up; one round trip
    // each is still faster than chaining them.
    const [stores, extensions] = await Promise.all([client.extensionStores(), client.extensions()])
    return {
      repos: stores.map(repoSummary),
      extensions: extensions.map(extensionSummary)
    }
  }

  return {
    list(): Promise<ExtensionsView> {
      return options.withClient(read)
    },

    async act(pkgName: string, action: ExtensionAction): Promise<ExtensionsView> {
      return options.withClient(async (client) => {
        await client.updateExtension(pkgName, action)
        // The mutation answers with the updated row, but the whole list can change (a new
        // store's extensions appear after an install); read it once, consistently.
        return read(client)
      })
    },

    async addRepo(url: string): Promise<ExtensionsView> {
      const trimmed = url.trim()
      const problem = options.repoProblem(trimmed)
      if (problem !== null) throw new Error(problem)

      return options.withClient(async (client) => {
        await client.addExtensionStore(trimmed)
        const saved = await options.settings.get()
        if (!saved.repos.includes(trimmed)) {
          await options.settings.set({ repos: [...saved.repos, trimmed] })
        }
        return read(client)
      })
    },

    async removeRepo(indexUrl: string): Promise<ExtensionsView> {
      const trimmed = indexUrl.trim()
      if (trimmed === '') throw new Error('A repo URL is required.')

      return options.withClient(async (client) => {
        // SYS-11/D-57: the engine deletes the store's extensions along with the store. The
        // renderer shows that warning before this is called.
        await client.removeExtensionStore(trimmed)
        const saved = await options.settings.get()
        await options.settings.set({ repos: saved.repos.filter((repo) => repo !== trimmed) })
        return read(client)
      })
    }
  }
}
