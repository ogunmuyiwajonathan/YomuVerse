/**
 * Novel reader settings panel (FR-NOV-06).
 *
 * A floating sheet, not a route: opening it never navigates, closing it never
 * loses the position. It is deliberately opaque — a translucent panel over a
 * page of prose makes both unreadable — and the theme swatches paint their own
 * label inside the sample, so a light swatch never carries light text.
 */

import { Check, X } from 'lucide-react'
import { useEffect, useRef } from 'react'

import {
  AUTO_SCROLL_MAX,
  AUTO_SCROLL_MIN,
  COLUMN_CH,
  FONT_LABELS,
  FONT_SIZE_MAX,
  FONT_SIZE_MIN,
  FONT_STACKS,
  LINE_HEIGHT_MAX,
  LINE_HEIGHT_MIN,
  MARGIN_LABELS,
  MARGIN_PX,
  READER_THEMES,
  READER_THEME_KEYS,
  WIDTH_LABELS,
  resolveTheme,
  type ReaderFontKey,
  type ReaderMode,
  type ReaderPrefs,
  type ReaderThemeKey
} from './readerPrefs'

const SECTION = 'mb-4'
const LEGEND = 'mb-1.5 block text-[11px] font-medium uppercase tracking-wide text-white/45'
const SEGMENT_BASE =
  'cursor-pointer rounded-lg px-2 py-1.5 text-xs transition-colors ring-1 ring-inset'

interface PanelProps {
  prefs: ReaderPrefs
  onChange: (patch: Partial<ReaderPrefs>) => void
  onClose: () => void
  onReset: () => void
  autoScrolling: boolean
  onToggleAutoScroll: () => void
}

function Segment({
  active,
  onClick,
  children,
  testid
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
  testid: string
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`${SEGMENT_BASE} ${
        active
          ? 'bg-white/90 font-semibold text-[#10162B] ring-white'
          : 'text-white/70 ring-white/15 hover:bg-white/5 hover:text-white'
      }`}
      data-testid={testid}
    >
      {children}
    </button>
  )
}

function Toggle({
  label,
  checked,
  onClick,
  testid
}: {
  label: string
  checked: boolean
  onClick: () => void
  testid: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onClick}
      className="flex w-full cursor-pointer items-center justify-between rounded-lg px-1 py-1.5 text-xs text-white/80 hover:text-white"
      data-testid={testid}
    >
      <span>{label}</span>
      <span
        aria-hidden="true"
        className={`relative h-4 w-7 rounded-full transition-colors ${checked ? 'bg-[#2EA8FF]' : 'bg-white/20'}`}
      >
        <span
          className={`absolute top-0.5 size-3 rounded-full bg-white transition-transform ${checked ? 'translate-x-3.5' : 'translate-x-0.5'}`}
        />
      </span>
    </button>
  )
}

export function ReaderSettingsPanel({ prefs, onChange, onClose, onReset, autoScrolling, onToggleAutoScroll }: PanelProps) {
  const panelRef = useRef<HTMLDivElement>(null)

  // Outside click and Esc close the sheet. Captured so the reader's own Esc
  // handler does not also fire and leave the book.
  useEffect(() => {
    const onPointerDown = (event: MouseEvent): void => {
      const panel = panelRef.current
      if (!panel) return
      const target = event.target as Node | null
      if (target && !panel.contains(target) && !(target as HTMLElement).closest?.('[data-testid="reader-settings-toggle"]')) {
        onClose()
      }
    }
    window.addEventListener('mousedown', onPointerDown)
    return () => window.removeEventListener('mousedown', onPointerDown)
  }, [onClose])

  const activeTheme = resolveTheme(prefs)

  return (
    <div
      ref={panelRef}
      className="app-no-drag fixed right-3 top-12 z-50 flex max-h-[calc(100vh-4.5rem)] w-[320px] flex-col overflow-y-auto rounded-2xl border border-white/10 bg-[#0C1530] p-3.5 text-white shadow-2xl [scrollbar-width:thin]"
      role="dialog"
      aria-label="Reading settings"
      data-testid="reader-settings-panel"
      onMouseDown={(event) => event.stopPropagation()}
    >
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold">Reading</h2>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onReset}
            className="cursor-pointer rounded-md px-2 py-1 text-[11px] text-white/55 hover:bg-white/10 hover:text-white"
            data-testid="reader-settings-reset"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-md p-1 text-white/60 hover:bg-white/10 hover:text-white"
            aria-label="Close settings"
            data-testid="reader-settings-close"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
      </div>

      <div className={SECTION}>
        <span className={LEGEND}>Mode</span>
        <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Reading mode">
          {(['scroll', 'pages'] as ReaderMode[]).map((mode) => (
            <Segment
              key={mode}
              active={prefs.mode === mode}
              onClick={() => onChange({ mode })}
              testid={`reader-mode-${mode}`}
            >
              {mode === 'scroll' ? 'Scroll' : 'Pages'}
            </Segment>
          ))}
        </div>
      </div>

      <div className={SECTION}>
        <span className={LEGEND}>Theme</span>
        <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Theme">
          {READER_THEME_KEYS.map((key) => {
            const theme = key === 'custom' ? resolveTheme({ ...prefs, theme: 'custom' }) : READER_THEMES[key as Exclude<ReaderThemeKey, 'custom'>]
            const active = prefs.theme === key
            return (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={theme.label}
                title={theme.label}
                onClick={() => onChange({ theme: key })}
                className={`relative flex h-11 cursor-pointer flex-col items-center justify-center rounded-lg ring-1 ring-inset transition ${
                  active ? 'ring-2 ring-[#2EA8FF]' : 'ring-white/15 hover:ring-white/35'
                }`}
                style={{ background: theme.bg }}
                data-testid={`reader-theme-${key}`}
              >
                <span aria-hidden="true" className="text-[13px] font-semibold leading-none" style={{ color: theme.text }}>
                  Aa
                </span>
                {active ? (
                  <span className="absolute -right-1 -top-1 grid size-4 place-items-center rounded-full bg-[#2EA8FF] text-[#08122A]">
                    <Check aria-hidden="true" className="size-3" strokeWidth={3} />
                  </span>
                ) : null}
              </button>
            )
          })}
        </div>
        <p className="mt-1.5 truncate text-[11px] text-white/45" data-testid="reader-theme-label">
          {activeTheme.label}
        </p>
        {prefs.theme === 'custom' ? (
          <div className="mt-2 flex items-center gap-2 text-[11px] text-white/60">
            <label className="flex items-center gap-1.5">
              Background
              <input
                type="color"
                value={prefs.customBg}
                onChange={(event) => onChange({ customBg: event.target.value })}
                className="h-6 w-8 cursor-pointer rounded border border-white/20 bg-transparent"
                data-testid="reader-custom-bg"
              />
            </label>
            <label className="flex items-center gap-1.5">
              Text
              <input
                type="color"
                value={prefs.customText}
                onChange={(event) => onChange({ customText: event.target.value })}
                className="h-6 w-8 cursor-pointer rounded border border-white/20 bg-transparent"
                data-testid="reader-custom-text"
              />
            </label>
          </div>
        ) : null}
      </div>

      <div className={SECTION}>
        <span className={LEGEND}>Font</span>
        <div className="grid grid-cols-2 gap-1.5">
          {(Object.keys(FONT_STACKS) as ReaderFontKey[]).map((font) => (
            <Segment
              key={font}
              active={prefs.font === font}
              onClick={() => onChange({ font })}
              testid={`reader-font-${font}`}
            >
              <span style={{ fontFamily: FONT_STACKS[font] }}>{FONT_LABELS[font]}</span>
            </Segment>
          ))}
        </div>
      </div>

      <div className={SECTION}>
        <div className="mb-1 flex items-baseline justify-between">
          <span className={LEGEND}>Size</span>
          <span className="text-[11px] tabular-nums text-white/55" data-testid="reader-size-value">
            {prefs.fontSize}px
          </span>
        </div>
        <input
          type="range"
          min={FONT_SIZE_MIN}
          max={FONT_SIZE_MAX}
          step={1}
          value={prefs.fontSize}
          onChange={(event) => onChange({ fontSize: Number(event.target.value) })}
          className="w-full accent-[#2EA8FF]"
          aria-label="Font size"
          data-testid="reader-size-slider"
        />
      </div>

      <div className={SECTION}>
        <div className="mb-1 flex items-baseline justify-between">
          <span className={LEGEND}>Line height</span>
          <span className="text-[11px] tabular-nums text-white/55" data-testid="reader-lineheight-value">
            {prefs.lineHeight.toFixed(2)}
          </span>
        </div>
        <input
          type="range"
          min={LINE_HEIGHT_MIN}
          max={LINE_HEIGHT_MAX}
          step={0.05}
          value={prefs.lineHeight}
          onChange={(event) => onChange({ lineHeight: Number(event.target.value) })}
          className="w-full accent-[#2EA8FF]"
          aria-label="Line height"
          data-testid="reader-lineheight-slider"
        />
      </div>

      <div className={SECTION}>
        <span className={LEGEND}>Column</span>
        <div className="grid grid-cols-3 gap-1.5">
          {WIDTH_LABELS.map((label, level) => (
            <Segment
              key={label}
              active={prefs.widthLevel === level}
              onClick={() => onChange({ widthLevel: level as 0 | 1 | 2 })}
              testid={`reader-width-${level}`}
            >
              <span className="block">{label}</span>
              <span className="block text-[10px] opacity-60">{COLUMN_CH[level]}ch</span>
            </Segment>
          ))}
        </div>
        <div className="mt-1.5 grid grid-cols-3 gap-1.5">
          {MARGIN_LABELS.map((label, level) => (
            <Segment
              key={label}
              active={prefs.marginLevel === level}
              onClick={() => onChange({ marginLevel: level as 0 | 1 | 2 })}
              testid={`reader-margin-${level}`}
            >
              <span className="block">{label}</span>
              <span className="block text-[10px] opacity-60">{MARGIN_PX[level]}px</span>
            </Segment>
          ))}
        </div>
      </div>

      <div className={SECTION}>
        <span className={LEGEND}>Text</span>
        <Toggle
          label="Justify text"
          checked={prefs.justify}
          onClick={() => onChange({ justify: !prefs.justify })}
          testid="reader-toggle-justify"
        />
        <Toggle
          label="First-line indent"
          checked={prefs.indent}
          onClick={() => onChange({ indent: !prefs.indent })}
          testid="reader-toggle-indent"
        />
        <Toggle
          label="Hyphenation"
          checked={prefs.hyphenate}
          onClick={() => onChange({ hyphenate: !prefs.hyphenate })}
          testid="reader-toggle-hyphenate"
        />
      </div>

      <div className={SECTION}>
        <div className="mb-1 flex items-baseline justify-between">
          <span className={LEGEND}>Brightness</span>
          <span className="text-[11px] tabular-nums text-white/55">{Math.round(prefs.brightness * 100)}%</span>
        </div>
        <input
          type="range"
          min={0.5}
          max={1.2}
          step={0.01}
          value={prefs.brightness}
          onChange={(event) => onChange({ brightness: Number(event.target.value) })}
          className="w-full accent-[#2EA8FF]"
          aria-label="Brightness"
          data-testid="reader-brightness-slider"
        />
      </div>

      {prefs.mode === 'scroll' ? (
        <div className={SECTION}>
          <span className={LEGEND}>Auto-scroll</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              role="switch"
              aria-checked={autoScrolling}
              onClick={onToggleAutoScroll}
              className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs ring-1 ring-inset transition ${
                autoScrolling
                  ? 'bg-[#2EA8FF] font-semibold text-[#08122A] ring-[#2EA8FF]'
                  : 'text-white/70 ring-white/15 hover:bg-white/5'
              }`}
              data-testid="reader-autoscroll-toggle"
            >
              {autoScrolling ? 'Running' : 'Start'}
            </button>
            <input
              type="range"
              min={AUTO_SCROLL_MIN}
              max={AUTO_SCROLL_MAX}
              step={5}
              value={prefs.autoScrollSpeed}
              onChange={(event) => onChange({ autoScrollSpeed: Number(event.target.value) })}
              className="min-w-0 flex-1 accent-[#2EA8FF]"
              aria-label="Auto-scroll speed"
              data-testid="reader-autoscroll-speed"
            />
            <span className="w-9 shrink-0 text-right text-[11px] tabular-nums text-white/55">
              {prefs.autoScrollSpeed}
            </span>
          </div>
          <p className="mt-1 text-[10px] text-white/40">Space starts and stops it.</p>
        </div>
      ) : (
        <p className="text-[10px] text-white/40">
          Space turns the page. Auto-scroll belongs to the scrolling layout.
        </p>
      )}

      <div>
        <Toggle
          label="Skip intro next time"
          checked={prefs.skipIntro}
          onClick={() => onChange({ skipIntro: !prefs.skipIntro })}
          testid="reader-toggle-skip-intro"
        />
      </div>
    </div>
  )
}
