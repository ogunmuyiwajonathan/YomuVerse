import type { ReactNode } from 'react'

/**
 * Page identity for the banner screens: icon tile, title, optional subtitle and meta line,
 * with room for controls on the right. It sits in normal flow over the banner art, so the
 * title is real content (the art layer itself stays `aria-hidden` in `PageBanner`).
 *
 * Recent was the first screen to use this shape; the other banner screens follow it so the
 * header does not jump between routes.
 */
export function ScreenHeader({
  icon,
  title,
  subtitle,
  meta,
  actions,
  titleAccessory
}: {
  icon: ReactNode
  title: string
  subtitle?: ReactNode
  meta?: ReactNode
  actions?: ReactNode
  /** Small piece that sits beside the title, e.g. a count chip. */
  titleAccessory?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex items-start gap-3">
        <span className="mt-1 grid size-11 shrink-0 place-items-center rounded-card border border-border bg-surface-raised text-accent">
          {icon}
        </span>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl leading-8 font-semibold tracking-tight">{title}</h1>
            {titleAccessory}
          </div>
          {subtitle === undefined ? null : (
            // Solid text, not text-muted: over the banner art at 80 % zoom a long subtitle can
            // pass under a bright cloud, and only the top text colour keeps AA there.
            <p className="mt-0.5 text-sm text-text">{subtitle}</p>
          )}
          {meta === undefined ? null : <p className="mt-0.5 text-xs text-text-muted">{meta}</p>}
        </div>
      </div>
      {actions === undefined ? null : <div className="flex items-center gap-2">{actions}</div>}
    </div>
  )
}
