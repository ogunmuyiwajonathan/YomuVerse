import type { Settings } from '@shared/settings'

/**
 * FR-SET-01: the accent colour the shell paints with.
 *
 * Only `--color-accent` is written: index.css derives the active/hover tints from it with
 * `color-mix`, so one variable repaints every accent surface. A stored value that is not a
 * known preset falls back to blue instead of breaking (older settings, hand-edited files).
 */

export interface AccentPreset {
  readonly id: string
  readonly label: string
  readonly hex: string
}

const FALLBACK_ACCENT: AccentPreset = { id: 'blue', label: 'Blue', hex: '#2ea8ff' }

export const ACCENT_PRESETS: readonly AccentPreset[] = [
  FALLBACK_ACCENT,
  { id: 'violet', label: 'Violet', hex: '#7c5cff' },
  { id: 'teal', label: 'Teal', hex: '#35d0a5' },
  { id: 'amber', label: 'Amber', hex: '#ffc65c' },
  { id: 'rose', label: 'Rose', hex: '#ff5c72' }
]

export function resolveAccent(stored: Settings['accent']): AccentPreset {
  return ACCENT_PRESETS.find((preset) => preset.id === stored) ?? FALLBACK_ACCENT
}

/** Writes the chosen accent as the one CSS variable every accent utility reads. */
export function applyAccent(stored: Settings['accent'], root?: HTMLElement): void {
  const target = root ?? (typeof document === 'undefined' ? null : document.documentElement)
  if (target === null) return
  target.style.setProperty('--color-accent', resolveAccent(stored).hex)
}
