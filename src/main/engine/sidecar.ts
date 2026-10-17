import { ENGINE_MAX_HEAP_MB, ENGINE_READY_TIMEOUT_MS } from '@shared/config'

/**
 * Engine sidecar lifecycle (Stage 1b, SYS-01..04, SYS-08, D-14, D-19).
 *
 * This is the **policy** half: which port, is it ready yet, restart on death, give up after
 * three tries, and always kill the whole tree. The **mechanism** half (spawning the bundled
 * JRE+jar, rewriting `server.conf`, injecting credentials) is wired in when the engine bundle
 * lands, and is injected here as `spawnEngine` / `probeReady` / `killTree` / `pickPort`.
 *
 * Everything is injected, including the clock, so the restart and timeout behaviour is
 * unit-tested without Java, without Electron and without waiting 60 real seconds.
 */

export type EngineStatus = 'stopped' | 'starting' | 'ready' | 'restarting' | 'failed'

export interface EngineHandle {
  readonly pid: number
  /** Resolves with the process exit code when the engine ends (null when it was signalled). */
  waitForExit(): Promise<number | null>
}

export interface EngineStatusUpdate {
  readonly status: EngineStatus
  readonly port: number | null
  readonly pid: number | null
  /** Why the last transition happened — surfaced in the error screen and logs (SYS-09). */
  readonly reason: string | null
  readonly restarts: number
}

export interface SidecarDeps {
  spawnEngine(options: { port: number; maxHeapMb: number }): Promise<EngineHandle>
  /** One readiness probe: `true` only when the engine answers an authenticated GraphQL ping. */
  probeReady(port: number): Promise<boolean>
  killTree(pid: number): Promise<void>
  pickPort(): Promise<number>
  onStatus(update: EngineStatusUpdate): void
  sleep(ms: number): Promise<void>
  now(): number
  readyTimeoutMs?: number
  pollIntervalMs?: number
  /** Extra attempts after the first (D-19: three restarts, then an error screen). */
  maxRestarts?: number
}

export interface EngineSidecar {
  /** Resolve `true` once the engine is ready; `false` after the restart budget is spent. */
  start(): Promise<boolean>
  /** Kill the tree and go to `stopped`. A stopped sidecar does not auto-restart. */
  stop(): Promise<void>
  status(): EngineStatusUpdate
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function createEngineSidecar(deps: SidecarDeps): EngineSidecar {
  const readyTimeoutMs = deps.readyTimeoutMs ?? ENGINE_READY_TIMEOUT_MS
  const pollIntervalMs = deps.pollIntervalMs ?? 250
  const maxRestarts = deps.maxRestarts ?? 3

  let state: EngineStatusUpdate = {
    status: 'stopped',
    port: null,
    pid: null,
    reason: null,
    restarts: 0
  }
  let handle: EngineHandle | null = null
  let stopping = false
  let loopRunning = false

  const publish = (next: Partial<EngineStatusUpdate>): void => {
    state = { ...state, ...next }
    deps.onStatus(state)
  }

  /** One attempt: pick a port, spawn, poll until ready or the hard timeout (D-19). */
  const attemptOnce = async (): Promise<{ ok: true } | { ok: false; reason: string }> => {
    const port = await deps.pickPort()

    let spawned: EngineHandle
    try {
      spawned = await deps.spawnEngine({ port, maxHeapMb: ENGINE_MAX_HEAP_MB })
    } catch (error) {
      return { ok: false, reason: `spawn failed: ${messageOf(error)}` }
    }

    handle = spawned
    publish({ status: 'starting', port, pid: spawned.pid, reason: null })

    // Death while we are not stopping is a crash: restart it (SYS-03).
    void spawned.waitForExit().then((code) => {
      if (handle?.pid !== spawned.pid) return // superseded by a newer process
      handle = null
      if (stopping || state.status !== 'ready') return
      const restarts = state.restarts + 1
      const reason = `engine exited (code ${code === null ? 'signalled' : code})`
      if (restarts > maxRestarts) {
        publish({ status: 'failed', port: null, pid: null, restarts, reason })
        return
      }
      publish({ status: 'restarting', pid: null, restarts, reason })
      void runLoop()
    })

    const deadline = deps.now() + readyTimeoutMs
    while (deps.now() < deadline) {
      if (stopping) return { ok: false, reason: 'stopped while starting' }
      if (handle === null) return { ok: false, reason: 'engine exited before it was ready' }
      if (await deps.probeReady(port)) {
        publish({ status: 'ready', reason: null })
        return { ok: true }
      }
      await deps.sleep(pollIntervalMs)
    }
    return { ok: false, reason: `not ready within ${readyTimeoutMs} ms` }
  }

  const runLoop = async (): Promise<boolean> => {
    if (loopRunning) return state.status === 'ready'
    loopRunning = true
    try {
      while (!stopping && state.restarts <= maxRestarts) {
        const result = await attemptOnce()
        if (result.ok) return true
        if (stopping) return false

        const dead = handle
        handle = null
        if (dead) await deps.killTree(dead.pid)

        const restarts = state.restarts + 1
        if (restarts > maxRestarts) {
          publish({
            status: 'failed',
            port: null,
            pid: null,
            restarts,
            reason: `${result.reason} (after ${restarts} restarts)`
          })
          return false
        }
        publish({ status: 'restarting', pid: null, restarts, reason: result.reason })
      }
      return false
    } finally {
      loopRunning = false
    }
  }

  return {
    async start(): Promise<boolean> {
      if (state.status === 'ready') return true
      stopping = false
      publish({ status: 'starting', restarts: 0, reason: null })
      return runLoop()
    },

    async stop(): Promise<void> {
      stopping = true
      const current = handle
      handle = null
      if (current) await deps.killTree(current.pid)
      publish({ status: 'stopped', port: null, pid: null, reason: null })
    },

    status(): EngineStatusUpdate {
      return state
    }
  }
}
