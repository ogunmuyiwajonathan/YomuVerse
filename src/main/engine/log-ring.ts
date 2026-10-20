/**
 * The engine's recent output, kept in memory for the error screen (D-27, SYS-09).
 *
 * A dying engine is exactly when its log is most useful and exactly when the folder is least
 * useful to the user — so the last 50 lines are kept here and shown in-app. Two deliberate
 * properties:
 *
 * - **The launch password never appears.** The engine echoes its merged config, and the log is
 *   rendered in the renderer; scrubbing here means a password cannot reach the window or a
 *   screenshot even if the engine starts logging it.
 * - **Bounded in both directions.** At most `limit` lines, each at most 2000 characters, so a
 *   pathological run cannot grow the main process's memory or freeze the panel.
 */

export interface LogRing {
  /** Append one complete line, keeping only the most recent `limit`. */
  push(line: string): void
  /** A copy, oldest first. Mutating it does not touch the ring. */
  lines(): string[]
}

export interface LogRingOptions {
  /** Lines retained. Default 50, the number D-27 names. */
  readonly limit?: number
  /** Values to scrub. Short values are ignored so a 1–2 character secret cannot mangle the log. */
  readonly secrets?: readonly string[]
}

const DEFAULT_LIMIT = 50
const MAX_LINE_LENGTH = 2_000
const MIN_SECRET_LENGTH = 8
const REDACTED = '[redacted]'

export function createLogRing(options: LogRingOptions = {}): LogRing {
  const limit = Number.isFinite(options.limit)
    ? Math.max(1, Math.floor(options.limit ?? DEFAULT_LIMIT))
    : DEFAULT_LIMIT
  const secrets = (options.secrets ?? []).filter((secret) => secret.length >= MIN_SECRET_LENGTH)
  const entries: string[] = []

  const prepare = (line: string): string => {
    let out = line
    for (const secret of secrets) out = out.split(secret).join(REDACTED)
    return out.length > MAX_LINE_LENGTH ? `${out.slice(0, MAX_LINE_LENGTH)}…` : out
  }

  return {
    push(line) {
      if (entries.length === limit) entries.shift()
      entries.push(prepare(line))
    },
    lines() {
      return [...entries]
    }
  }
}
