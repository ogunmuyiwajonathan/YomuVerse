import type { DiscoveryResult, DiscoverySource } from '@shared/discovery'

/**
 * Retry is only honest while the source still exists (Stage 2).
 *
 * A request fails, and one of the reasons it failed is that its extension was uninstalled. By the
 * time the user presses Retry the extension may have been reinstalled — or a different one
 * removed — so the live list is asked again first. Re-sending a request for a source that is
 * still gone produces the same failure a second time and, for the engine, a second stack trace.
 *
 * `null` means the list itself could not be read. That is not evidence that the source is gone,
 * so the caller retries normally and lets the engine answer.
 */
export function sourceStillInstalled(
  view: DiscoveryResult<readonly DiscoverySource[]> | undefined,
  sourceId: string
): boolean | null {
  if (view === undefined || !view.ok) return null
  return view.data.some((source) => source.id === sourceId)
}
