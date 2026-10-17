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
    { id: 'updates', label: 'Updates', path: '/updates', icon: RefreshCw, shortcut: 'Ctrl+2', badge: 0 },
    { id: 'recent', label: 'Recent', path: '/recent', icon: Clock, shortcut: 'Ctrl+3' },
    { id: 'browse', label: 'Browse', path: '/browse', icon: Compass, shortcut: 'Ctrl+4' }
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
