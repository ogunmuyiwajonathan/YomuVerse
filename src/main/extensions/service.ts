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
  fetchExtensions(): Promise<void>
  extensionIcon(pkgName: string): Promise<string | null>
}

export interface ExtensionsServiceOptions {
  withClient<T>(run: (client: ExtensionEngineClient) => Promise<T>): Promise<T>
  settings: {
    get(): Promise<Settings>
    set(patch: Partial<Settings>): Promise<Settings>
  }
  /** Shared with the setup wizard: one URL rule for both entry points. */
  repoProblem(url: string): string | null
  /**
   * SYS-11/SYS-12: `settings.json` owns the repo list, the engine's copy is a cache. Called when
   * the engine has lost stores (a profile that finished setup while the network was down, engine
   * data reset, a fresh data folder). Per-URL failures are returned rather than thrown: one dead
   * repo must not hide the live ones.
   */
  reconcile?(
    repos: readonly string[]
  ): Promise<readonly { readonly url: string; readonly reason: string }[]>
  /** Technical detail goes to the log, never to the screen (NFR-05). */
  log?: (message: string) => void
}

export interface ExtensionsService {
  list(): Promise<ExtensionsView>
  /**
   * Rebuilds the catalogue from every repo. The engine owns the work and gives no progress
   * stream, so the renderer shows its own "fetching indexes" state while this is in flight.
   */
  sync(): Promise<ExtensionsView>
  act(pkgName: string, action: ExtensionAction): Promise<ExtensionsView>
  addRepo(url: string): Promise<ExtensionsView>
  removeRepo(indexUrl: string): Promise<ExtensionsView>
  /** Cached `data:` URL for one extension's icon, or null when the store ships none. */
  icon(pkgName: string): Promise<string | null>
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

  /**
   * The engine's store list is a cache of `settings.repos` (SYS-11). When settings has repos and
   * the engine has none, the cache is gone — typically a wizard run that finished while every
   * repo was unreachable. Reading that state as "no repos yet" is a silent empty, so re-add the
   * stores once and, if the engine still refuses all of them, fail loudly instead of lying.
   */
  async function hydrate(client: ExtensionEngineClient): Promise<ExtensionsView> {
    const saved = await options.settings.get()
    const first = await read(client)
    if (first.repos.length > 0 || saved.repos.length === 0) return first

    const failed = (await options.reconcile?.(saved.repos)) ?? []
    const healed = await read(client)
    if (healed.repos.length > 0) return healed

    options.log?.(
      `[extensions] none of the ${saved.repos.length} saved repos could be added to the engine` +
        (failed.length > 0 ? ` (first failure: ${failed[0].url} — ${failed[0].reason})` : '')
    )
    throw new Error('repos_unreachable: the saved extension repos could not be loaded from the engine')
  }

  // Icons are immutable per package version and each one costs a network round trip. 2,000
  // slots covers the whole Keiyoushi catalogue with room to spare; nulls are cached too so a
  // broken icon is not retried on every scroll.
  const icons = new Map<string, string | null>()
  const ICON_CACHE_LIMIT = 2_000

  return {
    icon(pkgName: string): Promise<string | null> {
      const key = pkgName.trim()
      if (key === '') return Promise.resolve(null)
      if (icons.has(key)) return Promise.resolve(icons.get(key) ?? null)
      return options.withClient(async (client) => {
        const url = await client.extensionIcon(key)
        icons.set(key, url)
        if (icons.size > ICON_CACHE_LIMIT) {
          const oldest = icons.keys().next().value
          if (oldest !== undefined) icons.delete(oldest)
        }
        return url
      })
    },

    list(): Promise<ExtensionsView> {
      return options.withClient(async (client) => {
        const view = await hydrate(client)
        // The engine keeps the store list and the catalogue in two tables: adding a repo
        // fetches that one index, but only `fetchExtensions` parses every store into catalogue
        // rows (V-16). A profile that finished setup therefore reads "0 extensions" for every
        // repo until the engine restarts. Heal that state on the first read instead of asking
        // the owner to press a button — the empty catalogue is the only case worth paying for.
        if (view.extensions.length > 0 || view.repos.length === 0) return view
        await client.fetchExtensions()
        return read(client)
      })
    },

    sync(): Promise<ExtensionsView> {
      return options.withClient(async (client) => {
        const saved = await options.settings.get()
        // Refresh means "make the engine match settings, then re-read every store": a repo the
        // engine dropped is re-added here, so Retry after a failed reconcile can actually recover.
        if (saved.repos.length > 0) await options.reconcile?.(saved.repos)
        await client.fetchExtensions()
        const view = await read(client)
        if (view.repos.length === 0 && saved.repos.length > 0) {
          throw new Error(
            'repos_unreachable: the saved extension repos could not be loaded from the engine'
          )
        }
        return view
      })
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
        // V-16: adding a store parses that one index but does not touch the catalogue table, so
        // without this sweep the new repo reads 0 extensions until the engine restarts. The
        // store is already saved by now; a failed sweep must not report the add as failed —
        // the row says "Not indexed yet" and Refresh retries.
        try {
          await client.fetchExtensions()
        } catch (cause) {
          options.log?.(
            `[extensions] inventory fetch after adding ${trimmed} failed: ${
              cause instanceof Error ? cause.message : String(cause)
            }`
          )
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
