/**
 * Stage 7 (FR-UI-07): the app-wide shortcut list, shown by `?`.
 *
 * Ids and key labels come from the same GLOBAL_SHORTCUTS registry the key handler reads, so the
 * overlay can never promise a shortcut the app does not bind. Only the human names are added here.
 */

import { GLOBAL_SHORTCUTS, type Shortcut } from '@/lib/shortcuts'

export interface AppKeyRow {
  readonly keys: string
  readonly action: string
}

const NAMES: Record<string, string> = {
  'nav.library': 'Library',
  'nav.browse': 'Discover',
  'nav.updates': 'Updates',
  'nav.recent': 'Recent',
  'nav.downloads': 'Downloads',
  'nav.extensions': 'Extensions',
  'nav.novels': 'Novels',
  'nav.settings': 'Settings',
  'nav.quickSearch': 'Quick search',
  'nav.toggleSidebar': 'Collapse or expand the sidebar'
}

/** The overlay rows: one label per registered app shortcut, in registry order. */
export function appKeyRows(shortcuts: readonly Shortcut[] = GLOBAL_SHORTCUTS): AppKeyRow[] {
  return shortcuts.map((shortcut) => ({
    keys: shortcut.label,
    action: NAMES[shortcut.id] ?? shortcut.id
  }))
}
