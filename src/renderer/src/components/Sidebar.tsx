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

      {/* FR-NAV-01: the full version only has room when the rail is expanded. */}
      {!collapsed ? (
        <div className="shrink-0 border-t border-border px-4 py-3 text-xs text-text-subtle">
          v{version}
        </div>
      ) : null}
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
  const hasBadge = typeof badge === 'number' && badge > 0

  const row = ({ isActive }: { isActive: boolean }) =>
    // Expanded rows are 44px tall; collapsed rows are 48px hit areas so a 24px icon
    // still has a comfortable target. Active is a filled accent pill with white text.
    `relative flex items-center rounded-pill transition-colors ${
      collapsed
        ? 'group h-12 w-12 justify-center'
        : 'h-11 w-full gap-3 px-4'
    } ${
      isActive
        ? 'bg-accent text-white'
        : 'text-text-muted hover:bg-surface-raised hover:text-text'
    }`

  const content = ({ isActive }: { isActive: boolean }) => (
    <>
      <span className="relative shrink-0">
        <Icon className={collapsed ? 'size-6' : 'size-[1.375rem]'} strokeWidth={isActive ? 2.2 : 1.8} />
        {/* FR-NAV-05: expanded shows a count; the collapsed rail shows a dot. */}
        {hasBadge ? (
          collapsed ? (
            <span
              data-testid={`badge-${item.id}`}
              aria-label={`${badge} pending`}
              className="absolute -top-0.5 -right-0.5 size-2 rounded-pill bg-accent ring-2 ring-surface"
            />
          ) : (
            <span
              data-testid={`badge-${item.id}`}
              className="ml-auto rounded-pill bg-accent/20 px-2 py-0.5 text-[0.6875rem] leading-none font-semibold text-accent"
            >
              {badge}
            </span>
          )
        ) : null}
      </span>

      {!collapsed ? (
        <>
          <span className="flex-1 truncate text-[0.9375rem]">{item.label}</span>
          {item.shortcut ? (
            <span
              className={`shrink-0 text-xs ${isActive ? 'text-white/70' : 'text-text-subtle'}`}
            >
              {item.shortcut}
            </span>
          ) : null}
        </>
      ) : null}
    </>
  )

  // Expanded rows render plainly. The collapsed rail needs a real tooltip: the native
  // `title` attribute is delayed by the OS and is not styled, so we render our own.
  if (!collapsed) {
    return (
      <NavLink to={item.path} aria-label={item.label} className={row}>
        {content}
      </NavLink>
    )
  }

  return (
    <NavLink to={item.path} aria-label={item.label} title={item.label} className={row}>
      {({ isActive }) => (
        <>
          {content({ isActive })}
          <span
            role="tooltip"
            className="pointer-events-none absolute top-1/2 left-[calc(100%+0.5rem)] z-50 hidden -translate-y-1/2 items-center gap-2 whitespace-nowrap rounded-md border border-border bg-surface-raised px-2.5 py-1.5 text-xs text-text shadow-lg group-hover:flex"
          >
            {item.label}
            {item.shortcut ? (
              <span className="text-text-subtle">{item.shortcut}</span>
            ) : null}
          </span>
        </>
      )}
    </NavLink>
  )
}
