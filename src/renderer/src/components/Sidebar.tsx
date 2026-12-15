import { motion } from 'framer-motion'
import { useEffect, useMemo, useRef, useState } from 'react'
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
import { chooseSidebarDensity, sidebarScrolls } from '@/lib/sidebarDensity'
import { resolveShortcuts, shortcutLabelFor } from '@/lib/shortcuts'
import { useSettings } from '@/store/settings'
import { useDemoStore } from '@/store/demo'
import { useUpdaterStore } from '@/store/updater'
import { hasUpdate } from '@shared/updater/policy'

/**
 * Rail rows the tours point at (FR-UI-09). The rail step highlights the whole rail but its ghost
 * cursor should press a real row, and the later steps point at their own entry so the tour can
 * carry the user from screen to screen.
 */
const RAIL_TOUR_ANCHORS: Record<string, string | undefined> = {
  library: 'nav-library',
  browse: 'nav-discover',
  updates: 'nav-updates',
  downloads: 'nav-downloads',
  categories: 'nav-categories',
  statistics: 'nav-statistics',
  storage: 'nav-storage',
  settings: 'nav-settings'
}

export interface SidebarBadge {
  readonly count: number
  /** What is waiting, without the number: "extension update available". */
  readonly label: string
  /** Red for "needs you"; accent for ordinary activity. */
  readonly tone?: BadgeTone
  /**
   * FR-ABOUT-05g: the update signal is a dot in the accent colour, not a count — there is one
   * update, and a "1" would read as a second thing waiting.
   */
  readonly variant?: 'count' | 'dot'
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
  const novelsEnabled = useSettings((state) => state.novelsEnabled)
  const autoHide = useSettings((state) => state.sidebarAutoHide)
  // FR-SET-03: every hint in the rail (rows, tooltips, the toggle's aria-label) shows the
  // resolved chord; with no overrides these are the defaults baked into NAV_GROUPS.
  const shortcutOverrides = useSettings((state) => state.shortcuts)
  const resolvedShortcuts = useMemo(
    () => resolveShortcuts(shortcutOverrides),
    [shortcutOverrides]
  )
  const toggleShortcut = shortcutLabelFor('nav.toggleSidebar', resolvedShortcuts, 'Ctrl+B')
  const navRef = useRef<HTMLElement>(null)
  const [navHeight, setNavHeight] = useState(0)
  const [revealed, setRevealed] = useState(false)

  // FR-NOV-01: the Novels rail item is hidden behind the Settings toggle until the owner turns
  // it on; the route still exists so a direct visit works, but nothing advertises it.
  const groups = useMemo(
    () =>
      NAV_GROUPS.map((group) => group.filter((item) => item.id !== 'novels' || novelsEnabled))
        // Drop empty groups (Novels when disabled) so dividers don't collapse onto each other.
        .filter((group) => group.length > 0),
    [novelsEnabled]
  )

  // FR-NAV-09 (owner ask 2026-11-18): with auto-hide on, the rail rests as the icon rail and
  // expands over the content on hover or focus. It never disappears — an invisible rail is a
  // treasure hunt, and the icons are what tell you it is there at all.
  const autoHideActive = autoHide && !collapsed
  const railCollapsed = collapsed || (autoHideActive && !revealed)

  // The nav's own height, not the window's: the header and the version footer are fixed, so asking
  // the box that is about to be filled is the only measurement that cannot drift.
  useEffect(() => {
    const node = navRef.current
    if (node === null) return
    const measure = (): void => setNavHeight(node.clientHeight)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  const rowCount = groups.reduce((count, group) => count + group.length, 0)
  const density = chooseSidebarDensity(rowCount, groups.length, navHeight)
  const scrolls = sidebarScrolls(rowCount, groups.length, navHeight)

  // FR-ABOUT-05g: a waiting update puts an accent dot on Settings — where the reader would go to
  // turn updates off — and rewrites the version line. Both read the one updater store
  // (FR-ABOUT-05j), so the sidebar and the panel cannot disagree about whether it exists.
  const updateAvailableRaw = useUpdaterStore((store) => hasUpdate(store))
  // Demo mode stays free of update noise (tour/capture frames): no dot, no suffix.
  const demoActive = useDemoStore((store) => store.active)
  const updateAvailable = updateAvailableRaw && !demoActive
  const railBadges = useMemo<Partial<Record<string, SidebarBadge>>>(() => {
    if (!updateAvailable) return badges
    return {
      ...badges,
      settings: { count: 1, label: 'update available', tone: 'accent', variant: 'dot' }
    }
  }, [badges, updateAvailable])

  return (
    <div
      className="relative h-full shrink-0"
      // The slot keeps the icon rail's width, so expanding on hover draws OVER the screen instead
      // of pushing it sideways — a layout that jumps under the pointer is worse than a panel.
      style={autoHideActive ? { width: SIDEBAR_COLLAPSED_REM } : undefined}
      // Hover and focus both reveal: a hover-only rail would be unusable from the keyboard, and
      // tabbing into the icon rail is exactly how that user arrives.
      onPointerEnter={autoHideActive ? () => setRevealed(true) : undefined}
      onPointerLeave={autoHideActive ? () => setRevealed(false) : undefined}
      onFocus={autoHideActive ? () => setRevealed(true) : undefined}
      onBlur={
        autoHideActive
          ? (event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                setRevealed(false)
              }
            }
          : undefined
      }
    >
      <motion.aside
        animate={{ width: railCollapsed ? SIDEBAR_COLLAPSED_REM : SIDEBAR_EXPANDED_REM }}
        transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
        data-testid="sidebar-rail"
        data-tour="sidebar"
        data-auto-hide={autoHideActive ? (revealed ? 'open' : 'rest') : 'off'}
        className={`flex h-full flex-col border-r border-border bg-surface ${
          autoHideActive
            ? `absolute inset-y-0 left-0 z-30 ${revealed ? 'shadow-2xl shadow-black/40' : ''}`
            : ''
        }`}
        aria-label="Primary"
      >
        {/* Header: 64 device px tall (4rem at 100 %). Expanded: wordmark left, toggle right.
          Collapsed: the logo mark only - Wordmark renders it as the expand control, so nothing
          is stacked. D-71: divided by the shell zoom so it still lines up with the window bar.
          Auto-hide owns the rail's size, so the collapse button is not offered there: it would
          have nothing left to do, and hovering the logo would otherwise sprout a second control. */}
        <div
          style={{ height: `calc(${TOP_BAR_PX}px / var(--ui-zoom, 1))` }}
          className={`app-drag flex shrink-0 ${railCollapsed ? 'justify-center' : 'items-center justify-between px-4'}`}
        >
          {railCollapsed ? (
            <Wordmark collapsed onExpand={onToggle} />
          ) : (
            <>
              <Wordmark />
              {autoHide ? null : (
                <button
                  type="button"
                  ref={toggleRef}
                  onClick={onToggle}
                  aria-label={`Collapse sidebar (${toggleShortcut})`}
                  data-testid="sidebar-toggle"
                  className="app-no-drag flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-text-muted transition-colors hover:bg-hover-tint hover:text-text"
                >
                  <PanelLeft className="size-[1.125rem]" />
                </button>
              )}
            </>
          )}
        </div>
        {/* D-45: the toggle gets the same tooltip as every other rail control, so the rail
          has one hover language rather than two. */}
        {railCollapsed || autoHide ? null : (
          <RailTooltip triggerRef={toggleRef} label="Collapse sidebar" shortcut={toggleShortcut} />
        )}

        <nav
          ref={navRef}
          data-sidebar-step={density.step}
          data-sidebar-scrolls={scrolls ? 'true' : 'false'}
          style={{ rowGap: density.gapPx }}
          className="flex min-h-0 flex-1 flex-col overflow-y-auto px-2 pb-2"
        >
          {groups.map((group, index) => (
            <div key={group[0].id} className="flex flex-col" style={{ rowGap: density.gapPx }}>
              {index > 0 ? (
                <hr
                  className="border-border"
                  style={{
                    marginTop: density.dividerPx,
                    marginBottom: density.dividerPx,
                  }}
                />
              ) : null}
              {group.map((item) => (
                <SidebarRow
                  key={item.id}
                  item={item}
                  collapsed={railCollapsed}
                  rowPx={density.rowPx}
                  badge={railBadges[item.id]}
                  shortcutLabel={shortcutLabelFor(`nav.${item.id}`, resolvedShortcuts)}
                />
              ))}
            </div>
          ))}
        </nav>

        {/* FR-NAV-01: the full version only has room when the rail is expanded. With auto-hide on
            it keeps its space while the rail rests as icons (invisible, not removed): the nav is
            measured to pick a density, and a footer that appears on hover would otherwise shrink
            the nav mid-hover and re-pick a tighter step — rows would jump under the pointer. */}
        {!railCollapsed || autoHideActive ? (
          <div
            aria-hidden={railCollapsed || undefined}
            className={`shrink-0 space-y-1 border-t border-border px-4 py-3 text-xs text-text-subtle ${
              railCollapsed ? 'invisible' : ''
            }`}
          >
            {demoActive ? (
              <div className="flex min-w-0 items-center gap-2" data-testid="engine-status-demo">
                <span className="size-2 shrink-0 rounded-pill bg-success" aria-hidden="true" />
                <span className="truncate">Engine ready</span>
              </div>
            ) : (
              <EngineStatusBadge />
            )}
            <div data-testid="sidebar-version">
              v{version}
              {updateAvailable ? ' · Update available' : ''}
            </div>
          </div>
        ) : null}
      </motion.aside>
    </div>
  )
}

function SidebarRow({
  item,
  collapsed,
  badge,
  rowPx,
  shortcutLabel,
}: {
  item: NavItem
  collapsed: boolean
  badge?: SidebarBadge
  /** FR-NOV-01: the rail's chosen row height; 44 unless the window forced it down. */
  rowPx: number
  /** FR-SET-03: resolved chord for this row; undefined when it has no binding. */
  shortcutLabel?: string
}) {
  const Icon = item.icon
  const hasBadge = badge !== undefined && badge.count > 0
  const rowRef = useRef<HTMLAnchorElement>(null)
  // FR-NAV-05: the number is never the only signal. A count row says "Extensions, 1 extension
  // update available"; a dot row says "Settings, update available" — the dot itself is decoration
  // once the label carries the sentence (FR-ABOUT-05g).
  const badgeName = hasBadge
    ? badge.variant === 'dot'
      ? badge.label
      : `${badge.count} ${badge.label}`
    : ''
  const rowLabel = hasBadge ? `${item.label}, ${badgeName}` : item.label

  const row = ({ isActive }: { isActive: boolean }) =>
    // Rows take the rail's chosen height (44 px unless the window forced a tighter step —
    // see sidebarDensity). Collapsed rows are the same height, narrower. D-40/D-41: the active
    // row is a 18%-accent tint with a 3px gradient edge, not a solid cyan pill.
    `relative flex items-center transition-colors ${
      collapsed ? 'group w-12 justify-center rounded-lg' : 'w-full gap-3 rounded-pill px-4'
    } ${isActive ? 'nav-active text-white' : 'text-text-muted hover:nav-hover hover:text-text'}`
  const rowStyle = { height: rowPx }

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
        <Icon
          className={collapsed ? 'size-6' : 'size-[1.375rem]'}
          strokeWidth={isActive ? 2.2 : 1.8}
        />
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
              variant={badge.variant}
              decorative={badge.variant === 'dot'}
              tone={badge.tone}
              count={badge.count}
              label={badge.label}
              testId={`badge-${item.id}`}
            />
          ) : null}
          {shortcutLabel ? (
            <span className={`shrink-0 text-xs ${isActive ? 'text-white/70' : 'text-text-subtle'}`}>
              {shortcutLabel}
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
      <NavLink
        to={item.path}
        aria-label={rowLabel}
        data-tour={RAIL_TOUR_ANCHORS[item.id]}
        style={rowStyle}
        className={row}
      >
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
        data-tour={RAIL_TOUR_ANCHORS[item.id]}
        style={rowStyle}
        className={row}
      >
        {({ isActive }) => content({ isActive })}
      </NavLink>
      <RailTooltip
        triggerRef={rowRef}
        label={item.label}
        shortcut={shortcutLabel}
        // The dot in the collapsed rail has no room for a number, so the count moves into
        // the tooltip where it is still readable.
        detail={hasBadge ? badgeName : undefined}
      />
    </>
  )
}
