import { useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronDown,
  ChevronsDown,
  Gauge,
  Keyboard,
  Layers,
  Lightbulb,
  Minus,
  Monitor,
  Pause,
  Play,
  Plus,
  Rows3,
  Sun,
  X
} from 'lucide-react'

import {
  READER_BRIGHTNESS_MAX,
  READER_BRIGHTNESS_MIN,
  clampBrightness
} from '@shared/reader/brightness'
import { MAX_PRELOAD_PAGES, MIN_PRELOAD_PAGES } from '@shared/reader/pageWindow'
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
  /** FR-RDR-06a: 30..100, persisted globally. */
  readonly brightness: number
  readonly onBrightnessChange: (value: number) => void
  /** FR-RDR-23: pages decoded ahead of the viewport, 1..6. */
  readonly preloadPages: number
  readonly onPreloadPagesChange: (value: number) => void
  /** FR-RDR-39: the display-sleep blocker is held while this is on. */
  readonly keepAwake: boolean
  readonly onKeepAwakeChange: (value: boolean) => void
  readonly onClose: () => void
}

const TIPS: ReadonlyArray<{ text: string }> = [
  { text: 'Add a repo under Extensions so there is something to read.' },
  { text: 'Open Browse, pick a manga, and press Read on its Details screen.' },
  { text: 'In the vertical strip, press the Space bar to start auto-scroll; press it again to pause.' },
  { text: 'Use ↑ / ↓ to change the speed while it scrolls; the mouse wheel hands control back.' }
]

const KEYS: ReadonlyArray<{ keys: string; action: string }> = [
  { keys: 'Space bar', action: 'Start or pause auto-scroll' },
  { keys: '↑ / ↓', action: 'Slower / faster while scrolling' },
  { keys: 'Esc', action: 'Close this panel, then leave the reader' }
]

const ROW = 'flex items-center gap-2.5 rounded-lg px-2 py-2'
const ICON = 'size-4 shrink-0 text-text-subtle'
const HEADING = 'flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-text-subtle'

/**
 * The reader gear panel: how to start, the reader keys, and the settings that are built.
 * It deliberately does not offer paged modes yet — the Reader only renders the vertical
 * strip, so those tiles are labelled as the next step rather than shipped as dead controls.
 */
export function ReaderSettingsPanel({
  mode,
  speedStep,
  speedPercent,
  speedMaxPxPerSecond,
  onSpeedChange,
  autoRunning,
  onToggleAutoScroll,
  brightness,
  onBrightnessChange,
  preloadPages,
  onPreloadPagesChange,
  keepAwake,
  onKeepAwakeChange,
  onClose
}: ReaderSettingsPanelProps) {
  const [tipsOpen, setTipsOpen] = useState(false)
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
        tabIndex={-1}
        autoFocus
        data-testid="reader-settings-panel"
        className="absolute right-5 top-20 flex max-h-[80vh] w-[420px] max-w-[calc(100vw-2rem)] flex-col gap-4 overflow-y-auto rounded-card border border-border bg-surface-raised p-5 shadow-xl outline-none"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-text">Reader settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close reader settings"
            data-testid="reader-settings-close"
            className="flex size-7 items-center justify-center rounded-md text-text-muted hover:bg-hover-tint hover:text-text"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* How to start: a row that opens the steps, not a wall of text. */}
        <button
          type="button"
          aria-expanded={tipsOpen}
          data-testid="reader-settings-tips-toggle"
          onClick={() => setTipsOpen((open) => !open)}
          className={`${ROW} justify-between border border-border/70 bg-surface/60 text-xs text-text hover:bg-hover-tint`}
        >
          <span className="flex items-center gap-2.5">
            <Lightbulb className={`${ICON} text-accent`} />
            How to start
          </span>
          <ChevronDown
            className={`size-3.5 text-text-subtle transition-transform ${tipsOpen ? 'rotate-180' : ''}`}
          />
        </button>

        {tipsOpen ? (
          <ol
            className="space-y-2 rounded-lg border border-border/60 bg-surface/40 p-3"
            data-testid="reader-settings-tips"
          >
            {TIPS.map((tip, index) => (
              <li key={tip.text} className="flex gap-2 text-xs text-text-muted">
                <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-accent/15 font-mono text-[10px] text-accent">
                  {index + 1}
                </span>
                <span>{tip.text}</span>
              </li>
            ))}
          </ol>
        ) : null}

        <section className="space-y-1 border-t border-border pt-2">
          <h3 className={`${HEADING} px-2 pt-1`}>
            <Keyboard className={ICON} />
            Reader keys
          </h3>
          <dl className="space-y-0.5">
            {KEYS.map((entry) => (
              <div key={entry.keys} className={ROW}>
                <kbd className="w-[74px] shrink-0 rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] text-text">
                  {entry.keys}
                </kbd>
                <dd className="text-xs text-text-muted">{entry.action}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="space-y-1 border-t border-border pt-2">
          <h3 className={`${HEADING} px-2 pt-1`}>
            <ChevronsDown className={ICON} />
            Auto-scroll
          </h3>
          {strip ? (
            <>
              <div className={`${ROW} justify-between`}>
                <span className="text-xs text-text-muted">
                  {autoRunning ? 'Running — the Space bar pauses it' : 'Stopped — the Space bar starts it'}
                </span>
                <button
                  type="button"
                  onClick={onToggleAutoScroll}
                  data-testid="reader-settings-autoscroll"
                  aria-label={autoRunning ? 'Pause auto-scroll' : 'Start auto-scroll'}
                  className="flex items-center gap-1.5 rounded-pill border border-accent bg-accent/10 px-2.5 py-1 text-xs font-medium text-text hover:bg-accent/20"
                >
                  {autoRunning ? <Pause className="size-3" /> : <Play className="size-3" />}
                  {autoRunning ? 'Pause' : 'Start'}
                </button>
              </div>

              <div className={`${ROW} flex-col items-stretch gap-1.5`}>
                <div className="flex items-center justify-between text-xs text-text-muted">
                  <span className="flex items-center gap-2.5">
                    <Gauge className={ICON} />
                    Speed
                  </span>
                  <span className="font-mono tabular-nums" data-testid="reader-settings-speed-value">
                    {speedPercent}%
                  </span>
                </div>
                <input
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
              </div>
            </>
          ) : (
            <p className={`${ROW} text-xs text-text-muted`}>
              Auto-scroll runs in the vertical strip only. Switch back to it to use the Space bar.
            </p>
          )}
        </section>

        <section className="space-y-1 border-t border-border pt-2">
          <h3 className={`${HEADING} px-2 pt-1`}>
            <Sun className={ICON} />
            Display
          </h3>
          <div className={`${ROW} flex-col items-stretch gap-1.5`}>
            <div className="flex items-center justify-between text-xs text-text-muted">
              <span className="flex items-center gap-2.5">
                <Sun className={ICON} />
                Brightness
              </span>
              <span
                className="font-mono tabular-nums"
                data-testid="reader-settings-brightness-value"
              >
                {brightness}%
              </span>
            </div>
            <input
              type="range"
              min={READER_BRIGHTNESS_MIN}
              max={READER_BRIGHTNESS_MAX}
              step={1}
              value={brightness}
              aria-label={`Brightness, ${READER_BRIGHTNESS_MIN} to ${READER_BRIGHTNESS_MAX} percent, ${brightness} percent`}
              data-testid="reader-settings-brightness"
              onChange={(event) => onBrightnessChange(clampBrightness(Number(event.target.value)))}
              className="w-full accent-accent"
            />
            <p className="text-[11px] text-text-subtle">
              Dims the pages only — the bar and scrubber stay readable. 100% is full brightness.
            </p>
          </div>
          <div className={`${ROW} justify-between`}>
            <span className="flex min-w-0 items-start gap-2.5">
              <Layers className={`${ICON} mt-0.5`} />
              <span className="min-w-0">
                <span className="block text-xs text-text">Pages ahead</span>
                <span className="block text-[11px] text-text-subtle">
                  Keep the next pages decoded so scrolling stays smooth (1–6).
                </span>
              </span>
            </span>
            <div
              className="flex shrink-0 items-center gap-1"
              data-testid="reader-settings-preload"
            >
              <button
                type="button"
                aria-label="Fewer pages ahead"
                data-testid="reader-settings-preload-down"
                disabled={preloadPages <= MIN_PRELOAD_PAGES}
                onClick={() =>
                  onPreloadPagesChange(Math.max(MIN_PRELOAD_PAGES, preloadPages - 1))
                }
                className="flex size-7 items-center justify-center rounded-md border border-border text-text-muted transition-colors hover:bg-hover-tint hover:text-text disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Minus className="size-3.5" />
              </button>
              <span
                className="w-6 text-center font-mono text-xs tabular-nums"
                aria-live="polite"
                data-testid="reader-settings-preload-value"
              >
                {preloadPages}
              </span>
              <button
                type="button"
                aria-label="More pages ahead"
                data-testid="reader-settings-preload-up"
                disabled={preloadPages >= MAX_PRELOAD_PAGES}
                onClick={() =>
                  onPreloadPagesChange(Math.min(MAX_PRELOAD_PAGES, preloadPages + 1))
                }
                className="flex size-7 items-center justify-center rounded-md border border-border text-text-muted transition-colors hover:bg-hover-tint hover:text-text disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Plus className="size-3.5" />
              </button>
            </div>
          </div>
          <div className={`${ROW} justify-between`}>
            <span className="flex min-w-0 items-start gap-2.5">
              <Monitor className={`${ICON} mt-0.5`} />
              <span className="min-w-0">
                <span className="block text-xs text-text">Keep screen awake</span>
                <span className="block text-[11px] text-text-subtle">
                  Stops the display from sleeping while the reader is open.
                </span>
              </span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={keepAwake}
              aria-label="Keep screen awake"
              data-testid="reader-settings-keep-awake"
              onClick={() => onKeepAwakeChange(!keepAwake)}
              className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors ${
                keepAwake ? 'border-accent bg-accent/70' : 'border-border bg-surface'
              }`}
            >
              <span
                className={`absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow-sm transition-transform ${
                  keepAwake ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </section>

        <section className="space-y-2 border-t border-border pt-2">
          <h3 className={`${HEADING} px-2 pt-1`}>
            <BookOpen className={ICON} />
            Reading mode
          </h3>
          <p className="px-2 text-xs text-text-muted">
            Vertical strip is the mode built in this version. Left to right and Right to left paged
            reading arrive in the next reader step.
          </p>
          <div className="flex gap-1.5 px-2">
            <ModeTile icon={ArrowRight} label="Left to right" active={false} />
            <ModeTile icon={ArrowLeft} label="Right to left" active={false} />
            <ModeTile icon={Rows3} label="Vertical strip" active={strip} />
          </div>
        </section>
      </section>
    </div>
  )
}

function ModeTile({
  icon: Icon,
  label,
  active
}: {
  readonly icon: typeof ArrowRight
  readonly label: string
  readonly active: boolean
}) {
  return (
    <div
      className={`flex flex-1 flex-col items-center gap-1 rounded-lg border px-2 py-2 text-center text-[11px] ${
        active
          ? 'border-accent bg-accent/10 text-text'
          : 'border-border text-text-subtle'
      }`}
    >
      <Icon className="size-4" />
      {label}
    </div>
  )
}
