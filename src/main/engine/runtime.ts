import { mkdir } from 'node:fs/promises'
import { createServer } from 'node:net'

import { ENGINE_READY_TIMEOUT_MS } from '@shared/config'
import { DEFAULT_HEAP_MB } from './spawn'
import type { EngineStatusView } from '@shared/engine'

import { createEngineSidecar, type EngineStatusUpdate } from './sidecar'
import { createEngineClient, type EngineClient } from './client'
import { installEngineAuthHeaders, type WebRequestLike } from './auth-headers'
import { killTree } from './killTree'
import { createLogRing, type LogRing } from './log-ring'
import { launchCredentials, throwawayCredentials, writeSafeAtRestConfig, type EngineCredentials } from './engine-config'
import { reconcileRepos as reconcileStoreList, type ReconcileReposResult } from './repos'
import { spawnEngine, verifyJar } from './spawn'
import { probeJava, type JavaProbe } from './java'
import {
  prepareNamedLauncher,
  removeNamedLauncher,
  resolveRealJavaExecutable
} from './launcher'
import { listOrphanEngineJvms } from './orphans'
import { createEngineWatchdog } from './watchdog'
import { listWindowsListeners, runSelfTest, type Listener, type SelfTestResult } from './self-test'

/**
 * The wired engine (Stage 1a): policy (`sidecar.ts`) + mechanism (`spawn.ts`) + the two security
 * checks (`self-test.ts`) + safe-at-rest config (`engine-config.ts`).
 *
 * Readiness means all of this, in order: the pinned jar verified, the process spawned, an
 * **authenticated** GraphQL ping answered, the **unauthenticated** request rejected with 401, the
 * listening socket loopback-only, and one real `aboutServer` round trip parsed. Any failure kills
 * the tree and publishes `failed` — the app never continues in a known-unsafe state (SYS-02).
 */

export interface EngineRuntimeOptions {
  readonly jarPath: string
  readonly rootDir: string
  /** FR-DATA-01: where the engine writes downloads; written into `server.conf` each launch. */
  readonly downloadsPath?: string | null
  /** Owner 2026-11-27: sources the engine may download in parallel; written each launch. */
  readonly maxSourcesInParallel?: number
  readonly credentials?: EngineCredentials
  readonly onStatus?: (view: EngineStatusView) => void
  readonly onLog?: (line: string) => void
  readonly readyTimeoutMs?: number
  readonly maxRestarts?: number
  // Test seams: every one has a real default.
  readonly fetchImpl?: typeof fetch
  readonly listListeners?: (port: number) => Promise<readonly Listener[]>
  readonly pickPort?: () => Promise<number>
  readonly spawnImpl?: typeof spawnEngine
  readonly killTreeImpl?: (pid: number) => Promise<void>
  readonly createClient?: typeof createEngineClient
  /** Chromium's `webRequest`, so the engine's images can carry the launch credential (D-01). */
  readonly webRequest?: WebRequestLike
  readonly now?: () => number
  readonly sleep?: (ms: number) => Promise<void>
  /** Java pre-flight; the default probes the real machine before the first spawn. */
  readonly javaProbe?: () => Promise<JavaProbe>
  /** JVMs already running for this root (orphans of a crashed instance); default reads Windows. */
  readonly listOrphanEngines?: (rootDir: string) => Promise<readonly number[]>
  /** SYS-09 heartbeat tuning; the defaults probe every 15 s and restart after 3 misses. */
  readonly watchdog?: { readonly intervalMs?: number; readonly failures?: number }
  /**
   * Folder for the renamed engine launcher (`YomuVerse Engine.exe`, see `launcher.ts`). Absent
   * (tests, non-Windows) keeps the plain Java binary.
   */
  readonly launcherRootDir?: string
}

export interface EngineRuntime {
  start(): Promise<boolean>
  stop(): Promise<void>
  status(): EngineStatusView
  /** The last 50 engine lines, with the launch password scrubbed (D-27). */
  logs(): string[]
  /** Add any of `settings.repos` the engine is missing (SYS-11/SYS-12). Ready only. */
  reconcileRepos(repos: readonly string[]): Promise<ReconcileReposResult>
  /** Run one engine operation with the live port and per-launch credentials. Ready only. */
  withClient<T>(run: (client: EngineClient) => Promise<T>): Promise<T>
  /**
   * Bounded health check against the live engine (one authenticated ping, 3 s ceiling). True
   * only when it answers while ready; a crashed or hung engine answers false.
   */
  ping(): Promise<boolean>
}

const AUTH_TIMEOUT_MS = 3_000
const GRAPHQL_PATH = '/api/graphql'
const ABOUT_QUERY = '{ aboutServer { name version } }'

/** Engine output lines that name why a JVM died or refused to load the jar. */
const FAILURE_HINT =
  /UnsupportedClassVersionError|OutOfMemory|Could not reserve enough space|Address already in use|NoClassDefFoundError|ClassNotFoundException|Permission denied|AccessDenied|JAVA_HOME/u

export function basicAuthHeader(credentials: EngineCredentials): string {
  return `Basic ${Buffer.from(`${credentials.username}:${credentials.password}`, 'utf8').toString('base64')}`
}

/** POST a GraphQL query to the loopback engine and return the parsed body. */
export async function postGraphql(
  fetchImpl: typeof fetch,
  port: number,
  query: string,
  credentials?: EngineCredentials
): Promise<{ status: number; body: unknown }> {
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (credentials) headers['authorization'] = basicAuthHeader(credentials)

  const response = await fetchImpl(`http://127.0.0.1:${port}${GRAPHQL_PATH}`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ query }),
    signal: AbortSignal.timeout(AUTH_TIMEOUT_MS)
  })

  const text = await response.text()
  let body: unknown = text
  try {
    body = JSON.parse(text)
  } catch {
    /* Not JSON: keep the raw body so the failure reason is useful. */
  }
  return { status: response.status, body }
}

/** A free loopback port chosen by the OS, then released for the engine to bind. */
export async function pickFreePort(): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      if (address === null || typeof address === 'string') {
        server.close(() => reject(new Error('could not allocate a port')))
        return
      }
      const { port } = address
      server.close(() => resolve(port))
    })
  })
}

export function createEngineRuntime(options: EngineRuntimeOptions): EngineRuntime {
  const fetchImpl = options.fetchImpl ?? fetch
  const listListeners = options.listListeners ?? listWindowsListeners
  const pickPort = options.pickPort ?? pickFreePort
  const spawnImpl = options.spawnImpl ?? spawnEngine
  const killTreeImpl = options.killTreeImpl ?? ((pid: number) => killTree(pid))
  const createClient = options.createClient ?? createEngineClient
  const credentials = options.credentials ?? launchCredentials()
  // D-27/SYS-09: the engine's own output is the only useful diagnostic when it dies. The ring
  // is bounded, and it is built with the live password so a config echo cannot leak it.
  const logRing: LogRing = createLogRing({ secrets: [credentials.password] })

  let view: EngineStatusView = {
    status: 'stopped',
    port: null,
    pid: null,
    reason: null,
    restarts: 0,
    lastExitCode: null,
    engineVersion: null,
    selfTest: 'pending'
  }
  /** Auth injector installed once; the port inside it is read per request. */
  let authHeadersInstalled = false
  /** Resolved once per start() by the Java pre-flight; passed to every spawn. */
  let javaPath: string | undefined
  /** The probed Java binary, kept as the fallback when the named launcher copy cannot be used. */
  let originalJavaPath: string | undefined
  /** Set while `javaPath` points at our `YomuVerse Engine.exe` copy. */
  let namedLauncherPath: string | null = null

  const publish = (update: EngineStatusUpdate, patch: Partial<EngineStatusView> = {}): void => {
    // A sidecar reason is process-level ("engine exited (code 1)"); the line that explains it —
    // UnsupportedClassVersionError, OutOfMemory, "Address already in use" — lives in the
    // engine's own output. The UI shows one string, so append the matching line to it.
    let reason = update.reason
    if (update.status === 'failed' && typeof reason === 'string') {
      const hint = engineHint()
      if (hint !== null && !reason.includes(hint)) reason = `${reason} — ${hint}`
    }
    view = { ...update, reason, engineVersion: view.engineVersion, selfTest: view.selfTest, ...patch }
    options.onStatus?.(view)
  }

  /** Newest line in the bounded log that explains a JVM-level death. */
  const engineHint = (): string | null => {
    const lines = logRing.lines()
    const oldest = Math.max(0, lines.length - 40)
    for (let i = lines.length - 1; i >= oldest; i--) {
      if (FAILURE_HINT.test(lines[i])) return lines[i].slice(0, 300)
    }
    return null
  }

  const probeAuthenticated = async (port: number): Promise<boolean> => {
    try {
      const { status } = await postGraphql(fetchImpl, port, ABOUT_QUERY, credentials)
      return status === 200
    } catch {
      return false
    }
  }

  const probeUnauthenticated = async (port: number): Promise<number> => {
    const { status } = await postGraphql(fetchImpl, port, ABOUT_QUERY)
    return status
  }

  const readAbout = async (port: number): Promise<{ name: string; version: string }> => {
    const { status, body } = await postGraphql(fetchImpl, port, ABOUT_QUERY, credentials)
    const data = (body as { data?: { aboutServer?: { name?: unknown; version?: unknown } } })?.data
    const server = data?.aboutServer
    if (status !== 200 || !server || typeof server.name !== 'string' || typeof server.version !== 'string') {
      throw new Error(`aboutServer failed (HTTP ${status})`)
    }
    return { name: server.name, version: server.version }
  }

  const sidecar = createEngineSidecar({
    onStatus: (update) => publish(update),
    readyTimeoutMs: options.readyTimeoutMs ?? ENGINE_READY_TIMEOUT_MS,
    maxRestarts: options.maxRestarts,
    now: options.now ?? (() => Date.now()),
    sleep: options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms))),
    pickPort,
    killTree: killTreeImpl,
    probeReady: probeAuthenticated,
    async spawnEngine({ port, maxHeapMb }) {
      await mkdir(options.rootDir, { recursive: true })
      // Safe-at-rest config first: if this throws we never start a process holding real creds
      // next to a plaintext copy of them.
      //
      // The file gets a **throwaway** pair, deliberately different from the `-D` credentials
      // below. Writing the real pair here (the obvious-looking version) puts the live password on
      // disk in plaintext, which is exactly what D-15 forbids — measured: a probe using the file's
      // password returned 200 against the running app. The integration test now asserts the file
      // password is rejected.
      await writeSafeAtRestConfig(
        options.rootDir,
        port,
        throwawayCredentials(),
        options.downloadsPath,
        options.maxSourcesInParallel
      )
      const spawnOptions = {
        port,
        maxHeapMb: maxHeapMb ?? DEFAULT_HEAP_MB,
        jarPath: options.jarPath,
        rootDir: options.rootDir,
        credentials,
        onLine: (line: string, stream: 'out' | 'err') => {
          const formatted = `[${stream}] ${line}`
          logRing.push(formatted)
          options.onLog?.(formatted)
        }
      }
      if (javaPath === undefined) return spawnImpl(spawnOptions)
      try {
        return await spawnImpl({ ...spawnOptions, javaPath })
      } catch (error) {
        // The renamed copy is a convenience only: if it cannot start, drop it and run the
        // original Java binary rather than failing the engine.
        if (namedLauncherPath !== null && javaPath === namedLauncherPath && originalJavaPath !== undefined) {
          options.onLog?.(
            `[engine] named launcher failed to start (${error instanceof Error ? error.message : String(error)}); falling back to ${originalJavaPath}`
          )
          await removeNamedLauncher(namedLauncherPath)
          namedLauncherPath = null
          javaPath = originalJavaPath
          return await spawnImpl({ ...spawnOptions, javaPath })
        }
        throw error
      }
    }
  })

  /**
   * SYS-09: after readiness the engine is probed on a timer. A hang is killed and the
   * sidecar's restart policy brings a fresh one up; the reason goes to the engine log.
   */
  const watchdog = createEngineWatchdog({
    probe: probeAuthenticated,
    onHung: (target) => {
      options.onLog?.(
        `[engine] watchdog: no answer on port ${target.port} after repeated checks; restarting`
      )
      if (target.pid !== null) void killTreeImpl(target.pid)
    },
    ...(options.watchdog?.intervalMs !== undefined ? { intervalMs: options.watchdog.intervalMs } : {}),
    ...(options.watchdog?.failures !== undefined ? { failures: options.watchdog.failures } : {})
  })

  const fail = (reason: string): false => {
    publish(
      {
        status: 'failed',
        port: null,
        pid: null,
        reason,
        restarts: sidecar.status().restarts,
        lastExitCode: sidecar.status().lastExitCode
      },
      { selfTest: 'failed' }
    )
    return false
  }

  /**
   * One operation against the live engine. The port and credentials are read per call, so a
   * restart never leaves a stale client behind. Ready-only on purpose: an IPC handler that
   * arrives during startup fails with a message the UI can show, instead of hanging.
   */
  const withClient = async <T>(run: (client: EngineClient) => Promise<T>): Promise<T> => {
    const port = sidecar.status().port
    if (view.status !== 'ready' || port === null) {
      throw new Error('the engine is not ready yet')
    }
    const client = createClient({ port, credentials, fetchImpl })
    return run(client)
  }

  return {
    async start(): Promise<boolean> {
      view = { ...view, engineVersion: null, selfTest: 'pending' }

      // Java first: on a machine without a usable JVM this refuses in milliseconds — before the
      // 183 MB jar hash and long before the 60 s readiness budget a doomed launch would burn
      // three times over as `spawn java ENOENT` or a bare exit code.
      const java = options.javaProbe !== undefined ? await options.javaProbe() : await probeJava()
      if (!java.ok) return fail(`engine launch refused: ${java.reason ?? 'no usable Java'}`)
      originalJavaPath = java.path ?? undefined
      javaPath = originalJavaPath
      namedLauncherPath = null
      // Owner 2026-12-22: run the engine under the name "YomuVerse Engine" in Task Manager.
      // Best effort: on any failure the original Java binary above stays in use.
      if (options.launcherRootDir !== undefined && originalJavaPath !== undefined) {
        // Both the launcher and the fallback need the real JVM binary. `java` on PATH is often a
        // stub (Oracle javapath) that forks the real java.exe as a child: spawning it shows two
        // processes per engine and the tracked pid is the stub, not the engine.
        const real = await resolveRealJavaExecutable(originalJavaPath)
        if (real !== null && real !== originalJavaPath) {
          options.onLog?.(`[engine] resolved ${originalJavaPath} to ${real}`)
          originalJavaPath = real
          javaPath = real
        }
        const named = await prepareNamedLauncher(originalJavaPath, options.launcherRootDir)
        if (named !== null) {
          javaPath = named
          namedLauncherPath = named
          options.onLog?.(`[engine] launcher: ${named}`)
        } else {
          options.onLog?.(`[engine] named launcher unavailable; using ${originalJavaPath}`)
        }
      }

      const jar = await verifyJar(options.jarPath)
      if (!jar.ok) return fail(`engine bundle rejected: ${jar.reason ?? 'unknown reason'}`)

      // A JVM left behind by a crashed instance holds the engine root's database lock and port;
      // the fresh engine then exits before it is ready and the supervisor spends its restarts
      // fighting it. Nothing of ours is running yet, so every match is an orphan.
      const listOrphans = options.listOrphanEngines ?? listOrphanEngineJvms
      for (const pid of await listOrphans(options.rootDir)) {
        await killTreeImpl(pid)
        options.onLog?.(`[engine] cleaned up orphaned engine process ${pid}`)
      }

      const started = await sidecar.start()
      if (!started) return false

      const port = sidecar.status().port
      if (port === null) return fail('engine reported ready without a port')

      const test: SelfTestResult = await runSelfTest({ port, probeUnauthenticated, listListeners })
      if (!test.ok) {
        await sidecar.stop()
        return fail(`self-test failed: ${test.failures.join('; ')}`)
      }
      view = { ...view, selfTest: 'passed' }

      // D-01: the engine's images need the launch credential, and an `<img>` cannot carry a
      // header. The port is read per request, so a restart is picked up without reinstalling.
      if (options.webRequest && !authHeadersInstalled) {
        authHeadersInstalled = true
        installEngineAuthHeaders(options.webRequest, () => {
          const livePort = sidecar.status().port
          return livePort === null ? null : { port: livePort, ...credentials }
        })
      }

      try {
        const about = await readAbout(port)
        view = { ...view, engineVersion: about.version }
        publish(sidecar.status())
        watchdog.start(() => {
          const current = sidecar.status()
          return view.status === 'ready' && current.port !== null
            ? { port: current.port, pid: current.pid }
            : null
        })
        return true
      } catch (error) {
        await sidecar.stop()
        return fail(
          `authenticated query failed: ${error instanceof Error ? error.message : String(error)}`
        )
      }
    },

    async stop(): Promise<void> {
      watchdog.stop()
      await sidecar.stop()
    },

    status(): EngineStatusView {
      return view
    },

    logs(): string[] {
      return logRing.lines()
    },

    async reconcileRepos(repos: readonly string[]): Promise<ReconcileReposResult> {
      return withClient((client) => reconcileStoreList(client, repos))
    },

    withClient,

    async ping(): Promise<boolean> {
      const port = sidecar.status().port
      if (view.status !== 'ready' || port === null) return false
      try {
        return await probeAuthenticated(port)
      } catch {
        return false
      }
    }
  }
}
