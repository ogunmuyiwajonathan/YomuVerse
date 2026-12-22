/**
 * Runtime-level durability tests (no Java spawned): the Java pre-flight must refuse before
 * anything expensive happens, and a JVM-level death must surface the engine's own explanatory
 * line in the one reason string the UI shows.
 */
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

import { ENGINE_JAR } from '@shared/config'
import type { EngineStatusView } from '@shared/engine'

import { createEngineRuntime, pickFreePort } from './runtime'
import type { EngineHandle } from './sidecar'
import type { SpawnEngineOptions } from './spawn'

vi.mock('./spawn', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./spawn')>()
  return {
    ...actual,
    verifyJar: vi.fn().mockResolvedValue({ ok: true, reason: null })
  }
})

const jarPath = resolve('resources', 'engine', ENGINE_JAR)
const hasJar = existsSync(jarPath)

describe('createEngineRuntime pre-flight', () => {
  it('refuses to start when the machine has no usable Java, with an actionable reason', async () => {
    const views: EngineStatusView[] = []
    const runtime = createEngineRuntime({
      jarPath: 'C:\\nowhere\\missing.jar', // Never hashed: the Java probe refuses first.
      rootDir: resolve('target', 'runtime-test-rootdir'),
      javaProbe: async () => ({
        ok: false,
        path: null,
        major: null,
        reason: 'no Java 17+ found (java: spawn java ENOENT)'
      }),
      onStatus: (view) => views.push(view)
    })

    await expect(runtime.start()).resolves.toBe(false)
    const failed = views.at(-1)
    expect(failed?.status).toBe('failed')
    expect(failed?.reason).toContain('engine launch refused')
    expect(failed?.reason).toContain('no Java 17+ found')
    expect(failed?.selfTest).toBe('failed')
  })

  it('passes the probed Java binary down to the spawn', async () => {
    if (!hasJar) return // Needs the pinned jar; the probe itself is covered in java.test.ts.
    const spawned: SpawnEngineOptions[] = []
    const runtime = createEngineRuntime({
      jarPath,
      rootDir: resolve('target', 'runtime-test-rootdir'),
      javaProbe: async () => ({ ok: true, path: '/opt/jdk/bin/java', major: 21, reason: null }),
      pickPort: async () => 45_999,
      listOrphanEngines: async () => [],
      killTreeImpl: async () => undefined,
      spawnImpl: async (options) => {
        spawned.push(options)
        const handle: EngineHandle = {
          pid: 4242,
          waitForExit: () => new Promise<number | null>(() => undefined)
        }
        return handle
      },
      sleep: async () => undefined,
      readyTimeoutMs: 0 // No attempt can become ready; we only assert what was spawned.
    })

    await expect(runtime.start()).resolves.toBe(false)
    expect(spawned.length).toBeGreaterThanOrEqual(1)
    expect(spawned[0]?.javaPath).toBe('/opt/jdk/bin/java')
    expect(spawned[0]?.jarPath).toBe(jarPath)
  })

  it('cleans up engine JVMs orphaned by a crashed instance before spawning', async () => {
    if (!hasJar) return
    const killed: number[] = []
    const logged: string[] = []
    const runtime = createEngineRuntime({
      jarPath,
      rootDir: resolve('target', 'runtime-test-rootdir'),
      javaProbe: async () => ({ ok: true, path: 'java', major: 21, reason: null }),
      pickPort: async () => 45_997,
      listOrphanEngines: async () => [111, 222],
      killTreeImpl: async (pid) => {
        killed.push(pid)
      },
      spawnImpl: async () => ({
        pid: 4244,
        waitForExit: () => new Promise<number | null>(() => undefined)
      }),
      sleep: async () => undefined,
      readyTimeoutMs: 0,
      onLog: (line) => logged.push(line)
    })

    await expect(runtime.start()).resolves.toBe(false)
    // The orphans go first; anything killed after is the failed spawn's own tree.
    expect(killed.slice(0, 2)).toEqual([111, 222])
    expect(logged.some((line) => line.includes('cleaned up orphaned engine process 111'))).toBe(true)
  })

  it('appends the JVM error line that explains a failed launch', async () => {
    if (!hasJar) return // The engine output only exists once a spawn happened.
    const views: EngineStatusView[] = []
    const runtime = createEngineRuntime({
      jarPath,
      rootDir: resolve('target', 'runtime-test-rootdir'),
      javaProbe: async () => ({ ok: true, path: 'java', major: 17, reason: null }),
      pickPort: async () => 45_998,
      listOrphanEngines: async () => [],
      killTreeImpl: async () => undefined,
      spawnImpl: async (options) => {
        // A JVM that dies the way an old JDK dies: the line lands in the ring, then it exits.
        options.onLine?.(
          'Error: LinkageError occurred while loading main class org.suwayom.tachidesk.MainKt',
          'err'
        )
        options.onLine?.(
          'java.lang.UnsupportedClassVersionError: MainKt has been compiled by a more recent version of the Java Runtime (class file 65.0), this version of the Java Runtime only recognizes class files up to 52.0',
          'err'
        )
        return {
          pid: 4243,
          waitForExit: async () => 1
        }
      },
      maxRestarts: 0,
      sleep: async () => undefined,
      onStatus: (view) => views.push(view)
    })

    await expect(runtime.start()).resolves.toBe(false)
    const failed = views.at(-1)
    expect(failed?.status).toBe('failed')
    expect(failed?.reason).toContain('UnsupportedClassVersionError')
  })
})

describe('pickFreePort', () => {
  it('allocates a loopback port the caller can bind', async () => {
    const port = await pickFreePort()
    expect(port).toBeGreaterThan(0)
    expect(port).toBeLessThan(65_536)
  })
})
