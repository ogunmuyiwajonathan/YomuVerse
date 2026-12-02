import type { ReactNode } from 'react'

import { WindowBar } from './WindowBar'

/**
 * The main area's top bar.
 *
 * With `titleBarStyle: 'hidden'` the caption buttons (minimise / maximise / close) float
 * over the renderer's top-right corner, so every screen's header renders inside `WindowBar`,
 * which owns the `TOP_BAR_PX` height and the 160px caption reserve (D-43, D-60). Keeping the reserve in
 * one primitive is what stops a screen from putting a title or action under the buttons.
 *
 * The reader does not render this: FR-NAV-06 gives the reader the whole window, and its own
 * bar already uses the same reserve (D-56).
 */
export function TopBar({
  title,
  leading,
  children
}: {
  title?: string
  /** Rendered before the title: a back affordance, never an action. */
  leading?: ReactNode
  children?: ReactNode
}) {
  return (
    <WindowBar testid="top-bar" className="border-b border-border bg-surface pl-6">
      {leading ? (
        <div className="app-no-drag flex shrink-0 items-center">{leading}</div>
      ) : null}
      {/* The title needs the full 28 px line box so descenders are not clipped; truncation is
          handled by the wrapper/title pair below, not by clipping the line box. */}
      {title ? (
        /* The wrapper owns the free space between Back and the caption buttons; the title itself
           is the only shrinking element, so an overflowing name becomes an ellipsis instead of
           sliding under the OS controls. */
        <div className="app-drag flex min-w-0 flex-1 max-w-[min(100%,900px)] pr-2">
          <h1
            title={title}
            className="block min-w-0 max-w-full truncate overflow-hidden whitespace-nowrap text-ellipsis text-[1.375rem] leading-7 font-semibold"
          >
            {title}
          </h1>
        </div>
      ) : null}
      {children ? <div className="app-no-drag flex shrink-0 items-center gap-2">{children}</div> : null}
    </WindowBar>
  )
}
