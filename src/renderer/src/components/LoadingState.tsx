import { LoaderCircle } from 'lucide-react'

interface LoadingStateProps {
  label?: string
  /** One short sentence about what is happening, e.g. "The engine re-checks every repo." */
  detail?: string
}

/**
 * The loading third of the shared three-state pattern (loading / failure / success).
 *
 * A screen that calls the engine or the network must show this (or a skeleton) while it waits.
 * A blank pane is never a loading state — that ambiguity is how "silently empty" bugs hide.
 */
export function LoadingState({ label = 'Loading…', detail }: LoadingStateProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="loading-state"
      className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center"
    >
      <LoaderCircle aria-hidden="true" className="size-6 animate-spin text-accent" />
      <p className="text-sm font-medium">{label}</p>
      {detail ? <p className="max-w-md text-sm text-text-muted">{detail}</p> : null}
    </div>
  )
}
