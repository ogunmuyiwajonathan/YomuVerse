import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { ENGINE_JAR, ENGINE_VERSION } from '@shared/config'

import { launchCredentials, serverConfPath } from './engine-config'
import { isLoopbackAddress, listWindowsListeners } from './self-test'
import { createEngineRuntime, postGraphql } from './runtime'

/**
 * Real-engine integration test (Stage 1a VERIFY).
 *
 * Skipped unless `YOMU_ENGINE_INTEGRATION=1`, because it starts a 174 MB JVM and takes ~15 s.
 * It is the same set of claims the fake-engine tests made, but against the actual pinned jar:
 * ready + self-test passed + 401 unauthenticated + loopback-only + a real query + clean kill.
 *
 * Run it with PowerShell:
 *   $env:YOMU_ENGINE_INTEGRATION='1'; npx vitest run src/main/engine/engine.integration.test.ts
 */

const enabled = process.env['YOMU_ENGINE_INTEGRATION'] === '1'
const jarPath = resolve('resources', 'engine', ENGINE_JAR)
const hasJar = existsSync(jarPath)

const cleanup: string[] = []

afterEach(async () => {
  while (cleanup.length > 0) {
    const dir = cleanup.pop()
    if (dir) await rm(dir, { recursive: true, force: true })
  }
})

const isAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

describe.skipIf(!enabled || !hasJar)('real Suwayomi engine', () => {
  it(
    'starts, enforces auth, binds loopback, answers a real query and dies cleanly',
    async () => {
      const rootDir = await mkdtemp(join(tmpdir(), 'yomu-engine-it-'))
      cleanup.push(rootDir)

      const credentials = launchCredentials()
      const log: string[] = []
      const runtime = createEngineRuntime({
        jarPath,
        rootDir,
        credentials,
        readyTimeoutMs: 90_000,
        maxRestarts: 0,
        onLog: (line) => {
          log.push(line)
          if (log.length > 60) log.shift()
        }
      })

      try {
        const ready = await runtime.start()
        expect(ready, `engine did not start:\n${log.join('\n')}`).toBe(true)

        const status = runtime.status()
        expect(status.status).toBe('ready')
        expect(status.selfTest).toBe('passed')
        expect(status.engineVersion).toBe(ENGINE_VERSION)
        expect(status.port).toBeGreaterThan(0)

        const port = status.port as number

        // SYS-02: unauthenticated is rejected.
        const unauth = await postGraphql(fetch, port, '{ aboutServer { name } }')
        expect(unauth.status).toBe(401)

        // D-15: the file on disk holds a *throwaway*, not the live credential. This exact
        // assertion is what caught the first implementation writing the real password to disk.
        const conf = await readFile(serverConfPath(rootDir), 'utf8')
        const fileUser = /^server\.authUsername = "?([^"\r\n]+)"?/mu.exec(conf)?.[1] ?? null
        const filePass = /^server\.authPassword = "?([^"\r\n]+)"?/mu.exec(conf)?.[1] ?? null
        expect(conf).toContain('server.ip = "127.0.0.1"')
        expect(conf).toContain('server.authMode = "BASIC_AUTH"')
        expect(filePass, 'server.conf has no authPassword').not.toBeNull()
        expect(filePass).not.toBe(credentials.password)
        if (fileUser && filePass) {
          const withFileCreds = await postGraphql(fetch, port, '{ aboutServer { name } }', {
            username: fileUser,
            password: filePass
          })
          expect(withFileCreds.status, 'the on-disk password must not authenticate').toBe(401)
        }

        // SYS-02: loopback only, and the listening pid is a real process.
        const listeners = await listWindowsListeners(port)
        expect(listeners.length).toBeGreaterThan(0)
        for (const listener of listeners) {
          expect(isLoopbackAddress(listener.address)).toBe(true)
        }
        const socketOwners = listeners.map((listener) => listener.pid).filter((pid): pid is number => pid !== null)
        expect(socketOwners.length).toBeGreaterThan(0)

        // A real authenticated query, not just a ping.
        const extensions = await postGraphql(fetch, port, '{ extensions { totalCount } }', credentials)
        expect(extensions.status).toBe(200)
        expect(extensions.body).toMatchObject({ data: { extensions: { totalCount: expect.any(Number) } } })

        await runtime.stop()

        // SYS-04: nothing survives the stop — not the shim pid, not the socket owner.
        const deadline = Date.now() + 10_000
        while (Date.now() < deadline && (await listWindowsListeners(port)).length > 0) {
          await new Promise((resolvePromise) => setTimeout(resolvePromise, 250))
        }
        expect(await listWindowsListeners(port)).toEqual([])
        for (const pid of socketOwners) {
          expect(isAlive(pid), `pid ${pid} outlived the engine stop`).toBe(false)
        }
      } finally {
        await runtime.stop()
      }
    },
    180_000
  )
})
