import { ENGINE_MAX_HEAP_MB, ENGINE_READY_TIMEOUT_MS } from '@shared/config'
import type { EngineStatus, EngineStatusUpdate } from '@shared/engine'

export type { EngineStatus, EngineStatusUpdate }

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

export interface EngineHandle {
  readonly pid: number
  /** Resolves with the process exit code when the engine ends (null when it was signalled). */
  waitForExit(): Promise<number | null>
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
  /** Base wait before the next attempt; doubles per retry, capped (no respawn storm). */
  restartDelayMs?: number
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
  const restartDelayMs = deps.restartDelayMs ?? 1_000
  const MAX_RESTART_DELAY_MS = 8_000

  let state: EngineStatusUpdate = {
    status: 'stopped',
    port: null,
    pid: null,
    reason: null,
    restarts: 0,
    lastExitCode: null
  }
  let handle: EngineHandle | null = null
  let stopping = false
  let loopRunning = false
  /** The in-flight run loop, so `stop()` can wait for an attempt that is mid-spawn. */
  let loopPromise: Promise<boolean> | null = null

  const publish = (next: Partial<EngineStatusUpdate>): void => {
    state = { ...state, ...next }
    deps.onStatus(state)
  }

  /** One attempt: pick a port, spawn, poll until ready or the hard timeout (D-19). */
  const attemptOnce = async (): Promise<{ ok: true } | { ok: false; reason: string }> => {
    const port = await deps.pickPort()
    if (stopping) return { ok: false, reason: 'stopped before spawn' }

    let spawned: EngineHandle
    try {
      spawned = await deps.spawnEngine({ port, maxHeapMb: ENGINE_MAX_HEAP_MB })
    } catch (error) {
      return { ok: false, reason: `spawn failed: ${messageOf(error)}` }
    }

    // `stop()` can land while `spawnEngine` is still resolving. At that moment `handle` is null,
    // so stop() had nothing to kill - and without this check the JVM that arrives a moment later
    // would outlive the app on a port nothing owns. Measured once in a real quit: the app exited,
    // `stopping` was already true, and a restarted JVM kept listening (SYS-04). Kill it here,
    // before it is ever published as the current handle.
    if (stopping) {
      await deps.killTree(spawned.pid)
      return { ok: false, reason: 'stopped while spawning' }
    }

    handle = spawned
    publish({ status: 'starting', port, pid: spawned.pid, reason: null })

    // Death while we are not stopping is a crash: restart it (SYS-03).
    void spawned.waitForExit().then((code) => {
      if (handle?.pid !== spawned.pid) return // superseded by a newer process
      handle = null
      if (stopping) return
      if (state.status !== 'ready') {
        // Died while starting: keep the code for the failure the loop is about to publish.
        // Deliberately not published here — a status callback for "nothing changed except the
        // code" would just be noise on the way to the real transition.
        state = { ...state, lastExitCode: code }
        return
      }
      const restarts = state.restarts + 1
      const reason = `engine exited (code ${code === null ? 'signalled' : code})`
      if (restarts > maxRestarts) {
        publish({ status: 'failed', port: null, pid: null, restarts, reason, lastExitCode: code })
        return
      }
      publish({ status: 'restarting', pid: null, restarts, reason, lastExitCode: code })
      void launchLoop()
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
        // Anything but the first attempt is a retry: wait, growing each time, so a launch that
        // cannot succeed (broken jar, dying disk, missing permission) does not respawn the JVM
        // as fast as the machine allows. Based on `state.restarts`, so a crash **after** ready
        // is backoff'd too — that path re-enters the loop with its counter already bumped.
        if (state.restarts > 0) {
          const delay = Math.min(
            MAX_RESTART_DELAY_MS,
            restartDelayMs * 2 ** Math.max(0, state.restarts - 1)
          )
          await deps.sleep(delay)
          if (stopping) return false
        }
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

  /**
   * Start the loop and remember it. Only one loop runs at a time (`loopRunning`), so a single
   * reference is enough for `stop()` to wait on.
   */
  const launchLoop = async (): Promise<boolean> => {
    if (loopRunning) return state.status === 'ready'
    const current = runLoop()
    loopPromise = current
    try {
      return await current
    } finally {
      if (loopPromise === current) loopPromise = null
    }
  }

  return {
    async start(): Promise<boolean> {
      if (state.status === 'ready') return true
      stopping = false
      publish({ status: 'starting', restarts: 0, reason: null, lastExitCode: null })
      return launchLoop()
    },

    async stop(): Promise<void> {
      stopping = true
      const current = handle
      handle = null
      if (current) await deps.killTree(current.pid)

      // A first attempt or a restart may already be in flight. It notices `stopping` and kills
      // its own process (attemptOnce), so waiting here is what makes "stopped" mean "no JVM".
      if (loopPromise) await loopPromise.catch(() => undefined)

      publish({ status: 'stopped', port: null, pid: null, reason: null })
    },

    status(): EngineStatusUpdate {
      return state
    }
  }
}
