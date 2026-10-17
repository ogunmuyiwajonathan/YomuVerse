import { appendFileSync, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Rotating log writer (Stage 1b "Done when": rotating logs, max 5 x 2 MB, in the Data folder).
 *
 * Deliberately dependency-free and synchronous: it runs in main during startup and shutdown,
 * when an async logger can lose its last lines. Writes are small and infrequent (engine status,
 * lifecycle events), so a blocking append is the right trade.
 *
 * Layout — `app.log` is the current file, `app.1.log` the most recently rotated, and so on.
 * `maxFiles` counts the current file, so the default 5 keeps exactly 5 x 2 MB on disk.
 */

export type LogLevel = 'INFO' | 'ERROR'

export interface RotatingLoggerOptions {
  /** Directory to log into (the Data folder). Created when missing. */
  dir: string
  fileName?: string
  /** Rotate once the current file would exceed this. Default 2 MB. */
  maxBytes?: number
  /** Total files kept, including the current one. Default 5. */
  maxFiles?: number
  /** Injected clock, so tests get deterministic timestamps. */
  now?: () => Date
}

export interface RotatingLogger {
  info(message: string): void
  error(message: string): void
  log(level: LogLevel, message: string): void
  /** Absolute path of the current log file. */
  file(): string
  /** Existing files, oldest first. Used by diagnostics and tests. */
  files(): string[]
}

function stamp(date: Date): string {
  const p = (n: number, width = 2): string => String(n).padStart(width, '0')
  return (
    `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())} ` +
    `${p(date.getHours())}:${p(date.getMinutes())}:${p(date.getSeconds())}.${p(date.getMilliseconds(), 3)}`
  )
}

export function createRotatingLogger(options: RotatingLoggerOptions): RotatingLogger {
  const base = options.fileName ?? 'app.log'
  const maxBytes = options.maxBytes ?? 2 * 1024 * 1024
  const maxFiles = Math.max(1, options.maxFiles ?? 5)
  const now = options.now ?? ((): Date => new Date())

  const current = join(options.dir, base)
  const rotated = (index: number): string =>
    join(options.dir, base.replace(/\.log$/i, '') + `.${index}.log`)

  /** Size of the current file, tracked in memory after the first read. */
  let size = -1

  const sizeOf = (): number => {
    if (size >= 0) return size
    try {
      size = statSync(current).size
    } catch {
      size = 0
    }
    return size
  }

  const rotate = (): void => {
    // Drop the oldest, then shift every rotated file up one slot.
    for (let i = maxFiles - 1; i >= 1; i--) {
      const from = i === 1 ? current : rotated(i - 1)
      const to = rotated(i)
      if (!existsSync(from)) continue
      if (i === maxFiles - 1 && existsSync(to)) rmSync(to, { force: true })
      try {
        renameSync(from, to)
      } catch {
        // A locked file must never take the app down; the next write tries again.
      }
    }
    size = 0
  }

  const write = (level: LogLevel, message: string): void => {
    const line = `${stamp(now())} [${level}] ${message}\n`
    const bytes = Buffer.byteLength(line, 'utf8')
    try {
      mkdirSync(options.dir, { recursive: true })
      if (sizeOf() + bytes > maxBytes) rotate()
      appendFileSync(current, line, 'utf8')
      size = sizeOf() + bytes
    } catch {
      // Logging must never crash the app.
    }
  }

  return {
    info: (message: string): void => write('INFO', message),
    error: (message: string): void => write('ERROR', message),
    log: (level: LogLevel, message: string): void => write(level, message),
    file: (): string => current,
    files: (): string[] => {
      const found: string[] = []
      for (let i = maxFiles - 1; i >= 1; i--) {
        const candidate = rotated(i)
        if (existsSync(candidate)) found.push(candidate)
      }
      if (existsSync(current)) found.push(current)
      return found
    }
  }
}
