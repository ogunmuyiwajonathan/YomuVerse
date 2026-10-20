import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

/**
 * Post-start security self-test (SYS-02, D-15).
 *
 * Two claims must be true before the app is allowed to talk to the engine:
 *
 *  1. **Auth is enforced** — an unauthenticated GraphQL request is rejected with 401. A 200 here
 *     means the engine came up with auth off, and every loopback process could read the user's
 *     library.
 *  2. **The port is loopback-only** — every listening socket on that port is on 127.0.0.1 / ::1.
 *     A 0.0.0.0 binding would expose the engine to the LAN.
 *
 * If either check fails the caller kills the engine and surfaces an error (never continue in a
 * known-unsafe state). Parsing is pure so it can be tested without a running engine.
 */

export interface Listener {
  readonly address: string
  /** Owning process, when the platform reports it. */
  readonly pid: number | null
}

export interface SelfTestDeps {
  readonly port: number
  /** One unauthenticated GraphQL POST; resolves with the HTTP status. */
  probeUnauthenticated(port: number): Promise<number>
  /** Listening sockets on the port. */
  listListeners(port: number): Promise<readonly Listener[]>
}

export interface SelfTestResult {
  readonly ok: boolean
  readonly failures: readonly string[]
}

/** `127.0.0.1`, `::1`, `[::1]`, `localhost`, or anything in 127.0.0.0/8. */
export function isLoopbackAddress(address: string): boolean {
  const bare = address.replace(/^\[|\]$/gu, '').trim().toLowerCase()
  if (bare === 'localhost' || bare === '::1') return true
  return /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/u.test(bare)
}

const splitHostPort = (value: string): { address: string; port: number } | null => {
  // Windows: `127.0.0.1:4571`, `[::]:4571`, `[::1]:4571`
  const match = /^(.*):(\d+)$/u.exec(value)
  if (!match) return null
  return { address: match[1], port: Number(match[2]) }
}

/**
 * Parse `netstat -ano -p TCP` output for listeners on one port (Windows).
 *
 * POSIX `netstat -an` has a different column layout, so this is deliberately Windows-shaped and
 * returns an empty list when the output does not match — "cannot verify" is a failure, never a
 * pass.
 */
export function parseNetstatListeners(output: string, port: number): Listener[] {
  const listeners: Listener[] = []
  for (const raw of output.split(/\r?\n/u)) {
    const line = raw.trim()
    if (!/^TCP/iu.test(line)) continue
    const columns = line.split(/\s+/u)
    // TCP <local> <foreign> <state> <pid>
    if (columns.length < 4) continue
    const local = splitHostPort(columns[1] ?? '')
    if (!local || local.port !== port) continue
    const state = (columns[3] ?? '').toUpperCase()
    if (state !== 'LISTENING') continue
    const pidText = columns[4] ?? ''
    listeners.push({ address: local.address, pid: /^\d+$/u.test(pidText) ? Number(pidText) : null })
  }
  return listeners
}

const execFileAsync = promisify(execFile)

export async function listWindowsListeners(port: number): Promise<readonly Listener[]> {
  if (process.platform !== 'win32') {
    throw new Error(`listener inspection is only implemented for win32 (platform ${process.platform})`)
  }
  const { stdout } = await execFileAsync('netstat', ['-ano', '-p', 'TCP'], { windowsHide: true })
  return parseNetstatListeners(stdout, port)
}

export async function runSelfTest(deps: SelfTestDeps): Promise<SelfTestResult> {
  const failures: string[] = []

  try {
    const status = await deps.probeUnauthenticated(deps.port)
    if (status !== 401) {
      failures.push(`unauthenticated request returned ${status}, expected 401`)
    }
  } catch (error) {
    failures.push(
      `unauthenticated probe failed: ${error instanceof Error ? error.message : String(error)}`
    )
  }

  try {
    const listeners = await deps.listListeners(deps.port)
    if (listeners.length === 0) {
      failures.push(`no listening socket found on port ${deps.port}`)
    }
    for (const listener of listeners) {
      if (!isLoopbackAddress(listener.address)) {
        failures.push(`port ${deps.port} is listening on ${listener.address}, not loopback`)
      }
    }
  } catch (error) {
    failures.push(`listener inspection failed: ${error instanceof Error ? error.message : String(error)}`)
  }

  return { ok: failures.length === 0, failures }
}
