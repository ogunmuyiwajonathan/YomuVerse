/**
 * Stage 1b slice 3 tests: engine sidecar lifecycle (SYS-01..04, SYS-08, D-14, D-19).
 *
 * The clock is injected, so a 60 s readiness timeout is exercised instantly and the restart
 * budget is deterministic. No Java, no Electron.
 */
import { describe, expect, it } from 'vitest'
import { createEngineSidecar, type EngineHandle, type EngineStatus, type SidecarDeps } from './sidecar.js'
import { killTree } from './killTree.js'

interface Harness {
  deps: SidecarDeps
  statuses: EngineStatus[]
  killed: number[]
  spawned: number[]
  clock: { value: number }
  exitHooks: Map<number, (code: number | null) => void>
}

function harness(
  overrides: {
    probeReady?: (port: number) => Promise<boolean>
    readyTimeoutMs?: number
    maxRestarts?: number
  } = {}
): Harness {
  const statuses: EngineStatus[] = []
  const killed: number[] = []
  const spawned: number[] = []
  const clock = { value: 0 }
  const exitHooks = new Map<number, (code: number | null) => void>()
  let nextPid = 100
  let nextPort = 1

  const deps: SidecarDeps = {
    now: () => clock.value,
    sleep: async (ms) => {
      clock.value += ms
      await Promise.resolve()
    },
    async pickPort() {
      return nextPort++
    },
    async spawnEngine() {
      const pid = nextPid++
      spawned.push(pid)
      const handle: EngineHandle = {
        pid,
        waitForExit: () =>
          new Promise<number | null>((resolve) => {
            exitHooks.set(pid, resolve)
          })
      }
      return handle
    },
    probeReady: overrides.probeReady ?? (async () => true),
    async killTree(pid) {
      killed.push(pid)
    },
    onStatus(update) {
      statuses.push(update.status)
    },
    readyTimeoutMs: overrides.readyTimeoutMs ?? 1000,
    maxRestarts: overrides.maxRestarts ?? 3
  }

  return { deps, statuses, killed, spawned, clock, exitHooks }
}

const settle = async (): Promise<void> => {
  for (let i = 0; i < 12; i++) await Promise.resolve()
}

describe('createEngineSidecar', () => {
  it('goes ready on the first attempt and reports port + pid', async () => {
    const h = harness()
    const sidecar = createEngineSidecar(h.deps)

    await expect(sidecar.start()).resolves.toBe(true)
    expect(sidecar.status()).toMatchObject({ status: 'ready', port: 1, pid: 100, restarts: 0 })
    expect(h.statuses).toEqual(['starting', 'starting', 'ready'])
  })

  it('kills the tree and retries when the engine never becomes ready', async () => {
    const h = harness({ probeReady: async (port) => port === 2, readyTimeoutMs: 500 })
    const sidecar = createEngineSidecar(h.deps)

    await expect(sidecar.start()).resolves.toBe(true)
    expect(h.spawned).toEqual([100, 101])
    expect(h.killed).toEqual([100]) // the timed-out tree, never left behind
    expect(sidecar.status()).toMatchObject({ status: 'ready', port: 2, restarts: 1 })
  })

  it('gives up as failed after the restart budget and kills every attempt (D-19)', async () => {
    const h = harness({ probeReady: async () => false, readyTimeoutMs: 500, maxRestarts: 3 })
    const sidecar = createEngineSidecar(h.deps)

    await expect(sidecar.start()).resolves.toBe(false)
    expect(h.spawned).toHaveLength(4) // first attempt + 3 restarts
    expect(h.killed).toEqual([100, 101, 102, 103])
    expect(sidecar.status().status).toBe('failed')
    expect(sidecar.status().restarts).toBe(4)
  })

  it('auto-restarts when the engine dies while ready (SYS-03)', async () => {
    const h = harness()
    const sidecar = createEngineSidecar(h.deps)
    await expect(sidecar.start()).resolves.toBe(true)

    h.exitHooks.get(100)?.(0)
    await settle()

    expect(sidecar.status()).toMatchObject({
      status: 'ready',
      pid: 101,
      restarts: 1,
      lastExitCode: 0
    })
    expect(h.statuses).toContain('restarting')
  })

  it('fails after the engine dies more times than the budget allows', async () => {
    const h = harness({ maxRestarts: 1 })
    const sidecar = createEngineSidecar(h.deps)
    await expect(sidecar.start()).resolves.toBe(true)

    h.exitHooks.get(100)?.(9)
    await settle()
    expect(sidecar.status()).toMatchObject({ status: 'ready', pid: 101, restarts: 1 })

    h.exitHooks.get(101)?.(9)
    await settle()
    expect(sidecar.status().status).toBe('failed')
    expect(sidecar.status().lastExitCode).toBe(9)
  })

  it('stop() kills the tree, and a later exit does not restart it', async () => {
    const h = harness()
    const sidecar = createEngineSidecar(h.deps)
    await expect(sidecar.start()).resolves.toBe(true)

    await sidecar.stop()
    expect(h.killed).toEqual([100])
    expect(sidecar.status().status).toBe('stopped')

    h.exitHooks.get(100)?.(1)
    await settle()
    expect(sidecar.status().status).toBe('stopped')
    expect(h.spawned).toEqual([100])
  })

  it('kills a JVM that finishes spawning after stop() began (SYS-04)', async () => {
    const h = harness()
    let release: (handle: EngineHandle) => void = () => undefined
    const never = (): Promise<number | null> => new Promise<number | null>(() => undefined)

    // The spawn is slow: stop() will arrive while `handle` is still null.
    h.deps.spawnEngine = () =>
      new Promise<EngineHandle>((resolve) => {
        release = resolve
      })

    const sidecar = createEngineSidecar(h.deps)
    const started = sidecar.start()
    await settle()

    let stopped = false
    const stopping = sidecar.stop().then(() => {
      stopped = true
    })
    await settle()
    expect(stopped, 'stop() must wait for the in-flight spawn').toBe(false)

    release({ pid: 777, waitForExit: never })
    await stopping
    await expect(started).resolves.toBe(false)

    expect(h.killed).toEqual([777])
    expect(sidecar.status().status).toBe('stopped')
  })

  it('does not leave an orphan when stop() lands during an automatic restart (SYS-04)', async () => {
    const h = harness()
    let release: (handle: EngineHandle) => void = () => undefined
    const never = (): Promise<number | null> => new Promise<number | null>(() => undefined)

    const sidecar = createEngineSidecar(h.deps)
    await expect(sidecar.start()).resolves.toBe(true)

    // From here the next spawn (the restart) hangs until we release it.
    h.deps.spawnEngine = () =>
      new Promise<EngineHandle>((resolve) => {
        release = resolve
      })
    h.exitHooks.get(100)?.(0)
    await settle()
    expect(sidecar.status().status).toBe('restarting')

    const stopping = sidecar.stop()
    await settle()

    release({ pid: 888, waitForExit: never })
    await stopping

    expect(h.killed).toContain(888)
    expect(sidecar.status().status).toBe('stopped')
  })

  it('reports an empty initial status before start', () => {
    const h = harness()
    expect(createEngineSidecar(h.deps).status()).toEqual({
      status: 'stopped',
      port: null,
      pid: null,
      reason: null,
      restarts: 0,
      lastExitCode: null
    })
  })

  it('backs off between attempts instead of respawning as fast as possible', async () => {
    const h = harness({ probeReady: async () => false, readyTimeoutMs: 100, maxRestarts: 3 })
    const delays: number[] = []
    const fakeSleep = h.deps.sleep
    h.deps.sleep = async (ms) => {
      delays.push(ms)
      await fakeSleep(ms)
    }
    const sidecar = createEngineSidecar(h.deps)

    await expect(sidecar.start()).resolves.toBe(false)
    // Poll waits are the injected 250 ms default; the backoff waits are the growing series
    // between attempts (1 s, 2 s, 4 s) — a retry storm is exactly what they prevent.
    const backoff = delays.filter((ms) => ms !== 250)
    expect(backoff).toEqual([1_000, 2_000, 4_000])
  })
})

describe('killTree', () => {
  it('resolves for an obviously invalid pid without spawning anything', async () => {
    await expect(killTree(-1)).resolves.toBeUndefined()
    await expect(killTree(0)).resolves.toBeUndefined()
    await expect(killTree(1.5)).resolves.toBeUndefined()
  })
})
