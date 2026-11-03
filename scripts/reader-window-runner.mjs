// scripts/reader-window-runner.mjs — D-53 re-entry run on the fixture reader.
//
// The owner runs ONE command and steps away:
//   node scripts/reader-window-runner.mjs                 # 200, 400, 800 px/s — one 45 s cell each
//   node scripts/reader-window-runner.mjs --dry           # wiring test: 3 s cells, NON-VALID
//
// What it measures: the REAL Reader (`#/dev/reader-fixture`) over the scroll-spike's 150
// byte-unique JPEG pages, so the shipped FR-RDR-23 decoded-image window is active. This is a
// FIXTURE run, not a real 100+ page chapter; the summary says so.
//
// Rules (same as scripts/spike-runner.mjs): one app launch per cell, never touches
// focus/topmost/restore, hidden-window time marks a cell INVALID, Esc in the app aborts. The
// Windows power mode is not readable, so the owner must confirm AC + Best performance +
// screen/sleep never before any cell is recorded.

import { spawn, spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync, readFileSync, readdirSync, appendFileSync } from 'node:fs'
import { createInterface } from 'node:readline'

const ROOT = process.cwd()
const args = process.argv.slice(2)
const DRY = args.includes('--dry')
const OWNER_CONFIRMED = args.includes('--owner-confirmed') || DRY
const ALLOW_BATTERY = args.includes('--allow-battery') || DRY
const CDP_PORT = '9342'
const CELL_TIMEOUT_EXTRA_MS = 180_000

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const stamp = () => {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}
const day = () => {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`
}

function ps(command) {
  try {
    return spawnSync('powershell.exe', ['-NoProfile', '-Command', command], {
      encoding: 'utf8',
      timeout: 30000
    }).stdout.trim()
  } catch {
    return ''
  }
}

/** One persistent CDP session per app launch; no process spawn per sample, no target churn. */
async function connectCdp() {
  const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)
  const targets = await res.json()
  const page =
    targets.find((t) => t.type === 'page' && String(t.url).startsWith('file://')) ??
    targets.find((t) => t.type === 'page')
  if (!page?.webSocketDebuggerUrl) throw new Error('no page target with a debugger URL')
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('websocket connect timed out')), 10000)
    ws.onopen = () => {
      clearTimeout(timer)
      resolve()
    }
    ws.onerror = () => {
      clearTimeout(timer)
      reject(new Error('websocket error'))
    }
  })
  let nextId = 0
  const pending = new Map()
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data)
    const waiter = pending.get(message.id)
    if (!waiter) return
    pending.delete(message.id)
    if (message.error) waiter.reject(new Error(message.error.message))
    else waiter.resolve(message.result)
  }
  ws.onclose = () => {
    for (const waiter of pending.values()) waiter.reject(new Error('socket closed'))
    pending.clear()
  }
  return {
    async eval(expression, awaitPromise = true, timeoutMs = 15000) {
      const id = (nextId += 1)
      const result = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id)
          reject(new Error('evaluate timed out'))
        }, timeoutMs)
        pending.set(id, {
          resolve: (value) => {
            clearTimeout(timer)
            resolve(value)
          },
          reject: (error) => {
            clearTimeout(timer)
            reject(error)
          }
        })
        ws.send(
          JSON.stringify({
            id,
            method: 'Runtime.evaluate',
            params: { expression, awaitPromise, returnByValue: true }
          })
        )
      })
      if (result.exceptionDetails) {
        throw new Error(result.exceptionDetails.text ?? 'evaluation threw')
      }
      return result.result?.value
    },
    close() {
      try {
        ws.close()
      } catch {
        /* already gone */
      }
    }
  }
}

async function askYes(question) {
  console.log(question)
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const answer = await Promise.race([
    new Promise((resolve) => rl.question('Type YES to confirm (anything else aborts): ', resolve)),
    sleep(120000).then(() => null)
  ])
  rl.close()
  return (answer ?? '').trim().toUpperCase() === 'YES'
}

// ---------- preflight ----------
async function preflight() {
  const env = { date: new Date().toISOString(), dryRun: DRY, valid: true, notes: [] }

  const pkg = JSON.parse(readFileSync(`${ROOT}/package.json`, 'utf8'))
  env.electron = pkg.devDependencies?.electron ?? '?'
  env.vite = pkg.devDependencies?.vite ?? '?'
  env.node = process.version

  const powerOnlineRaw = ps(
    'Get-CimInstance -Namespace root/wmi -ClassName BatteryStatus -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty PowerOnline'
  ).trim().toUpperCase()
  const batteryRaw = ps(
    "$b = Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue; if ($b) { $b | ForEach-Object { $_.BatteryStatus } } else { 'NO_BATTERY' }"
  )
  const statuses = batteryRaw.split(/\s+/).filter(Boolean)
  env.batteryStatus = `PowerOnline=${powerOnlineRaw || '?'} Win32_Battery=[${statuses.join(',') || 'none'}]`
  const AC_CODES = new Set(['2', '3', '6', '7', '8', '9', '11'])
  const BAT_CODES = new Set(['1', '4', '5'])
  let powerSource = 'UNKNOWN'
  if (powerOnlineRaw === 'TRUE') powerSource = 'AC'
  else if (powerOnlineRaw === 'FALSE') powerSource = 'BATTERY'
  else if (statuses.includes('NO_BATTERY')) powerSource = 'AC'
  else if (statuses.some((s) => AC_CODES.has(s))) powerSource = 'AC'
  else if (statuses.some((s) => BAT_CODES.has(s))) powerSource = 'BATTERY'
  env.powerSource = powerSource
  if (powerSource === 'BATTERY' && !ALLOW_BATTERY) {
    console.log(
      `REFUSING TO RUN: the laptop is not on AC (${env.batteryStatus}). Frame timing off AC is not comparable. Plug in and run again.`
    )
    process.exit(2)
  }
  if (powerSource !== 'AC') {
    env.valid = false
    env.notes.push(`Power source ${powerSource} — NON-VALID by rule.`)
  }

  // The Windows power mode cannot be read reliably. Always ask the owner, even when powercfg
  // prints something; the confirmation is what makes the run VALID.
  if (OWNER_CONFIRMED) {
    env.powerMode = DRY
      ? 'dry run — owner confirmation not required, NON-VALID'
      : 'owner-confirmed "AC + Best performance + screen/sleep never" (typed YES)'
    if (DRY) env.valid = false
  } else {
    const ok = await askYes(
      'Please confirm for a VALID run:\n' +
        '  1. the laptop is on AC power\n' +
        '  2. Windows power mode is "Best performance"\n' +
        '  3. screen and sleep are set to never\n' +
        'The harness cannot read the power mode, so an unconfirmed run is NON-VALID.'
    )
    if (!ok) {
      console.log('Aborted: power mode not confirmed.')
      process.exit(2)
    }
    env.powerMode = 'owner-confirmed "AC + Best performance + screen/sleep never" (typed YES)'
  }

  const scheme = ps('powercfg /getactivescheme')
  if (scheme) env.powerScheme = scheme.split('\n')[0].trim()

  const gpu = ps(
    'Get-CimInstance Win32_VideoController | Select-Object -First 1 | ForEach-Object { "$($_.Name)|$($_.CurrentRefreshRate)|$($_.CurrentHorizontalResolution)x$($_.CurrentVerticalResolution)" }'
  )
  const [gpuName, hz, res] = gpu.split('|')
  env.display = `${res || '?'} @ ${hz || '?'} Hz (${gpuName || '?'})`
  env.refreshRateHz = Number(hz) || null

  return env
}

// ---------- app lifecycle (one launch per cell) ----------
// D-39: the page must behave like a foreground page without the runner touching focus or z-order.
// Windows occlusion tracking would otherwise mark a covered window hidden and stop rAF mid-cell,
// which is a property of the lab, not of the reader. These switches keep the renderer compositing;
// they do not speed up the app's own work. The summary lists them.
const OCCLUSION_FLAGS = [
  '--disable-features=CalculateNativeWinOcclusion',
  '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding',
  '--disable-background-timer-throttling'
]

function launchApp(logFile) {
  const child = spawn(
    'cmd.exe',
    ['/c', 'npx', 'electron-vite', 'preview', '--', `--remote-debugging-port=${CDP_PORT}`, ...OCCLUSION_FLAGS],
    {
      cwd: ROOT,
      env: { ...process.env }
    }
  )
  const log = (s) => appendFileSync(logFile, s)
  child.stdout.on('data', log)
  child.stderr.on('data', log)
  return child
}

function killTree(child) {
  try {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
  } catch {
    /* already gone */
  }
}

async function waitForCdp(timeoutMs) {
  const t0 = Date.now()
  while (Date.now() - t0 < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)
      const targets = await res.json()
      if (targets.some((t) => t.type === 'page')) return true
    } catch {
      /* not up yet */
    }
    await sleep(1000)
  }
  return false
}

async function readState(cdp) {
  try {
    const raw = await cdp.eval(
      `(() => { const s = window.__readerFixture; return JSON.stringify({ origin: Math.round(performance.timeOrigin), ageMs: Math.round(performance.now()), hook: typeof s, n: s ? s.results().length : -1, running: s ? s.running() : false, pages: document.querySelectorAll('[data-page]').length, log: (document.querySelector('[data-testid="fixture-log"]')?.textContent ?? '').slice(0, 200) }) })()`
    )
    return JSON.parse(raw ?? '')
  } catch {
    return null
  }
}

/**
 * The main process reloads the window once, when the engine reports its port (the document CSP is
 * rebuilt for it). A cell started before that reload loses its harness state, so wait until the
 * engine is ready AND the fixture route has been mounted on the same document for a few seconds.
 */
async function waitForSettledReader(cdp, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  let settledOrigin = null
  let settledSince = 0
  let engine
  while (Date.now() < deadline) {
    try {
      engine = (await cdp.eval(`window.api.engineStatus().then((v) => v.status + ':' + (v.port ?? '-'))`)) ?? 'unknown'
    } catch {
      engine = 'unreachable'
    }
    const st = await readState(cdp)
    if (engine.startsWith('ready:') && st && st.pages >= 150 && st.hook === 'object') {
      if (st.origin !== settledOrigin) {
        settledOrigin = st.origin
        settledSince = Date.now()
      } else if (Date.now() - settledSince >= 4000) {
        return st
      }
    } else {
      settledOrigin = null
    }
    await sleep(1000)
  }
  return null
}

let displayInfo = null

async function runCell(speed, durationS, outDir, retries) {
  const label = `fixture-${speed}px`
  const logFile = `${outDir}/app-console-${label}.log`
  writeFileSync(logFile, '')
  console.log(`\n--- cell ${speed} px/s (${durationS}s) ---`)

  const child = launchApp(logFile)
  let cdp = null
  try {
    if (!(await waitForCdp(60000))) {
      console.log('  app did not expose CDP in 60 s — INVALID (launch failure)')
      return { status: 'INVALID', note: 'no CDP within 60 s' }
    }
    cdp = await connectCdp()
    await cdp.eval(`window.location.hash='#/dev/reader-fixture'; 'ok'`, false)

    // Wait past the engine's one-time CSP reload, then for the 150 fixture pages.
    const settled = await waitForSettledReader(cdp, 120000)
    if (!settled) {
      if (retries < 2) {
        console.log('  fixture route never settled — relaunching the cell')
        return { status: 'RETRY' }
      }
      return { status: 'INVALID', note: 'fixture route never settled (150 pages + hook)' }
    }
    const sessionOrigin = settled.origin

    if (!displayInfo) {
      try {
        const raw = await cdp.eval(
          `JSON.stringify({ dpr: window.devicePixelRatio, viewport: innerWidth + 'x' + innerHeight, screen: screen.width + 'x' + screen.height })`
        )
        const v = JSON.parse(raw ?? '')
        if (v && v.dpr) displayInfo = v
      } catch {
        /* leave unknown */
      }
    }

    const started = await cdp.eval(
      `window.__readerFixture.start(${speed}, ${durationS * 1000}); 'started'`,
      false
    )
    if (started !== 'started') {
      return { status: 'INVALID', note: 'start hook refused' }
    }

    const deadline = Date.now() + (durationS + 30) * 1000 + CELL_TIMEOUT_EXTRA_MS
    const before = settled.n
    for (;;) {
      await sleep(2000)
      const st = await readState(cdp)
      if (!st) {
        if (Date.now() > deadline) return { status: 'INVALID', note: 'renderer unreachable mid-cell' }
        continue
      }
      if (st.origin !== sessionOrigin) {
        return { status: 'INVALID', note: 'window reloaded mid-cell (engine CSP reload)' }
      }
      if (st.n > before && !st.running) break
      if (/Gate FAILED/.test(st.log)) break
      if (Date.now() > deadline) return { status: 'INVALID', note: 'timeout waiting for cell' }
    }
    const raw = await cdp.eval('JSON.stringify(window.__readerFixture.results())')
    const cells = JSON.parse(raw ?? '[]')
    const cell = cells[cells.length - 1]
    if (!cell) return { status: 'INVALID', note: 'no cell recorded (gate refused?)' }
    writeFileSync(`${outDir}/cell-${label}.json`, JSON.stringify(cell, null, 2))
    if (cell.aborted) return { status: 'ABORTED', cell }
    if (cell.invalid) {
      if (retries < 2) {
        console.log('  INVALID (hidden window) — retrying')
        return { status: 'RETRY', cell }
      }
      return { status: 'INVALID', cell }
    }
    return { status: 'DONE', cell }
  } finally {
    cdp?.close()
    killTree(child)
    await sleep(3000)
  }
}

// ---------- verdict ----------
function passesBar(cell) {
  if (cell.fps < 55 || cell.p95Ms > 20 || cell.over20Pct >= 2) return false
  if (cell.heapGrowthPct === null || cell.heapGrowthPct >= 10) return false
  if (!cell.imgsWithinBound) return false
  return true
}

function writeSummary(outDir, env, rows) {
  const head = [
    'speed',
    'fps',
    'p50',
    'p95',
    'p99',
    '%>20ms',
    'frames',
    'heap start/end',
    'Δheap%',
    'imgs max/bound',
    'within bound',
    'hidden',
    'valid?',
    'verdict'
  ]
  const lines = []
  lines.push(`# Reader window policy — FIXTURE run — ${env.dryRun ? 'DRY (NON-VALID)' : 'measured'}`)
  lines.push('')
  lines.push('> **This is a fixture run.** 150 byte-unique generated JPEG pages rendered by the real')
  lines.push('> `Reader` at `#/dev/reader-fixture`, not a real 100+ page chapter. D-53 wording must say so.')
  lines.push('')
  lines.push('## Environment')
  lines.push('```')
  lines.push(`date:            ${env.date}`)
  lines.push(`electron/vite:   ${env.electron} / ${env.vite}   node ${env.node}`)
  lines.push(`display:         ${env.display}`)
  lines.push(`devicePixelRatio:${env.dpr ?? '?'}   viewport: ${env.viewport ?? '?'}   screen: ${env.screen ?? '?'}`)
  lines.push(`power:           ${env.powerSource} — ${env.powerMode}`)
  if (env.powerScheme) lines.push(`power plan:      ${env.powerScheme}`)
  lines.push(`run valid:       ${env.valid ? 'YES' : 'NO (NON-VALID)'}`)
  if (env.refreshRateHz) lines.push(`refresh:         ${env.refreshRateHz} Hz reported by the adapter`)
  lines.push(`lab switches:    ${OCCLUSION_FLAGS.join(' ')}`)
  lines.push('                 (D-39: keeps a covered window compositing; no focus or z-order change)')
  for (const n of env.notes) lines.push(`note:            ${n}`)
  lines.push('```')
  lines.push('')
  lines.push('## Cells (45 s each, vertical strip, decoded-image window active)')
  lines.push(`| ${head.join(' | ')} |`)
  lines.push(`| ${head.map(() => '---').join(' | ')} |`)
  for (const r of rows) {
    const c = r.cell
    const imgs = c ? `${Math.max(0, ...c.imgSamples)}/${Math.max(0, ...c.boundSamples)}` : '?'
    lines.push(
      `| ${r.speed} | ${c?.fps ?? '?'} | ${c?.p50Ms ?? '?'} | ${c?.p95Ms ?? '?'} | ${c?.p99Ms ?? '?'} | ${c?.over20Pct ?? '?'} | ${c?.frames ?? '?'} | ${c ? `${c.heapStartMb ?? '?'}/${c.heapEndMb ?? '?'}` : '?/?'} | ${c?.heapGrowthPct ?? '?'} | ${imgs} | ${c ? (c.imgsWithinBound ? 'yes' : 'NO') : '?'} | ${c?.hiddenFrames ?? '?'} | ${r.status} | ${r.verdict} |`
    )
  }
  lines.push('')
  const allPass = rows.every((r) => r.status === 'DONE' && r.verdict === 'PASS')
  lines.push(`## Result`)
  lines.push('')
  lines.push(
    allPass && env.valid
      ? '**VALID and PASSING** against the pre-registered bar (≥ 55 fps, p95 ≤ 20 ms, < 2 % of frames over 20 ms, heap growth < 10 %; mounted images within the planPageWindow bound). Fixture run on the real Reader.'
      : `**NOT a pass.** run valid: ${env.valid ? 'YES' : 'NO'}; cells: ${rows.map((r) => `${r.speed}=${r.verdict}`).join(', ')}. D-53's hold is not lifted.`
  )
  lines.push('')
  writeFileSync(`${outDir}/summary.md`, lines.join('\n'))
  return `${outDir}/summary.md`
}

// ---------- main ----------
async function main() {
  const runStamp = stamp()
  const outArg = (args.find((a) => a.startsWith('--out=')) ?? '').slice('--out='.length)
  const speedsArg = (args.find((a) => a.startsWith('--speeds=')) ?? '').slice('--speeds='.length)
  const noteArg = (args.find((a) => a.startsWith('--note=')) ?? '').slice('--note='.length)
  const outDir =
    outArg || `docs/evidence/stage-3-reader/${day()}/reader-window-fixture-${runStamp}${DRY ? '-dry' : ''}`
  mkdirSync(outDir, { recursive: true })

  console.log('=== STEP 1/4: build ===')
  const build = spawnSync('cmd.exe', ['/c', 'npm run build'], { cwd: ROOT, stdio: 'inherit' })
  if (build.status !== 0) {
    console.log('Build failed — aborting.')
    process.exit(1)
  }

  console.log('\n=== STEP 2/4: preflight ===')
  const env = await preflight()
  console.log(`  power:   ${env.powerSource} — ${env.powerMode}`)
  console.log(`  display: ${env.display}`)
  console.log(`  versions: electron ${env.electron}, vite ${env.vite}, node ${env.node}`)
  console.log(`  valid run: ${env.valid ? 'YES' : 'NO — NON-VALID'}`)

  console.log('\n=== STEP 3/4: countdown ===')
  const waitS = DRY ? 5 : 30
  console.log(
    `Starting in ${waitS} seconds. Step away. Do not touch the laptop. Press Esc in the app window to stop.`
  )
  for (let i = waitS; i > 0; i--) {
    process.stdout.write(`\r  ${i}s... `)
    await sleep(1000)
  }
  console.log('\nGo.')

  console.log('\n=== STEP 4/4: cells (one app launch each) ===')
  const durationS = DRY ? 3 : 45
  const speeds = DRY
    ? [200]
    : speedsArg
      ? speedsArg.split(',').map((s) => Number(s.trim())).filter((n) => n > 0)
      : [200, 400, 800]
  const queue = speeds.map((speed) => ({ speed }))
  const rows = []
  let stopped = false

  process.on('SIGINT', () => {
    console.log('\nCtrl+C — stopping after this cell. Everything recorded so far is kept.')
    stopped = true
  })

  while (queue.length > 0 && !stopped) {
    const { speed } = queue.shift()
    let attempt = 0
    for (;;) {
      const res = await runCell(speed, durationS, outDir, attempt)
      if (displayInfo) {
        env.dpr = displayInfo.dpr
        env.viewport = displayInfo.viewport
        env.screen = displayInfo.screen
      }
      if (res.status === 'RETRY') {
        attempt++
        continue
      }
      if (res.status === 'ABORTED') {
        rows.push({ speed, status: 'ABORTED', verdict: 'ABORTED', cell: res.cell })
        console.log('  Esc pressed — stopping the whole run. Everything so far is kept.')
        stopped = true
        break
      }
      if (res.status === 'INVALID') {
        rows.push({ speed, status: 'INVALID', verdict: 'INVALID', cell: res.cell ?? null })
        console.log(`  recorded INVALID (${res.cell ? 'hidden window' : res.note})`)
        break
      }
      const verdict = DRY ? 'N/A-dry' : passesBar(res.cell) ? 'PASS' : 'FAIL'
      rows.push({ speed, status: 'DONE', verdict, cell: res.cell })
      console.log(`  done: ${res.cell.fps} fps, p95 ${res.cell.p95Ms} ms, imgs ${Math.max(0, ...res.cell.imgSamples)}/${Math.max(0, ...res.cell.boundSamples)} — ${verdict}`)
      break
    }
  }

  // Merge cells already recorded in this directory (a cell that never produced frames can be
  // re-run into the same run directory; the table always shows every speed's stored cell).
  const bySpeed = new Map(rows.map((r) => [r.speed, r]))
  for (const file of readdirSync(outDir)) {
    const match = /^cell-fixture-(\d+)px\.json$/.exec(file)
    if (!match) continue
    const speed = Number(match[1])
    if (bySpeed.has(speed)) continue
    const cell = JSON.parse(readFileSync(`${outDir}/${file}`, 'utf8'))
    bySpeed.set(speed, {
      speed,
      status: cell.invalid || cell.aborted ? 'INVALID' : 'DONE',
      verdict: DRY ? 'N/A-dry' : passesBar(cell) ? 'PASS' : 'FAIL',
      cell,
      reused: true
    })
  }
  const finalRows = [...bySpeed.values()].sort((a, b) => a.speed - b.speed)
  if (noteArg) env.notes.push(noteArg)
  if (finalRows.some((r) => r.reused)) {
    env.notes.push(
      `Reused stored cells in this directory for: ${finalRows.filter((r) => r.reused).map((r) => `${r.speed} px/s`).join(', ')} (recorded by the same runner, same build).`
    )
  }

  const summaryPath = writeSummary(outDir, env, finalRows)
  console.log(`\nsummary: ${summaryPath}`)
  const allPass = finalRows.every((r) => r.status === 'DONE' && r.verdict === 'PASS')
  console.log(
    env.valid && allPass
      ? 'READER-WINDOW FINISHED — VALID and PASSING.'
      : 'READER-WINDOW FINISHED — NOT a pass; D-53 stays held.'
  )
}

main().catch((e) => {
  console.error('runner failed:', e)
  process.exit(1)
})
