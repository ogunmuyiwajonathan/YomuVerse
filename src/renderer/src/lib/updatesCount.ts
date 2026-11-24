import { useQuery } from '@tanstack/react-query'

import type { LibraryEntry } from '@shared/library'
import { countTitlesWithUpdates } from '@shared/updatesBadge'
import { useEngineStatus } from '@/lib/useEngineStatus'

/**
 * The sidebar's Updates badge, derived from the same `['library']` query the Library screen uses.
 * No new IPC shape: a shelf refetch (after reading, adding, removing) updates the badge too.
 */
export function useUpdatesCount(): number {
  const engine = useEngineStatus()
  const library = useQuery<{ ok: boolean; data: readonly LibraryEntry[] }>({
    queryKey: ['library'],
    queryFn: () => window.api.libraryList() as never,
    enabled: engine?.status === 'ready',
    retry: false
  })
  return library.data?.ok ? countTitlesWithUpdates(library.data.data) : 0
}
