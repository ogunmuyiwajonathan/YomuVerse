import { randomBytes } from 'node:crypto'
import { readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

/**
 * Safe-at-rest `server.conf` (SYS-02, D-15).
 *
 * The engine writes its config to `<rootDir>/server.conf` **with the credentials in plaintext**.
 * YomuVerse therefore never lets the real per-launch credentials reach disk:
 *
 *  1. before every launch, the file is rewritten with loopback binding, `BASIC_AUTH`, and a
 *     throwaway username/password that authenticates nothing the app uses;
 *  2. the real credentials are passed as `-D` flags only (see `buildEngineArgs`), which override
 *     the file and live in process memory;
 *  3. after the engine is ready the self-test proves the real credentials are enforced.
 *
 * Unknown keys are preserved: the engine owns this file too, and dropping a key it needs would
 * silently change behaviour that has nothing to do with auth.
 *
 * **Keys are `server.`-prefixed.** The engine's `server.conf` uses fully-qualified names
 * (`server.ip`, `server.authMode`, ...) — the same names the `-Dsuwayomi.tachidesk.config.server.*`
 * flags override. Writing bare `ip = ...` is silently ignored and the engine then regenerates its
 * default file, which is `server.ip = "0.0.0.0"` and `server.authMode = "NONE"`. That mistake was
 * caught by reading the file back after a real launch; `server-conf.test.ts`-style assertions on
 * the merged text alone cannot catch it, so the integration test asserts the on-disk file too.
 */

export interface EngineCredentials {
  readonly username: string
  readonly password: string
}

/** A fresh throwaway pair. Never the real credentials, never reused between launches. */
export function throwawayCredentials(): EngineCredentials {
  return {
    username: 'yomu',
    password: randomBytes(24).toString('base64url')
  }
}

/** Real per-launch credentials: longer, and only ever handed to the JVM as `-D` flags. */
export function launchCredentials(): EngineCredentials {
  return {
    username: 'yomu',
    password: randomBytes(32).toString('base64url')
  }
}

/** The key on an `a = b` / `a: b` line, or null for blanks, comments and section headers. */
export function configKeyOf(line: string): string | null {
  const trimmed = line.trim()
  if (trimmed.length === 0 || trimmed.startsWith('#') || trimmed.startsWith('//')) return null
  if (trimmed.startsWith('{') || trimmed.startsWith('}')) return null
  const match = /^([A-Za-z0-9_.-]+)\s*[=:]/u.exec(trimmed)
  return match ? match[1].toLowerCase() : null
}

/**
 * Merge the safe-at-rest values into an existing `server.conf` body.
 *
 * Owned keys are replaced (and duplicates collapsed), unknown lines are kept in place, and
 * missing owned keys are appended. Pure, so the exact output is unit-testable.
 */
export function mergeServerConf(
  existing: string,
  port: number,
  credentials: EngineCredentials,
  downloadsPath?: string | null,
  maxSourcesInParallel?: number
): string {
  // The engine's keys are camelCase; `configKeyOf` lowercases what it reads, so ownership is
  // matched case-insensitively. Getting this wrong leaves the OLD password in the file next to
  // the new one, which is exactly the leak this module exists to prevent.
  const entries: Array<[string, string]> = [
    ['server.ip', '"127.0.0.1"'],
    ['server.port', String(port)],
    ['server.authMode', '"BASIC_AUTH"'],
    ['server.authUsername', `"${credentials.username}"`],
    ['server.authPassword', `"${credentials.password}"`],
    ['server.webUIEnabled', 'false'],
    ['server.initialOpenInBrowserEnabled', 'false'],
    ['server.systemTrayEnabled', 'false'],
    ['server.kcefEnabled', 'false']
  ]
  // FR-DATA-01/02: when the app has a Downloads folder, the engine must write there too. The
  // engine accepts forward slashes on Windows, and they avoid HOCON escaping surprises.
  if (downloadsPath !== undefined && downloadsPath !== null) {
    entries.push(['server.downloadsPath', JSON.stringify(downloadsPath.replace(/\\/gu, '/'))])
  }
  // Owner ask 2026-11-27: a real throughput knob, written as an owned key so the engine cannot
  // regenerate its default 6 underneath us. This is sources in parallel, NOT the app's stored
  // 1..8 maxConcurrent preference (D-99), which does not reconfigure the JVM.
  if (Number.isInteger(maxSourcesInParallel) && maxSourcesInParallel! >= 1 && maxSourcesInParallel! <= 20) {
    entries.push(['server.maxSourcesInParallel', String(maxSourcesInParallel)])
  }
  const owned = new Set(entries.map(([key]) => key.toLowerCase()))

  const lines = existing.length > 0 ? existing.split(/\r?\n/u) : []
  const kept: string[] = []
  for (const line of lines) {
    const key = configKeyOf(line)
    if (key !== null && owned.has(key)) continue
    kept.push(line)
  }

  // Drop trailing blank lines so the appended block starts cleanly.
  while (kept.length > 0 && kept[kept.length - 1].trim() === '') kept.pop()
  if (kept.length > 0) kept.push('')
  for (const [key, value] of entries) kept.push(`${key} = ${value}`)

  return `${kept.join('\n')}\n`
}

export function serverConfPath(rootDir: string): string {
  return join(rootDir, 'server.conf')
}

/**
 * Rewrite `<rootDir>/server.conf` with safe-at-rest values, atomically.
 *
 * A crash mid-write must not leave a truncated config: the engine reads this file at boot, and a
 * half-written one would fail the launch in a way that looks like an engine bug.
 */
export async function writeSafeAtRestConfig(
  rootDir: string,
  port: number,
  credentials: EngineCredentials,
  downloadsPath?: string | null,
  maxSourcesInParallel?: number
): Promise<void> {
  const path = serverConfPath(rootDir)

  let existing = ''
  try {
    existing = await readFile(path, 'utf8')
  } catch {
    // First launch: the engine has not written it yet.
  }

  const body = mergeServerConf(existing, port, credentials, downloadsPath, maxSourcesInParallel)
  const temp = `${path}.tmp`
  await writeFile(temp, body, 'utf8')
  await rename(temp, path)
}
