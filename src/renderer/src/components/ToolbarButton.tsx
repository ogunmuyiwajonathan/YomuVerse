import type { ReactNode } from 'react'

import { ThemedTooltip } from './ThemedTooltip'

/**
 * The one toolbar-button recipe (D-56 look, shared shape).
 *
 * Screens that put a control **on top of the banner artwork** need the same button to read
 * against a moving backdrop, so the recipe carries a second variant instead of a second pattern:
 * `glass` adds a frosted surface, a hairline border and a soft shadow, and keeps the default
 * variant's hover tint, press scale and focus ring. The selected state (a pressed grid/list
 * toggle) stays a filled accent tint, which is distinguishable from both unselected variants.
 *
 * `glass` blurs nothing but the control itself — never a panel — and three fallbacks replace the
 * blur with a near-solid surface: `prefers-reduced-transparency`, `forced-colors`, and any engine
 * without `backdrop-filter` (the `supports-` rule). No hex values: the surface token does the work.
 */
export type ToolbarButtonVariant = 'default' | 'glass' | 'glass-primary'

const BASE =
  'hit-target inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-pill border font-medium transition-colors active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-100'

/**
 * The banner backdrop can be bright (moon, character) or nearly black, so the frosted surface is
 * 80 % opaque and the outline has a light hairline over the theme border: the dark border reads
 * against bright artwork, the hairline reads against dark artwork. All colours come from tokens;
 * the fallback rules replace the blur with a near-solid surface where it is unavailable.
 */
const FROST =
  'text-text shadow-md backdrop-blur-md backdrop-saturate-150 hover:text-text supports-[not(backdrop-filter:blur(0px))]:bg-surface/90 [@media(prefers-reduced-transparency:reduce)]:bg-surface/95 [@media(prefers-reduced-transparency:reduce)]:backdrop-blur-none forced-colors:bg-Canvas forced-colors:backdrop-blur-none'
const DISABLED =
  'disabled:border-border/50 disabled:bg-surface/70 disabled:text-text-subtle disabled:shadow-none disabled:ring-0 disabled:backdrop-blur-none'

const VARIANTS: Record<ToolbarButtonVariant, string> = {
  default:
    'border-border bg-transparent text-text-muted hover:border-accent hover:text-text disabled:opacity-50',
  glass: `border-text-muted bg-surface/80 ring-1 ring-white/15 hover:border-accent hover:bg-surface/90 hover:ring-white/25 ${FROST} ${DISABLED}`,
  'glass-primary': `border-accent bg-surface/85 ring-1 ring-white/15 hover:border-accent hover:bg-active-tint hover:ring-white/25 ${FROST} ${DISABLED}`
}

const PRESSED = 'border-accent bg-accent/25 text-text hover:bg-accent/30'

export function ToolbarButton({
  variant = 'default',
  pressed,
  square = false,
  testId,
  label,
  onClick,
  disabled = false,
  className = '',
  children
}: {
  variant?: ToolbarButtonVariant
  /** Toggle state for grid/list pickers; renders `aria-pressed`. */
  pressed?: boolean
  /** A 36 px square for icon-only controls. */
  square?: boolean
  testId?: string
  /** Accessible name; also the tooltip. Visible text lives in `children`. */
  label: string
  onClick?: () => void
  disabled?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <ThemedTooltip label={label}>
      <button
        type="button"
        data-testid={testId}
        aria-label={label}
        aria-pressed={pressed}
        onClick={onClick}
        disabled={disabled}
        className={`${BASE} ${square ? 'size-9' : 'px-4'} ${
          pressed === true ? PRESSED : VARIANTS[variant]
        } ${className}`}
      >
        {children}
      </button>
    </ThemedTooltip>
  )
}
