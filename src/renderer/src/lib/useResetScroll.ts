import { useLayoutEffect, useRef } from 'react'

/**
 * Every screen's root is `<div class="flex h-full flex-col">` with the same child scroll box, so
 * React reuses that host node when one screen replaces another and the new screen inherits the
 * outgoing screen's `scrollTop`. Opening a screen must start at the top; a layout effect resets the
 * box before the first paint, so there is no visible jump either.
 */
export function useResetScroll<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  useLayoutEffect(() => {
    ref.current?.scrollTo({ top: 0 })
  }, [])
  return ref
}
