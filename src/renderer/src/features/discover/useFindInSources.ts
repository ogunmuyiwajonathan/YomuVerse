import { useCallback } from 'react'
import { useNavigate } from 'react-router-dom'

import { requestDiscoverSearch } from '@shared/discover/handoff'
import type { DiscoverTitle } from '@shared/discover/types'
import { useSettings } from '@/store/settings'

/**
 * FR-DSC-17: Discover never searches the sources itself — it hands the title to Browse.
 *
 * The tab and the mode are layout preferences written through the ordinary view-pref path
 * (`browseTab`, `browseKind`, FR-UI-04/D-61), so the destiation really is "Browse → Sources, in
 * Search mode", and the typed title is transient (see `@shared/discover/handoff`). The source
 * picker keeps whatever source was last used, because v1 does not search across sources.
 */
export function useFindInSources(): (title: DiscoverTitle) => void {
  const navigate = useNavigate()
  const setViewPref = useSettings((state) => state.setViewPref)

  return useCallback(
    (title: DiscoverTitle) => {
      setViewPref('browseTab', 'sources')
      setViewPref('browseKind', 'SEARCH')
      requestDiscoverSearch(title.title)
      navigate('/browse')
    },
    [navigate, setViewPref]
  )
}
