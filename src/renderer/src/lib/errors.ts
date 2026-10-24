/**
 * One translator for every failure a screen can meet (NFR-05, FR-UI-01).
 *
 * IPC cannot carry error classes, so by the time a failure reaches the renderer it is usually
 * `Error: Error invoking remote method 'extensions:list': Error: ...`. That string is for the
 * log, never for the owner. Screens pass the cause here and render the sentence this returns.
 *
 * Three states only, app-wide: loading (a visible spinner or skeleton), failure (plain English
 * plus Retry), success. A silently empty screen is a defect, not a state.
 */

export type FailureKind = 'engine' | 'offline' | 'timeout' | 'not_found' | 'bug' | 'unknown'

export interface FriendlyFailure {
  readonly kind: FailureKind
  readonly title: string
  readonly message: string
  /** Whether retrying the same action can plausibly succeed. */
  readonly retry: boolean
}

const ENGINE = /engine (is )?(not ready|not running|not reachable|stopped)|engine_unavailable|ECONNREFUSED|cannot reach the engine|connect ECONNREFUSED/i
const OFFLINE = /ENOTFOUND|EAI_AGAIN|getaddrinfo|ERR_INTERNET_DISCONNECTED|ERR_NETWORK_CHANGED|network is unreachable|no internet|fetch failed|ECONNRESET|socket hang up/i
const TIMEOUT = /timed out|timeout|AbortError|aborted/i
const NOT_FOUND = /not found|404/i
/** `settings.json` lists repos but the engine would not accept any of them (SYS-11). */
const REPOS = /repos_unreachable/i
/**
 * The engine rejected our own query. That is never the owner's fault and never something a
 * network change fixes, so it gets its own sentence instead of the generic fallback: the raw
 * text ("engine GraphQL error: Validation error (FieldsConflict)…") is for the log only.
 */
const GRAPHQL =
  /engine graphql error|graphql error|validation error|FieldsConflict|FieldUndefined|FieldNotFound|syntax error|Cannot query field/i

function textOf(cause: unknown): string {
  if (typeof cause === 'string') return cause
  if (cause instanceof Error) return `${cause.name}: ${cause.message}`
  if (cause !== null && typeof cause === 'object' && 'message' in cause) {
    return String((cause as { message: unknown }).message)
  }
  return String(cause ?? '')
}

export function describeFailure(cause: unknown): FriendlyFailure {
  const text = textOf(cause)

  // Checked before the engine/offline rules: a repo that could not be loaded is not a dead
  // engine, and the owner needs to know the list is still saved.
  if (REPOS.test(text)) {
    return {
      kind: 'offline',
      title: 'Your extension repos couldn’t be loaded',
      message: 'They are still saved. Check your internet connection, then try again.',
      retry: true
    }
  }

  if (GRAPHQL.test(text)) {
    return {
      kind: 'bug',
      title: 'The engine didn’t understand that request',
      message:
        'This is a bug in YomuVerse, not something you did. Retry, and report it if it persists.',
      retry: true
    }
  }

  if (ENGINE.test(text)) {
    return {
      kind: 'engine',
      title: 'The library engine isn’t ready',
      message: 'It may still be starting. Retry in a moment.',
      retry: true
    }
  }

  if (OFFLINE.test(text)) {
    return {
      kind: 'offline',
      title: 'No internet connection',
      message: 'Check your network connection and try again.',
      retry: true
    }
  }

  if (TIMEOUT.test(text)) {
    return {
      kind: 'timeout',
      title: 'That took too long',
      message: 'The engine may be busy with a big repo. Try again.',
      retry: true
    }
  }

  if (NOT_FOUND.test(text)) {
    return {
      kind: 'not_found',
      title: 'That isn’t available any more',
      message: 'The engine no longer lists it.',
      retry: false
    }
  }

  return {
    kind: 'unknown',
    title: 'Something went wrong',
    message: 'The action didn’t finish. Try again.',
    retry: true
  }
}

/**
 * Keeps the technical detail for the log (FR-ABOUT-02 View Logs) while the screen shows the
 * translated sentence. Never call this without also rendering `describeFailure(cause)`.
 */
export function reportFailure(context: string, cause: unknown): void {
  const detail = textOf(cause)
  console.error(`[${context}] ${detail}`)
  try {
    void window.api?.logError(context, detail)
  } catch {
    // Logging must never turn a recoverable failure into a crash.
  }
}
