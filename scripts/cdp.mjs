// scripts/cdp.mjs -- minimal Chrome DevTools Protocol client used to verify the
// running Electron renderer (Stage 0 done-when evidence).
//
// Dev-only helper. Needs the app started with a remote debugging port, e.g.
//   npx electron-vite dev -- --remote-debugging-port=9333
//
// Usage:
//   node scripts/cdp.mjs targets
//   node scripts/cdp.mjs eval "<js expression>"
//   node scripts/cdp.mjs eval-file <path-to-js>
//   node scripts/cdp.mjs shot <out.png>
//   node scripts/cdp.mjs watch <seconds>      # console messages + uncaught exceptions
//   node scripts/cdp.mjs csp-probe [seconds]  # negative control: an injected <style> element must
//                                             # be refused, an inline style="" attribute must not
//
// Env: YOMU_CDP_PORT (default 9333)

import { readFileSync, writeFileSync } from 'node:fs'

const PORT = process.env.YOMU_CDP_PORT || '9333'
const BASE = `http://127.0.0.1:${PORT}`

async function listTargets() {
  const res = await fetch(`${BASE}/json/list`)
  if (!res.ok) throw new Error(`GET /json/list -> HTTP ${res.status}`)
  return res.json()
}

async function pickPage() {
  const all = await listTargets()
  const pages = all.filter((t) => t.type === 'page')
  const page = pages.find((t) => t.url.startsWith('http')) ?? pages[0]
  if (!page) throw new Error('no page target found; is the app running with a debug port?')
  return page
}

class Cdp {
  constructor(ws) {
    this.ws = ws
    this.nextId = 0
    this.pending = new Map()
    this.listeners = []
  }

  static async connect(url) {
    const ws = new WebSocket(url)
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('websocket connect timed out')), 10000)
      ws.onopen = () => { clearTimeout(t); resolve() }
      ws.onerror = () => { clearTimeout(t); reject(new Error(`websocket error connecting to ${url}`)) }
    })
    const cdp = new Cdp(ws)
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data)
      if (msg.id && cdp.pending.has(msg.id)) {
        const { resolve, reject } = cdp.pending.get(msg.id)
        cdp.pending.delete(msg.id)
        if (msg.error) reject(new Error(`${msg.error.message} (${JSON.stringify(msg.error.data ?? '')})`))
        else resolve(msg.result)
      } else {
        for (const fn of cdp.listeners) fn(msg)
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

  on(fn) { this.listeners.push(fn) }
  close() { this.ws.close() }
}

async function evaluate(cdp, expression, awaitPromise = true) {
  const res = await cdp.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise,
    userGesture: true,
  })
  if (res.exceptionDetails) {
    const d = res.exceptionDetails
    const text = d.exception?.description ?? d.text ?? 'evaluation threw'
    throw new Error(text)
  }
  return res.result?.value
}

function fmt(v) {
  if (typeof v === 'string') return v
  return JSON.stringify(v, null, 2)
}

const [cmd, ...args] = process.argv.slice(2)

const target = await pickPage()
const cdp = await Cdp.connect(target.webSocketDebuggerUrl)
await cdp.send('Runtime.enable')

try {
  switch (cmd) {
    case 'targets': {
      const all = await listTargets()
      for (const t of all) console.log(`${t.type.padEnd(10)} ${String(t.title).slice(0, 40).padEnd(42)} ${t.url}`)
      break
    }

    case 'eval': {
      console.log(fmt(await evaluate(cdp, args.join(' '))))
      break
    }

    case 'eval-file': {
      console.log(fmt(await evaluate(cdp, readFileSync(args[0], 'utf8'))))
      break
    }

    case 'shot': {
      const out = args[0] ?? 'shot.png'
      const res = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
      writeFileSync(out, Buffer.from(res.data, 'base64'))
      console.log(`wrote ${out}`)
      break
    }

    case 'reload-watch': {
      const seconds = Number(args[0] ?? 8)
      const seen = []
      let docCsp = null
      cdp.on((msg) => {
        if (msg.method === 'Network.responseReceived' && msg.params.type === 'Document') {
          const h = msg.params.response.headers || {}
          const key = Object.keys(h).find((k) => k.toLowerCase() === 'content-security-policy')
          if (key) docCsp = h[key]
        }
        if (msg.method === 'Runtime.consoleAPICalled') {
          const text = msg.params.args.map((a) => a.value ?? a.description ?? a.type).join(' ')
          seen.push(`[console.${msg.params.type}] ${text}`)
        }
        if (msg.method === 'Runtime.exceptionThrown') {
          const d = msg.params.exceptionDetails
          seen.push(`[exception] ${d.exception?.description ?? d.text} @${d.url ?? '?'}:${(d.lineNumber ?? 0) + 1}`)
        }
        if (msg.method === 'Log.entryAdded') {
          const e = msg.params.entry
          seen.push(`[log.${e.level}] ${e.text}${e.url ? ` (${e.url})` : ''}`)
        }
      })
      await cdp.send('Log.enable')
      await cdp.send('Network.enable')
      await cdp.send('Page.enable')
      await cdp.send('Page.reload', { ignoreCache: true })
      await new Promise((r) => setTimeout(r, seconds * 1000))
      console.log(`--- enforced Content-Security-Policy header on the document ---\n${docCsp ?? '(none present)'}`)
      console.log(`--- console messages / exceptions ---\n${seen.length ? seen.join('\n') : '(none)'}`)
      break
    }

    case 'spike-status': {
      // Read-only dump of a hand-run spike cell. Deliberately changes NOTHING about the
      // window: no bringToFront, no focus emulation, no firing. The owner runs the cells
      // from the Start button; this only reads back what is already there (D-35).
      const status = await evaluate(
        cdp,
        `(() => {
          const s = window.__spike
          return {
            hook: typeof window.__spike,
            cells: s ? s.results().length : -1,
            visibility: document.visibilityState,
            dpr: window.devicePixelRatio,
            log: document.querySelector('[data-testid="spike-log"]')?.textContent ?? null
          }
        })()`
      )
      console.log(fmt(status))
      const cells = await evaluate(cdp, `window.__spike ? window.__spike.results() : []`)
      if (Array.isArray(cells) && cells.length > 0) {
        const outFile = `docs/evidence/spike-cells.json`
        writeFileSync(outFile, JSON.stringify(cells, null, 2))
        console.log(`saved ${outFile} (${cells.length} cell(s))`)
      }
      break
    }

    case 'focus': {
      // Observer only: reports focus/visibility/scaling without moving or raising the window.
      const r = await evaluate(cdp, `(() => ({
        hasFocus: document.hasFocus(),
        visibility: document.visibilityState,
        dpr: window.devicePixelRatio,
        viewport: innerWidth + 'x' + innerHeight,
      }))()`)
      console.log(fmt(r))
      break
    }

    case 'hz': {
      // Observer only: samples the live rAF rate without moving or raising the window.
      // Run it while the window is visible and unoccluded; ~1 Hz means throttled.
      const r = await evaluate(cdp, `new Promise((resolve) => {
        let n = 0
        const t0 = performance.now()
        const f = () => {
          n++
          const elapsed = performance.now() - t0
          if (elapsed < 1500) requestAnimationFrame(f)
          else resolve({ frames: n, elapsedMs: Math.round(elapsed), hz: Math.round((n * 1000 / elapsed) * 10) / 10, visibility: document.visibilityState, hasFocus: document.hasFocus() })
        }
        requestAnimationFrame(f)
      })`)
      console.log(fmt(r))
      break
    }

    case 'emulate-focus': {
      // Treat the page as foreground WITHOUT taking OS focus from the owner (D-35).
      // An occluded window leaves the renderer `hidden`, Chromium throttles rAF, and any
      // Framer Motion animation stalls part-applied - which reads as a stale measurement.
      await cdp.send('Page.enable')
      await cdp.send('Runtime.enable')
      await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true })
      await cdp.send('Page.setWebLifecycleState', { state: 'active' })
      await new Promise((r) => setTimeout(r, 400))
      const state = await evaluate(cdp, `(() => ({
        hidden: document.hidden,
        hasFocus: document.hasFocus(),
        railWidth: Math.round(document.querySelector('aside')?.getBoundingClientRect().width ?? -1)
      }))()`)
      console.log(fmt(state))
      break
    }

    case 'press': {
      const combo = String(args[0] ?? '').toLowerCase()
      const parts = combo.split('+')
      const key = parts[parts.length - 1]
      let modifiers = 0
      if (parts.includes('ctrl')) modifiers |= 2
      if (parts.includes('shift')) modifiers |= 8
      if (parts.includes('alt')) modifiers |= 1
      if (parts.includes('meta')) modifiers |= 4
      const isLetter = key.length === 1 && /[a-z]/i.test(key)
      // Named keys need their real virtual key code. `charCodeAt(0)` would send 116 ('t')
      // for "tab", which the browser ignores.
      const NAMED = {
        tab: { code: 'Tab', vk: 9 },
        enter: { code: 'Enter', vk: 13 },
        escape: { code: 'Escape', vk: 27 },
        space: { code: 'Space', vk: 32 },
        arrowup: { code: 'ArrowUp', vk: 38 },
        arrowdown: { code: 'ArrowDown', vk: 40 },
        arrowleft: { code: 'ArrowLeft', vk: 37 },
        arrowright: { code: 'ArrowRight', vk: 39 }
      }
      const named = NAMED[key]
      const code = named ? named.code : isLetter ? `Key${key.toUpperCase()}` : key
      const vk = named ? named.vk : isLetter ? key.toUpperCase().charCodeAt(0) : key.charCodeAt(0)
      const base = { modifiers, key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }
      await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base })
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base })
      console.log(`pressed ${combo}`)
      break
    }

    case 'bypass-csp-test': {
      const seconds = Number(args[0] ?? 7)
      await cdp.send('Page.enable')
      await cdp.send('Page.setBypassCSP', { enabled: true })
      await cdp.send('Page.reload', { ignoreCache: true })
      await new Promise((r) => setTimeout(r, seconds * 1000))
      const on = await evaluate(cdp, `(() => ({
        cspBypassed: true,
        rootChildren: document.getElementById('root')?.children.length ?? 'NO #root',
        refreshReg: typeof window.$RefreshReg$,
        bodyText: (document.body.innerText || '').replace(/\\s+/g, ' ').slice(0, 160),
      }))()`)
      console.log('--- with CSP BYPASSED ---')
      console.log(fmt(on))

      await cdp.send('Page.setBypassCSP', { enabled: false })
      await cdp.send('Page.reload', { ignoreCache: true })
      await new Promise((r) => setTimeout(r, seconds * 1000))
      const off = await evaluate(cdp, `(() => ({
        cspBypassed: false,
        rootChildren: document.getElementById('root')?.children.length ?? 'NO #root',
        refreshReg: typeof window.$RefreshReg$,
      }))()`)
      console.log('--- after RESTORING the CSP ---')
      console.log(fmt(off))
      break
    }

    case 'hover': {
      // Real input, not a synthetic event: the sidebar tooltips open on a real mouseenter,
      // so only a genuine mouse move can prove they appear.
      const sel = String(args[0] ?? 'nav a')
      const pointJs =
        '(() => { const el = document.querySelector(' +
        JSON.stringify(sel) +
        '); if (!el) return null; const r = el.getBoundingClientRect();' +
        ' return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()'
      const point = await evaluate(cdp, pointJs)
      if (!point) throw new Error('no element matched ' + sel)
      // Chromium needs a pointer position before it dispatches mouseenter, so land on a
      // neutral spot first and only then on the target.
      await cdp.send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: point.x + 300,
        y: point.y + 200
      })
      await new Promise((r) => setTimeout(r, 200))
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x, y: point.y })
      await new Promise((r) => setTimeout(r, 400))
      // The tooltip is portalled to <body> and marked aria-hidden, so it is looked up by
      // its test id rather than by [role=tooltip].
      const stateJs =
        '(() => { const tip = document.querySelector(\'[data-testid="rail-tooltip"]\');' +
        ' if (!tip) return { found: false }; const cs = getComputedStyle(tip);' +
        ' const r = tip.getBoundingClientRect();' +
        ' return { found: true, text: tip.textContent, display: cs.display,' +
        ' position: cs.position, visibility: cs.visibility, opacity: cs.opacity,' +
        ' inViewport: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight }; })()'
      console.log(fmt(await evaluate(cdp, stateJs)))
      break
    }

    case 'csp-probe': {
      // Negative control for the SYS-06a audit. "Zero violations" only means something if the
      // capture can SEE a violation, so this injects one of each kind and reports what happened:
      //   - a <style> ELEMENT must be refused, because production keeps `style-src 'self'`;
      //   - an inline style="" ATTRIBUTE must apply, because of `style-src-attr 'unsafe-inline'`.
      // Runs against the live policy of the running app, so no rebuild is needed. Both probes are
      // removed immediately, so nothing is left behind in the window.
      const seconds = Number(args[0] ?? 3)
      const seen = []
      cdp.on((msg) => {
        if (msg.method === 'Log.entryAdded') {
          const e = msg.params.entry
          seen.push(`[log.${e.level}/${e.source}] ${e.text}`)
        }
        if (msg.method === 'Runtime.consoleAPICalled') {
          const text = msg.params.args.map((a) => a.value ?? a.description ?? a.type).join(' ')
          seen.push(`[console.${msg.params.type}] ${text}`)
        }
      })
      await cdp.send('Log.enable')
      const observed = await evaluate(cdp, `(() => {
        const styleEl = document.createElement('style')
        styleEl.textContent = '#csp-probe-el { color: rgb(9, 9, 9); }'
        document.head.appendChild(styleEl)
        const el = document.createElement('div')
        el.id = 'csp-probe-el'
        el.style.backgroundColor = 'rgb(8, 8, 8)'
        document.body.appendChild(el)
        const cs = getComputedStyle(el)
        const out = {
          styleElementApplied: cs.color === 'rgb(9, 9, 9)',
          styleAttrApplied: cs.backgroundColor === 'rgb(8, 8, 8)'
        }
        el.remove()
        styleEl.remove()
        return out
      })()`)
      await new Promise((r) => setTimeout(r, seconds * 1000))
      console.log('--- what the page observed ---')
      console.log(fmt(observed))
      console.log('--- log/console entries ---')
      console.log(seen.length ? seen.join('\n') : '(none)')
      break
    }

    case 'watch': {
      const seconds = Number(args[0] ?? 5)
      const seen = []
      cdp.on((msg) => {
        if (msg.method === 'Runtime.consoleAPICalled') {
          const text = msg.params.args.map((a) => a.value ?? a.description ?? a.type).join(' ')
          seen.push(`[console.${msg.params.type}] ${text}`)
        }
        if (msg.method === 'Runtime.exceptionThrown') {
          const d = msg.params.exceptionDetails
          seen.push(`[exception] ${d.exception?.description ?? d.text}`)
        }
        if (msg.method === 'Log.entryAdded') {
          seen.push(`[log.${msg.params.entry.level}] ${msg.params.entry.text}`)
        }
      })
      await cdp.send('Log.enable')
      await new Promise((r) => setTimeout(r, seconds * 1000))
      console.log(seen.length ? seen.join('\n') : '(no console output or exceptions)')
      break
    }

    default:
      console.error('usage: targets | eval <expr> | eval-file <path> | shot <out.png> | watch <seconds> | reload-watch <seconds> | csp-probe [seconds]')
      process.exitCode = 2
  }
} finally {
  cdp.close()
}
