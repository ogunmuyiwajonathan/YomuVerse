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
      {/* `leading-none` on a 22px title clipped the descender of "Library" (the tail of the
          "y"). The bar is 4rem and the title needs the full line box, so the title gets a
          leading that leaves room for descenders and is allowed to shrink instead of crop. */}
      {title ? (
        <h1 className="min-w-0 shrink truncate overflow-visible text-[1.375rem] leading-7 font-semibold">
          {title}
        </h1>
      ) : null}
      {children ? <div className="app-no-drag flex min-w-0 items-center gap-2">{children}</div> : null}
    </WindowBar>
  )
}
