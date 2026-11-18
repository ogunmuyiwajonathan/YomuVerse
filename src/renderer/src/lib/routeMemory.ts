/**
 * Remembers the last screen a Back control may return to (owner, 2026-11-17: "I was in library,
 * opened a manga, and when I came back it moved to the source page … open from recent and it goes
 * back to recent").
 *
 * A details page records its opener in the route state (`from`), but that record is missing on a
 * reload, on a deep link, from the reader's hop and from any opener that forgot it. The fallback
 * used to be Discover, which is why Back looked like it had a mind of its own. This keeps one
 * string instead: **the screen you last stood on**, so the fallback is a place you actually were.
 *
 * The reader and a title page are not places Back should return to (they are what Back is usually
 * leaving), so they are never recorded and never remembered.
 */

/** Where the remembered screen lives: per window, so it dies with the session, not with the app. */
export const ROUTE_MEMORY_KEY = 'yomuv.lastScreen'

/** Screens Back must never land on: the reader is what it is leaving, and a title page is a title. */
const NOT_A_DESTINATION = [/^\/read(\/|$)/, /^\/manga\/[^/?#]+$/, /^\/novels\/read(\/|$)/, /^\/novels\/novel\/[^/?#]+$/]

/**
 * True when the route is a screen a Back control may go to. A hash-router route arrives as
 * `/library` or `/browse?tab=sources`, so the query stays attached — Back must keep the tab.
 */
export function isReturnableRoute(route: string): boolean {
  if (!route.startsWith('/') || route.startsWith('//')) return false
  const path = route.split(/[?#]/, 1)[0] ?? ''
  if (path === '') return false
  return !NOT_A_DESTINATION.some((pattern) => pattern.test(path))
}

/** The in-app route for a location: the hash under HashRouter, the pathname otherwise. */
export function routeOf(location: {
  readonly pathname: string
  readonly search: string
  readonly hash: string
}): string {
  if (location.hash.startsWith('#/')) return location.hash.slice(1)
  return `${location.pathname}${location.search}`
}

function storage(): Storage | null {
  try {
    return globalThis.sessionStorage ?? null
  } catch {
    // A sandboxed or blocked storage must not break navigation.
    return null
  }
}

/** Record a route if it is a place Back may return to; anything else leaves the record alone. */
export function rememberRoute(route: string): void {
  if (!isReturnableRoute(route)) return
  try {
    storage()?.setItem(ROUTE_MEMORY_KEY, route)
  } catch {
    // Quota or a blocked store: the fallback simply stays Discover.
  }
}

/** The last screen Back may return to, or null when nothing has been recorded yet. */
export function lastScreen(): string | null {
  try {
    const route = storage()?.getItem(ROUTE_MEMORY_KEY) ?? null
    return route !== null && isReturnableRoute(route) ? route : null
  } catch {
    return null
  }
}

let started = false

/**
 * Record the current screen and every screen after it. Idempotent, so a hot reload that calls it
 * twice does not stack listeners. The app uses HashRouter, so `hashchange` is the navigation
 * signal; `popstate` covers a browser-driven step.
 */
export function startRouteMemory(): void {
  if (started) return
  // No window (a unit test, a future SSR pass): nothing to remember and nothing to listen to.
  if (globalThis.location === undefined || typeof globalThis.addEventListener !== 'function') return
  started = true
  const record = (): void => rememberRoute(routeOf(globalThis.location))
  record()
  globalThis.addEventListener('hashchange', record)
  globalThis.addEventListener('popstate', record)
}
