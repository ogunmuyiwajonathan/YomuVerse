import { useEffect, useState } from 'react'
import { YomuSource, fileSrc } from './plugin'

const imageCache = new Map<string, Promise<string>>()

export function resolveRemoteImage(url: string): Promise<string> {
  if (!url) return Promise.resolve('')
  let pending = imageCache.get(url)
  if (!pending) {
    pending = YomuSource.cacheImage({ url })
      .then((r) => fileSrc(r.data))
      .catch(() => url)
    imageCache.set(url, pending)
  }
  return pending
}

/** Loads a remote image through the native cache so it renders inside the WebView. */
export function useRemoteImage(url: string | undefined): string {
  const [src, setSrc] = useState('')
  useEffect(() => {
    let alive = true
    setSrc('')
    if (url) {
      resolveRemoteImage(url).then((resolved) => {
        if (alive) setSrc(resolved)
      })
    }
    return () => {
      alive = false
    }
  }, [url])
  return src
}

export const statusLabel = (status: number): string => {
  switch (status) {
    case 1:
      return 'Ongoing'
    case 2:
      return 'Completed'
    case 3:
      return 'Licensed'
    case 4:
      return 'Publishing finished'
    case 5:
      return 'Cancelled'
    case 6:
      return 'On hiatus'
    default:
      return 'Unknown'
  }
}

export const formatDate = (millis: number): string => {
  if (!millis) return ''
  try {
    return new Date(millis).toLocaleDateString()
  } catch {
    return ''
  }
}
