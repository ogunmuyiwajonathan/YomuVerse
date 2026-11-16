import { useCallback, useState, type UIEvent } from 'react'

/**
 * Scroll distance (px) after which a long list offers "Back to top".
 */
export const BACK_TO_TOP_AFTER = 400

/**
 * The extension catalogue is 1,435 rows deep and Browse can load pages for minutes, so the way
 * back matters. 400 px is far enough that the button never appears on a short list, and close
 * enough that it arrives before the user has lost their place.
 */
export function shouldShowBackToTop(scrollTop: number): boolean {
  return scrollTop >= BACK_TO_TOP_AFTER
}

/** Smooth, unless the reader asked the system for less motion. */
export function scrollToTop(element: HTMLElement | null): void {
  if (element === null) return
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  element.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' })
}

/**
 * Visibility for a pane, driven by its own scroll event. A screen with other work to do on scroll
 * (remembering the position, for instance) calls this first and then does its own, on the same
 * event. State only changes when the threshold is crossed, so a long list is not re-rendered on
 * every wheel tick.
 */
export function useBackToTop<T extends HTMLElement = HTMLDivElement>(): {
  visible: boolean
  handleScroll: (event: UIEvent<T>) => void
} {
  const [visible, setVisible] = useState(false)
  const handleScroll = useCallback((event: UIEvent<T>) => {
    const next = shouldShowBackToTop(event.currentTarget.scrollTop)
    setVisible((current) => (current === next ? current : next))
  }, [])
  return { visible, handleScroll }
}
