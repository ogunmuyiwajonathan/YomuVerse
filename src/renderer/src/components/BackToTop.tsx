import { ArrowUp } from 'lucide-react'

/**
 * One "Back to top" control for every long screen (FR-NAV-04): Discover's rows, the See-all page,
 * the sources grid, Extensions and Details all scroll their own pane, so the button is shared and
 * a screen only supplies the pane it should scroll. The threshold, the visibility hook and
 * `scrollToTop` live in `@/lib/backToTop`, next to the maths they share.
 */
export function BackToTop({
  visible,
  onBack,
  testid
}: {
  visible: boolean
  /** Usually `() => scrollToTop(ref.current)`. */
  onBack: () => void
  testid?: string
}) {
  return (
    <button
      type="button"
      data-testid={testid}
      aria-label="Back to top"
      title="Back to top"
      aria-hidden={!visible}
      tabIndex={visible ? 0 : -1}
      onClick={onBack}
      className={`absolute bottom-6 right-6 z-10 grid size-10 cursor-pointer place-items-center rounded-pill border border-border bg-surface-raised text-text-muted shadow-lg transition-[opacity,transform] duration-200 hover:border-accent hover:text-text motion-reduce:transition-none ${
        visible ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-2 opacity-0'
      }`}
    >
      <ArrowUp className="size-4" aria-hidden="true" />
    </button>
  )
}
