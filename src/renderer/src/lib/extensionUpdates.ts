import { useQuery } from '@tanstack/react-query'

import type { ExtensionsView } from '@shared/extensions'
import { useEngineStatus } from '@/lib/useEngineStatus'
import { useSettings } from '@/store/settings'

/**
 * The update count the sidebar shows (Stage 2, pulled forward from Stage 6).
 *
 * Only what the user can actually see is counted: with adult content off, an NSFW extension is
 * hidden from the Extensions list, so counting its update would send the user to a list that
 * does not contain the row the badge promised (D-17).
 */
export function countVisibleUpdates(
  view: ExtensionsView | undefined,
  showAdultContent: boolean
): number {
  if (!view) return 0
  return view.extensions.filter(
    (extension) =>
      extension.isInstalled &&
      extension.hasUpdate &&
      (showAdultContent || !extension.isNsfw)
  ).length
}

/**
 * The badge's number, shared with the Extensions screen through the `['extensions']` key.
 *
 * There is no timer: the catalogue is asked once when the engine becomes ready, and again only
 * when something invalidates the key — a refresh, an install, an update or an uninstall all go
 * through `apply()`/`invalidateSourceQueries`. A failed refresh leaves the last successful answer
 * in place, so the badge goes stale rather than turning into an error nobody asked about.
 */
export function useExtensionUpdates(): number {
  const api = window.api
  const engine = useEngineStatus()
  const showAdultContent = useSettings((state) => state.showAdultContent)

  const catalogue = useQuery<ExtensionsView>({
    queryKey: ['extensions'],
    queryFn: () => api.extensionsList(),
    // A cold start answers `engine_unavailable` in milliseconds; there is nothing to count yet.
    enabled: engine?.status === 'ready',
    retry: false
  })

  return countVisibleUpdates(catalogue.data, showAdultContent)
}
