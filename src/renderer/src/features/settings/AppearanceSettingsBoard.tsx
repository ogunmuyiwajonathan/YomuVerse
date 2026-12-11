import { useSettings } from '@/store/settings'
import { ACCENT_PRESETS, resolveAccent } from '@/lib/accent'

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
  const reduceMotion = useSettings((state) => state.reduceMotion)
  const setReduceMotion = useSettings((state) => state.setReduceMotion)
  const theme = useSettings((state) => state.theme)
  const setTheme = useSettings((state) => state.setTheme)
  const accent = useSettings((state) => state.accent)
  const setAccent = useSettings((state) => state.setAccent)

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

      {/* FR-SET-09: an explicit motion override. 'system' leaves the OS preference in charge. */}
      <div className="rounded-card bg-surface-raised p-4" data-testid="settings-motion-section">
        <span className="block text-sm font-medium">Reduce motion</span>
        <div className="mt-2 grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Reduce motion">
          {(
            [
              { value: 'system', label: 'System' },
              { value: 'on', label: 'Reduced' },
              { value: 'off', label: 'Full' }
            ] as const
          ).map((choice) => (
            <button
              key={choice.value}
              type="button"
              role="radio"
              aria-checked={reduceMotion === choice.value}
              data-testid={`settings-motion-${choice.value}`}
              onClick={() => void setReduceMotion(choice.value)}
              className={`cursor-pointer rounded-card border px-3 py-2 text-xs transition-colors ${
                reduceMotion === choice.value
                  ? 'border-accent bg-accent/10 text-text'
                  : 'border-border text-text-muted hover:border-accent/40 hover:text-text'
              }`}
            >
              {choice.label}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-text-muted">
          Reduced makes loading shimmer and pulses static and removes interface fades. System
          follows your Windows accessibility setting.
        </p>
      </div>

      {/* FR-SET-10: AMOLED black is the one palette that exists beside dark. */}
      <div className="rounded-card bg-surface-raised p-4" data-testid="settings-theme-section">
        <span className="block text-sm font-medium">Theme</span>
        <div className="mt-2 grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Theme">
          {(
            [
              { value: 'dark', label: 'Dark' },
              { value: 'amoled', label: 'AMOLED black' }
            ] as const
          ).map((choice) => {
            const selected = (theme === 'amoled') === (choice.value === 'amoled')
            return (
              <button
                key={choice.value}
                type="button"
                role="radio"
                aria-checked={selected}
                data-testid={`settings-theme-${choice.value}`}
                onClick={() => void setTheme(choice.value)}
                className={`cursor-pointer rounded-card border px-3 py-2 text-xs transition-colors ${
                  selected
                    ? 'border-accent bg-accent/10 text-text'
                    : 'border-border text-text-muted hover:border-accent/40 hover:text-text'
                }`}
              >
                {choice.label}
              </button>
            )
          })}
        </div>
        <p className="mt-2 text-xs text-text-muted">
          AMOLED paints the surfaces pure black for OLED screens. The light theme and a
          system-following option are still to come.
        </p>
      </div>

      {/* FR-SET-01: one variable, every accent surface. Tints derive from it in index.css. */}
      <div className="rounded-card bg-surface-raised p-4" data-testid="settings-accent-section">
        <span className="block text-sm font-medium">Accent colour</span>
        <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Accent colour">
          {ACCENT_PRESETS.map((preset) => {
            const selected = resolveAccent(accent).id === preset.id
            return (
              <button
                key={preset.id}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={preset.label}
                title={preset.label}
                data-testid={`settings-accent-${preset.id}`}
                onClick={() => void setAccent(preset.id)}
                className={`size-8 cursor-pointer rounded-pill border-2 transition-transform ${
                  selected
                    ? 'scale-110 border-text'
                    : 'border-transparent hover:scale-105'
                }`}
                style={{ backgroundColor: preset.hex }}
              />
            )
          })}
        </div>
        <p className="mt-2 text-xs text-text-muted">
          Repaints buttons, highlights and the selection fills across the app.
        </p>
      </div>

      <p className="text-xs text-text-muted">
        Text size for the whole app is listed in FR-SET-01 and arrives with the rest of the
        theme work. It is not shown here yet because nothing on this board would change what
        you see.
      </p>
    </SettingsBoard>
  )
}
