import { useEffect, useState } from 'react'

import { toast } from '@/store/toasts'
import { DEFAULT_SETTINGS, type Settings } from '@shared/settings'
import { UpdaterSettingsSection } from '@/features/updater/UpdaterSettingsSection'

type TraySettings = Settings['tray']

/**
 * FR-UPD-07: the tray keeps update checks and downloads alive while the window is hidden. These
 * three preferences live in settings.json; main reads them at window creation and applies
 * launch-at-login through Electron. Changing closeToTray/startMinimized takes effect on the next
 * window, launchAtLogin applies immediately in main at startup.
 */
export function TraySettingsBoard() {
  const [settings, setSettings] = useState<TraySettings | null>(null)

  useEffect(() => {
    let active = true
    void window.api
      .settingsGet()
      .then((value) => {
        if (active) setSettings(value.tray)
      })
      .catch(() => {
        if (active) setSettings(DEFAULT_SETTINGS.tray)
      })
    return () => {
      active = false
    }
  }, [])

  async function write(patch: Partial<TraySettings>): Promise<void> {
    if (settings === null) return
    const next = { ...settings, ...patch }
    setSettings(next)
    try {
      await window.api.settingsSet({ tray: next })
    } catch (cause) {
      setSettings(settings)
      toast.error('Could not save that setting', cause instanceof Error ? cause.message : String(cause))
    }
  }

  if (settings === null) return <p className="text-sm text-text-muted">Loading tray settings…</p>

  const toggles = [
    {
      id: 'close-to-tray',
      label: 'Close to tray',
      hint: 'Closing the window hides YomuVerse in the tray. Update checks and downloads keep running; only Quit stops the engine.',
      value: settings.closeToTray,
      change: (value: boolean) => void write({ closeToTray: value })
    },
    {
      id: 'start-minimized',
      label: 'Start minimized',
      hint: 'Open YomuVerse straight into the tray on launch.',
      value: settings.startMinimized,
      change: (value: boolean) => void write({ startMinimized: value })
    },
    {
      id: 'launch-at-login',
      label: 'Launch at Windows startup',
      hint: 'Register YomuVerse as a Windows login item so scheduled checks start with the machine.',
      value: settings.launchAtLogin,
      change: (value: boolean) => void write({ launchAtLogin: value })
    }
  ]

  return (
    <div className="space-y-3" data-testid="settings-tray-board">
      {/* FR-ABOUT-05i/05r: the update controls sit at the top of this tab — this is where the
          sidebar dot points, so the answer is the first thing on the page. */}
      <UpdaterSettingsSection />
      {toggles.map((toggle) => (
        <div key={toggle.id} className="rounded-card bg-surface-raised p-4">
          <div className="flex items-center justify-between gap-3">
            <label className="text-sm font-medium" htmlFor={`settings-tray-${toggle.id}`}>
              {toggle.label}
            </label>
            <button
              type="button"
              id={`settings-tray-${toggle.id}`}
              role="switch"
              aria-checked={toggle.value}
              data-testid={`settings-tray-${toggle.id}`}
              onClick={() => toggle.change(!toggle.value)}
              className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full border transition-colors ${
                toggle.value ? 'border-accent bg-accent/70' : 'border-border bg-surface'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow-sm transition-transform ${
                  toggle.value ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
          <p className="mt-1 text-xs text-text-muted">{toggle.hint}</p>
        </div>
      ))}
    </div>
  )
}
