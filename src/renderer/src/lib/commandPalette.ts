import {
  Archive,
  BookOpen,
  Compass,
  EyeOff,
  FolderOpen,
  Globe,
  PanelLeft,
  Pause,
  Puzzle,
  Search,
  type LucideIcon
} from 'lucide-react'

import { fuzzyMatch } from './fuzzyMatch'
import { NAV_GROUPS } from './nav'

/**
 * FR-CMD-01/03/04: the one command index behind Ctrl+K. Deliberately pure and DOM-free so the
 * screen set, the action set and the ranking can be tested without mounting the renderer.
 *
 * Screens/actions are indexed once when the palette opens; titles and sources come from the
 * shelf read and are ranked on every keystroke.
 */
export type CommandKind = 'screen' | 'action' | 'manga' | 'source'
export type PaletteGroup = 'recent' | 'go' | 'actions' | 'titles' | 'sources'

export const GROUP_LABELS: Record<PaletteGroup, string> = {
  recent: 'Recent',
  go: 'Go to',
  actions: 'Actions',
  titles: 'Titles',
  sources: 'Sources'
}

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
  readonly group: Exclude<PaletteGroup, 'recent'>
  readonly label: string
  /** Short muted note after the title, only when it adds something (source, chapter, state). */
  readonly hint?: string
  readonly icon: LucideIcon
  /** A real shortcut for this row, painted as keycaps on the right. */
  readonly shortcut?: string
  readonly keywords: readonly string[]
  readonly path?: string
  readonly mangaId?: number
  readonly thumbnailUrl?: string | null
  readonly run?: CommandRun
  /** Shown greyed with this reason instead of running. */
  readonly disabledReason?: string
}

export interface CommandInput {
  readonly incognito: boolean
  readonly sidebarCollapsed: boolean
  readonly library: readonly { id: number; title: string; sourceName?: string | null; thumbnailUrl?: string | null }[]
  /** false only when the engine says the download queue is idle; undefined leaves the action on. */
  readonly downloading?: boolean
}

/**
 * What someone would type looking for a screen, beyond its label. This is what makes
 * "catalogue" reach Discover and "repos" reach Extensions.
 */
const SCREEN_KEYWORDS: Record<string, readonly string[]> = {
  library: ['shelf', 'titles', 'manga', 'collection'],
  browse: ['discover', 'catalogue', 'catalog', 'sources', 'browse', 'search', 'explore'],
  updates: ['new chapters', 'refresh', 'latest'],
  recent: ['history', 'continue', 'last read'],
  novels: ['books', 'novels', 'light novel'],
  downloads: ['offline', 'queue', 'storage', 'saved'],
  extensions: ['repos', 'repositories', 'plugins', 'sources', 'install', 'manga sources'],
  categories: ['collections', 'groups', 'folders'],
  statistics: ['stats', 'reading time', 'charts'],
  storage: ['data', 'backup', 'cache', 'disk', 'space', 'logs'],
  settings: ['preferences', 'config', 'options'],
  about: ['version', 'updates', 'license']
}

/** Screens that exist inside other screens, so the palette can name them directly. */
const EXTRA_SCREENS: readonly Omit<CommandItem, 'group'>[] = [
  {
    id: 'screen:browse-catalogue',
    kind: 'screen',
    label: 'Catalogue',
    hint: 'Discover',
    icon: Compass,
    path: '/browse',
    keywords: ['catalogue', 'catalog', 'discover', 'browse', 'titles', 'manga list']
  },
  {
    id: 'screen:browse-sources',
    kind: 'screen',
    label: 'Sources',
    hint: 'Discover',
    icon: Globe,
    path: '/browse?tab=sources',
    keywords: ['sources', 'browse sources', 'catalogue', 'extensions', 'online']
  },
  {
    id: 'screen:extensions-repos',
    kind: 'screen',
    label: 'Extension repos',
    hint: 'Extensions',
    icon: Puzzle,
    path: '/extensions',
    keywords: ['repos', 'repositories', 'extensions', 'sources', 'install', 'plugins']
  },
  {
    id: 'screen:novels-sources',
    kind: 'screen',
    label: 'Novel sources',
    hint: 'Novels',
    icon: BookOpen,
    path: '/novels/sources',
    keywords: ['novels', 'sources', 'plugins', 'books']
  }
]

export function buildCommands({ incognito, sidebarCollapsed, library, downloading }: CommandInput): readonly CommandItem[] {
  const screens: CommandItem[] = NAV_GROUPS.flat().map((item) => ({
    id: `screen:${item.id}`,
    kind: 'screen',
    group: 'go',
    label: item.label,
    icon: item.icon,
    ...(item.shortcut !== undefined ? { shortcut: item.shortcut } : {}),
    keywords: [item.id, item.label, 'go', 'open', 'navigate', ...(SCREEN_KEYWORDS[item.id] ?? [])],
    path: item.path
  }))

  const extraScreens: CommandItem[] = EXTRA_SCREENS.map((item) => ({ ...item, group: 'go' }))

  const actions: CommandItem[] = [
    {
      id: 'action:sidebar',
      kind: 'action',
      group: 'actions',
      label: sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar',
      icon: PanelLeft,
      shortcut: 'Ctrl+B',
      keywords: ['sidebar', 'rail', 'collapse', 'expand', 'toggle', 'navigation'],
      run: 'toggleSidebar'
    },
    {
      id: 'action:incognito',
      kind: 'action',
      group: 'actions',
      label: incognito ? 'Turn off incognito' : 'Turn on incognito',
      hint: incognito ? 'currently on' : undefined,
      icon: EyeOff,
      keywords: ['incognito', 'private', 'history', 'track', 'stealth'],
      run: 'toggleIncognito'
    },
    {
      id: 'action:logs',
      kind: 'action',
      group: 'actions',
      label: 'Open data folder',
      icon: FolderOpen,
      keywords: ['data', 'folder', 'logs', 'engine', 'storage', 'files'],
      run: 'openLogs'
    },
    {
      // FR-BRW-10: an entry point, not a keybinding — Ctrl+K stays the palette (FR-CMD-01).
      id: 'action:search-all-sources',
      kind: 'action',
      group: 'actions',
      label: 'Search all sources',
      icon: Search,
      keywords: ['search', 'all', 'global', 'sources', 'everywhere', 'find', 'discover'],
      run: 'searchAllSources'
    },
    {
      // FR-CMD-04: the same manual backup the Data and storage screen creates (FR-DATA-06).
      id: 'action:create-backup',
      kind: 'action',
      group: 'actions',
      label: 'Create backup',
      icon: Archive,
      keywords: ['backup', 'save', 'export', 'zip', 'restore', 'data'],
      run: 'createBackup'
    },
    {
      // FR-CMD-04: the Downloads screen's Pause all, reachable from anywhere.
      id: 'action:pause-downloads',
      kind: 'action',
      group: 'actions',
      label: 'Pause all downloads',
      icon: Pause,
      keywords: ['downloads', 'pause', 'stop', 'queue', 'downloading'],
      run: 'pauseDownloads',
      ...(downloading === false ? { disabledReason: 'Nothing downloading' } : {})
    }
  ]

  const titles: CommandItem[] = library.map((entry) => ({
    id: `manga:${entry.id}`,
    kind: 'manga',
    group: 'titles',
    label: entry.title,
    hint: entry.sourceName ?? 'local',
    icon: BookOpen,
    thumbnailUrl: entry.thumbnailUrl ?? null,
    keywords: [entry.title, entry.sourceName ?? '', 'manga', 'library', 'title', 'read'],
    mangaId: entry.id
  }))

  const sourceNames = [...new Set(library.map((entry) => entry.sourceName).filter((name): name is string => typeof name === 'string' && name !== ''))]
  const sources: CommandItem[] = sourceNames.map((name) => ({
    id: `source:${name}`,
    kind: 'source',
    group: 'sources',
    label: name,
    hint: 'Source',
    icon: Globe,
    path: '/browse?tab=sources',
    keywords: [name, 'source', 'extension', 'browse']
  }))

  return [...screens, ...extraScreens, ...actions, ...titles, ...sources]
}

export interface ParsedQuery {
  readonly prefix: '' | '>' | '/' | '@'
  readonly text: string
}

/** `>` actions only, `/` screens only, `@` sources only; anything else searches everything. */
export function parseQuery(raw: string): ParsedQuery {
  const first = raw[0]
  if (first === '>' || first === '/' || first === '@') {
    return { prefix: first, text: raw.slice(1).trimStart() }
  }
  return { prefix: '', text: raw }
}

export interface RankedCommand {
  readonly item: CommandItem
  readonly indices: readonly number[]
  readonly score: number
}

export interface CommandSection {
  readonly group: string
  readonly label: string
  readonly items: readonly RankedCommand[]
  /** Matches beyond the visible cap; Tab on a row of this group shows them. */
  readonly hidden: number
}

const GROUP_ORDER: readonly Exclude<PaletteGroup, 'recent'>[] = ['go', 'actions', 'titles', 'sources']

function allowed(group: Exclude<PaletteGroup, 'recent'>, prefix: ParsedQuery['prefix']): boolean {
  if (prefix === '>') return group === 'actions'
  if (prefix === '/') return group === 'go'
  if (prefix === '@') return group === 'sources'
  return true
}

/**
 * Score every item against the query and return visible sections. Groups are ordered by their
 * best hit while typing, capped at `perGroup` rows unless the group was expanded.
 */
export function rankCommands(
  items: readonly CommandItem[],
  query: string,
  options: { expandedGroups?: ReadonlySet<string>; perGroup?: number } = {}
): readonly CommandSection[] {
  const parsed = parseQuery(query)
  const text = parsed.text.trim()
  // A bare prefix (">", "/", "@") lists that whole group; a bare empty query lists nothing.
  if (text === '' && parsed.prefix === '') return []
  const perGroup = options.perGroup ?? 5
  const expanded = options.expandedGroups ?? new Set<string>()

  const buckets = new Map<string, RankedCommand[]>()
  items.forEach((item) => {
    if (!allowed(item.group, parsed.prefix)) return
    if (text === '') {
      const bucket = buckets.get(item.group) ?? []
      bucket.push({ item, indices: [], score: 0 })
      buckets.set(item.group, bucket)
      return
    }
    const labelMatch = fuzzyMatch(text, item.label)
    const keywordMatch = labelMatch ? null : fuzzyMatch(text, item.keywords.join(' '))
    const match = labelMatch ?? keywordMatch
    if (!match) return
    const score = labelMatch ? match.score : match.score * 0.5
    const bucket = buckets.get(item.group) ?? []
    bucket.push({ item, indices: labelMatch?.indices ?? [], score })
    buckets.set(item.group, bucket)
  })

  const sections: CommandSection[] = []
  for (const group of GROUP_ORDER) {
    const rows = buckets.get(group)
    if (!rows || rows.length === 0) continue
    const sorted = rows.sort((a, b) => b.score - a.score)
    const limit = expanded.has(group) ? sorted.length : perGroup
    sections.push({
      group,
      label: GROUP_LABELS[group],
      items: sorted.slice(0, limit),
      hidden: Math.max(0, sorted.length - limit)
    })
  }

  // Relevance first while typing, natural group order on ties.
  return sections.sort((a, b) => {
    const best = (section: CommandSection): number => section.items[0]?.score ?? 0
    return best(b) - best(a) || GROUP_ORDER.indexOf(a.group as never) - GROUP_ORDER.indexOf(b.group as never)
  })
}
