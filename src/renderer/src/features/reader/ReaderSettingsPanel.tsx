import { READER_SPEED_STEPS } from '@shared/reader/speed'

import { speedFromSliderInput } from './speedControl'

export interface ReaderSettingsPanelProps {
  /** Reader modes the panel explains; only the vertical strip is built today. */
  readonly mode: 'webtoon' | 'horizontal' | 'paged'
  readonly speedStep: number
  readonly speedPercent: number
  readonly speedMaxPxPerSecond: number
  readonly onSpeedChange: (step: number) => void
  readonly autoRunning: boolean
  readonly onToggleAutoScroll: () => void
  readonly onClose: () => void
}

const TIPS: ReadonlyArray<{ step: string; text: string }> = [
  { step: '1', text: 'Add a repo under Extensions so there is something to read.' },
  { step: '2', text: 'Open Browse, pick a manga, and press Read on its Details screen.' },
  { step: '3', text: 'In vertical strip, press Space to start auto-scroll and Space again to pause.' },
  { step: '4', text: 'Use ↑ / ↓ to change the speed while it is scrolling; the wheel hands control back.' }
]

const KEYS: ReadonlyArray<{ keys: string; action: string }> = [
  { keys: 'Space', action: 'Start or pause auto-scroll' },
  { keys: '↑ / ↓', action: 'Slower / faster while scrolling' },
  { keys: 'Wheel', action: 'Pause; Space resumes' },
  { keys: 'Esc', action: 'Leave the reader (or close this panel)' }
]

/**
 * The reader gear panel: how to start, the reader keys, and the settings that are built.
 * It deliberately does not offer paged modes yet — the Reader only renders the vertical
 * strip, so those rows are labelled as the next step rather than shipped as dead radios.
 */
export function ReaderSettingsPanel({
  mode,
  speedStep,
  speedPercent,
  speedMaxPxPerSecond,
  onSpeedChange,
  autoRunning,
  onToggleAutoScroll,
  onClose
}: ReaderSettingsPanelProps) {
  const strip = mode === 'webtoon'

  return (
    <div className="absolute inset-0 z-30" data-testid="reader-settings-layer">
      <button
        type="button"
        aria-label="Close reader settings"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-black/40"
      />
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Reader settings"
        data-testid="reader-settings-panel"
        className="absolute right-4 top-20 flex max-h-[72vh] w-80 flex-col gap-4 overflow-y-auto rounded-card border border-border bg-surface-raised p-4 shadow-xl"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-text">Reader settings</h2>
          <button
            type="button"
            autoFocus
            onClick={onClose}
            aria-label="Close reader settings"
            data-testid="reader-settings-close"
            className="flex size-7 items-center justify-center rounded-md border border-border bg-surface text-text-muted hover:bg-hover-tint hover:text-text"
          >
            ×
          </button>
        </div>

        <section className="space-y-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-wide text-text-subtle">
            How to start
          </h3>
          <ol className="space-y-1.5">
            {TIPS.map((tip) => (
              <li key={tip.step} className="flex gap-2 text-xs text-text-muted">
                <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-accent/15 font-mono text-[10px] text-accent">
                  {tip.step}
                </span>
                <span>{tip.text}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="space-y-1.5">
          <h3 className="text-[11px] font-semibold uppercase tracking-wide text-text-subtle">
            Reader keys
          </h3>
          <dl className="grid grid-cols-[64px_1fr] gap-x-2 gap-y-1 text-xs">
            {KEYS.map((entry) => (
              <div key={entry.keys} className="contents">
                <dt className="font-mono text-text">{entry.keys}</dt>
                <dd className="text-text-muted">{entry.action}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="space-y-2 border-t border-border pt-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-wide text-text-subtle">
            Auto-scroll
          </h3>
          {strip ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-text-muted">
                  {autoRunning ? 'Running — Space pauses it' : 'Stopped — Space starts it'}
                </span>
                <button
                  type="button"
                  onClick={onToggleAutoScroll}
                  data-testid="reader-settings-autoscroll"
                  className="chip border border-accent bg-accent/10 px-3 py-1 text-xs font-medium text-text hover:bg-accent/20"
                >
                  {autoRunning ? 'Pause' : 'Start'}
                </button>
              </div>

              <div className="flex items-baseline justify-between text-xs text-text-muted">
                <label htmlFor="reader-settings-speed">Speed</label>
                <span className="font-mono tabular-nums" data-testid="reader-settings-speed-value">
                  {speedPercent}%
                </span>
              </div>
              <input
                id="reader-settings-speed"
                type="range"
                min={1}
                max={READER_SPEED_STEPS}
                step={1}
                value={speedStep}
                aria-label={`Auto-scroll speed, 1 to ${READER_SPEED_STEPS}, ${speedPercent} percent`}
                data-testid="reader-settings-speed-slider"
                onChange={(event) => onSpeedChange(speedFromSliderInput(event.target.value, speedStep))}
                className="w-full accent-accent"
              />
              <p className="text-[11px] text-text-subtle">
                1 is slowest; 100% is the Fast preset cap ({Math.round(speedMaxPxPerSecond)} px/s).
              </p>
            </>
          ) : (
            <p className="text-xs text-text-muted">
              Auto-scroll runs in the vertical strip only. Switch back to it to use Space.
            </p>
          )}
        </section>

        <section className="space-y-2 border-t border-border pt-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-wide text-text-subtle">
            Reading mode
          </h3>
          <p className="text-xs text-text-muted">
            Vertical strip is the mode built in this version. Left to right and Right to left paged
            reading arrive in the next reader step.
          </p>
          <div className="flex flex-wrap gap-1">
            {(['Left to right', 'Right to left', 'Vertical strip'] as const).map((label) => (
              <span
                key={label}
                className={`chip border px-2 py-1 text-[11px] ${
                  label === 'Vertical strip' && strip
                    ? 'border-accent bg-accent/10 text-text'
                    : 'border-border text-text-subtle'
                }`}
              >
                {label}
              </span>
            ))}
          </div>
        </section>
      </section>
    </div>
  )
}
