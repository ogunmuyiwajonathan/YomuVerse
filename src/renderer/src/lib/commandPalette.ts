import { NAV_GROUPS } from './nav'

/**
 * FR-CMD-01/03: the one command list behind Ctrl+K. It is deliberately pure and DOM-free so the
 * screen and action set can be tested without mounting the renderer: the component builds it from
 * the settings store and the shelf, filters it here, and runs whatever the chosen row names.
 */
export type CommandKind = 'screen' | 'action' | 'manga'

export type CommandRun =
  | 'toggleSidebar'
  | 'toggleIncognito'
  | 'openLogs'
  | 'searchAllSources'
  | 'createBackup'
  | 'pauseDownloads'

export interface CommandItem {
  readonly id: string
  readonly kind: CommandKind
  readonly label: string
  readonly detail: string
  readonly keywords: readonly string[]
  /** Screens navigate to a route; titles navigate to their details page. */
  readonly path?: string
  readonly mangaId?: number
  /** Actions call one of the shell's existing behaviours, named so the UI stays dumb. */
  readonly run?: CommandRun
}

export interface CommandInput {
  readonly incognito: boolean
  readonly sidebarCollapsed: boolean
  readonly library: readonly { id: number; title: string; sourceName?: string | null }[]
}

/** Screens first, then actions, then shelf titles — the order an empty query shows. */
export function buildCommands({ incognito, sidebarCollapsed, library }: CommandInput): readonly CommandItem[] {
  const screens: CommandItem[] = NAV_GROUPS.flat().map((item) => ({
    id: `screen:${item.id}`,
    kind: 'screen',
    label: item.label,
    detail: item.shortcut ? `Screen · ${item.shortcut}` : 'Screen',
    keywords: [item.id, item.label, 'go', 'open', 'navigate'],
    path: item.path
  }))

  const actions: CommandItem[] = [
    {
      id: 'action:sidebar',
      kind: 'action',
      label: sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar',
      detail: 'Action · Ctrl+B',
      keywords: ['sidebar', 'rail', 'collapse', 'expand', 'toggle', 'navigation'],
      run: 'toggleSidebar'
    },
    {
      id: 'action:incognito',
      kind: 'action',
      label: incognito ? 'Turn off incognito' : 'Turn on incognito',
      detail: incognito ? 'Action · currently on' : 'Action · currently off',
      keywords: ['incognito', 'private', 'history', 'incognito reading', 'track'],
      run: 'toggleIncognito'
    },
    {
      id: 'action:logs',
      kind: 'action',
      label: 'Open engine data folder',
      detail: 'Action · local files',
      keywords: ['data', 'folder', 'logs', 'engine', 'storage', 'files'],
      run: 'openLogs'
    },
    {
      // FR-BRW-10: an entry point, not a keybinding — Ctrl+K stays the palette (FR-CMD-01).
      id: 'action:search-all-sources',
      kind: 'action',
      label: 'Search all sources',
      detail: 'Action · browse',
      keywords: ['search', 'all', 'global', 'sources', 'everywhere', 'find', 'discover'],
      run: 'searchAllSources'
    },
    {
      // FR-CMD-04: the same manual backup the Data and storage screen creates (FR-DATA-06).
      id: 'action:create-backup',
      kind: 'action',
      label: 'Create backup',
      detail: 'Action · data safety',
      keywords: ['backup', 'save', 'export', 'zip', 'restore', 'data'],
      run: 'createBackup'
    },
    {
      // FR-CMD-04: the Downloads screen's Pause all, reachable from anywhere.
      id: 'action:pause-downloads',
      kind: 'action',
      label: 'Pause all downloads',
      detail: 'Action · downloads',
      keywords: ['downloads', 'pause', 'stop', 'queue', 'downloading'],
      run: 'pauseDownloads'
    }
  ]

  // FR-CMD-04 also names "Go to Library" and "Go to Downloads": those already exist as the
  // Library and Downloads screen rows above (Ctrl+1 / Ctrl+5), so they are not duplicated here.

  const titles: CommandItem[] = library.slice(0, 20).map((entry) => ({
    id: `manga:${entry.id}`,
    kind: 'manga',
    label: entry.title,
    detail: `Library · ${entry.sourceName ?? 'local'}`,
    keywords: [entry.title, entry.sourceName ?? '', 'manga', 'library', 'title', 'read'],
    mangaId: entry.id
  }))

  return [...screens, ...actions, ...titles]
}

function haystack(item: CommandItem): string {
  return [item.label, item.detail, ...item.keywords].join(' ').toLowerCase()
}

/**
 * Every term of the query must appear somewhere in the row; a prefix match on the label outranks
 * a match in the detail or keywords. Ties keep build order, so screen order is never shuffled by
 * a substring coincidence.
 */
export function filterCommands(items: readonly CommandItem[], query: string, limit = 9): readonly CommandItem[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (terms.length === 0) return items.slice(0, limit)

  const scored: { item: CommandItem; score: number; order: number }[] = []
  items.forEach((item, order) => {
    const text = haystack(item)
    const label = item.label.toLowerCase()
    let score = 0
    for (const term of terms) {
      if (!text.includes(term)) return
      if (label.startsWith(term)) score += 4
      else if (label.includes(term)) score += 3
      else score += 1
    }
    scored.push({ item, score, order })
  })

  return scored
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, limit)
    .map((entry) => entry.item)
}
