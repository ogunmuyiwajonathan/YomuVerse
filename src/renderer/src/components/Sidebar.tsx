import { motion } from 'framer-motion'
import { useRef } from 'react'
import { NavLink } from 'react-router-dom'
import { PanelLeft } from 'lucide-react'
import { TOP_BAR_PX } from '@shared/config'
import { Badge, type BadgeTone } from './Badge'
import { Wordmark } from './Wordmark'
import { EngineStatusBadge } from './EngineStatusBadge'
import { RailTooltip } from './RailTooltip'
import {
  NAV_GROUPS,
  SIDEBAR_COLLAPSED_REM,
  SIDEBAR_EXPANDED_REM,
  type NavItem
} from '@/lib/nav'

export interface SidebarBadge {
  readonly count: number
  /** What is waiting, without the number: "extension update available". */
  readonly label: string
  /** Red for "needs you"; accent for ordinary activity. */
  readonly tone?: BadgeTone
}

interface SidebarProps {
  collapsed: boolean
  onToggle: () => void
  version: string
  /** FR-NAV-05 live badge counts. */
  badges?: Partial<Record<string, SidebarBadge>>
}

export function Sidebar({ collapsed, onToggle, version, badges = {} }: SidebarProps) {
  const toggleRef = useRef<HTMLButtonElement>(null)

  return (
    <motion.aside
      animate={{ width: collapsed ? SIDEBAR_COLLAPSED_REM : SIDEBAR_EXPANDED_REM }}
      transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
      className="flex h-full shrink-0 flex-col border-r border-border bg-surface"
      aria-label="Primary"
    >
      {/* Header: 64 device px tall (4rem at 100 %). Expanded: wordmark left, toggle right.
          Collapsed: the logo mark only - Wordmark renders it as the expand control, so nothing
          is stacked. D-71: divided by the shell zoom so it still lines up with the window bar. */}
      <div
        style={{ height: `calc(${TOP_BAR_PX}px / var(--ui-zoom, 1))` }}
        className={`app-drag flex shrink-0 ${collapsed ? 'justify-center' : 'items-center justify-between px-4'}`}
      >
        {collapsed ? (
          <Wordmark collapsed onExpand={onToggle} />
        ) : (
          <>
            <Wordmark />
            <button
              type="button"
              ref={toggleRef}
              onClick={onToggle}
              aria-label="Collapse sidebar (Ctrl+B)"
              data-testid="sidebar-toggle"
              className="app-no-drag flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-text-muted transition-colors hover:bg-hover-tint hover:text-text"
            >
              <PanelLeft className="size-[1.125rem]" />
            </button>
          </>
        )}
      </div>
      {/* D-45: the toggle gets the same tooltip as every other rail control, so the rail
          has one hover language rather than two. */}
      {collapsed ? null : (
        <RailTooltip triggerRef={toggleRef} label="Collapse sidebar" shortcut="Ctrl+B" />
      )}

      <nav className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-2 pb-2">
        {NAV_GROUPS.map((group, index) => (
          <div key={group[0].id} className="flex flex-col gap-1">
            {index > 0 ? <hr className="my-2 border-border" /> : null}
            {group.map((item) => (
              <SidebarRow
                key={item.id}
                item={item}
                collapsed={collapsed}
                badge={badges[item.id]}
              />
            ))}
          </div>
        ))}
      </nav>

      {/* FR-NAV-01: the full version only has room when the rail is expanded. */}
      {!collapsed ? (
        <div className="shrink-0 space-y-1 border-t border-border px-4 py-3 text-xs text-text-subtle">
          <EngineStatusBadge />
          <div>v{version}</div>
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
  badge?: SidebarBadge
}) {
  const Icon = item.icon
  const hasBadge = badge !== undefined && badge.count > 0
  const rowRef = useRef<HTMLAnchorElement>(null)
  // FR-NAV-05: the number is never the only signal. The row's own label carries it too, so a
  // screen reader hears "Extensions, 1 extension update available" and colour is decoration.
  const rowLabel = hasBadge ? `${item.label}, ${badge.count} ${badge.label}` : item.label

  const row = ({ isActive }: { isActive: boolean }) =>
    // Expanded rows are 44px tall; collapsed rows are 48px hit areas so a 24px icon
    // still has a comfortable target. D-40/D-41: the active row is a 18%-accent tint with a
    // 3px gradient edge, not a solid cyan pill.
    `relative flex items-center transition-colors ${
      collapsed ? 'group h-11 w-12 justify-center rounded-lg' : 'h-11 w-full gap-3 rounded-pill px-4'
    } ${
      isActive
        ? 'nav-active text-white'
        : 'text-text-muted hover:nav-hover hover:text-text'
    }`

  const content = ({ isActive }: { isActive: boolean }) => (
    <>
      {/* D-44: the 3px left edge is a COLLAPSED-rail affordance only. In the expanded rail the
          tinted pill already marks the active row, and a second bar read as clutter. */}
      {isActive && collapsed ? (
        <span
          aria-hidden="true"
          className="nav-active-bar absolute inset-y-0 left-0 w-[3px] rounded-l-[inherit]"
        />
      ) : null}
      <span className="relative shrink-0">
        <Icon className={collapsed ? 'size-6' : 'size-[1.375rem]'} strokeWidth={isActive ? 2.2 : 1.8} />
        {/* FR-NAV-05: the expanded rail has room for the number; the collapsed rail does not,
            so it gets a dot and the count moves into the tooltip (D-45). */}
        {hasBadge && collapsed ? (
          <Badge
            variant="dot"
            tone={badge.tone}
            count={badge.count}
            label={badge.label}
            testId={`badge-${item.id}`}
            className="absolute -top-0.5 -right-0.5"
          />
        ) : null}
      </span>

      {!collapsed ? (
        <>
          <span className="flex-1 truncate text-[0.9375rem]">{item.label}</span>
          {hasBadge ? (
            <Badge
              tone={badge.tone}
              count={badge.count}
              label={badge.label}
              testId={`badge-${item.id}`}
            />
          ) : null}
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

  // Expanded rows render plainly. The collapsed rail needs a tooltip, because only the icon
  // is visible - and it must be the styled one (D-45), never the native `title` box.
  if (!collapsed) {
    return (
      <NavLink to={item.path} aria-label={rowLabel} className={row}>
        {content}
      </NavLink>
    )
  }

  return (
    <>
      <NavLink
        ref={rowRef}
        to={item.path}
        aria-label={rowLabel}
        data-testid={`nav-${item.id}`}
        className={row}
      >
        {({ isActive }) => content({ isActive })}
      </NavLink>
      <RailTooltip
        triggerRef={rowRef}
        label={item.label}
        shortcut={item.shortcut}
        // The dot in the collapsed rail has no room for a number, so the count moves into
        // the tooltip where it is still readable.
        detail={hasBadge ? `${badge.count} ${badge.label}` : undefined}
      />
    </>
  )
}
