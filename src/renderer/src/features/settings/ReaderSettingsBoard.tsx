import type { ReactNode } from 'react'

import {
  MAX_PRELOAD_PAGES,
  MIN_PRELOAD_PAGES
} from '@shared/reader/pageWindow'
import {
  READER_BRIGHTNESS_MAX,
  READER_BRIGHTNESS_MIN,
  clampBrightness
} from '@shared/reader/brightness'
import {
  READER_SPEED_MAX_PX_PER_S,
  READER_SPEED_STEPS,
  clampSpeedStep,
  speedStepToPxPerSecond
} from '@shared/reader/speed'
import {
  VIEW_OPTIONS,
  optionForView,
  viewForOption,
  type ReaderView
} from '@shared/reader/modes'
import type { FitMode } from '@shared/reader/fit'
import { useSettings } from '@/store/settings'

import { SettingsBoard } from './SettingsBoard'

const FIT_OPTIONS: ReadonlyArray<{ value: FitMode; label: string; hint: string }> = [
  { value: 'width', label: 'Fit width', hint: 'The page fills the window left to right.' },
  { value: 'height', label: 'Fit height', hint: 'The whole page height is visible at once.' },
  { value: 'original', label: '1:1', hint: 'The page at its own size, as the source served it.' }
]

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
 * Only settings a screen actually reads are offered. `background`, `pauseOnBlur`, `scrubber`,
 * `clickZones`, `topBar` and `pageTurnSeconds` still live in the schema but have no consumer in
 * this build; `zoom` is per session by design (FR-RDR-04), so it is not a preference.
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
  const speedPx = Math.round(speedStepToPxPerSecond(reader.autoScrollSpeed, READER_SPEED_MAX_PX_PER_S))

  return (
    <SettingsBoard
      title="Reader"
      description="The defaults a chapter opens with. The reader's own drawer changes the same settings while you read."
    >
      <fieldset className="rounded-card bg-surface-raised p-4">
        <legend className="px-1 text-sm font-medium">Reading mode</legend>
        <div
          role="radiogroup"
          aria-label="Default reading mode"
          data-testid="settings-reader-modes"
          className="mt-3 grid gap-2 sm:grid-cols-2"
        >
          {VIEW_OPTIONS.map((option) => {
            const checked = option.value === selectedView
            return (
              <label
                key={option.value}
                className={`flex cursor-pointer items-start gap-3 rounded-card border p-3 transition-colors ${
                  checked
                    ? 'border-accent bg-active-tint'
                    : 'border-border bg-surface hover:border-text-subtle'
                }`}
              >
                <input
                  type="radio"
                  name="settings-reader-mode"
                  value={option.value}
                  checked={checked}
                  onChange={() => void setReader(viewForOption(option.value))}
                  data-testid={`settings-reader-mode-${option.value}`}
                  className="mt-0.5 size-4 shrink-0 cursor-pointer accent-[var(--color-accent)]"
                />
                <span className="min-w-0">
                  <span className="block text-sm font-medium">{option.label}</span>
                  <span className="mt-0.5 block text-xs text-text-muted">{option.description}</span>
                </span>
              </label>
            )
          })}
        </div>
      </fieldset>

      <Row label="Page fit" hint={FIT_OPTIONS.find((option) => option.value === reader.fit)?.hint}>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Page fit">
          {FIT_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={reader.fit === option.value}
              onClick={() => void setReader({ fit: option.value })}
              data-testid={`settings-reader-fit-${option.value}`}
              className={`hit-target cursor-pointer rounded-pill border px-4 text-sm transition-colors ${
                reader.fit === option.value
                  ? 'border-accent bg-active-tint text-text'
                  : 'border-border bg-surface text-text-muted hover:border-text-subtle hover:text-text'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </Row>

      <Row
        label="Pages kept ahead"
        value={`${reader.preloadPages} ${reader.preloadPages === 1 ? 'page' : 'pages'}`}
        hint="How many pages past the one you are on stay loaded, so the next page is already there."
      >
        <input
          type="range"
          min={MIN_PRELOAD_PAGES}
          max={MAX_PRELOAD_PAGES}
          step={1}
          value={reader.preloadPages}
          onChange={(event) => void setReader({ preloadPages: Number(event.target.value) })}
          aria-label="Pages kept ahead"
          data-testid="settings-reader-preload"
          className="w-full cursor-pointer accent-[var(--color-accent)]"
        />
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
          data-testid="settings-reader-brightness"
          className="w-full cursor-pointer accent-[var(--color-accent)]"
        />
      </Row>

      <Row
        label="Auto-scroll speed"
        value={`${reader.autoScrollSpeed} / ${READER_SPEED_STEPS} · ${speedPx} px/s`}
        hint="The starting speed when auto-scroll begins. ↑ and ↓ change it while it runs."
      >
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
          data-testid="settings-reader-speed"
          className="w-full cursor-pointer accent-[var(--color-accent)]"
        />
      </Row>

      <div className="rounded-card bg-surface-raised p-4">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={reader.keepAwake}
            onChange={(event) => void setReader({ keepAwake: event.target.checked })}
            data-testid="settings-reader-keep-awake"
            className="mt-1 size-4 shrink-0 cursor-pointer accent-[var(--color-accent)]"
          />
          <span className="min-w-0">
            <span className="block text-sm font-medium">Keep the display awake while reading</span>
            <span className="mt-1 block text-xs text-text-muted">
              Stops Windows from turning the screen off during a long chapter. Only while the
              reader is open.
            </span>
          </span>
        </label>
      </div>

      <p className="text-xs text-text-muted">
        Zoom is set per chapter in the reader itself, so it is not saved here.
      </p>
    </SettingsBoard>
  )
}
