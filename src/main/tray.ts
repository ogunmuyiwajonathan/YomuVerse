/**
 * Stage 6 (FR-UPD-07): the Windows tray icon.
 *
 * The tray keeps the app alive when the window is hidden: scheduled update checks and in-flight
 * downloads continue because the engine and main process stay up. Only Quit terminates the engine
 * (SYS-04). Settings decide whether closing the window minimizes to the tray, whether the app
 * starts minimized, and whether Windows launches it at login.
 */

import { app, Menu, Notification, Tray } from 'electron'
import type { NativeImage } from 'electron'

export interface TraySettings {
  readonly startMinimized: boolean
  readonly closeToTray: boolean
  readonly launchAtLogin: boolean
}

export interface AppTray {
  /** True when the window close should hide instead of terminating the app. */
  shouldHideOnClose(): boolean
  show(): void
  quit(): void
  notify(title: string, body: string, onClick: () => void): void
  destroy(): void
}

/**
 * Apply launch-at-login. Windows writes the registry entry itself through Electron; a false value
 * removes it. This is a no-op on other platforms.
 */
export function applyLaunchAtLogin(enabled: boolean): void {
  if (process.platform !== 'win32') return
  app.setLoginItemSettings({ openAtLogin: enabled })
}

/** Build the tray's context menu with explicit, action-labelled items. */
export function trayMenu(onShow: () => void, onQuit: () => void): Electron.Menu {
  return Menu.buildFromTemplate([
    { label: 'Show YomuVerse', click: onShow },
    { type: 'separator' },
    { label: 'Quit', click: onQuit }
  ])
}

export function createAppTray(options: {
  icon: NativeImage
  settings: TraySettings
  onShow: () => void
  onQuit: () => void
  /**
   * A test profile must not touch the real login item: `applyLaunchAtLogin(false)` *removes* the
   * registry entry, so with a fresh profile's default settings it would silently turn the
   * owner's autostart off. Absent means true.
   */
  manageLoginItem?: boolean
}): AppTray {
  if (options.manageLoginItem !== false) applyLaunchAtLogin(options.settings.launchAtLogin)
  const tray = new Tray(options.icon)
  tray.setToolTip('YomuVerse')
  tray.setContextMenu(trayMenu(options.onShow, options.onQuit))
  tray.on('click', options.onShow)

  return {
    shouldHideOnClose: () => options.settings.closeToTray,
    show: options.onShow,
    quit: options.onQuit,
    notify: (title, body, onClick) => {
      if (!Notification.isSupported()) return
      const notification = new Notification({ title, body, silent: false })
      notification.on('click', onClick)
      notification.show()
    },
    destroy: () => tray.destroy()
  }
}
