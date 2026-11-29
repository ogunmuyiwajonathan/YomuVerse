/**
 * The plugin sandbox.
 *
 * LNReader v3 plugins are CommonJS bundles: they `require('cheerio')`, read `exports.default` and
 * export `popularNovels` / `searchNovels` / `parseNovel` / `parseChapter`. They run in a Node `vm`
 * context that has no `process`, no `fs`, no `child_process` and no real `require` — only the
 * libraries in `MODULES` below plus a `fetchApi` that is already timeout-bounded. A plugin that
 * asks for anything else gets a clear error instead of a way out of the sandbox.
 *
 * Compilation is bounded too: `runInContext` gets a timeout, so a bundle with a runaway top-level
 * loop fails the install instead of freezing the main process.
 */

import { createContext, runInContext } from 'node:vm'

import * as cheerioNamespace from 'cheerio'
import * as htmlparser2 from 'htmlparser2'

import {
  FILTER_TYPES,
  NOVEL_STATUS,
  PLUGIN_ERROR,
  checkResponse,
  createAes,
  createDayjs,
  createPluginError,
  isUrlAbsolute,
  type PluginStorage
} from './libs'

/** How long the bundle's own top-level code may run while loading. */
const LOAD_TIMEOUT_MS = 5_000

export interface SandboxDeps {
  /** Already timeout-bounded by the caller; this is the only network a plugin gets. */
  readonly fetchApi: (url: string, init?: RequestInit) => Promise<Response>
  readonly storage: PluginStorage
  readonly log?: (message: string) => void
}

export type PluginModule = Record<string, unknown>

/**
 * Run one plugin bundle and return its exported object.
 *
 * The default export wins because that is where v3 puts the plugin instance; older-style bundles
 * that hang the methods straight off `exports` still work through the fallback.
 */
export function loadPluginModule(source: string, deps: SandboxDeps): PluginModule {
  const dayjs = createDayjs()
  // Bundles treat `require('cheerio')` as a function (`$(html)`, `$(selector, html)`) *and* as a
  // namespace (`cheerio.load(html)`), so the shim is both.
  const cheerio = Object.assign(
    (selector: string, context?: string) =>
      context === undefined
        ? cheerioNamespace.load(selector)
        : cheerioNamespace.load(context)(selector),
    cheerioNamespace
  )
  const modules: Record<string, unknown> = {
    cheerio,
    htmlparser2,
    dayjs,
    '@libs/fetch': { fetchApi: deps.fetchApi },
    '@libs/storage': { storage: deps.storage },
    '@libs/novelStatus': { NovelStatus: NOVEL_STATUS },
    '@libs/filterInputs': { FilterTypes: FILTER_TYPES },
    '@libs/filters': { FilterTypes: FILTER_TYPES },
    // Census over all 374 plugins in the LNReader list: 4 import isAbsoluteUrl, 2 aes and 2
    // pluginError. Without them those sources fail to install at all.
    '@libs/isAbsoluteUrl': { isUrlAbsolute, isAbsoluteUrl: isUrlAbsolute },
    '@libs/aes': createAes(),
    '@libs/pluginError': {
      PluginError: PLUGIN_ERROR,
      createPluginError,
      checkResponse
    }
  }

  const moduleObject: { exports: Record<string, unknown> } = { exports: {} }
  const log = deps.log ?? ((): void => {})

  const sandbox: Record<string, unknown> = {
    module: moduleObject,
    exports: moduleObject.exports,
    require: (name: string): unknown => {
      if (Object.hasOwn(modules, name)) return modules[name]
      throw new Error(`Plugin asked for "${name}", which this build does not provide`)
    },
    console: {
      log: (...args: unknown[]) => log(`[plugin] ${args.map(String).join(' ')}`),
      warn: (...args: unknown[]) => log(`[plugin] ${args.map(String).join(' ')}`),
      error: (...args: unknown[]) => log(`[plugin] ${args.map(String).join(' ')}`),
      info: (...args: unknown[]) => log(`[plugin] ${args.map(String).join(' ')}`)
    },
    fetch: deps.fetchApi,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    AbortController,
    atob,
    btoa
  }

  const context = createContext(sandbox)
  runInContext(source, context, { filename: 'plugin.js', timeout: LOAD_TIMEOUT_MS })

  const exported = moduleObject.exports
  const plugin = exported.default
  if (plugin !== null && typeof plugin === 'object') return plugin as PluginModule
  if (Object.keys(exported).length > 0) return exported
  throw new Error('Plugin exported nothing')
}

/**
 * Look up a plugin method without trusting that the property is callable.
 *
 * The method is bound to the plugin: most bundles are classes whose methods live on the prototype
 * and read `this.novelList`, `this.site` and so on, so calling a detached function would throw.
 */
export function pluginMethod(
  plugin: PluginModule,
  name: string
): ((...args: unknown[]) => unknown) | null {
  const value = plugin[name]
  return typeof value === 'function'
    ? (value as (...args: unknown[]) => unknown).bind(plugin)
    : null
}
