/**
 * Novel reader preferences: types, defaults, and the load/validate gate.
 *
 * Pure (no DOM beyond localStorage, which is passed in) so the clamps can be
 * unit-tested. Preferences live under one localStorage key, the same pattern
 * the manga reader uses for its own reader prefs; nothing here is app-wide.
 */

export type ReaderThemeKey = 'warm' | 'black' | 'sepia' | 'paper' | 'custom'
export type ReaderFontKey = 'literata' | 'inter' | 'georgia' | 'system'
export type ReaderMode = 'scroll' | 'pages'

export interface ReaderTheme {
  readonly label: string
  readonly bg: string
  readonly text: string
  /** Secondary text (chapter labels, end-of-chapter meta). */
  readonly muted: string
  /** Links and selection tint. */
  readonly accent: string
  /** `true` for themes whose background is light, so UI chrome can flip. */
  readonly light: boolean
}

export const READER_THEMES: Record<Exclude<ReaderThemeKey, 'custom'>, ReaderTheme> = {
  warm: {
    label: 'Warm dark',
    bg: '#14110F',
    text: '#E7E1D6',
    muted: '#A79E90',
    accent: '#D8A657',
    light: false
  },
  black: {
    label: 'Black',
    bg: '#000000',
    text: '#D8D2C4',
    muted: '#9A9488',
    accent: '#D8A657',
    light: false
  },
  sepia: {
    label: 'Sepia',
    bg: '#F4ECD8',
    text: '#3B3226',
    muted: '#7A6A52',
    accent: '#8A5A1E',
    light: true
  },
  paper: {
    label: 'Paper',
    bg: '#FAFAF7',
    text: '#1F1F1F',
    muted: '#6B6B66',
    accent: '#7A3E00',
    light: true
  }
}

export const READER_THEME_KEYS: readonly ReaderThemeKey[] = ['warm', 'black', 'sepia', 'paper', 'custom']

export const FONT_STACKS: Record<ReaderFontKey, string> = {
  literata: '"Literata", Georgia, "Times New Roman", serif',
  inter: '"Inter", system-ui, -apple-system, "Segoe UI", sans-serif',
  georgia: 'Georgia, "Times New Roman", serif',
  system: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
}

export const FONT_LABELS: Record<ReaderFontKey, string> = {
  literata: 'Literata',
  inter: 'Inter',
  georgia: 'Georgia',
  system: 'System'
}

export const FONT_SIZE_MIN = 14
export const FONT_SIZE_MAX = 32
export const LINE_HEIGHT_MIN = 1.4
export const LINE_HEIGHT_MAX = 2.2
export const COLUMN_CH = [58, 66, 74] as const
export const MARGIN_PX = [24, 40, 64] as const
export const WIDTH_LABELS = ['Narrow', 'Medium', 'Wide'] as const
export const MARGIN_LABELS = ['Narrow', 'Normal', 'Wide'] as const
export const AUTO_SCROLL_MIN = 10
export const AUTO_SCROLL_MAX = 120

export interface ReaderPrefs {
  mode: ReaderMode
  theme: ReaderThemeKey
  customBg: string
  customText: string
  font: ReaderFontKey
  fontSize: number
  lineHeight: number
  widthLevel: 0 | 1 | 2
  marginLevel: 0 | 1 | 2
  justify: boolean
  indent: boolean
  hyphenate: boolean
  autoScrollSpeed: number
  skipIntro: boolean
  brightness: number
}

export const DEFAULT_PREFS: ReaderPrefs = {
  mode: 'scroll',
  theme: 'warm',
  customBg: '#14110F',
  customText: '#E7E1D6',
  font: 'literata',
  fontSize: 19,
  lineHeight: 1.75,
  widthLevel: 1,
  marginLevel: 1,
  justify: false,
  indent: false,
  hyphenate: false,
  autoScrollSpeed: 40,
  skipIntro: false,
  brightness: 1
}

const STORAGE_KEY = 'novelReaderPrefs'

/** Old Stage-A keys, mapped so an existing reader keeps its look. */
const THEME_MIGRATION: Record<string, ReaderThemeKey> = {
  light: 'paper',
  sepia: 'sepia',
  dark: 'warm',
  black: 'black'
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}

function asLevel(value: unknown, fallback: 0 | 1 | 2): 0 | 1 | 2 {
  return value === 0 || value === 1 || value === 2 ? value : fallback
}

/** A hex colour is the only custom value accepted; anything else falls back. */
function asColour(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback
}

/** Validate an untrusted object into prefs. Junk in any field never throws. */
export function parsePrefs(raw: unknown): ReaderPrefs {
  const parsed = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const themeRaw = typeof parsed.theme === 'string' ? parsed.theme : ''
  const theme = (READER_THEME_KEYS as readonly string[]).includes(themeRaw)
    ? (themeRaw as ReaderThemeKey)
    : (THEME_MIGRATION[themeRaw] ?? DEFAULT_PREFS.theme)
  const font = typeof parsed.font === 'string' && parsed.font in FONT_STACKS ? (parsed.font as ReaderFontKey) : DEFAULT_PREFS.font
  return {
    mode: parsed.mode === 'pages' || parsed.mode === 'scroll' ? parsed.mode : DEFAULT_PREFS.mode,
    theme,
    customBg: asColour(parsed.customBg, DEFAULT_PREFS.customBg),
    customText: asColour(parsed.customText, DEFAULT_PREFS.customText),
    font,
    fontSize: Math.round(clamp(Number(parsed.fontSize), FONT_SIZE_MIN, FONT_SIZE_MAX)),
    lineHeight: Math.round(clamp(Number(parsed.lineHeight), LINE_HEIGHT_MIN, LINE_HEIGHT_MAX) * 20) / 20,
    widthLevel: asLevel(parsed.widthLevel, DEFAULT_PREFS.widthLevel),
    marginLevel: asLevel(parsed.marginLevel, DEFAULT_PREFS.marginLevel),
    justify: parsed.justify === true,
    indent: parsed.indent === true,
    hyphenate: parsed.hyphenate === true,
    autoScrollSpeed: Math.round(clamp(Number(parsed.autoScrollSpeed), AUTO_SCROLL_MIN, AUTO_SCROLL_MAX)),
    skipIntro: parsed.skipIntro === true,
    brightness: Math.round(clamp(Number(parsed.brightness), 0.5, 1.2) * 100) / 100
  }
}

export function loadPrefs(): ReaderPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? parsePrefs(JSON.parse(raw)) : DEFAULT_PREFS
  } catch {
    return DEFAULT_PREFS
  }
}

export function savePrefs(prefs: ReaderPrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs))
  } catch {
    // A blocked localStorage must not break reading.
  }
}

/** Resolve the theme a reader should paint, custom colours included. */
export function resolveTheme(prefs: ReaderPrefs): ReaderTheme {
  if (prefs.theme === 'custom') {
    const light = isLightColour(prefs.customBg)
    return {
      label: 'Custom',
      bg: prefs.customBg,
      text: prefs.customText,
      muted: mix(prefs.customBg, prefs.customText, 0.35),
      accent: mix(prefs.customBg, prefs.customText, 0.65),
      light
    }
  }
  return READER_THEMES[prefs.theme]
}

/** WCAG relative luminance check; only used to flip chrome, not for AA maths. */
export function isLightColour(hex: string): boolean {
  const value = hex.replace('#', '')
  if (value.length !== 6) return false
  const r = parseInt(value.slice(0, 2), 16)
  const g = parseInt(value.slice(2, 4), 16)
  const b = parseInt(value.slice(4, 6), 16)
  if ([r, g, b].some((channel) => Number.isNaN(channel))) return false
  const lin = (channel: number): number => {
    const c = channel / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) > 0.4
}

/** Blend `b` into `a` by `amount` (0..1) — used for muted/accent of custom themes. */
function mix(a: string, b: string, amount: number): string {
  const parse = (hex: string): [number, number, number] => {
    const v = hex.replace('#', '')
    return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)]
  }
  try {
    const [ar, ag, ab] = parse(a)
    const [br, bg, bb] = parse(b)
    const to = (x: number, y: number): string => Math.round(x + (y - x) * amount).toString(16).padStart(2, '0')
    return `#${to(ar, br)}${to(ag, bg)}${to(ab, bb)}`
  } catch {
    return b
  }
}
