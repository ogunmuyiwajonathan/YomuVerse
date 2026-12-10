import type { Settings } from '@shared/settings'

/**
 * FR-SET-10: the theme actually painted.
 *
 * Only the dark palettes exist so far: `amoled` is the pure-black variant of the same tokens,
 * and `light` / `system` stay on the dark palette until the light-theme refactor (index.css).
 */
export type ResolvedTheme = 'dark' | 'amoled'

export function resolveTheme(theme: Settings['theme']): ResolvedTheme {
  return theme === 'amoled' ? 'amoled' : 'dark'
}

/** Sets the attribute index.css keys its palette overrides on (`html[data-theme]`). */
export function applyTheme(theme: Settings['theme'], root?: HTMLElement): void {
  const target = root ?? (typeof document === 'undefined' ? null : document.documentElement)
  if (target === null) return
  target.dataset['theme'] = resolveTheme(theme)
}
