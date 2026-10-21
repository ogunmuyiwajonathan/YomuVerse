/**
 * Loopback-only auth injection (Stage 1b, D-01).
 *
 * The engine proxies pages and covers, so the renderer has to load images straight from
 * `http://127.0.0.1:<port>/api/v1/...` (SYS-06a). An `<img>` tag cannot carry an
 * `Authorization` header, and the engine demands the per-launch credentials (SYS-02) — so
 * Chromium's `onBeforeSendHeaders` adds the header on the way out.
 *
 * The rule is deliberately narrow: the header is added **only** to requests aimed at the engine's
 * own origin (loopback + the live port). Every other request — a remote cover host, the index of
 * an extension repo, the app's own assets — is left exactly as it was. The credential is a live
 * secret, and the CSP already restricts `img-src` to the loopback origin; this is the second,
 * independent lock on the same door.
 */

export interface EngineAuthTarget {
  /** The engine's live port. It changes on every restart, so it is read, never cached. */
  readonly port: number
  readonly username: string
  readonly password: string
}

export interface RequestDetails {
  readonly url: string
  readonly requestHeaders: Record<string, string>
}

/** The slice of Electron's `webRequest` this module needs. */
export interface WebRequestLike {
  onBeforeSendHeaders(
    filter: { urls: string[] },
    listener: (
      details: RequestDetails,
      callback: (response: { requestHeaders?: Record<string, string> }) => void
    ) => void
  ): void
}

/** True only for the engine's own origin: loopback host **and** the live port. */
export function isEngineUrl(url: string, port: number): boolean {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return false
  }
  return (
    parsed.protocol === 'http:' && parsed.hostname === '127.0.0.1' && parsed.port === String(port)
  )
}

export function engineAuthHeader(target: EngineAuthTarget): string {
  const raw = `${target.username}:${target.password}`
  return `Basic ${Buffer.from(raw, 'utf8').toString('base64')}`
}

/**
 * Install the injector. `getTarget` is called per request, so a restart (new port) is picked up
 * without reinstalling anything.
 */
export function installEngineAuthHeaders(
  webRequest: WebRequestLike,
  getTarget: () => EngineAuthTarget | null
): void {
  // The filter keeps Chromium from waking this handler for anything that is not loopback; the
  // callback then checks the exact origin. Both, because the filter is a coarse first pass.
  webRequest.onBeforeSendHeaders({ urls: ['http://127.0.0.1/*'] }, (details, callback) => {
    const target = getTarget()
    if (target === null || !isEngineUrl(details.url, target.port)) {
      callback({ requestHeaders: details.requestHeaders })
      return
    }

    // Chromium lower-cases request header names. Drop any existing spelling first, or the
    // request would carry the credential twice.
    const headers: Record<string, string> = {}
    for (const [name, value] of Object.entries(details.requestHeaders)) {
      if (name.toLowerCase() !== 'authorization') headers[name] = value
    }
    headers['authorization'] = engineAuthHeader(target)
    callback({ requestHeaders: headers })
  })
}
