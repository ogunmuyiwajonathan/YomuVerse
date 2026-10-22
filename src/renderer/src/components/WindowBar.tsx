import type { CSSProperties, ReactNode } from 'react'

import { CAPTION_RESERVE_PX, TOP_BAR_PX } from '@shared/config'

/**
 * The one top strip every screen with a title bar must render inside (D-43, D-60).
 *
 * Windows draws the caption buttons (minimise / maximise / close) over the top-right corner of
 * this frameless window. `Page.captureScreenshot` does NOT composite them, so a CDP screenshot
 * will happily show text underneath and look fine - the owner's OS-level screenshot was the only
 * thing that caught it. The reserve therefore lives here, as an inline style on the component
 * itself: a screen cannot forget a class it never writes, and a future Tailwind cleanup cannot
 * drop it.
 *
 * The bar is also the drag region for the frameless window (FR-NAV-09). Interactive children
 * must sit inside an `app-no-drag` wrapper (see `TopBar`).
 */
const BAR_STYLE: CSSProperties = {
  height: TOP_BAR_PX,
  paddingRight: CAPTION_RESERVE_PX
}

export function WindowBar({
  children,
  className = '',
  testid = 'window-bar'
}: {
  children: ReactNode
  className?: string
  testid?: string
}) {
  return (
    <header data-testid={testid} style={BAR_STYLE} className={`app-drag flex shrink-0 items-center gap-3 ${className}`}>
      {children}
    </header>
  )
}
