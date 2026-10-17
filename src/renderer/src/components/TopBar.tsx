import type { ReactNode } from 'react'

/**
 * The main area's top bar.
 *
 * With `titleBarStyle: 'hidden'` the caption buttons (minimise / maximise / close) float
 * over the renderer's top-right corner, so this bar:
 *
 *  - is a drag region, so the frameless window can be moved by it (FR-NAV-09);
 *  - is 64px tall, matching the sidebar header and `titleBarOverlay.height`;
 *  - reserves `pr-40` (10rem / 160px) so a title can never sit under the buttons.
 *
 * The reader does not render this: FR-NAV-06 gives the reader the whole window.
 */
export function TopBar({ title, children }: { title?: string; children?: ReactNode }) {
  return (
    <header
      data-testid="top-bar"
      className="app-drag flex h-16 shrink-0 items-center gap-3 border-b border-border bg-surface pr-40 pl-6"
    >
      {title ? (
        <h1 className="truncate text-[1.375rem] leading-none font-semibold">{title}</h1>
      ) : null}
      {children ? <div className="app-no-drag flex min-w-0 items-center gap-2">{children}</div> : null}
    </header>
  )
}