/**
 * Stage 6 (FR-UPD-07): the Windows tray icon.
 *
 * The tray keeps the app alive when the window is hidden: closing the window (X) hides it, and
 * scheduled update checks and in-flight downloads continue because the engine and main process
 * stay up. Clicking the tray icon (or "Open YomuVerse" in its menu) brings the window back;
 * only Quit terminates the engine (SYS-04). Settings decide whether the app starts minimized and
 * whether Windows launches it at login.
 */

import { app, Menu, Notification, Tray } from 'electron'
import type { MenuItemConstructorOptions, NativeImage } from 'electron'

export interface TraySettings {
  readonly startMinimized: boolean
  readonly closeToTray: boolean
  readonly launchAtLogin: boolean
}

export const TRAY_MENU_OPEN_LABEL = 'Open YomuVerse'
export const TRAY_MENU_QUIT_LABEL = 'Quit'

export interface AppTray {
  /** Open (recreate if needed) and focus the main window. */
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

/**
 * The tray's menu as a plain template, so the labels and actions can be asserted without
 * Electron's `Menu`.
 */
export function trayMenuTemplate(
  onOpen: () => void,
  onQuit: () => void
): MenuItemConstructorOptions[] {
  return [
    { label: TRAY_MENU_OPEN_LABEL, click: onOpen },
    { type: 'separator' },
    { label: TRAY_MENU_QUIT_LABEL, click: onQuit }
  ]
}

/** Build the tray's context menu with explicit, action-labelled items. */
export function trayMenu(onOpen: () => void, onQuit: () => void): Electron.Menu {
  return Menu.buildFromTemplate(trayMenuTemplate(onOpen, onQuit))
}

export function createAppTray(options: {
  icon: NativeImage
  settings: TraySettings
  /** Open/recreate the main window. */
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
  // Single click on the icon is Windows' "open the app" gesture; it must always bring the
  // window back, whichever window (if any) exists at that moment.
  tray.on('click', options.onShow)
  tray.on('double-click', options.onShow)

  return {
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
