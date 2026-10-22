// scripts/setup-drill.mjs -- drive the first-launch wizard and prove the repo choice end to end.
//
// The app must already be running with --remote-debugging-port (see scripts/cdp.mjs). Each
// screen is captured with scripts/window-shot.ps1 -ForceForeground, because the native caption
// buttons are invisible to Page.captureScreenshot (D-43). After Continue on the repo step the
// script reads settings.json back and polls the engine's ListExtensionStores over loopback, so
// "deselected means never added" is checked against both owners of the truth.
//
// Usage: node scripts/setup-drill.mjs <evidence-dir> [cdp-port]

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const OUT = process.argv[2]
const PORT = process.argv[3] ?? process.env.YOMU_CDP_PORT ?? '9333'
const BASE = `http://127.0.0.1:${PORT}`
if (!OUT) {
  console.error('usage: node scripts/setup-drill.mjs <evidence-dir> [cdp-port]')
  process.exit(2)
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function pickPage() {
  const pages = (await (await fetch(`${BASE}/json/list`)).json()).filter((t) => t.type === 'page')
  const page = pages.find((t) => t.url.startsWith('file:')) ?? pages[0]
  if (!page) throw new Error('no page target; is the app running with a debugging port?')
  return page
}

class Cdp {
  constructor(ws) {
    this.ws = ws
    this.id = 0
    this.pending = new Map()
    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data)
      const waiter = this.pending.get(msg.id)
      if (!waiter) return
      this.pending.delete(msg.id)
      if (msg.error) waiter.reject(new Error(msg.error.message))
      else waiter.resolve(msg.result)
    }
  }

  static async connect(url) {
    const ws = new WebSocket(url)
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('websocket connect timed out')), 10000)
      ws.onopen = () => {
        clearTimeout(timer)
        resolve()
      }
      ws.onerror = () => reject(new Error(`websocket error connecting to ${url}`))
    })
    return new Cdp(ws)
  }

  send(method, params = {}) {
    const id = ++this.id
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
      userGesture: true
    })
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description ?? res.exceptionDetails.text)
    }
    return res.result?.value
  }
}

const page = await pickPage()
const cdp = await Cdp.connect(page.webSocketDebuggerUrl)
await cdp.send('Runtime.enable')

async function waitFor(expression, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs
  let last
  while (Date.now() < deadline) {
    try {
      last = await cdp.eval(expression)
      if (last) return last
    } catch (error) {
      last = error.message
    }
    await sleep(250)
  }
  throw new Error(`timed out waiting for ${label} (last: ${JSON.stringify(last)})`)
}

async function click(selector) {
  const ok = await cdp.eval(
    `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true })()`
  )
  if (!ok) throw new Error(`no element for ${selector}`)
}

function shot(name) {
  const file = join(OUT, name)
  const text = execFileSync(
    'powershell',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/window-shot.ps1', file, '-ForceForeground'],
    { encoding: 'utf8' }
  )
  console.log(text.split('\n')[0].trim())
}

const result = { shots: [], checks: {} }

console.log('waiting for step 1')
await waitFor(`document.querySelector('[data-testid="setup-wizard"]')?.dataset.step === '1'`, 20000, 'wizard step 1')
await waitFor(`!document.querySelector('[data-testid="setup-continue"]')?.disabled`, 60000, 'folder checks')
shot('step-1-welcome.png')
await click('[data-testid="setup-continue"]')

console.log('waiting for the engine')
await waitFor(`document.querySelector('[data-testid="setup-wizard"]')?.dataset.step === '2'`, 10000, 'wizard step 2')
await waitFor(
  `document.querySelector('[data-testid="setup-engine-status"]')?.dataset.status === 'ready'`,
  120000,
  'engine ready'
)
shot('step-2-engine.png')
await click('[data-testid="setup-continue"]')

console.log('reading the repo step')
await waitFor(`document.querySelector('[data-testid="setup-wizard"]')?.dataset.step === '3'`, 10000, 'wizard step 3')
await waitFor(`document.querySelectorAll('[data-testid^="setup-repo-toggle-"]').length === 6`, 15000, 'six repos')

const repoStep = await cdp.eval(`(() => {
  const rows = [...document.querySelectorAll('[data-testid^="setup-repo-toggle-"]')]
  return {
    urls: rows.map((row) => row.closest('li').querySelector('[title]')?.getAttribute('title') ?? null),
    checked: rows.map((row) => row.checked),
    tips: rows.map((row) => row.closest('li').innerText.split('\\n').slice(1).join(' ')),
    unverified: [...document.querySelectorAll('[data-testid^="setup-repo-unverified-"]')].map((el) => el.textContent),
    count: document.querySelector('[data-testid="setup-repo-count"]')?.textContent ?? null,
    staleError: document.querySelector('[data-testid="setup-error"]')?.textContent ?? null
  }
})()`)
result.checks.repoStep = repoStep
console.log(JSON.stringify(repoStep, null, 2))
shot('step-3-repos.png')

// Index 2 is yuzono/cursed-manga-repo; its index 404s, so leaving it unselected is also the
// honest default. Deselect it and prove the count follows.
await click('[data-testid="setup-repo-toggle-2"]')
result.checks.afterDeselect = await cdp.eval(`(() => ({
  checked: [...document.querySelectorAll('[data-testid^="setup-repo-toggle-"]')].map((row) => row.checked),
  count: document.querySelector('[data-testid="setup-repo-count"]')?.textContent ?? null
}))()`)
console.log(JSON.stringify(result.checks.afterDeselect, null, 2))
shot('step-3-repos-deselected.png')

await click('[data-testid="setup-continue"]')
await waitFor(`document.querySelector('[data-testid="setup-wizard"]')?.dataset.step === '4'`, 20000, 'wizard step 4')

result.checks.saved = await cdp.eval(`(async () => {
  const settings = await window.api.settingsGet()
  return { count: settings.repos.length, repos: settings.repos }
})()`)
console.log(JSON.stringify(result.checks.saved, null, 2))
shot('step-4-adult.png')

await click('[data-testid="setup-continue"]')
await waitFor(`document.querySelector('[data-testid="setup-wizard"]')?.dataset.step === '5'`, 10000, 'wizard step 5')
shot('step-5-ready.png')

// The wizard is done; enter the shell through the skip path so the post-setup screens can be
// captured with the same window and the same capture method.
await click('[data-testid="setup-finish-skip"]')
await waitFor(`!document.querySelector('[data-testid="setup-wizard"]')`, 20000, 'shell after setup')

function engineConfig() {
  const conf = readFileSync(join(process.env.APPDATA, 'yomuverse', 'engine', 'server.conf'), 'utf8')
  const port = conf.match(/^\s*server\.port\s*=\s*(\d+)/m)?.[1]
  const password = conf.match(/^\s*server\.authPassword\s*=\s*"([^"]*)"/m)?.[1]
  if (!port || password === undefined) throw new Error('engine port/password missing from server.conf')
  return { port: Number(port), password }
}

async function extensionStores() {
  const { port, password } = engineConfig()
  const auth = `Basic ${Buffer.from(`yomu:${password}`).toString('base64')}`
  const res = await fetch(`http://127.0.0.1:${port}/api/graphql`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: auth },
    body: JSON.stringify({ query: '{ extensionStores { nodes { indexUrl name } } }' })
  })
  if (!res.ok) throw new Error(`GraphQL HTTP ${res.status}`)
  const body = await res.json()
  if (body.errors) throw new Error(JSON.stringify(body.errors))
  return body.data.extensionStores.nodes
}

const deadline = Date.now() + 180000
let stores = []
while (Date.now() < deadline) {
  stores = await extensionStores()
  console.log(`engine stores: ${stores.length}`)
  if (stores.length >= 5) break
  await sleep(5000)
}
result.checks.engineStores = stores.map((store) => ({ name: store.name, indexUrl: store.indexUrl }))
console.log(JSON.stringify(result.checks.engineStores, null, 2))

console.log(JSON.stringify(result, null, 2))
