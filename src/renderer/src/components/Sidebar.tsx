import { motion } from 'framer-motion'
import { NavLink } from 'react-router-dom'
import { PanelLeft } from 'lucide-react'
import { Wordmark } from './Wordmark'
import {
  NAV_GROUPS,
  SIDEBAR_COLLAPSED_REM,
  SIDEBAR_EXPANDED_REM,
  type NavItem
} from '@/lib/nav'

interface SidebarProps {
  collapsed: boolean
  onToggle: () => void
  version: string
  /** FR-NAV-05 live badge counts, wired in later stages. */
  badges?: Partial<Record<string, number>>
}

export function Sidebar({ collapsed, onToggle, version, badges = {} }: SidebarProps) {
  return (
    <motion.aside
      animate={{ width: collapsed ? SIDEBAR_COLLAPSED_REM : SIDEBAR_EXPANDED_REM }}
      transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
      className="flex h-full shrink-0 flex-col border-r border-border bg-surface"
      aria-label="Primary"
    >
      {/* Header: 64px tall (4rem). Expanded it is wordmark-left / toggle-right; collapsed the
          logo centres and the toggle stacks directly beneath it, never side by side. */}
      <div
        className={`app-drag flex h-16 shrink-0 ${
          collapsed ? 'flex-col items-center justify-center gap-1' : 'items-center justify-between px-4'
        }`}
      >
        <Wordmark collapsed={collapsed} />
        <button
          type="button"
          onClick={onToggle}
          aria-label={collapsed ? 'Expand sidebar (Ctrl+B)' : 'Collapse sidebar (Ctrl+B)'}
          aria-pressed={collapsed}
          className="app-no-drag flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-raised hover:text-text"
        >
          <PanelLeft className="size-[1.125rem]" />
        </button>
      </div>

      <nav className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-2 pb-2">
        {NAV_GROUPS.map((group, index) => (
          <div key={group[0].id} className="flex flex-col gap-1">
            {index > 0 ? <hr className="my-2 border-border" /> : null}
            {group.map((item) => (
              <SidebarRow
                key={item.id}
                item={item}
                collapsed={collapsed}
                badge={badges[item.id] ?? item.badge}
              />
            ))}
          </div>
        ))}
      </nav>

      {/* FR-NAV-01: app version at the bottom. */}
      <div
        className={`border-t border-border px-3 py-2 text-xs text-text-subtle ${
          collapsed ? 'text-center' : ''
        }`}
      >
        {collapsed ? `v${version.split('.')[0]}` : `v${version}`}
      </div>
    </motion.aside>
  )
}

function SidebarRow({
  item,
  collapsed,
  badge
}: {
  item: NavItem
  collapsed: boolean
  badge?: number
}) {
  const Icon = item.icon
  const showBadge = typeof badge === 'number' && badge > 0

  return (
    <NavLink
      to={item.path}
      // Collapsed: tooltip carries the name and the shortcut (FR-NAV-02).
      title={collapsed ? (item.shortcut ? `${item.label} (${item.shortcut})` : item.label) : undefined}
      aria-label={item.label}
      className={({ isActive }) =>
        `hit-target relative flex items-center gap-3 rounded-md px-3 text-sm transition-colors ${
          isActive
            ? 'bg-surface-raised text-text'
            : 'text-text-muted hover:bg-surface-raised hover:text-text'
        }`
      }
    >
      {({ isActive }) => (
        <>
          <span className="relative shrink-0">
            <Icon className="size-4" />
            {/* FR-NAV-05: the badge survives the collapsed state. */}
            {showBadge ? (
              <span
                data-testid={`badge-${item.id}`}
                className="absolute -top-1.5 -right-2 min-w-4 rounded-pill bg-accent px-1 text-[10px] leading-4 font-semibold text-bg"
              >
                {badge}
              </span>
            ) : null}
          </span>

          {!collapsed ? (
            <>
              <span className="flex-1 truncate">{item.label}</span>
              {item.shortcut ? (
                <span className="shrink-0 text-xs text-text-subtle">{item.shortcut}</span>
              ) : null}
            </>
          ) : null}

          {isActive ? (
            <motion.span
              layoutId="sidebar-active"
              className="absolute inset-y-1 left-0 w-0.5 rounded-pill bg-accent"
              transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
            />
          ) : null}
        </>
      )}
    </NavLink>
  )
}
