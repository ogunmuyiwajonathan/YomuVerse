/**
 * The colour behind the reader's pages (Stage 3 polish).
 *
 * `default` deliberately carries no colour: the reader keeps its themed `bg-bg` surface, which
 * is the blue/navy background the app already uses. The other presets are fixed, and `custom`
 * goes through `parseReaderColor` before it can reach a style attribute, so a hand-edited
 * settings file cannot inject arbitrary CSS.
 */

export const READER_BACKGROUNDS = ['default', 'black', 'light', 'sepia', 'custom'] as const

export type ReaderBackground = (typeof READER_BACKGROUNDS)[number]

export type ReaderBackgroundPreset = Exclude<ReaderBackground, 'default' | 'custom'>

/** Fixed colours for the three non-default presets. `default` follows the app theme. */
export const READER_BACKGROUND_COLORS: Record<ReaderBackgroundPreset, string> = {
  black: '#000000',
  light: '#f4f4f5',
  sepia: '#8a6247'
}

export const DEFAULT_CUSTOM_BACKGROUND = '#334155'

interface ParsedColor {
  r: number
  g: number
  b: number
  a: number
}

function hexPair(value: number): string {
  return value.toString(16).padStart(2, '0')
}

function parseHex(value: string): ParsedColor | null {
  const hex = value.slice(1).toLowerCase()
  if (!/^[0-9a-f]+$/.test(hex)) return null
  if (hex.length === 3 || hex.length === 4) {
    const channels = hex
      .split('')
      .map((digit) => Number.parseInt(digit + digit, 16))
    return {
      r: channels[0] ?? 0,
      g: channels[1] ?? 0,
      b: channels[2] ?? 0,
      a: hex.length === 4 ? (channels[3] ?? 255) / 255 : 1
    }
  }
  if (hex.length === 6 || hex.length === 8) {
    return {
      r: Number.parseInt(hex.slice(0, 2), 16),
      g: Number.parseInt(hex.slice(2, 4), 16),
      b: Number.parseInt(hex.slice(4, 6), 16),
      a: hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) / 255 : 1
    }
  }
  return null
}

function parseFunction(value: string): ParsedColor | null {
  const match = /^rgba?\(([^)]*)\)$/i.exec(value)
  if (match === null) return null
  const parts = (match[1] ?? '').split(',').map((part) => part.trim())
  if (parts.length !== 3 && parts.length !== 4) return null
  if (parts.some((part) => part === '')) return null
  const channels = parts.map(Number)
  if (channels.some((channel) => !Number.isFinite(channel))) return null
  const [r, g, b] = channels
  const a = channels.length === 4 ? (channels[3] ?? 1) : 1
  if (![r, g, b].every((channel) => Number.isInteger(channel) && channel >= 0 && channel <= 255)) {
    return null
  }
  if (a < 0 || a > 1) return null
  return { r: r ?? 0, g: g ?? 0, b: b ?? 0, a }
}

function parseColorValue(input: string): ParsedColor | null {
  const value = input.trim()
  if (value === '') return null
  return value.startsWith('#') ? parseHex(value) : parseFunction(value)
}

/**
 * Accepts `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, `rgb(...)` and `rgba(...)`. Returns a
 * normalised value (`#rrggbb`, or `rgba(...)` when the alpha is below 1), or null when the
 * string is not a colour this reader will apply.
 */
export function parseReaderColor(input: string): string | null {
  const color = parseColorValue(input)
  return color === null ? null : formatColor(color)
}

function formatColor(color: ParsedColor): string {
  if (color.a >= 1) {
    return `#${hexPair(color.r)}${hexPair(color.g)}${hexPair(color.b)}`
  }
  return `rgba(${color.r}, ${color.g}, ${color.b}, ${Number(color.a.toFixed(3))})`
}

/** The alpha of a valid colour, 0..1; 1 for anything unreadable. */
export function readerColorAlpha(input: string): number {
  return parseColorValue(input)?.a ?? 1
}

/** Same colour, new alpha; null when the input is not a colour this reader accepts. */
export function withReaderColorAlpha(input: string, alpha: number): string | null {
  const color = parseColorValue(input)
  if (color === null) return null
  return formatColor({ ...color, a: Math.min(1, Math.max(0, alpha)) })
}

/** `<input type="color">` understands `#rrggbb` only; rgba input still needs a swatch value. */
export function colorToHex6(input: string): string | null {
  const color = parseColorValue(input)
  if (color === null) return null
  return `#${hexPair(color.r)}${hexPair(color.g)}${hexPair(color.b)}`
}

/**
 * The inline background for the reader container. `null` means "leave the themed surface
 * alone", which is what the Default swatch selects.
 */
export function readerSurfaceColor(
  background: ReaderBackground,
  custom: string
): string | null {
  if (background === 'default') return null
  if (background === 'custom') return parseReaderColor(custom) ?? DEFAULT_CUSTOM_BACKGROUND
  return READER_BACKGROUND_COLORS[background]
}
