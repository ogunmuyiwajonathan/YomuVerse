import { app, BrowserWindow, shell } from 'electron'
import { join } from 'node:path'
import { APP_NAME, ENGINE_DEV_PORT } from '@shared/config'
import { registerIpc } from '@main/ipc'

// NOTE: do NOT declare __dirname here. electron-vite injects a CommonJS shim that already
// defines it for the ESM main bundle, and redeclaring it is a fatal SyntaxError at startup
// ("Identifier '__dirname' has already been declared") that silently kills the whole app.

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1100, // FR-NAV-04 / NFR-11
    minHeight: 700,
    title: APP_NAME,
    show: false,
    // FR-NAV-09: hidden title bar with a Windows 11 overlay, so snap layouts and dragging work.
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#0B1533', symbolColor: '#FFFFFF', height: 40 },
    backgroundColor: '#050B1F',
    icon: join(__dirname, '../../resources/icon.ico'),
    webPreferences: {
      // CommonJS, because a sandboxed renderer cannot load an ESM preload (SYS-07).
      preload: join(__dirname, '../preload/index.cjs'),
      // SYS-07: the renderer is untrusted.
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  })

  win.once('ready-to-show', () => win.show())

  // NFR-07: external links open in the system browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) void shell.openExternal(url)
    return { action: 'deny' }
  })

  // SYS-06a: the renderer only ever needs 'self' and the engine's loopback origin.
  // Stage 1b replaces the placeholder port with the live one; the port is injected by main
  // so this policy is never widened by hand.
  const engineOrigin = `http://127.0.0.1:${ENGINE_DEV_PORT}`
  win.webContents.session.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          [
            "default-src 'self'",
            `img-src 'self' data: blob: ${engineOrigin}`,
            `connect-src 'self' ${engineOrigin}`,
            "font-src 'self' data:",
            "style-src 'self' 'unsafe-inline'", // Tailwind injects a stylesheet at runtime
            "script-src 'self'",
            "object-src 'none'",
            "frame-src 'none'",
            "base-uri 'none'"
          ].join('; ')
        ]
      }
    })
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return win
}

app.whenReady().then(() => {
  registerIpc()
  createWindow()

  // macOS re-activate; Stage 6 adds the single-instance lock that focuses the existing window.
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
