/**
 * FR-RDR-31 / FR-RDR-48: the per-page loading state.
 *
 * Every mounted page slot owns exactly one entry: it starts `loading`, ends `loaded` when its
 * `<img>` fires `load`, and becomes `failed` on `onError` or when the stall watchdog gives up.
 * A failure is always recoverable — the Retry chip bumps `attempt`, which re-keys the image so
 * the browser cannot serve the same broken response from cache.
 *
 * Pure and timestamp-driven so the watchdog can be tested with a fake clock.
 */

/** A page that never answers (server hanging, connection dropping silently) shows Retry after 15 s. */
export const PAGE_RETRY_DELAY_MS = 15_000

export type PageLoadStatus = 'loading' | 'loaded' | 'failed'

export interface PageLoadEntry {
  readonly status: PageLoadStatus
  /** `performance.now()` of the last status change; the watchdog measures from it. */
  readonly at: number
  /** 0 is the original URL; every retry adds one cache-busting attempt. */
  readonly attempt: number
  /** The one automatic retry for a failed request (FR-RDR-31) has been spent. */
  readonly retriedOnError: boolean
  /** The one automatic retry for a silent stall (FR-RDR-31) has been spent. */
  readonly retriedOnStall: boolean
}

export type PageLoadMap = Readonly<Record<string, PageLoadEntry>>

export const EMPTY_PAGE_LOAD: PageLoadMap = {}

/** Keep the retry bookkeeping across a status change; a fresh URL starts with both budgets. */
function carry(prev: PageLoadEntry | undefined): Pick<PageLoadEntry, 'retriedOnError' | 'retriedOnStall'> {
  return {
    retriedOnError: prev?.retriedOnError ?? false,
    retriedOnStall: prev?.retriedOnStall ?? false
  }
}

/** The slot mounted (or the chapter changed): expect an answer, remember when we started. */
export function pageLoadStart(map: PageLoadMap, url: string, now: number): PageLoadMap {
  const prev = map[url]
  if (prev && prev.status === 'loading') return map
  return { ...map, [url]: { status: 'loading', at: now, attempt: prev?.attempt ?? 0, ...carry(prev) } }
}

/** The image answered with bytes (regardless of whether the natural size was known yet). */
export function pageLoadMark(
  map: PageLoadMap,
  url: string,
  status: Extract<PageLoadStatus, 'loaded' | 'failed'>,
  now: number
): PageLoadMap {
  const prev = map[url]
  if (prev && prev.status === status) return map
  return { ...map, [url]: { status, at: now, attempt: prev?.attempt ?? 0, ...carry(prev) } }
}

/** A manual retry: back to `loading` on a fresh attempt, so the request bypasses a cached failure. */
export function pageLoadRetry(map: PageLoadMap, url: string, now: number): PageLoadMap {
  const prev = map[url]
  return {
    ...map,
    [url]: { status: 'loading', at: now, attempt: (prev?.attempt ?? 0) + 1, ...carry(prev) }
  }
}

export type PageLoadRetryKind = 'error' | 'stall'

/**
 * FR-RDR-31: the one automatic retry each page gets — once for a failed request and once for a
 * silent stall — before the Retry tile appears. `null` means that budget is spent, and the caller
 * marks the page failed instead. Only the failing page is retried, and a page that already
 * answered is never re-fetched by a late timer or a stale error event.
 */
export function pageLoadAutoRetry(
  map: PageLoadMap,
  url: string,
  now: number,
  kind: PageLoadRetryKind
): PageLoadMap | null {
  const prev = map[url]
  const spent = kind === 'error' ? prev?.retriedOnError : prev?.retriedOnStall
  if (spent) return null
  if (prev?.status === 'loaded') return null
  return {
    ...map,
    [url]: {
      status: 'loading',
      at: now,
      attempt: (prev?.attempt ?? 0) + 1,
      retriedOnError: prev?.retriedOnError ?? false,
      retriedOnStall: prev?.retriedOnStall ?? false,
      ...(kind === 'error' ? { retriedOnError: true } : { retriedOnStall: true })
    }
  }
}

/** The `src` a slot must request for its current attempt; attempt 0 is the untouched URL. */
export function pageLoadSrc(url: string, entry: PageLoadEntry | undefined): string {
  const attempt = entry?.attempt ?? 0
  if (attempt === 0) return url
  return `${url}${url.includes('?') ? '&' : '?'}yv_retry=${attempt}`
}

export function pageLoadFailed(map: PageLoadMap, url: string): boolean {
  return map[url]?.status === 'failed'
}

export function pageLoadLoaded(map: PageLoadMap, url: string): boolean {
  return map[url]?.status === 'loaded'
}

/**
 * When the earliest still-loading page gives up. `null` means nothing is waiting — every
 * requested page has answered, so no timer runs and a loaded page can never be re-failed.
 */
export function nextStallDeadline(
  map: PageLoadMap,
  delayMs: number = PAGE_RETRY_DELAY_MS
): number | null {
  let deadline: number | null = null
  for (const entry of Object.values(map)) {
    if (entry.status !== 'loading') continue
    const due = entry.at + delayMs
    if (deadline === null || due < deadline) deadline = due
  }
  return deadline
}

/** The URL whose stall deadline has passed, if any — the watchdog marks exactly that one failed. */
export function stalledPage(
  map: PageLoadMap,
  now: number,
  delayMs: number = PAGE_RETRY_DELAY_MS
): string | null {
  let stalled: string | null = null
  let startedAt = Number.POSITIVE_INFINITY
  for (const [url, entry] of Object.entries(map)) {
    if (entry.status !== 'loading') continue
    if (entry.at + delayMs > now) continue
    if (entry.at < startedAt) {
      stalled = url
      startedAt = entry.at
    }
  }
  return stalled
}

/**
 * What the tile says. Offline is the one failure the reader words like every other screen; a
 * page that the site simply did not send keeps its own sentence.
 */
export function pageFailureMessage(number: number, online: boolean): string {
  return online ? `Page ${number} didn't load` : "You're offline — this page can't be fetched"
}
