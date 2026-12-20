/**
 * FR-SETUP-02 (owner request 2026-12-20): the optional Look & feel step, right after the folder
 * step. Pure tables and helpers kept out of the wizard component so the defaults, the persisted
 * patch and the low-space threshold can be unit-tested without a DOM.
 *
 * The wizard stores a real `theme` value and a reader `aspect` choice into the same settings.json
 * the Settings screen writes. `applyTheme` paints `system` and `light` with the dark palette for
 * now (FR-SET-10 caveat the owner accepted); the stored value is what the next build can light up.
 */
import { viewForOption, type ViewOption } from '@shared/reader/modes'
import { BYTES_PER_GB, type FolderCheck } from '@shared/setup'
import type { ReaderSettings, Settings } from '@shared/settings'

export type SetupTheme = 'system' | 'dark' | 'light'

export const SETUP_THEMES: ReadonlyArray<{ value: SetupTheme; label: string; hint: string }> = [
  { value: 'system', label: 'System', hint: 'Follows Windows' },
  { value: 'dark', label: 'Dark', hint: 'Dark palette' },
  { value: 'light', label: 'Light', hint: 'Light palette' }
]

export const SETUP_DIRECTIONS: ReadonlyArray<{
  value: ViewOption
  label: string
  hint: string
  glyph: string
}> = [
  { value: 'paged-rtl', label: 'Right to left', hint: 'Manga', glyph: '←' },
  { value: 'paged-ltr', label: 'Left to right', hint: 'Comic', glyph: '→' },
  { value: 'strip', label: 'Webtoon', hint: 'Vertical strip', glyph: '↓' }
]

/** Owner request 2026-12-20: System and right-to-left manga are the default first-run choices. */
export const SETUP_DEFAULT_THEME: SetupTheme = 'system'
export const SETUP_DEFAULT_DIRECTION: ViewOption = 'paged-rtl'

/** Non-blocking warning threshold on the folder step (owner request 2026-12-20). */
export const LOW_SPACE_BYTES = 5 * BYTES_PER_GB

export function isLowSpace(check: FolderCheck | null): boolean {
  return check !== null && check.ok && Number.isFinite(check.freeBytes) && check.freeBytes < LOW_SPACE_BYTES
}

/**
 * The one settings write behind Continue on the Look & feel step. It replaces `theme` and sends
 * the whole `reader` object (settings:set merges top level only), keeping every other reader
 * preference the user may already have saved.
 */
export function lookAndFeelPatch(
  theme: SetupTheme,
  direction: ViewOption,
  reader: ReaderSettings
): Pick<Settings, 'theme' | 'reader'> {
  return { theme, reader: { ...reader, ...viewForOption(direction) } }
}
