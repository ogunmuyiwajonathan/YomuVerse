import { PlayCircle } from 'lucide-react'

import { useSettings } from '@/store/settings'

import { useTour } from './tourstore'

/**
 * FR-UI-09: the app tour is replayable from a normal install, on About — not only from the
 * throwaway test-profile card. Clearing the seen flag first keeps the tour from being skipped by
 * its own auto-start guard.
 */
export function TourReplayCard(): React.JSX.Element {
  const setTourUnseen = useSettings((store) => store.setTourUnseen)
  const startTour = useTour((store) => store.start)

  function replay(): void {
    void setTourUnseen('app').then(() => startTour('app', 0))
  }

  return (
    <section
      aria-label="Guided tour"
      className="mt-8 rounded-card bg-surface-raised p-4"
      data-testid="about-tour"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-xl bg-accent/10 text-accent ring-1 ring-accent/20">
            <PlayCircle aria-hidden="true" className="size-[17px]" />
          </span>
          <span className="text-sm font-medium">Guided tour</span>
        </div>
        <button
          type="button"
          data-testid="settings-replay-tour"
          onClick={replay}
          className="hit-target cursor-pointer rounded-pill border border-border px-4 text-sm text-text-muted transition-colors hover:border-accent hover:text-text"
        >
          Replay tour
        </button>
      </div>
      <p className="mt-2 text-xs text-text-muted">
        Walk through YomuVerse again, step by step. Replaying never changes your library.
      </p>
    </section>
  )
}
