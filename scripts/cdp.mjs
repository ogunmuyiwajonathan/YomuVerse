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

    case 'spike-run': {
      // The WHOLE measurement runs inside ONE CDP session. Emulation overrides are scoped to the
      // session, so setting focus emulation in one invocation and polling from another would
      // silently drop it -- the renderer then reverts to "hidden", Chromium throttles rAF, and
      // the run yields ~1 fps garbage instead of frame times.
      const HZ = `new Promise((resolve) => {
        let n = 0
        const t0 = performance.now()
        const f = () => {
          n++
          const e = performance.now() - t0
          if (e < 1500) requestAnimationFrame(f)
          else resolve({ frames: n, elapsedMs: Math.round(e), hz: Math.round((n * 1000 / e) * 10) / 10 })
        }
        requestAnimationFrame(f)
      })`
      const POLL = `(() => {
        const s = window.__spike
        return {
          passes: s ? s.results().length : -1,
          done: !!window.__spikeDone,
          hasFocus: document.hasFocus(),
          visibility: document.visibilityState,
          log: document.querySelector('[data-testid="spike-log"]')?.textContent ?? null
        }
      })()`

      await cdp.send('Page.enable')
      await cdp.send('Page.bringToFront')
      await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true })
      try {
        await cdp.send('Emulation.setIdleOverride', { isUserActive: true, isScreenUnlocked: true })
      } catch {
        // Optional; not all Electron builds expose it.
      }

      await evaluate(cdp, `window.location.hash = '#/dev/scroll-spike'; 'ok'`)
      await new Promise((r) => setTimeout(r, 3000))

      console.log(
        'preflight:',
        fmt(
          await evaluate(
            cdp,
            `(() => ({
              hook: typeof window.__spike,
              hasFocus: document.hasFocus(),
              visibility: document.visibilityState,
              dpr: window.devicePixelRatio,
              viewport: innerWidth + 'x' + innerHeight
            }))()`
          )
        )
      )
      console.log('refresh-rate:', fmt(await evaluate(cdp, HZ)))

      for (const speed of [200, 400, 800]) {
        // Gate required by the pass bar: never record a throttled run.
        const gate = await evaluate(cdp, HZ)
        console.log(`gate @ ${speed} px/s:`, fmt(gate))
        if (!gate || gate.hz < 55) {
          console.log(
            `ABORT: rAF is ${gate ? gate.hz : '?'} Hz at ${speed} px/s, below the 60 Hz display rate. No numbers recorded for this speed or later.`
          )
          break
        }
        console.log(
          `fire @ ${speed} px/s:`,
          await evaluate(
            cdp,
            `(() => { const s = window.__spike; if (!s) return 'NO HOOK'; window.__spike.run(${speed}); return 'fired' })()`
          )
        )
        // 4 modes x 3 passes per speed, cumulative.
        const target = 12 * ([200, 400, 800].indexOf(speed) + 1)
        for (let i = 0; i < 90; i++) {
          await new Promise((r) => setTimeout(r, 15000))
          const p = await evaluate(cdp, POLL)
          console.log(`  t=${(i + 1) * 15}s`, fmt(p))
          if (p && (p.passes >= target || p.done)) break
        }
        // Re-assert front so a mid-run occlusion cannot silently throttle the next speed.
        await cdp.send('Page.bringToFront')
        // Incremental save: if the app dies mid-run, everything up to here survives on disk.
        const got = await evaluate(cdp, `window.__spike ? window.__spike.results() : []`)
        const outFile = `docs/evidence/spike-${speed}px.json`
        writeFileSync(outFile, JSON.stringify(got, null, 2))
        console.log(`saved ${outFile} (${Array.isArray(got) ? got.length : '?'} passes total)`)
      }

      console.log('RESULTS_JSON_BEGIN')
      console.log(JSON.stringify(await evaluate(cdp, `window.__spike ? window.__spike.results() : []`)))
      console.log('RESULTS_JSON_END')
      break
    }

    case 'focus': {
      // The pass bar requires an unthrottled window. A hidden/occluded renderer has its rAF
      // throttled, which would silently produce ~1-2 fps and void the run.
      await cdp.send('Page.enable')
      await cdp.send('Page.bringToFront')
      await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true })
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
      // Self-contained on purpose: the focus override must be set in the SAME session as the
      // measurement, or the renderer is treated as hidden and rAF is throttled to ~0 fps.
      await cdp.send('Page.enable')
      await cdp.send('Page.bringToFront')
      await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true })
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
      const code = isLetter ? `Key${key.toUpperCase()}` : key
      const vk = isLetter ? key.toUpperCase().charCodeAt(0) : key.charCodeAt(0)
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
      console.error('usage: targets | eval <expr> | eval-file <path> | shot <out.png> | watch <seconds> | reload-watch <seconds>')
      process.exitCode = 2
  }
} finally {
  cdp.close()
}
