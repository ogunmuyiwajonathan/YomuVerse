/**
 * FR-SET: the Settings boards from SRS §10, in the order the SRS lists them, and the one place
 * `/settings/*` is parsed.
 *
 * Every board is listed even when its controls are not built yet. The nav then shows the whole
 * Settings shape from the start, and the board that has nothing yet says so in words rather than
 * shipping switches that would write a setting nothing reads.
 */

export type SettingsSectionId =
  | 'appearance'
  | 'reader'
  | 'shortcuts'
  | 'downloads'
  | 'tray'
  | 'content'
  | 'advanced'

export interface SettingsSection {
  readonly id: SettingsSectionId
  readonly label: string
}

export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  { id: 'appearance', label: 'Appearance' },
  { id: 'reader', label: 'Reader' },
  { id: 'shortcuts', label: 'Shortcuts' },
  { id: 'downloads', label: 'Downloads' },
  { id: 'tray', label: 'Tray & updates' },
  { id: 'content', label: 'Content' },
  { id: 'advanced', label: 'Advanced' }
]

/**
 * `/settings` opens the Reader board: it is the only board that is fully usable today, so the
 * sidebar's Ctrl+, lands somewhere useful instead of on an empty page.
 */
export const DEFAULT_SETTINGS_SECTION: SettingsSectionId = 'reader'

export function settingsSectionPath(id: SettingsSectionId): string {
  return `/settings/${id}`
}

/**
 * `/settings`, `/settings/`, `/settings/reader` and an unknown board all resolve to a real
 * board, so a stale bookmark or a typo can never render an empty pane.
 */
export function sectionFromPath(pathname: string): SettingsSectionId {
  const [first] = pathname.replace(/^\/settings\/?/u, '').split('/')
  const id = (first ?? '').trim().toLowerCase()
  return SETTINGS_SECTIONS.some((section) => section.id === id)
    ? (id as SettingsSectionId)
    : DEFAULT_SETTINGS_SECTION
}
