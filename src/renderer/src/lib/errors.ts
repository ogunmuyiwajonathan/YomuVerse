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

export type FailureKind =
  | 'engine'
  | 'offline'
  | 'source'
  | 'timeout'
  | 'not_found'
  | 'bug'
  | 'unknown'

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
const NOT_FOUND = /not found|404|no longer (?:available|listed)|isn’t available|isn't available/i
/** `settings.json` lists repos but the engine would not accept any of them (SYS-11). */
const REPOS = /repos_unreachable/i
/**
 * The engine rejected our own query. That is never the owner's fault and never something a
 * network change fixes, so it gets its own sentence instead of the generic fallback: the raw
 * text ("engine GraphQL error: Validation error (FieldsConflict)…") is for the log only.
 */
const UPSTREAM_HOST_ONLY = /^(?:Error:\s*)?engine GraphQL error:\s*[a-z0-9-]+(?:\.[a-z0-9-]+)+\s*$/i

const GRAPHQL =
  /engine graphql error|graphql error|validation error|FieldsConflict|FieldUndefined|FieldNotFound|syntax error|Cannot query field/i

/**
 * A loopback address with a port. A failure against one of these is our own engine being down;
 * anything else that refuses a connection is the outside world failing.
 */
const LOOPBACK = /(?:127\.0\.0\.1|localhost|\[::1\]):\d+/i

/**
 * The engine reports an outside fetch by re-throwing the source library's Java exception inside
 * the same `engine GraphQL error:` wrapper it uses for our own bad queries. The wrapper alone is
 * therefore not a verdict - the cause inside it is. These markers all mean the request left the
 * app and never came back.
 *
 * Captured live on 2026-10-26 with the SOCKS proxy down:
 *   engine GraphQL error: java.io.IOException: Connection refused: getsockopt
 */
const UPSTREAM_TRANSPORT =
  /java\.net\.|java\.io\.(?:IOException|UncheckedIOException)|SocksSocketImpl|getsockopt|UnknownHostException|SocketException|ConnectException|NoRouteToHostException|SSLHandshakeException|SSLException|Connection refused|Connection reset|Network is unreachable|Read timed out|connect timed out|Failed to connect|Could not resolve host|Name or service not known|No such host is known|nodename nor servname|Temporary failure in name resolution|ENETUNREACH|EHOSTUNREACH|ENETDOWN|ERR_NAME_NOT_RESOLVED|Network is down/i

/**
 * The source site answered, but with an error of its own. The internet is fine, so this must not
 * tell the owner to check their connection.
 */
const UPSTREAM_HTTP = /HTTP(?: error)? (?:4\d\d|5\d\d)|response code (?:4\d\d|5\d\d)|status (?:code )?(?:4\d\d|5\d\d)/i

/**
 * An extension install whose jar 404s on the repo (old versions are retired — seen live on
 * 2026-11-24 installing Asura Scans). The engine wraps it in the same GraphQL error it uses for
 * our own bad queries, so this must be classified before GRAPHQL or the owner is told it is our
 * bug. Retrying the same install cannot help; the repo has to be refreshed or replaced.
 */
const EXTENSION_INSTALL = /\/updateExtension\)[\s\S]*?(?:404|410|no longer available)/i

function textOf(cause: unknown): string {
  if (typeof cause === 'string') return cause
  if (cause instanceof Error) return `${cause.name}: ${cause.message}`
  if (cause !== null && typeof cause === 'object' && 'message' in cause) {
    return String((cause as { message: unknown }).message)
  }
  return String(cause ?? '')
}

/**
 * Windows is the authority on "there is no connection". When it says so, no message pattern may
 * overrule it: the engine wraps an offline source fetch in the same `engine GraphQL error:` prefix
 * it uses for its own bugs, which used to make Details say "Something went wrong on our side"
 * while Browse correctly said "No Internet Connection" (owner scope 2026-11-04).
 *
 * `navigator` is absent under the Node test runner; treat that as online.
 */
function browserIsOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false
}

const OFFLINE_FAILURE: FriendlyFailure = {
  kind: 'offline',
  title: 'No Internet Connection',
  message: 'It looks like you’re offline. Check your internet connection and try again.',
  retry: true
}

export function describeFailure(cause: unknown): FriendlyFailure {
  const text = textOf(cause)

  // Checked before the engine/offline rules: a repo that could not be loaded is not a dead
  // engine, and the owner needs to know the list is still saved.
  if (REPOS.test(text)) {
    return {
      kind: 'offline',
      title: 'Your saved sources couldn’t be loaded',
      message: 'They are still saved. Check your internet connection, then try again.',
      retry: true
    }
  }

  // Offline wins over every wording rule, including the GraphQL wrapper and a timeout: while the
  // machine has no connection, a failure that left the app is never "our bug" and never the
  // site's fault.
  if (browserIsOffline()) return OFFLINE_FAILURE

  /**
   * Where did it fail? This is decided before any wording rule, because the engine puts the same
   * `engine GraphQL error:` prefix on three completely different things: our own invalid query,
   * the source site answering with an error, and the network failing. The old order called all
   * three "a bug in YomuVerse" - the owner saw exactly that on Browse while the proxy was down.
   */
  if (/ECONNREFUSED|ECONNRESET|EPIPE/i.test(text) && LOOPBACK.test(text)) {
    return {
      kind: 'engine',
      title: 'YomuVerse is still starting up',
      message: 'This usually takes a few seconds. Try again.',
      retry: true
    }
  }

  if (EXTENSION_INSTALL.test(text)) {
    return {
      kind: 'not_found',
      title: 'That extension isn’t available',
      message: 'The repo no longer has that version. Refresh the repo or add a current one.',
      retry: false
    }
  }

  if (UPSTREAM_HTTP.test(text)) {
    return {
      kind: 'source',
      title: 'The site is having trouble',
      message: 'It answered with an error. Try again in a minute.',
      retry: true
    }
  }

  if (UPSTREAM_TRANSPORT.test(text)) {
    return OFFLINE_FAILURE
  }

  /**
   * The engine's GraphQL layer drops the exception class from a DNS failure and leaves only the
   * host it could not resolve: `engine GraphQL error: asurascans.com`. Captured live on Details
   * with Wi-Fi off, 2026-11-05. A message that is nothing but a host cannot be a YomuVerse bug.
   */
  if (UPSTREAM_HOST_ONLY.test(text)) {
    return OFFLINE_FAILURE
  }

  if (OFFLINE.test(text)) {
    return OFFLINE_FAILURE
  }

  /**
   * A timeout is decided before the GraphQL wrapper: the engine's own fetch timing out arrives as
   * `engine GraphQL error: … timeout`, and that used to be read as a YomuVerse bug.
   */
  if (TIMEOUT.test(text)) {
    return {
      kind: 'timeout',
      title: 'This is taking longer than usual',
      message: 'The site didn’t answer in time. Check your connection and try again.',
      retry: true
    }
  }

  if (GRAPHQL.test(text)) {
    return {
      kind: 'bug',
      title: 'Something went wrong on our side',
      message: 'It’s not something you did. Try again.',
      retry: true
    }
  }

  if (ENGINE.test(text)) {
    return {
      kind: 'engine',
      title: 'YomuVerse is still starting up',
      message: 'This usually takes a few seconds. Try again.',
      retry: true
    }
  }

  if (NOT_FOUND.test(text)) {
    return {
      kind: 'not_found',
      title: 'This title isn’t available anymore',
      message: 'The site doesn’t list it now. Try another title or source.',
      retry: false
    }
  }

  // Online and unrecognised: that is on us, not the owner (owner scope 2026-11-04).
  return {
    kind: 'bug',
    title: 'Something went wrong on our side',
    message: 'It’s not something you did. Try again.',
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
