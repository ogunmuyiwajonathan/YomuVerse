import { app, BrowserWindow, shell } from 'electron'
import { join } from 'node:path'
import { APP_NAME, ENGINE_DEV_PORT } from '@shared/config'
import { buildCsp } from '@main/csp'
import { registerIpc } from '@main/ipc'

// NOTE: do NOT declare __dirname here. electron-vite injects a CommonJS shim that already
// defines it for the ESM main bundle, and redeclaring it is a fatal SyntaxError at startup
// ("Identifier '__dirname' has already been declared") that silently kills the whole app.

// Spike-only flags. Set ONLY via the `YOMU_SPIKE=1` environment variable when the owner runs
// the Stage 3 scroll spike by hand; never set in production builds, installers, or previews.
// They keep Chromium compositing while the window is occluded so rAF keeps ticking, which is
// exactly what a frame-timing measurement needs and exactly what production must NOT do.
const spikeMode = process.env['YOMU_SPIKE'] === '1'
if (spikeMode) {
  app.commandLine.appendSwitch('disable-renderer-backgrounding')
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows')
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
}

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
      webSecurity: true,
      // Spike only: lets rAF tick while occluded. Production keeps the default (true).
      backgroundThrottling: !spikeMode
    }
  })

  // Always on: if the renderer ever dies, say why instead of going silently blank.
  // (This is what finally settles "crash" vs "closed from the outside".)
  win.webContents.on('render-process-gone', (_event, details) => {
    console.error(
      `[main] render-process-gone: reason=${details.reason} exitCode=${details.exitCode}`
    )
  })

  win.once('ready-to-show', () => win.show())

  // NFR-07: external links open in the system browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) void shell.openExternal(url)
    return { action: 'deny' }
  })

  // SYS-06a / D-30. `isDev` is explicit, not guessed from NODE_ENV: the Vite dev server is the
  // only thing that needs the wider policy (inline Fast Refresh preamble + HMR websocket), and
  // it is exactly the case in which electron-vite hands the renderer a dev-server URL. A built
  // app never sets it, so the dev policy cannot leak into a build. See src/main/csp.ts and the
  // guarantees asserted in src/main/csp.test.ts.
  //
  // Stage 1b replaces the placeholder engine port with the live one; main injects it so this
  // policy is never widened by hand.
  const isDev = Boolean(process.env['ELECTRON_RENDERER_URL'])
  const csp = buildCsp({ isDev, engineOrigin: `http://127.0.0.1:${ENGINE_DEV_PORT}` })

  win.webContents.session.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp]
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
