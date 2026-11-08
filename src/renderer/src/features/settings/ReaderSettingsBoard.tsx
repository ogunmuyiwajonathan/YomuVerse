import type { ReactNode } from 'react'
import {
  AlignJustify,
  ArrowLeft,
  ArrowRight,
  Check,
  Minus,
  Plus,
  Rows3
} from 'lucide-react'

import {
  READER_BRIGHTNESS_MAX,
  READER_BRIGHTNESS_MIN,
  clampBrightness
} from '@shared/reader/brightness'
import {
  READER_SPEED_PRESETS,
  READER_SPEED_STEPS,
  clampSpeedStep,
  speedStepToPxPerSecond
} from '@shared/reader/speed'
import {
  VIEW_OPTIONS,
  optionForView,
  viewForOption,
  type ReaderView,
  type ViewOption
} from '@shared/reader/modes'
import type { FitMode } from '@shared/reader/fit'
import { speedPercent } from '@/features/reader/speedControl'
import { useSettings } from '@/store/settings'

import { SettingsBoard } from './SettingsBoard'

const FIT_OPTIONS: ReadonlyArray<{ value: FitMode; label: string; hint: string }> = [
  { value: 'width', label: 'Fit width', hint: 'The page fills the window left to right.' },
  { value: 'height', label: 'Fit height', hint: 'The whole page height is visible at once.' },
  { value: 'original', label: '1:1', hint: 'The page at its own size, as the source served it.' }
]

/** The same glyphs the reader drawer uses, so one look means one layout on both screens. */
const VIEW_ICONS: Record<ViewOption, typeof ArrowRight> = {
  'paged-ltr': ArrowRight,
  'paged-rtl': ArrowLeft,
  strip: Rows3,
  'strip-gaps': AlignJustify
}

function Row({
  label,
  value,
  hint,
  children
}: {
  readonly label: string
  readonly value?: string
  readonly hint?: string
  readonly children: ReactNode
}) {
  return (
    <div className="rounded-card bg-surface-raised p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm font-medium">{label}</span>
        {value ? <span className="font-mono text-xs text-text-muted">{value}</span> : null}
      </div>
      {hint ? <p className="mt-1 text-xs text-text-muted">{hint}</p> : null}
      <div className="mt-3">{children}</div>
    </div>
  )
}

/**
 * FR-SET-02: the same defaults the reader drawer edits, available without opening a chapter.
 *
 * The drawer keeps the controls that are only obvious next to the pages — the surface colour and
 * the paged click zones — and `zoom` is per chapter by design (FR-RDR-04), so none of those are
 * repeated here. Preloading is an internal policy, not a preference.
 */
export function ReaderSettingsBoard() {
  const reader = useSettings((state) => state.reader)
  const setReader = useSettings((state) => state.setReader)

  const view: ReaderView = {
    mode: reader.mode === 'webtoon' ? 'webtoon' : 'paged',
    direction: reader.direction,
    stripGaps: reader.stripGaps
  }
  const selectedView = optionForView(view)
  const stripMode = view.mode === 'webtoon'
  /** The same percentage the reader bar shows: position 10 is the Fast cap, not a raw px/s number. */
  const speedPercentValue = speedPercent(
    speedStepToPxPerSecond(reader.autoScrollSpeed, READER_SPEED_PRESETS.fast),
    READER_SPEED_PRESETS.fast
  )

  return (
    <SettingsBoard
      title="Reader"
      description="The defaults a chapter opens with. The reader's own drawer changes the same settings while you read."
    >
      <div className="rounded-card bg-surface-raised p-4">
        <span className="block text-sm font-medium">Reading mode</span>
        <p className="mt-1 text-xs text-text-muted">
          How pages are laid out when a chapter opens.
        </p>
        <div
          role="radiogroup"
          aria-label="Default reading mode"
          data-testid="settings-reader-modes"
          className="mt-3 grid gap-2 sm:grid-cols-2"
        >
          {VIEW_OPTIONS.map((option) => {
            const checked = option.value === selectedView
            const Icon = VIEW_ICONS[option.value]
            return (
              <label
                key={option.value}
                className={`group relative flex cursor-pointer items-start gap-3 rounded-card border p-3.5 transition-colors focus-within:ring-2 focus-within:ring-accent/60 ${
                  checked
                    ? 'border-accent bg-active-tint'
                    : 'border-border bg-surface hover:border-text-subtle hover:bg-hover-tint'
                }`}
              >
                <input
                  type="radio"
                  name="settings-reader-mode"
                  value={option.value}
                  checked={checked}
                  onChange={() => void setReader(viewForOption(option.value))}
                  data-testid={`settings-reader-mode-${option.value}`}
                  className="sr-only"
                />
                <span
                  aria-hidden="true"
                  className={`flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
                    checked
                      ? 'bg-accent/15 text-accent'
                      : 'bg-surface-raised text-text-subtle group-hover:text-text'
                  }`}
                >
                  <Icon className="size-4" />
                </span>
                <span className="min-w-0 pr-6">
                  <span className="block text-sm font-medium">{option.label}</span>
                  <span className="mt-0.5 block text-xs text-text-muted">
                    {option.description}
                  </span>
                </span>
                {checked ? (
                  <Check className="absolute right-3 top-3 size-4 text-accent" aria-hidden="true" />
                ) : null}
              </label>
            )
          })}
        </div>
      </div>

      <Row label="Page fit" hint={FIT_OPTIONS.find((option) => option.value === reader.fit)?.hint}>
        <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Page fit">
          {FIT_OPTIONS.map((option) => {
            const active = reader.fit === option.value
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => void setReader({ fit: option.value })}
                data-testid={`settings-reader-fit-${option.value}`}
                className={`hit-target cursor-pointer rounded-card border px-3 text-sm transition-colors ${
                  active
                    ? 'border-accent bg-active-tint text-text'
                    : 'border-border bg-surface text-text-muted hover:border-text-subtle hover:text-text'
                }`}
              >
                {option.label}
              </button>
            )
          })}
        </div>
      </Row>

      <Row
        label="Page brightness"
        value={`${reader.brightness}%`}
        hint="Dims the page only, never the controls. 100% leaves the page untouched."
      >
        <input
          type="range"
          min={READER_BRIGHTNESS_MIN}
          max={READER_BRIGHTNESS_MAX}
          step={1}
          value={reader.brightness}
          onChange={(event) => void setReader({ brightness: clampBrightness(Number(event.target.value)) })}
          aria-label="Page brightness"
          aria-valuetext={`${reader.brightness} percent`}
          data-testid="settings-reader-brightness"
          className="w-full cursor-pointer accent-[var(--color-accent)]"
        />
        <div className="mt-1 flex justify-between font-mono text-[11px] tabular-nums text-text-subtle">
          <span>{READER_BRIGHTNESS_MIN}%</span>
          <span>{READER_BRIGHTNESS_MAX}%</span>
        </div>
      </Row>

      <Row
        label="Auto-scroll speed"
        value={`${speedPercentValue}%`}
        hint={
          stripMode
            ? 'The starting speed in the vertical strip; 100% is the fastest. [ and ] change it while it scrolls.'
            : 'Auto-scroll runs in the vertical strip only; the speed is kept for when you switch back.'
        }
      >
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            aria-label="Slower auto-scroll"
            data-testid="settings-reader-speed-slower"
            disabled={reader.autoScrollSpeed <= 1}
            onClick={() =>
              void setReader({ autoScrollSpeed: clampSpeedStep(reader.autoScrollSpeed - 1) })
            }
            className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border text-text-muted transition-colors hover:border-accent hover:text-text disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Minus className="size-3.5" />
          </button>
          <input
            type="range"
            min={1}
            max={READER_SPEED_STEPS}
            step={1}
            value={reader.autoScrollSpeed}
            onChange={(event) =>
              void setReader({ autoScrollSpeed: clampSpeedStep(Number(event.target.value)) })
            }
            aria-label="Auto-scroll speed"
            aria-valuetext={`${speedPercentValue} percent`}
            data-testid="settings-reader-speed"
            className="min-w-0 flex-1 cursor-pointer accent-[var(--color-accent)]"
          />
          <button
            type="button"
            aria-label="Faster auto-scroll"
            data-testid="settings-reader-speed-faster"
            disabled={reader.autoScrollSpeed >= READER_SPEED_STEPS}
            onClick={() =>
              void setReader({ autoScrollSpeed: clampSpeedStep(reader.autoScrollSpeed + 1) })
            }
            className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border text-text-muted transition-colors hover:border-accent hover:text-text disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus className="size-3.5" />
          </button>
        </div>
        <div className="mt-1.5 flex items-baseline justify-between text-[11px] text-text-subtle">
          <span>Slow</span>
          <span>Fast</span>
        </div>
      </Row>

      <div className="flex items-start justify-between gap-4 rounded-card bg-surface-raised p-4">
        <span className="min-w-0">
          <span className="block text-sm font-medium">Keep the display awake while reading</span>
          <span className="mt-1 block text-xs text-text-muted">
            Stops Windows from turning the screen off during a long chapter. Only while the reader
            is open.
          </span>
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={reader.keepAwake}
          aria-label="Keep the display awake while reading"
          data-testid="settings-reader-keep-awake"
          onClick={() => void setReader({ keepAwake: !reader.keepAwake })}
          className={`relative mt-0.5 h-6 w-11 shrink-0 cursor-pointer rounded-full border transition-colors ${
            reader.keepAwake ? 'border-accent bg-accent/70' : 'border-border bg-surface'
          }`}
        >
          <span
            className={`absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow-sm transition-transform ${
              reader.keepAwake ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      <p className="text-xs text-text-muted">
        Zoom is set per chapter in the reader itself, so it is not saved here.
      </p>
    </SettingsBoard>
  )
}
