/**
 * The reader bar's shared button recipes. They live here rather than in `Reader.tsx` so the bar's
 * left cluster (its own component) and its right-hand tools use the identical classes.
 *
 * The *class literals* that the bar's collapse depends on live here rather than in
 * `@shared/reader/topBar` (which owns the numbers) because Tailwind's automatic source detection
 * does not reach `src/shared`: every literal below is a Tailwind class the scanner has to see, and
 * this file is inside the renderer root it does scan. `topBar.ts` keeps the arithmetic and the
 * prose; `toolbarClasses.test.ts` holds the two in agreement.
 */

/** Pill buttons — fit menu, page steppers' selected state, the Full screen toggle. */
export const TOOL_BUTTON =
  'rounded-pill transition duration-100 ease-out active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
export const TOOL_IDLE = 'text-text-subtle hover:bg-hover-tint hover:text-text active:bg-active-tint'
export const TOOL_SELECTED = 'nav-active font-medium text-white hover:brightness-110'
/** Same recipe as the sidebar's icon buttons (`Sidebar.tsx`): 36 px square, rounded-md. */
export const TOOL_ICON_BUTTON =
  'flex size-9 shrink-0 items-center justify-center rounded-md text-lg text-text-muted transition duration-100 ease-out hover:bg-hover-tint hover:text-text active:scale-95 active:bg-active-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
/**
 * Boxed − / + stepper buttons. The bar's other controls are borderless until hovered; these two
 * carry a resting edge so the zoom stepper reads as three controls, not three loose glyphs.
 */
export const TOOL_STEPPER =
  'flex size-7 items-center justify-center rounded-md border border-border bg-surface-raised/60 text-sm text-text-muted transition duration-100 ease-out hover:border-accent/60 hover:bg-hover-tint hover:text-text active:scale-95 active:bg-active-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'

/**
 * FR-RDR-53: the right lane's collapse — fit and zoom leave the bar for the settings panel. One
 * literal, so the header's own container query does the work; it must agree with
 * `FIT_ZOOM_LANE_HIDDEN_MAX_PX`.
 */
export const FIT_ZOOM_LANE_CLASS = '@max-[1012px]:hidden'

/**
 * FR-RDR-53: classes for the two label spans of the Full screen button, keyed by whether the
 * Incognito chip shares the cluster. The full label goes first; the key hint is what is left.
 */
export function fullscreenLabelClasses(incognito: boolean): {
  readonly full: string
  readonly compact: string
} {
  return incognito
    ? { full: '@max-[368px]:hidden', compact: 'hidden @max-[368px]:inline' }
    : { full: '@max-[276px]:hidden', compact: 'hidden @max-[276px]:inline' }
}

/** FR-RDR-53: the chip's word hides at this width; the dot and the tooltip stay. */
export const CHIP_TEXT_CLASS = '@max-[306px]:hidden'

/** FR-RDR-53: the chapter line is the last thing to go. */
export const SUBTITLE_CLASS = '@max-[236px]:hidden'
