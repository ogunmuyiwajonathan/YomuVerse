import {
  BarChart3,
  BookOpen,
  Clock,
  Compass,
  Download,
  FolderOpen,
  HardDrive,
  Info,
  Puzzle,
  RefreshCw,
  Settings,
  type LucideIcon
} from 'lucide-react'

export interface NavItem {
  readonly id: string
  readonly label: string
  readonly path: string
  readonly icon: LucideIcon
  /** SRS §9 default shortcut, shown in expanded mode and in the collapsed tooltip. */
  readonly shortcut?: string
  /** FR-NAV-05: badges stay visible when the sidebar is collapsed. */
  readonly badge?: number
}

/**
 * FR-NAV-01: flat and collapsible, in exactly this order, with dividers between the three groups.
 * There is no "More" page and no user/"Online" badge (FR-NAV-08, SRS §11).
 */
export const NAV_GROUPS: readonly (readonly NavItem[])[] = [
  [
    { id: 'library', label: 'Library', path: '/library', icon: BookOpen, shortcut: 'Ctrl+1' },
    { id: 'browse', label: 'Discover', path: '/browse', icon: Compass, shortcut: 'Ctrl+2' },
    { id: 'updates', label: 'Updates', path: '/updates', icon: RefreshCw, shortcut: 'Ctrl+3', badge: 0 },
    { id: 'recent', label: 'Recent', path: '/recent', icon: Clock, shortcut: 'Ctrl+4' }
  ],
  [
    { id: 'downloads', label: 'Downloads', path: '/downloads', icon: Download, shortcut: 'Ctrl+5', badge: 0 },
    { id: 'extensions', label: 'Extensions', path: '/extensions', icon: Puzzle, shortcut: 'Ctrl+6' },
    { id: 'categories', label: 'Categories', path: '/categories', icon: FolderOpen },
    { id: 'statistics', label: 'Statistics', path: '/statistics', icon: BarChart3 },
    { id: 'storage', label: 'Data and storage', path: '/storage', icon: HardDrive }
  ],
  [
    { id: 'settings', label: 'Settings', path: '/settings', icon: Settings, shortcut: 'Ctrl+,' },
    { id: 'about', label: 'About', path: '/about', icon: Info }
  ]
]

/**
 * Sidebar geometry is expressed in rem, never px, so the later font-scale setting
 * (FR-SET) scales the whole shell instead of just the text.
 * 16.5rem = 264 px and 4.5rem = 72 px at the default 16 px root size.
 */
export const SIDEBAR_EXPANDED_REM = '16.5rem'
export const SIDEBAR_COLLAPSED_REM = '4.5rem'

/** Where a Back control is allowed to go, when the route that opened the screen does not say. */
export const DEFAULT_BACK_TARGET = '/browse'

/**
 * Resolve a Back control's destination (owner, 2026-11-15: "it will take you to Discover, anywhere
 * you were in there — either Catalogue or Sources").
 *
 * `navigate(-1)` is history roulette: the entry behind a title page is often the reader, so Back
 * walks details → reader → details, and on the oldest entry it silently does nothing. Every opener
 * therefore records `from` in the route state, and this decides whether that record is usable:
 *
 * - it must be an in-app path (`/…`, not `//host`),
 * - it must not be the screen we are on,
 * - it must not be `/read/…` — the reader is never a Back destination from details,
 * - it must not be the same `/manga/<id>` (details ↔ its own title page).
 *
 * Anything else falls back to `fallback`, which is Discover (`?tab=…` intact) for the catalogue.
 */
export function backTarget(from: unknown, current: string, fallback = DEFAULT_BACK_TARGET): string {
  if (typeof from !== 'string') return fallback
  const target = from.trim()
  if (target === '' || !target.startsWith('/') || target.startsWith('//')) return fallback

  const [path = ''] = target.split(/[?#]/, 1)
  if (path === current) return fallback
  if (/^\/read(\/|$)/.test(path)) return fallback

  const here = /^\/manga\/([^/?#]+)$/.exec(current)
  const there = /^\/manga\/([^/?#]+)$/.exec(path)
  if (here !== null && there !== null && here[1] === there[1]) return fallback

  return target
}
