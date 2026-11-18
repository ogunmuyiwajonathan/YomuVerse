import { useSettings } from '@/store/settings'

import { SettingsBoard } from './SettingsBoard'

/**
 * FR-NAV-09 (owner ask 2026-11-18).
 *
 * Appearance was a "not in this build" card because the theme refactor has not happened. The rail's
 * auto-hide is the first control here that is actually wired, so this board now holds it and keeps
 * saying plainly that theme, accent and text size are still waiting.
 *
 * The switch is off by default and stays off for a fresh profile: a rail that moves on its own is
 * a surprise, not a preference. Turning it on is one click, and the copy says exactly what the rail
 * does — otherwise the setting reads as "I just made the sidebar vanish".
 */
export function AppearanceSettingsBoard() {
  const sidebarAutoHide = useSettings((state) => state.sidebarAutoHide)
  const setSidebarAutoHide = useSettings((state) => state.setSidebarAutoHide)

  return (
    <SettingsBoard
      title="Appearance"
      description="How the shell around your screens looks and moves."
    >
      <div className="rounded-card bg-surface-raised p-4" data-testid="settings-sidebar-section">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            data-testid="settings-sidebar-autohide"
            type="checkbox"
            checked={sidebarAutoHide}
            onChange={(event) => void setSidebarAutoHide(event.target.checked)}
            className="mt-1 size-4 shrink-0 cursor-pointer accent-[var(--color-accent)]"
          />
          <span className="min-w-0">
            <span className="block text-sm font-medium">Show the sidebar only while I use it</span>
            <span className="mt-1 block text-xs text-text-muted">
              The rail rests as icons and opens to full width while the pointer is over it, or when
              you Tab into it. Off by default. Ctrl+B still collapses it to icons for good.
            </span>
          </span>
        </label>

        {sidebarAutoHide ? (
          <p data-testid="settings-sidebar-autohide-on" className="mt-3 text-xs text-text-subtle">
            Hover the icons at the left edge to open the sidebar.
          </p>
        ) : null}
      </div>

      <p className="text-xs text-text-muted">
        Theme, accent colour and text size for the whole app are listed in FR-SET-01 and arrive with
        the theme work. They are not shown here yet because nothing on this board would change what
        you see.
      </p>
    </SettingsBoard>
  )
}
