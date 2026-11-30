import type { ReactNode } from 'react'

/**
 * One themed replacement for the OS-native `title` popup. The label appears on hover and on
 * keyboard focus, uses the app's surface/border/text tokens, and sits below the control. Controls
 * keep their own `aria-label` for screen readers; this is the visual layer only.
 */
export function ThemedTooltip({
  label,
  children,
  align = 'center'
}: {
  readonly label: string
  readonly children: ReactNode
  readonly align?: 'center' | 'end'
}) {
  return (
    <span className="group/tt relative inline-flex">
      {children}
      <span
        role="tooltip"
        className={`pointer-events-none absolute top-full z-40 mt-1.5 whitespace-nowrap rounded-md border border-border bg-surface/95 px-2 py-1 text-xs text-text shadow-md backdrop-blur-sm opacity-0 transition-opacity group-hover/tt:opacity-100 group-focus-within/tt:opacity-100 motion-reduce:transition-none ${
          align === 'end' ? 'right-0' : 'left-1/2 -translate-x-1/2'
        }`}
      >
        {label}
      </span>
    </span>
  )
}
