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

// Run the page as if it were foreground, WITHOUT taking focus from the owner (D-35).
//
// When this runs unattended the window is usually occluded, so the renderer is `hidden` and
// Chromium throttles rAF. Framer Motion's width animation then never advances: React commits
// the new DOM (the other control appears, the version line appears) while the aside keeps
// its previous inline width. That is what produced screenshots labelled with the wrong
// state, and no amount of measuring or retrying fixes it - only an active renderer does.
await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true })
await cdp.send('Page.setWebLifecycleState', { state: 'active' })
await sleep(300)

const report = []

// Start from a known route so the page header is present.
await cdp.eval(`location.hash = '#/library'; true`)
await sleep(600)

/**
 * Put the rail into the requested state, then wait for the width animation to settle.
 *
 * State is decided from the DOM (which control exists) rather than from the measured width,
 * and the click is retried. Both are belt-and-braces: the retry recovers from a click
 * landing while the previous animation is still running.
 */
async function setCollapsed(collapsed) {
  // In the collapsed rail the expand control is the logo itself (D-41), so "collapsed"
  // means the open-control exists and the separate toggle does not.
  const stateQuery = collapsed
    ? `!!document.querySelector('[data-testid="sidebar-open"]')`
    : `!!document.querySelector('[data-testid="sidebar-toggle"]')`
  const clickExpr = (which) =>
    `(() => { const b = document.querySelector('[data-testid="${which}"]'); if (b) b.click(); return !!b; })()`

  for (let attempt = 0; attempt < 4; attempt++) {
    if (await cdp.eval(stateQuery)) break
    // Click the control that exists in the state we are LEAVING: the separate toggle lives
    // in the expanded rail, the logo-as-open-control lives in the collapsed one.
    await cdp.eval(clickExpr(collapsed ? 'sidebar-toggle' : 'sidebar-open'))
    await sleep(700)
  }
  if (!(await cdp.eval(stateQuery))) throw new Error(`could not reach collapsed=${collapsed}`)

  // Wait for the animated width to stop changing so no capture is mid-animation.
  let last = null
  let stable = 0
  const deadline = Date.now() + 6000
  while (Date.now() < deadline) {
    await sleep(150)
    const now = await cdp.eval(
      '(() => { const a = document.querySelector("aside"); return a ? Math.round(a.getBoundingClientRect().width) : -1; })()'
    )
    stable = now === last ? stable + 1 : 0
    last = now
    if (stable >= 2) break
  }

  return cdp.eval(`(() => {
    const a = document.querySelector('aside');
    const w = a ? a.getBoundingClientRect().width : null;
    const rows = Array.from(document.querySelectorAll('nav a')).slice(0, 2).map(r => Math.round(r.getBoundingClientRect().width));
    const topBar = document.querySelector('[data-testid="top-bar"]');
    // The version line is rendered only when the rail is expanded (FR-NAV-01).
    const versionEl = a ? Array.from(a.children).find(c => c.tagName === 'DIV' && c.textContent.trim().startsWith('v')) : null;
    const nav = document.querySelector('nav');
    const navStyle = nav ? getComputedStyle(nav) : null;
    return {
      sidebarWidthPx: w === null ? null : Math.round(w),
      rowWidthsPx: rows,
      topBarHeightPx: topBar ? Math.round(topBar.getBoundingClientRect().height) : null,
      versionText: versionEl ? versionEl.textContent.trim() : null,
      // D-45 guards. The native title attribute is what produced the mismatched OS box, and
      // the portalled tooltip must not have introduced a horizontal scrollbar on the nav.
      titleAttrsInRail: a ? a.querySelectorAll('[title]').length : null,
      navOverflowX: navStyle ? navStyle.overflowX : null,
      navScrollWidth: nav ? nav.scrollWidth : null,
      navClientWidth: nav ? nav.clientWidth : null
    };
  })()`)
}

/**
 * Hover a control with a REAL pointer, capture it, and report the tooltip.
 * A synthetic event cannot set CSS :hover, and the tooltip is driven by mouseenter, so
 * this has to go through Input.dispatchMouseEvent.
 */
async function hoverAndShoot(selector, label, size, scale) {
  // Unquoted attribute values: a quoted one would need the inner quotes escaped, and this
  // string is interpolated into an expression, where they would be lost.
  const point = await cdp.eval(
    `(() => { const el = document.querySelector(${JSON.stringify(selector)});` +
      ` if (!el) return null; const r = el.getBoundingClientRect();` +
      ` return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`
  )
  if (!point) {
    console.log(`  !! ${label}: ${selector} not found`)
    return null
  }
  // Chromium needs a pointer position before it reports :hover, so land on a neutral spot
  // first and only then on the control.
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x + 300, y: point.y + 200 })
  await sleep(200)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y })
  await sleep(600)

  // The tooltip is portalled to <body>, so it is NOT a descendant of the trigger.
  const tip = await cdp.eval(
    `(() => { const t = document.querySelector('[data-testid="rail-tooltip"]');` +
      ` if (!t) return null; const s = getComputedStyle(t); const r = t.getBoundingClientRect();` +
      ` return { text: t.textContent, display: s.display, position: s.position,` +
      ` left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right),` +
      ` inViewport: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight }; })()`
  )
  const shot = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
  const file = `${OUT}/${label}-${size.label}-dpr${String(scale).replace('.', '_')}.png`
  writeFileSync(file, Buffer.from(shot.data, 'base64'))
  console.log(`wrote ${file}  tooltip=${JSON.stringify(tip)}`)
  // Move the pointer away again so the next capture starts clean.
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x + 400, y: point.y + 200 })
  await sleep(300)
  return { file, tooltip: tip, viewport: `${size.w}x${size.h}`, deviceScaleFactor: scale }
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
      if (isCollapsed !== collapsed) {
        console.log(`  !! requested collapsed=${collapsed} but measured ${metrics.sidebarWidthPx}px; label "${state}" may be wrong`)
      }
      const file = `${OUT}/${state}-${size.label}-dpr${String(scale).replace('.', '_')}.png`
      const shot = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
      writeFileSync(file, Buffer.from(shot.data, 'base64'))
      report.push({ file, ...metrics, viewport: `${size.w}x${size.h}`, deviceScaleFactor: scale })
      console.log(`wrote ${file}  sidebar=${metrics.sidebarWidthPx}px rows=${metrics.rowWidthsPx} topBar=${metrics.topBarHeightPx}px version=${metrics.versionText}`)

      // D-41: the collapsed logo crossfades into the "open sidebar" icon on hover.
      // D-45: a collapsed nav row must show the SAME styled tooltip, not the OS `title`
      // box. Both states get their own capture.
      if (isCollapsed) {
        for (const [selector, label] of [
          ['[data-testid=sidebar-open]', 'collapsed-logo-hovered'],
          ['[data-testid=nav-recent]', 'collapsed-row-hovered']
        ]) {
          const hovered = await hoverAndShoot(selector, label, size, scale)
          if (hovered) report.push(hovered)
        }
      }
    }
  }
}

await cdp.send('Emulation.clearDeviceMetricsOverride')
writeFileSync(`${OUT}/polish-metrics.json`, JSON.stringify(report, null, 2))
console.log(`\nsaved ${OUT}/polish-metrics.json (${report.length} captures)`)
cdp.close()