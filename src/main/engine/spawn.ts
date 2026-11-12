import { spawn as spawnProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { totalmem } from 'node:os'

import { ENGINE_MAX_HEAP_MB, ENGINE_SHA256, ENGINE_SIZE_BYTES } from '@shared/config'
import type { EngineHandle } from './sidecar'
import type { EngineCredentials } from './engine-config'

/**
 * The mechanism half of the sidecar (SYS-01..04, SYS-09, SYS-14).
 *
 * `sidecar.ts` is the policy (retry, timeout, restart budget); this module is what actually
 * starts the pinned jar. The launch flags are the ones verified in the Stage 1a spike
 * (`docs/engine-api-notes.md` §2) — in particular `kcefEnabled=false` (otherwise the engine
 * downloads a 268 MB CEF runtime on first boot), `systemTrayEnabled=false` (we own the tray) and
 * `webUIEnabled=false`.
 */

export interface SpawnEngineOptions {
  readonly port: number
  readonly maxHeapMb: number
  readonly jarPath: string
  readonly rootDir: string
  readonly credentials: EngineCredentials
  /** `java` from PATH by default; a bundled runtime will pass an absolute path here. */
  readonly javaPath?: string
  /** Called for every complete stdout/stderr line, for logs and error reasons (SYS-09). */
  readonly onLine?: (line: string, stream: 'out' | 'err') => void
}

/** Forward slashes: the engine parses `rootDir` as a path and Windows backslashes are fragile. */
export function toEnginePath(path: string): string {
  return path.replace(/\\/gu, '/')
}

/**
 * The exact argument list, as a pure function so it can be asserted without spawning Java.
 *
 * Real credentials live only here, in process memory, and are passed as `-D` overrides. The
 * on-disk `server.conf` holds throwaways (see `engine-config.ts`).
 */
export function buildEngineArgs(options: SpawnEngineOptions): string[] {
  const config = 'suwayomi.tachidesk.config.server'
  return [
    `-Xmx${options.maxHeapMb}m`,
    `-D${config}.rootDir=${toEnginePath(options.rootDir)}`,
    `-D${config}.ip=127.0.0.1`,
    `-D${config}.port=${options.port}`,
    `-D${config}.authMode=BASIC_AUTH`,
    `-D${config}.authUsername=${options.credentials.username}`,
    `-D${config}.authPassword=${options.credentials.password}`,
    `-D${config}.webUIEnabled=false`,
    `-D${config}.initialOpenInBrowserEnabled=false`,
    `-D${config}.systemTrayEnabled=false`,
    `-D${config}.kcefEnabled=false`,
    `-D${config}.debugLogsEnabled=true`,
    '-jar',
    options.jarPath
  ]
}

/**
 * Compute a safe JVM heap size based on total system memory, capped at ENGINE_MAX_HEAP_MB.
 *
 * On low-RAM laptops (2 GB or less), requesting 1 GB can cause OOM kills or heavy swapping.
 * Use at most 25 % of total RAM, never below 256 MB, never above the ceiling.
 */
export function computeHeapMb(totalMemMb: number): number {
  const quarter = Math.floor(totalMemMb / 4)
  return Math.min(ENGINE_MAX_HEAP_MB, Math.max(256, quarter))
}

/** Heap size for this machine, computed once at module load. */
export const DEFAULT_HEAP_MB = computeHeapMb(totalmem() / (1024 * 1024))

export interface JarCheck {
  readonly ok: boolean
  readonly reason: string | null
}

const verified = new Map<string, { size: number; mtimeMs: number; sha256: string }>()

async function hashFile(path: string): Promise<string> {
  const hash = createHash('sha256')
  await new Promise<void>((resolve, reject) => {
    const stream = createReadStream(path)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('error', reject)
    stream.on('end', () => resolve())
  })
  return hash.digest('hex')
}

/**
 * SYS-14: refuse to run an artifact that is not the pinned one.
 *
 * Size is checked before hashing (a truncated download fails in milliseconds instead of after
 * reading 174 MB), and a verified file is remembered per path+size+mtime so the up-to-three
 * restart attempts do not re-hash it.
 */
export async function verifyJar(jarPath: string): Promise<JarCheck> {
  try {
    const info = await stat(jarPath)
    if (info.size !== ENGINE_SIZE_BYTES) {
      return { ok: false, reason: `jar size ${info.size} != pinned ${ENGINE_SIZE_BYTES}` }
    }
    const cached = verified.get(jarPath)
    const sha = cached && cached.size === info.size && cached.mtimeMs === info.mtimeMs
      ? cached.sha256
      : await hashFile(jarPath)
    verified.set(jarPath, { size: info.size, mtimeMs: info.mtimeMs, sha256: sha })
    if (sha !== ENGINE_SHA256) {
      return { ok: false, reason: `jar hash ${sha} != pinned ${ENGINE_SHA256}` }
    }
    return { ok: true, reason: null }
  } catch (error) {
    return {
      ok: false,
      reason: `jar unreadable at ${jarPath}: ${error instanceof Error ? error.message : String(error)}`
    }
  }
}

/** Where the bundle lives: `resources/engine` in dev, `process.resourcesPath/engine` packaged. */
export function engineJarPath(resourcesDir: string, jarName: string): string {
  return join(resourcesDir, 'engine', jarName)
}

export async function spawnEngine(options: SpawnEngineOptions): Promise<EngineHandle> {
  const args = buildEngineArgs(options)

  const child = spawnProcess(options.javaPath ?? 'java', args, {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe']
  })

  // A spawn failure (no Java on PATH) surfaces asynchronously; without this the sidecar would
  // wait out the full 60 s readiness budget for a process that never existed.
  const spawnFailure = new Promise<never>((_resolve, reject) => {
    child.once('error', (error) => reject(error))
  })

  if (child.pid === undefined) {
    await spawnFailure
  }

  const tail: string[] = []
  const collect = (stream: 'out' | 'err') => (chunk: Buffer): void => {
    for (const line of chunk.toString('utf8').split(/\r?\n/u)) {
      if (line.length === 0) continue
      tail.push(line)
      if (tail.length > 40) tail.shift()
      options.onLine?.(line, stream)
    }
  }
  child.stdout?.on('data', collect('out'))
  child.stderr?.on('data', collect('err'))

  const exit = new Promise<number | null>((resolve) => {
    child.once('exit', (code) => resolve(code))
  })

  return {
    pid: child.pid ?? -1,
    waitForExit: () => exit
  }
}
