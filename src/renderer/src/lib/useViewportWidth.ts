import { useEffect, useState } from 'react'

/**
 * Current `window.innerWidth`, kept up to date across window resize, app zoom,
 * minimize/restore and maximize.
 *
 * Listening to the window `resize` event alone is not enough in Electron:
 * restoring a minimized window or maximizing from the taskbar can skip it, so
 * any layout derived from the width (the auto-collapsed rail, the Discover grid
 * columns) stays stuck in its small-window shape after the window comes back
 * full size (owner, 2026-12-14). The visual viewport reports zoom-driven size
 * changes, and focus/visibilitychange re-measure at the moment the window
 * returns — together they cover every path back to full size.
 */
export function useViewportWidth(): number {
  const [width, setWidth] = useState(() => window.innerWidth)

  useEffect(() => {
    const apply = (): void => setWidth(window.innerWidth)
    apply()
    window.addEventListener('resize', apply)
    window.addEventListener('focus', apply)
    document.addEventListener('visibilitychange', apply)
    const visualViewport = window.visualViewport
    visualViewport?.addEventListener('resize', apply)
    return () => {
      window.removeEventListener('resize', apply)
      window.removeEventListener('focus', apply)
      document.removeEventListener('visibilitychange', apply)
      visualViewport?.removeEventListener('resize', apply)
    }
  }, [])

  return width
}
