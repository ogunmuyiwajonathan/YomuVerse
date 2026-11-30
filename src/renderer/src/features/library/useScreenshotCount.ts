import { useQuery } from '@tanstack/react-query'

import type { ScreenshotEntry } from '@shared/screenshots'

export const SCREENSHOTS_QUERY_KEY = ['screenshots'] as const
export const fetchScreenshots = () => window.api.screenshotsList()

/** Count for the virtual Screenshots tab; shares the query cache with the grid and lightbox. */
export function useScreenshotCount(): number {
  const shots = useQuery({ queryKey: SCREENSHOTS_QUERY_KEY, queryFn: fetchScreenshots, staleTime: 30_000 })
  return shots.data?.ok ? shots.data.data.length : 0
}

export type { ScreenshotEntry }
