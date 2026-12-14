import { useState } from 'react'
import {
  AlignJustify,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronDown,
  ChevronsDown,
  Contrast,
  Gauge,
  Keyboard,
  Layers,
  Lightbulb,
  Maximize2,
  Monitor,
  MousePointerClick,
  Palette,
  Pause,
  Play,
  Rows3,
  Sun,
  X,
  ZoomIn
} from 'lucide-react'

import {
  READER_BRIGHTNESS_MAX,
  READER_BRIGHTNESS_MIN,
  clampBrightness
} from '@shared/reader/brightness'
import {
  CONTROLS_ALPHA_STEPS,
  clampControlsAlpha
} from '@shared/reader/controlsAlpha'
import { type ColourFilter } from '@shared/reader/colourFilters'
import {
  VIEW_OPTIONS,
  type ReaderView,
  type ViewOption,
  optionForView
} from '@shared/reader/modes'
import type { FitMode } from '@shared/reader/fit'
import type { TopBarMode } from '@shared/reader/autoHide'
import { READER_KEYS_COLLAPSED, readerKeys } from '@shared/reader/keys'
import { READER_SPEED_STEPS } from '@shared/reader/speed'
import {
  READER_BACKGROUND_COLORS,
  colorToHex6,
  parseReaderColor,
  readerColorAlpha,
  readerSurfaceColor,
  withReaderColorAlpha,
  type ReaderBackground
} from '@shared/reader/surface'
import { FIT_ZOOM_SECTION_TITLE, FIT_ZOOM_SHORTCUTS } from '@shared/reader/topBar'
import {
  MAX_PAGE_WIDTH_MAX,
  MAX_PAGE_WIDTH_MIN,
  clampMaxPageWidth
} from '@shared/settings'

import { speedFromSliderInput } from './speedControl'
import { ZoomStepper } from './ZoomStepper'

export interface ReaderSettingsPanelProps {
  /** FR-RDR-33: the four modes share one setting pair, so the panel edits `view` directly. */
  readonly view: ReaderView
  readonly onViewChange: (option: ViewOption) => void
  /** FR-RDR-35: this title has its own saved view, so Reset has something to forget. */
  readonly savedForTitle: boolean
  /** FR-RDR-41: forget the title's view and apply the genre default. */
  readonly onResetTitleView: () => void
  /** FR-RDR-04: the same three fit choices the bar's menu offers. */
  readonly fit: FitMode
  readonly onFitChange: (fit: FitMode) => void
  /**
   * FR-RDR-53: the same zoom the bar's stepper drives. Below `FIT_ZOOM_LANE_MIN_BAR_PX` the bar
   * stops showing fit and zoom, and this panel is where they live — so the values are always real,
   * not a copy the panel keeps for itself.
   */
  readonly zoom: number
  readonly onZoomIn: () => void
  readonly onZoomOut: () => void
  readonly onZoomReset: () => void
  readonly speedStep: number
  readonly speedPercent: number
  readonly speedMaxPxPerSecond: number
  readonly onSpeedChange: (step: number) => void
  readonly autoRunning: boolean
  readonly onToggleAutoScroll: () => void
  /** FR-RDR-06a: 30..100, persisted globally. */
  readonly brightness: number
  readonly onBrightnessChange: (value: number) => void
  /** FR-RDR-46: none / gray / invert / night, painted on the page images only. */
  readonly colourFilter: ColourFilter
  readonly onColourFilterChange: (value: ColourFilter) => void
  /** FR-RDR-52: 100 / 85 / 70 / 50, one alpha for the chrome over the pages. 100 is shipped. */
  readonly controlsAlpha: number
  readonly onControlsAlphaChange: (value: number) => void
  /** The surface behind the pages: themed default, three presets, or a validated custom colour. */
  readonly background: ReaderBackground
  readonly backgroundCustom: string
  readonly onBackgroundChange: (value: ReaderBackground) => void
  readonly onBackgroundCustomChange: (value: string) => void
  /** FR-RDR-43: cap on the page column, 40..100 % of the window, default 100. */
  readonly maxPageWidth: number
  readonly onMaxPageWidthChange: (value: number) => void
  /** FR-RDR-39: the display-sleep blocker is held while this is on. */
  readonly keepAwake: boolean
  readonly onKeepAwakeChange: (value: boolean) => void
  /** FR-RDR-42: paged thirds turn pages; the middle third toggles this panel. Default on. */
  readonly clickZones: boolean
  readonly onClickZonesChange: (value: boolean) => void
  /** FR-RDR-37: 'auto' fades the chrome while reading down; 'always' keeps it pinned. */
  readonly topBarMode: TopBarMode
  readonly onTopBarModeChange: (value: TopBarMode) => void
  readonly onClose: () => void
}

const TIPS: ReadonlyArray<{ text: string }> = [
  { text: 'Add a repo under Extensions so there is something to read.' },
  { text: 'Open Browse, pick a manga, and press Read on its Details screen.' },
  { text: 'In the vertical strip, press the Space bar to start auto-scroll; press it again to pause.' },
  { text: 'Use [ and ] to change the speed while it scrolls; the mouse wheel hands control back.' }
]

/** FR-RDR-04: fits change where 100 % sits; the zoom stepper then works from there up to 200 %. */
const FIT_CHOICES: ReadonlyArray<{ value: FitMode; label: string; hint: string }> = [
  { value: 'width', label: 'Width', hint: 'Fills the window left to right' },
  { value: 'height', label: 'Height', hint: 'The whole page height at once' },
  { value: 'original', label: '1:1', hint: 'One image pixel per screen pixel' }
]

/** FR-RDR-46: the four treatments, exclusive — one look at a time, applied to the pages only. */
const COLOUR_CHOICES: ReadonlyArray<{ value: ColourFilter; label: string; hint: string }> = [
  { value: 'none', label: 'None', hint: 'The colours the site sent' },
  { value: 'gray', label: 'Gray', hint: 'Black and white, contrast untouched' },
  { value: 'invert', label: 'Invert', hint: 'White pages go black, hues kept' },
  { value: 'night', label: 'Night', hint: 'A warm, slightly dimmed page' }
]

/** Default carries no colour: the reader keeps its themed `bg-bg` surface. */
const BACKGROUND_CHOICES: ReadonlyArray<{
  value: Exclude<ReaderBackground, 'custom'>
  label: string
  color: string | null
}> = [
    { value: 'default', label: 'Default', color: null },
    { value: 'black', label: 'Black', color: READER_BACKGROUND_COLORS.black },
    { value: 'light', label: 'Light', color: READER_BACKGROUND_COLORS.light },
    { value: 'sepia', label: 'Sepia', color: READER_BACKGROUND_COLORS.sepia }
  ]

const ROW = 'flex items-center gap-2.5 rounded-lg px-2 py-2'
const ICON = 'size-4 shrink-0 text-text-subtle'
const HEADING = 'flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-text-subtle'

/**
 * The reader gear panel: how to start, the reader keys, and the settings that are built.
 * Reading mode is a real radio group over the four layouts; the Reader keeps the page+fraction
 * anchor, so switching layout never jumps to a different place in the chapter.
 */
export function ReaderSettingsPanel({
  view,
  onViewChange,
  savedForTitle,
  onResetTitleView,
  fit,
  onFitChange,
  zoom,
  onZoomIn,
  onZoomOut,
  onZoomReset,
  speedStep,
  speedPercent,
  speedMaxPxPerSecond,
  onSpeedChange,
  autoRunning,
  onToggleAutoScroll,
  brightness,
  onBrightnessChange,
  colourFilter,
  onColourFilterChange,
  controlsAlpha,
  onControlsAlphaChange,
  background,
  backgroundCustom,
  onBackgroundChange,
  onBackgroundCustomChange,
  maxPageWidth,
  onMaxPageWidthChange,
  keepAwake,
  onKeepAwakeChange,
  clickZones,
  onClickZonesChange,
  topBarMode,
  onTopBarModeChange,
  onClose
}: ReaderSettingsPanelProps) {
  const [tipsOpen, setTipsOpen] = useState(false)
  /** Reader keys start as a short list (the first three for this mode); the rest stay one click away. */
  const [keysOpen, setKeysOpen] = useState(false)
  /** Kept as a draft so a half-typed hex is not committed (or shown) until it parses. */
  const [backgroundDraft, setBackgroundDraft] = useState(backgroundCustom)
  const backgroundDraftValid = parseReaderColor(backgroundDraft) !== null
  /** While the typed code is invalid, the square and alpha keep showing the last valid colour. */
  const previewSource = backgroundDraftValid ? backgroundDraft : backgroundCustom
  const backgroundAlpha = Math.round(readerColorAlpha(previewSource) * 100)
  const backgroundHex = colorToHex6(previewSource) ?? '#000000'
  const customColor = readerSurfaceColor('custom', backgroundCustom) ?? backgroundCustom

  const commitBackground = (value: string): void => {
    setBackgroundDraft(value)
    const parsed = parseReaderColor(value)
    if (parsed !== null) onBackgroundCustomChange(parsed)
  }
  const changeBackgroundAlpha = (percent: number): void => {
    const next = withReaderColorAlpha(previewSource, percent / 100)
    if (next === null) return
    setBackgroundDraft(next)
    onBackgroundCustomChange(next)
  }
  const pickBackground = (value: string): void => {
    const next = withReaderColorAlpha(value, readerColorAlpha(previewSource))
    if (next === null) return
    setBackgroundDraft(next)
    onBackgroundCustomChange(next)
  }
  const strip = view.mode === 'webtoon'
  const activeOption = optionForView(view)
  /** The list follows the mode: strip has Space and speed, paged flips with RTL. F is disabled in Auto-hide. */
  const keys = readerKeys(view, topBarMode)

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
            data-tour="reader-settings-close"
            className="flex size-7 items-center justify-center rounded-md text-text-muted hover:bg-hover-tint hover:text-text"
          >
            <X className="size-4" />
          </button>
        </div>

        {/*
          FR-RDR-53: fit and zoom are the bar's only controls that leave it when the bar is
          cramped — they are the ones that run into the centred page group. They land here, at the
          top, with the same values, range and reset. The section is here at every width so the
          tour and the reader's memory of the panel do not depend on how wide the window is.
        */}
        <section className="space-y-1" data-testid="reader-settings-zoom-fit" data-tour="reader-settings-fit">
          <h3 className={`${HEADING} px-2 pt-1`}>
            <ZoomIn className={ICON} />
            {FIT_ZOOM_SECTION_TITLE}
          </h3>
          {/* FR-RDR-04: the same three fits as the bar menu; 100 % is whatever this fit means. */}
          <div className={`${ROW} flex-col items-stretch gap-1.5`}>
            <span className="flex items-center gap-2.5 text-xs text-text-muted">
              <Maximize2 className={ICON} />
              Page fit
            </span>
            <div
              className="grid grid-cols-3 gap-1"
              role="group"
              aria-label="Page fit"
              data-testid="reader-settings-fit"
            >
              {FIT_CHOICES.map((choice) => (
                <button
                  key={choice.value}
                  type="button"
                  aria-pressed={fit === choice.value}
                  title={choice.hint}
                  data-testid={`reader-settings-fit-${choice.value}`}
                  onClick={() => onFitChange(choice.value)}
                  className={`rounded-md border px-2 py-1.5 text-xs transition-colors ${fit === choice.value
                      ? 'border-accent bg-accent/15 text-text'
                      : 'border-border text-text-muted hover:border-accent/60 hover:bg-hover-tint hover:text-text'
                    }`}
                >
                  {choice.label}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-text-subtle">
              {FIT_CHOICES.find((choice) => choice.value === fit)?.hint}. Zoom scales this fit
              from 50 % to 200 %.
            </p>
          </div>
          {/*
            The bar's − % + is the same component (`ZoomStepper`), so the percentage here always
            matches the page and the reset behaves identically wherever the reader finds it.
          */}
          <div className={`${ROW} justify-between`}>
            <span className="text-xs text-text-muted">Zoom</span>
            <ZoomStepper
              zoom={zoom}
              onZoomIn={onZoomIn}
              onZoomOut={onZoomOut}
              onReset={onZoomReset}
              testId="reader-settings-zoom"
            />
          </div>
          <p className={`${ROW} text-[11px] text-text-subtle`}>{FIT_ZOOM_SHORTCUTS}</p>
        </section>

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
          <button
            type="button"
            aria-expanded={keysOpen}
            data-testid="reader-settings-keys-toggle"
            onClick={() => setKeysOpen((open) => !open)}
            className={`${ROW} justify-between border border-border/70 bg-surface/60 text-xs text-text hover:bg-hover-tint`}
          >
            <span className="flex items-center gap-2.5">
              <Keyboard className={`${ICON} text-accent`} />
              Reader keys
            </span>
            <span className="flex items-center gap-2 text-[11px] text-text-subtle">
              {keysOpen ? 'Show fewer' : `${READER_KEYS_COLLAPSED} of ${keys.length}`}
              <ChevronDown
                className={`size-3.5 transition-transform ${keysOpen ? 'rotate-180' : ''}`}
              />
            </span>
          </button>
          <dl className="space-y-0.5" data-testid="reader-settings-keys">
            {(keysOpen ? keys : keys.slice(0, READER_KEYS_COLLAPSED)).map((entry) => (
              <div
                key={entry.keys}
                className={ROW}
                data-key-disabled={entry.disabled === true ? 'true' : undefined}
              >
                <kbd
                  className={`w-[74px] shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] ${
                    entry.disabled === true
                      ? 'border-border/50 bg-surface/50 text-text-subtle line-through opacity-60'
                      : 'border-border bg-surface text-text'
                  }`}
                >
                  {entry.keys}
                </kbd>
                <dd className={`text-xs ${entry.disabled === true ? 'text-text-subtle' : 'text-text-muted'}`}>
                  {entry.action}
                </dd>
              </div>
            ))}
          </dl>
          <button
            type="button"
            data-testid="reader-settings-keys-more"
            onClick={() => setKeysOpen((open) => !open)}
            className="w-full rounded-md px-2 py-1 text-left text-[11px] text-text-subtle hover:bg-hover-tint hover:text-text"
          >
            {keysOpen ? 'Show fewer shortcuts' : `View all ${keys.length} shortcuts`}
          </button>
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
          {/*
            FR-RDR-46: colour treatments, next to brightness because both change the page and
            neither touches the chrome. Exclusive: `invert` already rotates the hue back, so
            stacking grayscale under it would only wash the result out.
          */}
          <div className={`${ROW} flex-col items-stretch gap-1.5`}>
            <span className="flex items-center gap-2.5 text-xs text-text-muted">
              <Contrast className={ICON} />
              Colour
            </span>
            <div
              className="grid grid-cols-4 gap-1"
              role="group"
              aria-label="Page colour"
              data-testid="reader-settings-filter"
            >
              {COLOUR_CHOICES.map((choice) => (
                <button
                  key={choice.value}
                  type="button"
                  aria-pressed={colourFilter === choice.value}
                  title={choice.hint}
                  data-testid={`reader-settings-filter-${choice.value}`}
                  onClick={() => onColourFilterChange(choice.value)}
                  className={`rounded-md border px-2 py-1.5 text-xs transition-colors ${colourFilter === choice.value
                      ? 'border-accent bg-accent/15 text-text'
                      : 'border-border text-text-muted hover:border-accent/60 hover:bg-hover-tint hover:text-text'
                    }`}
                >
                  {choice.label}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-text-subtle">
              {COLOUR_CHOICES.find((choice) => choice.value === colourFilter)?.hint}. The pages only
              — this panel and the bar keep their colours.
            </p>
          </div>
          {/* FR-RDR-37: auto-hide is the default. Full screen still hides the bar through focus
              mode; this only decides what a normal window does while reading down a chapter. */}
          <div className={`${ROW} flex-col items-stretch gap-1.5`}>
            <span className="flex items-center gap-2.5 text-xs text-text-muted">
              <BookOpen aria-hidden="true" className={ICON} />
              Top bar
            </span>
            <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Top bar mode">
              {(
                [
                  { value: 'auto', label: 'Auto-hide', hint: 'Recommended' },
                  { value: 'always', label: 'Always visible', hint: 'Pinned' }
                ] as const
              ).map((choice) => (
                <button
                  key={choice.value}
                  type="button"
                  role="radio"
                  aria-checked={topBarMode === choice.value}
                  data-testid={`reader-settings-topbar-${choice.value}`}
                  onClick={() => onTopBarModeChange(choice.value)}
                  className={`cursor-pointer rounded-card border px-3 py-2 text-left text-xs transition-colors ${
                    topBarMode === choice.value
                      ? 'border-accent bg-accent/10 text-text'
                      : 'border-border text-text-muted hover:border-accent/40 hover:text-text'
                  }`}
                >
                  <span className="block font-medium">{choice.label}</span>
                  <span className="text-[10px] text-text-subtle">{choice.hint}</span>
                </button>
              ))}
            </div>
          </div>
          {/*
            FR-RDR-52: one alpha for everything that floats over the page. The ladder is four
            steps because each one has to stay legible over a white page; the blur rises as the
            fill drops, which is what keeps 50 % readable instead of just see-through.
          */}
          <div className={`${ROW} flex-col items-stretch gap-1.5`}>
            <div className="flex items-center justify-between text-xs text-text-muted">
              <span className="flex items-center gap-2.5">
                <Layers className={ICON} />
                Controls
              </span>
              <span
                className="font-mono tabular-nums"
                data-testid="reader-settings-controls-value"
              >
                {controlsAlpha}%
              </span>
            </div>
            <input
              type="range"
              min={CONTROLS_ALPHA_STEPS[CONTROLS_ALPHA_STEPS.length - 1]}
              max={CONTROLS_ALPHA_STEPS[0]}
              step={5}
              value={controlsAlpha}
              aria-label="Controls opacity"
              aria-valuetext={`${controlsAlpha} percent`}
              data-testid="reader-settings-controls"
              onChange={(event) =>
                onControlsAlphaChange(clampControlsAlpha(Number(event.target.value)))
              }
              className="w-full accent-accent"
            />
            <p className="text-[11px] text-text-subtle">
              100% is the shipped bar. Below it the page reads through and the bar blurs more, so
              it stays legible. This panel never fades.
            </p>
          </div>
          {/* The surface behind the pages: themed default, three presets, or a custom colour. */}
          <div className={`${ROW} flex-col items-stretch gap-2`}>
            <span className="flex items-center gap-2.5 text-xs text-text-muted">
              <Palette className={ICON} />
              Background
            </span>
            <div
              className="flex items-center gap-2"
              role="radiogroup"
              aria-label="Reader background"
              data-testid="reader-settings-background"
            >
              {BACKGROUND_CHOICES.map((choice) => {
                const active = background === choice.value
                return (
                  <button
                    key={choice.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    aria-label={choice.label}
                    title={choice.label}
                    data-testid={`reader-settings-bg-${choice.value}`}
                    onClick={() => onBackgroundChange(choice.value)}
                    className={`size-7 rounded-full border transition ${choice.color === null ? 'bg-bg' : ''
                      } ${active
                        ? 'border-accent ring-2 ring-accent ring-offset-2 ring-offset-surface-raised'
                        : 'border-border hover:border-accent/60'
                      }`}
                    style={choice.color === null ? undefined : { backgroundColor: choice.color }}
                  />
                )
              })}
              <button
                type="button"
                role="radio"
                aria-checked={background === 'custom'}
                aria-label="Custom background"
                data-testid="reader-settings-bg-custom"
                onClick={() => onBackgroundChange('custom')}
                className={`ml-auto flex items-center gap-1.5 rounded-pill border px-2.5 py-1 text-[11px] transition ${background === 'custom'
                    ? 'border-accent bg-accent/10 text-text'
                    : 'border-border text-text-muted hover:border-accent/60 hover:bg-hover-tint hover:text-text'
                  }`}
              >
                <span
                  className="size-3 rounded-full border border-border"
                  style={{ backgroundColor: customColor }}
                />
                Custom
              </button>
            </div>
            {background === 'custom' ? (
              <div
                className="space-y-2.5 rounded-lg border border-border/60 bg-surface/40 p-3"
                data-testid="reader-settings-bg-editor"
              >
                <div className="space-y-1.5">
                  <span className="block text-[11px] font-medium text-text-muted">Colour</span>
                  <input
                    type="color"
                    value={backgroundHex}
                    aria-label="Pick a background colour"
                    title="Pick any colour"
                    data-testid="reader-settings-bg-picker"
                    onChange={(event) => pickBackground(event.target.value)}
                    className="block size-16 cursor-pointer rounded-lg border-2 border-border bg-transparent p-1 transition hover:border-accent/60"
                  />
                </div>
                <label className="block space-y-1">
                  <span className="block text-[11px] text-text-subtle">Colour code</span>
                  <input
                    type="text"
                    value={backgroundDraft}
                    spellCheck={false}
                    aria-label="Background colour value"
                    aria-invalid={!backgroundDraftValid}
                    data-testid="reader-settings-bg-value"
                    onChange={(event) => commitBackground(event.target.value)}
                    className={`w-full rounded-md border bg-surface px-2.5 py-1.5 font-mono text-xs text-text outline-none ${backgroundDraftValid
                        ? 'border-border focus:border-accent'
                        : 'border-danger'
                      }`}
                  />
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-text-subtle">Alpha</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={backgroundAlpha}
                    aria-label={`Background opacity, ${backgroundAlpha} percent`}
                    data-testid="reader-settings-bg-alpha"
                    onChange={(event) => changeBackgroundAlpha(Number(event.target.value))}
                    className="min-w-0 flex-1 accent-accent"
                  />
                  <span className="w-8 text-right font-mono text-[11px] tabular-nums text-text-muted">
                    {backgroundAlpha}%
                  </span>
                </div>
                <p className="text-[11px] text-text-subtle">
                  Hex or rgb()/rgba(); click the square to pick any colour.
                </p>
              </div>
            ) : (
              <p className="text-[11px] text-text-subtle">
                Default follows the app background; the presets keep it fixed.
              </p>
            )}
          </div>
          {/* FR-RDR-43: a cap on the page column, applied on top of Fit width in both families. */}
          <div className={`${ROW} flex-col items-stretch gap-1.5`}>
            <div className="flex items-center justify-between text-xs text-text-muted">
              <span className="flex items-center gap-2.5">
                <Maximize2 className={ICON} />
                Max page width
              </span>
              <span
                className="font-mono tabular-nums"
                data-testid="reader-settings-max-width-value"
              >
                {maxPageWidth}%
              </span>
            </div>
            <input
              type="range"
              min={MAX_PAGE_WIDTH_MIN}
              max={MAX_PAGE_WIDTH_MAX}
              step={1}
              value={maxPageWidth}
              aria-label={`Max page width, ${MAX_PAGE_WIDTH_MIN} to ${MAX_PAGE_WIDTH_MAX} percent of the window`}
              aria-valuetext={`${maxPageWidth} percent of the window`}
              data-testid="reader-settings-max-width"
              onChange={(event) => onMaxPageWidthChange(clampMaxPageWidth(Number(event.target.value)))}
              className="w-full accent-accent"
            />
            <p className="text-[11px] text-text-subtle">
              Caps the page column and centres it; Fit width fits to the cap, not the whole window.
            </p>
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
              className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors ${keepAwake ? 'border-accent bg-accent/70' : 'border-border bg-surface'
                }`}
            >
              <span
                className={`absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow-sm transition-transform ${keepAwake ? 'translate-x-5' : 'translate-x-0'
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
            Choose how pages are laid out. Switching keeps your place in the chapter.
          </p>
          <div
            role="radiogroup"
            aria-label="Reading mode"
            data-testid="reader-view-options"
            className="grid grid-cols-2 gap-1.5 px-2"
          >
            {VIEW_OPTIONS.map((option) => {
              const Icon = VIEW_ICONS[option.value]
              const active = option.value === activeOption
              return (
                <label
                  key={option.value}
                  className={`flex cursor-pointer flex-col items-center gap-1 rounded-lg border px-2 py-2 text-center transition-colors focus-within:ring-2 focus-within:ring-accent/60 ${active
                      ? 'border-accent bg-accent/10 text-text'
                      : 'border-border text-text-subtle hover:bg-hover-tint'
                    }`}
                >
                  <input
                    type="radio"
                    name="reader-view"
                    value={option.value}
                    checked={active}
                    onChange={() => onViewChange(option.value)}
                    data-testid={`reader-view-${option.value}`}
                    className="sr-only"
                  />
                  <Icon className="size-4" aria-hidden="true" />
                  <span className="block text-[11px] font-medium leading-tight text-text">
                    {option.label}
                  </span>
                  <span className="block text-[10px] leading-tight text-text-subtle">
                    {option.description}
                  </span>
                </label>
              )
            })}
          </div>
          {/*
            FR-RDR-35 / FR-RDR-41: the radio group always shows the effective view; this row says
            where it came from. "Saved for this title" is the only state with something to undo —
            Reset forgets the title and returns to the genre default, not to a fixed mode.
          */}
          <div
            className={`${ROW} justify-between gap-2 px-2`}
            data-testid="reader-view-source"
          >
            <span className="min-w-0 text-[11px] text-text-subtle">
              {savedForTitle
                ? 'Saved for this title.'
                : 'Using the default for this kind of title (best-effort from its genres).'}
            </span>
            {savedForTitle ? (
              <button
                type="button"
                onClick={onResetTitleView}
                data-testid="reader-view-reset"
                className="shrink-0 rounded-pill border border-border px-2.5 py-1 text-[11px] text-text hover:border-accent hover:bg-hover-tint"
              >
                Reset to default
              </button>
            ) : null}
          </div>
          {/* FR-RDR-42: the zones only exist in paged modes, so the switch only appears there. */}
          {strip ? (
            <p className={`${ROW} text-xs text-text-muted`}>
              Click zones are for the paged modes; the strip is one continuous scroll.
            </p>
          ) : (
            <div className={`${ROW} justify-between`}>
              <span className="flex min-w-0 items-start gap-2.5">
                <MousePointerClick className={`${ICON} mt-0.5`} />
                <span className="min-w-0">
                  <span className="block text-xs text-text">Click zones</span>
                  <span className="block text-[11px] text-text-subtle">
                    Left and right thirds turn the page; the middle opens this panel.
                  </span>
                </span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={clickZones}
                aria-label="Click zones"
                data-testid="reader-settings-click-zones"
                onClick={() => onClickZonesChange(!clickZones)}
                className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors ${clickZones ? 'border-accent bg-accent/70' : 'border-border bg-surface'
                  }`}
              >
                <span
                  className={`absolute left-0.5 top-0.5 size-5 rounded-full bg-white shadow-sm transition-transform ${clickZones ? 'translate-x-5' : 'translate-x-0'
                    }`}
                />
              </button>
            </div>
          )}
        </section>
      </section>
    </div>
  )
}

/** One recognisable glyph per layout, all from the same icon set as the rest of the bar. */
const VIEW_ICONS: Record<ViewOption, typeof ArrowRight> = {
  'paged-ltr': ArrowRight,
  'paged-rtl': ArrowLeft,
  strip: Rows3,
  'strip-gaps': AlignJustify
}
