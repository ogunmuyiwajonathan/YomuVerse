// scripts/polish-shots.mjs -- Stage 2 Phase 1 evidence capture (D-39).
//
// Captures the real, built app through CDP at the four sizes the owner asked for:
//   1366x768 and 1920x1080, each at device scale factor 1 and 1.5.
//
// It changes nothing about the window state it did not have to: it resizes the *page* via
// Emulation.setDeviceMetricsOverride (not the OS window), and it toggles the sidebar by
// clicking the real toggle button through the real settings IPC, so the screenshots show
// persisted state rather than a hand-drawn mock.
//
// Usage: node scripts/polish-shots.mjs   (app must be running with --remote-debugging-port)

import { mkdirSync, writeFileSync } from 'node:fs'

const PORT = process.env.YOMU_CDP_PORT || '9351'
const BASE = `http://127.0.0.1:${PORT}`
const OUT = 'docs/evidence/polish'

const SIZES = [
  { w: 1366, h: 768, label: '1366x768' },
  { w: 1920, h: 1080, label: '1920x1080' }
]
const SCALES = [1, 1.5]

async function pageTarget() {
  const res = await fetch(`${BASE}/json/list`)
  const all = await res.json()
  const pages = all.filter((t) => t.type === 'page')
  const page = pages.find((t) => t.url.startsWith('http') || t.url.startsWith('file')) ?? pages[0]
  if (!page) throw new Error('no page target found')
  return page
}

class Cdp {
  constructor(ws) {
    this.ws = ws
    this.nextId = 0
    this.pending = new Map()
  }
  static async connect(url) {
    const ws = new WebSocket(url)
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('websocket timeout')), 10000)
      ws.onopen = () => { clearTimeout(t); resolve() }
      ws.onerror = () => reject(new Error('websocket error'))
    })
    const cdp = new Cdp(ws)
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data)
      if (msg.id && cdp.pending.has(msg.id)) {
        const { resolve, reject } = cdp.pending.get(msg.id)
        cdp.pending.delete(msg.id)
        if (msg.error) reject(new Error(msg.error.message))
        else resolve(msg.result)
      }
    }
    return cdp
  }
  send(method, params = {}) {
    const id = ++this.nextId
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description ?? 'eval failed')
    return res.result?.value
  }
  close() { this.ws.close() }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

mkdirSync(OUT, { recursive: true })
const target = await pageTarget()
const cdp = await Cdp.connect(target.webSocketDebuggerUrl)
await cdp.send('Page.enable')
await cdp.send('Runtime.enable')

const report = []

// Start from a known route so the page header is present.
await cdp.eval(`location.hash = '#/library'; true`)
await sleep(600)

/** Click the real toggle button so the screenshot shows genuine IPC-persisted state. */
async function setCollapsed(collapsed) {
  const current = await cdp.eval(`(() => {
    const a = document.querySelector('aside');
    return a ? a.getBoundingClientRect().width < 100 : null;
  })()`)
  if (current === null) throw new Error('sidebar not found')
  if (current !== collapsed) {
    // The button is labelled with the ACTION it performs, so collapsing means clicking the
    // button currently labelled "Collapse", not the (not yet rendered) "Expand" one.
    const action = collapsed ? 'Collapse' : 'Expand'
    const clicked = await cdp.eval(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b =>
        (b.getAttribute('aria-label') || '').startsWith(${JSON.stringify(action)})
      );
      if (btn) btn.click();
      return !!btn;
    })()`)
    if (!clicked) throw new Error('toggle button not found')

    // Wait for the state to actually settle rather than guessing at a delay: Framer Motion
    // animates the rail width, and a fixed sleep produced one-step-stale measurements.
    const deadline = Date.now() + 8000
    let last = null
    let stable = 0
    while (Date.now() < deadline) {
      await sleep(120)
      const now = await cdp.eval(
        '(() => { const a = document.querySelector("aside"); return a ? Math.round(a.getBoundingClientRect().width) : -1; })()'
      )
      stable = now === last ? stable + 1 : 0
      last = now
      if (now >= 0 && (now < 100) === collapsed && stable >= 2) break
    }
  }
  return cdp.eval(`(() => {
    const a = document.querySelector('aside');
    const w = a ? a.getBoundingClientRect().width : null;
    const rows = Array.from(document.querySelectorAll('nav a')).slice(0, 2).map(r => Math.round(r.getBoundingClientRect().width));
    const topBar = document.querySelector('[data-testid="top-bar"]');
    // The version line is rendered only when the rail is expanded (FR-NAV-01).
    const versionEl = a ? Array.from(a.children).find(c => c.tagName === 'DIV' && c.textContent.trim().startsWith('v')) : null;
    return {
      sidebarWidthPx: w === null ? null : Math.round(w),
      rowWidthsPx: rows,
      topBarHeightPx: topBar ? Math.round(topBar.getBoundingClientRect().height) : null,
      versionText: versionEl ? versionEl.textContent.trim() : null
    };
  })()`)
}

for (const size of SIZES) {
  for (const scale of SCALES) {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: size.w,
      height: size.h,
      deviceScaleFactor: scale,
      mobile: false
    })
    await sleep(500)

    for (const collapsed of [false, true]) {
      const metrics = await setCollapsed(collapsed)
      // Trust the measured width, not the requested state: the run starts from whatever
      // state was persisted, so a label can otherwise be written against the wrong image.
      const isCollapsed = metrics.sidebarWidthPx !== null && metrics.sidebarWidthPx < 100
      const state = isCollapsed ? 'collapsed' : 'expanded'
      const file = `${OUT}/${state}-${size.label}-dpr${String(scale).replace('.', '_')}.png`
      const shot = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
      writeFileSync(file, Buffer.from(shot.data, 'base64'))
      report.push({ file, ...metrics, viewport: `${size.w}x${size.h}`, deviceScaleFactor: scale })
      console.log(`wrote ${file}  sidebar=${metrics.sidebarWidthPx}px rows=${metrics.rowWidthsPx} topBar=${metrics.topBarHeightPx}px version=${metrics.versionText}`)
    }
  }
}

await cdp.send('Emulation.clearDeviceMetricsOverride')
writeFileSync(`${OUT}/polish-metrics.json`, JSON.stringify(report, null, 2))
console.log(`\nsaved ${OUT}/polish-metrics.json (${report.length} captures)`)
cdp.close()