import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { MenuItemConstructorOptions } from 'electron'

type Template = MenuItemConstructorOptions[]

const h = vi.hoisted(() => {
  class FakeTray {
    static instances: FakeTray[] = []
    readonly icon: unknown
    tooltip = ''
    menu: { template: Template } | null = null
    readonly handlers = new Map<string, () => void>()
    destroyed = false

    constructor(icon: unknown) {
      this.icon = icon
      FakeTray.instances.push(this)
    }

    setToolTip(text: string): void {
      this.tooltip = text
    }

    setContextMenu(menu: { template: Template }): void {
      this.menu = menu
    }

    on(event: string, handler: () => void): void {
      this.handlers.set(event, handler)
    }

    destroy(): void {
      this.destroyed = true
    }
  }
  const loginCalls: boolean[] = []
  return { FakeTray, loginCalls }
})

vi.mock('electron', () => ({
  app: {
    setLoginItemSettings: (options: { openAtLogin?: boolean }) => {
      h.loginCalls.push(Boolean(options.openAtLogin))
    }
  },
  Menu: { buildFromTemplate: (template: Template) => ({ template }) },
  Notification: { isSupported: () => false },
  Tray: h.FakeTray
}))

import {
  TRAY_MENU_OPEN_LABEL,
  TRAY_MENU_QUIT_LABEL,
  createAppTray,
  trayMenuTemplate
} from './tray'

const settings = { startMinimized: false, closeToTray: true, launchAtLogin: false }
const icon = {} as never
const click = (item: MenuItemConstructorOptions): void => (item.click as () => void)()

beforeEach(() => {
  h.FakeTray.instances.length = 0
  h.loginCalls.length = 0
})

describe('tray menu', () => {
  it('has exactly Open YomuVerse and Quit around a separator', () => {
    const onOpen = vi.fn()
    const onQuit = vi.fn()
    const template = trayMenuTemplate(onOpen, onQuit)
    expect(template.map((item) => (item.type === 'separator' ? 'separator' : item.label))).toEqual([
      TRAY_MENU_OPEN_LABEL,
      'separator',
      TRAY_MENU_QUIT_LABEL
    ])
    expect(TRAY_MENU_OPEN_LABEL).toBe('Open YomuVerse')
    expect(TRAY_MENU_QUIT_LABEL).toBe('Quit')
    click(template[0])
    click(template[2])
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(onQuit).toHaveBeenCalledTimes(1)
  })
})

describe('createAppTray', () => {
  it('opens the window on click and double-click', () => {
    const onShow = vi.fn()
    const tray = createAppTray({
      icon,
      settings,
      onShow,
      onQuit: vi.fn(),
      manageLoginItem: false
    })
    const fake = h.FakeTray.instances[0]
    fake.handlers.get('click')?.()
    fake.handlers.get('double-click')?.()
    expect(onShow).toHaveBeenCalledTimes(2)
    expect(fake.tooltip).toBe('YomuVerse')
    tray.destroy()
    expect(fake.destroyed).toBe(true)
  })

  it('wires the menu items to open and quit', () => {
    const onShow = vi.fn()
    const onQuit = vi.fn()
    createAppTray({ icon, settings, onShow, onQuit, manageLoginItem: false })
    const template = h.FakeTray.instances[0].menu?.template ?? []
    click(template[0])
    click(template[2])
    expect(onShow).toHaveBeenCalledTimes(1)
    expect(onQuit).toHaveBeenCalledTimes(1)
  })

  it('never writes the login item for a test profile', () => {
    createAppTray({
      icon,
      settings: { ...settings, launchAtLogin: true },
      onShow: vi.fn(),
      onQuit: vi.fn(),
      manageLoginItem: false
    })
    expect(h.loginCalls).toEqual([])
  })

  it('applies launch-at-login for a real profile on Windows', () => {
    createAppTray({
      icon,
      settings: { ...settings, launchAtLogin: true },
      onShow: vi.fn(),
      onQuit: vi.fn()
    })
    expect(h.loginCalls).toEqual(process.platform === 'win32' ? [true] : [])
  })
})
