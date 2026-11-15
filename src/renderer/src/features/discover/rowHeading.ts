/**
 * The row heading and its "See all" link, written once (owner report, 2026-11-15).
 *
 * The link used to be `hit-target` on a plain inline box: `min-height: 32px` blockified it, the
 * text sat at the very top of that box, and the hover tint therefore painted a pill whose lower
 * two-thirds was empty — a blob hanging under the word. The recipe below keeps the 32 px hit target
 * while centring the word, so the tint wraps it with equal padding (8 px above and below at the
 * current type scale) and the row is exactly 32 px tall whether or not the pointer is inside it.
 *
 * Only colour and background transition, and the duration is the brief's 120 ms; nothing here
 * animates a width, padding, margin or transform, so hovering cannot move the heading, the tint or
 * the cards below it. `hover:` itself is gated on real hover capability by Tailwind, which keeps
 * the tint from sticking after a tap on a touch screen.
 */
export const ROW_HEADING_CLASS = 'mb-3 flex min-h-8 items-center justify-between gap-3'

export const SEE_ALL_LINK_CLASS =
  'hit-target inline-flex shrink-0 items-center rounded-md px-2.5 py-1.5 text-xs font-medium text-accent transition-colors duration-[120ms] hover:bg-hover-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none'

/** "See all Sports titles" — the link says what it opens, for a screen reader and for a tooltip. */
export function seeAllAriaLabel(heading: string): string {
  return `See all ${heading} titles`
}
