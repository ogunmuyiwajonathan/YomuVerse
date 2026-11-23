import { useCallback, useEffect, useState } from 'react'

import { reportFailure } from '@/lib/errors'

/**
 * FR-DET-03 / Stage 4 Done-when: one heart state for a screen. The keys come from the local
 * favourites table and use the same `source:manga` form as progress, so a title on a different
 * source is a different favourite.
 */
export interface FavouritesState {
  readonly keys: ReadonlySet<string>
  readonly loading: boolean
  toggle(key: string, title: string): Promise<boolean>
}

export function useFavourites(): FavouritesState {
  const [keys, setKeys] = useState<ReadonlySet<string>>(() => new Set())
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    void window.api
      .favouritesList()
      .then((result) => {
        if (!active) return
        setKeys(new Set(result.ok ? result.data : []))
      })
      .catch((cause: unknown) => reportFailure('favourites:list', cause))
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const toggle = useCallback(async (key: string, title: string): Promise<boolean> => {
    const result = await window.api.favouritesToggle({ mangaKey: key, title })
    if (!result.ok) {
      reportFailure('favourites:toggle', result.error)
      return keys.has(key)
    }
    setKeys((current) => {
      const next = new Set(current)
      if (result.data.favourite) next.add(key)
      else next.delete(key)
      return next
    })
    return result.data.favourite
  }, [keys])

  return { keys, loading, toggle }
}
