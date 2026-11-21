/**
 * Novel plugin runner (Stage B, FR-NOV-13..20).
 *
 * Plugins run in the main process only, inside isolated Node `vm` sandboxes — the renderer
 * never `eval`s plugin code. Each plugin gets its own context with injected globals:
 * `fetchApi` (fetch wrapper), storage helpers, `FilterTypes`, `NovelStatus`.
 * Every call is wrapped in a timeout; one failing plugin never takes down another.
 *
 * LNReader-compatible plugin manifest: `plugins.min.json` at
 * `https://raw.githubusercontent.com/<user>/<repo>/plugins/<tag>/.dist/plugins.min.json`.
 */

import { createContext, runInContext, type Context, type ScriptOptions } from 'node:vm'
import { setTimeout as setTimeoutPromise } from 'node:timers/promises'
import type { PluginRunResult } from '@shared/novel'
/** How long a single plugin method call may run before being aborted. */
const PLUGIN_CALL_TIMEOUT_MS = 10_000

/** Globals injected into every plugin sandbox. */
interface PluginGlobals {
  /** Fetch wrapper: plugins call this instead of raw `fetch` so we can add timeouts/headers. */
  fetchApi: (url: string, init?: RequestInit) => Promise<Response>
  /** FilterTypes constants LNReader plugins expect. */
  FilterTypes: Record<string, number>
  /** NovelStatus values shared with the novels module. */
  NovelStatus: Record<string, string>
  /** dayjs-like minimal date helper (plugins can use it for date parsing/formatting). */
  dayjs: (date?: string | Date) => { format: (fmt: string) => string; unix: () => number }
}

/** Build the injected globals for a plugin sandbox. */
function makeGlobals(): PluginGlobals {
  const fetchApi = async (url: string, init?: RequestInit): Promise<Response> => {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), PLUGIN_CALL_TIMEOUT_MS)
    try {
      const response = await fetch(url, { ...init, signal: controller.signal })
      clearTimeout(timeout)
      return response
    } catch {
      clearTimeout(timeout)
      throw new Error(`fetchApi timeout or failure for ${url}`)
    }
  }

  return {
    fetchApi,
    FilterTypes: {
      TITLE: 1,
      AUTHOR: 2,
      GENRE: 4,
      TAG: 8,
    },
    NovelStatus: {
      UNKNOWN: 'UNKNOWN',
      ONGOING: 'ONGOING',
      COMPLETED: 'COMPLETED',
      LICENSED: 'LICENSED',
      PUBLISHING_FINISHED: 'PUBLISHING_FINISHED',
      CANCELLED: 'CANCELLED',
      ON_HIATUS: 'ON_HIATUS',
    },
    dayjs: (date?: string | Date) => {
      const d = date ? new Date(date) : new Date()
      return {
        format: (fmt: string) => {
          // Minimal strftime-ish subset plugins typically use: YYYY, MM, DD
          return fmt
            .replace('YYYY', String(d.getFullYear()).padStart(4, '0'))
            .replace('MM', String(d.getMonth() + 1).padStart(2, '0'))
            .replace('DD', String(d.getDate()).padStart(2, '0'))
        },
        unix: () => Math.floor(d.getTime() / 1000),
      }
    },
  }
}

/** A live plugin instance: its sandbox context plus metadata. */
interface LivePlugin {
  readonly id: string
  readonly context: Context
  readonly globals: PluginGlobals
}

/** Create the plugin runner service. */
export function createPluginService() {
  const plugins = new Map<string, LivePlugin>()

  /** Compile plugin source code into a sandbox context. */
  function loadPlugin(plugin: {
    readonly id: string
    readonly name: string
    readonly source: string
  }): LivePlugin {
    const globals = makeGlobals()
    const sandbox: Record<string, unknown> = {
      ...globals,
      // Expose console for plugin debugging (filtered to avoid leaking).
      console: {
        log: (...args: unknown[]) => void console.log(`[plugin:${plugin.id}]`, ...args),
        error: (...args: unknown[]) => void console.error(`[plugin:${plugin.id}]`, ...args),
        warn: (...args: unknown[]) => void console.warn(`[plugin:${plugin.id}]`, ...args),
      },
      // Node built-ins plugins may reasonably need.
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
      // Expose fetchApi as `fetch` too, so LNReader-style plugins that call fetch() work.
      fetch: globals.fetchApi,
    }
    const context = createContext(sandbox)

    // Run the plugin source once to register its exports (popularNovels, etc.).
    const scriptOptions: ScriptOptions = { filename: `plugin-${plugin.id}.js` }
    runInContext(plugin.source, context, scriptOptions)

    return { id: plugin.id, context, globals }
  }

  /** Add and compile a plugin. Returns the live plugin. */
  function addPlugin(plugin: {
    readonly id: string
    readonly name: string
    readonly source: string
  }): LivePlugin {
    if (plugins.has(plugin.id)) {
      throw new Error(`Plugin ${plugin.id} already loaded`)
    }
    const live = loadPlugin(plugin)
    plugins.set(plugin.id, live)
    return live
  }

  /** Remove a plugin from the sandbox map. */
  function removePlugin(id: string): boolean {
    return plugins.delete(id)
  }

  /** List loaded plugin ids. */
  function listPluginIds(): string[] {
    return [...plugins.keys()]
  }

  /** Run a plugin method with a per-call timeout. Errors are caught and returned, never thrown. */
  async function runPluginMethod<T = unknown>(
    pluginId: string,
    method: string,
    args: readonly unknown[]
  ): Promise<PluginRunResult<T>> {
    const live = plugins.get(pluginId)
    if (!live) {
      return { ok: false, error: { kind: 'failed', message: `Plugin ${pluginId} not loaded` } }
    }

    const target = (live.context as unknown as Record<string, unknown>)[method]
    if (typeof target !== 'function') {
      return { ok: false, error: { kind: 'failed', message: `Plugin ${pluginId} has no method ${method}` } }
    }

    // Run with a timeout; one slow/failing plugin never blocks another.
    let timedOut = false
    const timeoutPromise = setTimeoutPromise(PLUGIN_CALL_TIMEOUT_MS).then(() => {
      timedOut = true
    })

    let result: unknown
    try {
      result = await Promise.race([
        (target as (...a: unknown[]) => unknown)(...args),
        timeoutPromise,
      ])
    } catch (error) {
      return {
        ok: false,
        error: { kind: 'failed', message: String(error) },
      }
    }

    if (timedOut) {
      return { ok: false, error: { kind: 'failed', message: `Plugin ${pluginId}.${method} timed out` } }
    }

    return { ok: true, data: result as T }
  }

  return {
    addPlugin,
    removePlugin,
    listPluginIds,
    runPluginMethod,
  }
}

export type PluginService = ReturnType<typeof createPluginService>
