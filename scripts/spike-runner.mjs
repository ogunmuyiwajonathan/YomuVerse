// scripts/spike-runner.mjs — one-command scroll-spike runner (Stage 3 entry gate).
//
// The owner runs ONE command and steps away; everything else is automatic:
//   npm run spike            # full run: A, B, D, C at 200 px/s, then 400/800 for modes that pass
//   npm run spike -- --turbo # ONE non-gating cell: mode D at 1200 px/s (the FR-RDR-11 Turbo preset)
//   npm run spike -- --dry   # wiring test: 3 s cells, modes A+B only, battery OK, NON-VALID
//
// Rules it enforces: refuses on battery (unless --allow-battery/--dry); one app launch per
// cell so a crash costs one cell; INVALID retried once then recorded; Esc (aborted cell)
// stops the whole run; never touches focus/topmost/restore — the window is a plain window.
// Writes per-cell JSON + summary.md under docs/evidence/spike/<timestamp>/.
// Never edits STAGES.md; results are recorded in a later session.

import { spawn, spawnSync, execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync, readFileSync, appendFileSync } from 'node:fs'
import { createInterface } from 'node:readline'

const ROOT = process.cwd()
const args = process.argv.slice(2)
const DRY = args.includes('--dry')
const TURBO = args.includes('--turbo')
const ALLOW_BATTERY = args.includes('--allow-battery') || DRY
const CDP_PORT = '9341'
const CELL_TIMEOUT_EXTRA_MS = 180_000

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const stamp = () => {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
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

function cdpEval(expr, timeoutMs = 30000) {
  try {
    return execFileSync('node', ['scripts/cdp.mjs', 'eval', expr], {
      cwd: ROOT,
      encoding: 'utf8',
      timeout: timeoutMs,
      env: { ...process.env, YOMU_CDP_PORT: CDP_PORT }
    }).trim()
  } catch {
    return null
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

  // AC detection: PowerOnline (root/wmi) is primary; Win32_Battery codes are fallback.
  // Codes: 2 = on AC, 3 = fully charged on AC, 6/7/8/9 = charging on AC, 11 = partially
  // charged on AC; 1/4/5 = discharging/critical/low. Anything unreadable = UNKNOWN => refuse.
  const powerOnlineRaw = ps(
    `Get-CimInstance -Namespace root/wmi -ClassName BatteryStatus -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty PowerOnline`
  ).trim().toUpperCase()
  const batteryRaw = ps(
    `$b = Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue; if ($b) { $b | ForEach-Object { $_.BatteryStatus } } else { 'NO_BATTERY' }`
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
  const onAc = powerSource === 'AC'
  const unknownPower = powerSource === 'UNKNOWN'
  env.powerSource = powerSource
  if (unknownPower && !ALLOW_BATTERY) {
    console.log(
      'REFUSING TO RUN: could not determine AC/battery state (PowerOnline unreadable: ' +
        env.batteryStatus +
        '). Plug in and run again; refusing rather than recording a meaningless run.'
    )
    process.exit(2)
  }
  if (!onAc && !unknownPower && !ALLOW_BATTERY) {
    const state = statuses.includes('1') ? 'discharging' : 'not on AC'
    console.log(
      `REFUSING TO RUN: the laptop is ${state} (${env.batteryStatus}). ` +
        'Frame timing off AC is not comparable. Plug in (PowerOnline must read True) and run again.'
    )
    process.exit(2)
  }
  if (unknownPower) {
    env.valid = false
    env.notes.push('Power state UNKNOWN — NON-VALID by rule.')
  }
  if (!onAc && !unknownPower) {
    env.valid = false
    env.notes.push('Recorded on BATTERY — NON-VALID by rule.')
  }

  const scheme = ps('powercfg /getactivescheme')
  if (scheme) env.powerScheme = scheme.split('\n')[0].trim()
  const overlay = ps('powercfg /getactiveoverlayscheme 2>$null')
  if (overlay) {
    env.powerMode = overlay.split('\n')[0].trim() + (env.powerScheme ? ` | plan: ${env.powerScheme}` : '')
  } else if (DRY) {
    env.powerMode = `unconfirmed (dry run, NON-VALID)${env.powerScheme ? ` | plan: ${env.powerScheme}` : ''}`
    env.valid = false
  } else {
    const ok = await askYes(
      'Could not read the Windows power mode automatically.\n' +
        'Please confirm: power mode is "Best performance" AND screen/sleep are set to never.'
    )
    if (!ok) {
      console.log('Aborted: power mode not confirmed.')
      process.exit(2)
    }
    env.powerMode = 'owner-confirmed Best performance + screen/sleep never (typed YES)'
  }

  const gpu = ps(
    `Get-CimInstance Win32_VideoController | Select-Object -First 1 | ForEach-Object { "$($_.Name)|$($_.CurrentRefreshRate)|$($_.CurrentHorizontalResolution)x$($_.CurrentVerticalResolution)" }`
  )
  const [gpuName, hz, res] = gpu.split('|')
  env.display = `${res || '?'} @ ${hz || '?'} Hz (${gpuName || '?'})`
  env.refreshRateHz = Number(hz) || null

  return env
}

// ---------- app lifecycle (one launch per cell) ----------
function launchApp(logFile) {
  // .cmd shims cannot be spawned directly on Windows (EINVAL) — go through cmd.exe.
  const child = spawn('cmd.exe', ['/c', 'npx', 'electron-vite', 'preview', '--', `--remote-debugging-port=${CDP_PORT}`], {
    cwd: ROOT,
    env: { ...process.env, YOMU_SPIKE: '1' }
  })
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

function readState() {
  const raw = cdpEval(
    `(() => { const s = window.__spike; return JSON.stringify({ hook: typeof s, n: s ? s.results().length : -1, running: s ? s.running() : false, log: (document.querySelector('[data-testid="spike-log"]')?.textContent ?? '').slice(0, 160) }) })()`
  )
  try {
    return JSON.parse(raw ?? '')
  } catch {
    return null
  }
}

async function runCell(mode, speed, durationS, outDir, retries) {
  const label = `mode-${mode}-${speed}px`
  const logFile = `${outDir}/app-console-${label}.log`
  writeFileSync(logFile, '')
  console.log(`\n--- cell ${label} (${durationS}s) ---`)

  const child = launchApp(logFile)
  try {
    if (!(await waitForCdp(60000))) {
      console.log('  app did not expose CDP in 60 s — INVALID (launch failure)')
      return { status: 'INVALID', note: 'no CDP within 60 s' }
    }
    cdpEval(
      `window.location.hash='#/dev/scroll-spike?autostart=1&mode=${mode}&speed=${speed}&duration=${durationS}'; 'ok'`
    )
    // Display facts must be read while the app is still alive (it is killed below).
    if (!displayInfo) {
      try {
        const raw = cdpEval(
          `JSON.stringify({ dpr: window.devicePixelRatio, viewport: innerWidth + 'x' + innerHeight })`
        )
        const v = JSON.parse(raw ?? '')
        if (v && v.dpr) displayInfo = v
      } catch {
        /* leave unknown */
      }
    }
    // Autostart fires 2 s after mount; the cell needs prep + duration + margin.
    const deadline = Date.now() + (durationS + 30) * 1000 + CELL_TIMEOUT_EXTRA_MS
    let before = 0
    const first = readState()
    if (first && first.n >= 0) before = first.n
    for (;;) {
      await sleep(5000)
      const st = readState()
      if (!st || st.n < 0) {
        if (Date.now() > deadline) return { status: 'INVALID', note: 'page/hook lost mid-cell' }
        continue
      }
      if (st.n > before && !st.running) break
      if (/Gate FAILED/.test(st.log)) break
      if (Date.now() > deadline) return { status: 'INVALID', note: 'timeout waiting for cell' }
    }
    const raw = cdpEval(`JSON.stringify(window.__spike.results())`)
    const cells = JSON.parse(raw ?? '[]')
    const cell = cells[cells.length - 1]
    if (!cell) return { status: 'INVALID', note: 'no cell recorded (gate refused?)' }
    writeFileSync(`${outDir}/cell-${label}.json`, JSON.stringify(cell, null, 2))
    if (cell.aborted) return { status: 'ABORTED', cell }
    if (cell.invalid) {
      if (retries < 1) {
        console.log('  INVALID (hidden window) — retrying once')
        return { status: 'RETRY', cell }
      }
      return { status: 'INVALID', cell }
    }
    return { status: 'DONE', cell }
  } finally {
    killTree(child)
    await sleep(3000)
  }
}

let displayInfo = null

// ---------- verdict (mirrors the STAGES.md bar; the bar itself is untouched) ----------
// The GATE is mode A at 200 px/s only (STAGES.md). The same thresholds are reused below as the
// escalation check so any mode passing at 200 earns its 400 cell, and at 400 earns its 800 cell.
function passesBar(cell) {
  if (cell.fps < 55 || cell.p95Ms > 20 || cell.over20Pct >= 2) return { pass: false, reason: '' }
  if (cell.heapGrowthPct === null) return { pass: false, reason: '-no-heap' }
  if (cell.heapGrowthPct >= 10) return { pass: false, reason: '' }
  return { pass: true, reason: '' }
}
function verdictOf(cell) {
  const r = passesBar(cell)
  return r.pass ? 'PASS' : `FAIL${r.reason}`
}

// ---------- summary ----------
function writeSummary(outDir, env, rows) {
  const head = ['mode', 'speed', 'fps', 'p50', 'p95', 'p99', '%>20ms', '>50ms', 'frames', 'hidden', 'heap start/end', 'Δheap%', 'render-gone', 'valid?', 'verdict']
  const lines = []
  lines.push(`# Scroll spike — ${env.dryRun ? 'DRY RUN (NON-VALID)' : 'measured run'}`)
  lines.push('')
  lines.push('## Environment')
  lines.push('```')
  lines.push(`date:            ${env.date}`)
  lines.push(`electron/vite:   ${env.electron} / ${env.vite}   node ${env.node}`)
  lines.push(`display:         ${env.display}`)
  lines.push(`devicePixelRatio:${env.dpr ?? '?'}   viewport: ${env.viewport ?? '?'}`)
  lines.push(`power:           ${env.powerSource} — ${env.powerMode}`)
  lines.push(`run valid:       ${env.valid ? 'YES' : 'NO (NON-VALID)'}`)
  for (const n of env.notes) lines.push(`note:            ${n}`)
  lines.push('```')
  lines.push('')
  lines.push('## Cells')
  lines.push(`| ${head.join(' | ')} |`)
  lines.push(`| ${head.map(() => '---').join(' | ')} |`)
  for (const r of rows) {
    const c = r.cell
    lines.push(
      `| ${c ? c.modeName.split(' ')[0] : '?'} | ${r.speed} | ${c?.fps ?? '?'} | ${c?.p50Ms ?? '?'} | ${c?.p95Ms ?? '?'} | ${c?.p99Ms ?? '?'} | ${c?.over20Pct ?? '?'} | ${c?.longFrames ?? '?'} | ${c?.frames ?? '?'} | ${c?.hiddenFrames ?? '?'} | ${c ? `${c.heapStartMb ?? '?'}/${c.heapEndMb ?? '?'}` : '?/?'} | ${c?.heapGrowthPct ?? '?'} | ${r.renderGone ?? 'none seen'} | ${r.status} | ${r.verdict} |`
    )
  }
  lines.push('')
  writeFileSync(`${outDir}/summary.md`, lines.join('\n'))
  return `${outDir}/summary.md`
}

// ---------- main ----------
async function main() {
  const runStamp = stamp()
  const outDir = `docs/evidence/spike/${runStamp}${DRY ? '-dry' : ''}`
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
  if (DRY) console.log('  DRY mode: 3 s cells, modes A+B only.')
  if (TURBO) console.log('  TURBO mode: one non-gating cell — mode D @ 1200 px/s (headroom, not the gate).')

  console.log('\n=== STEP 3/4: countdown ===')
  const waitS = DRY ? 10 : 60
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
  const queue = DRY
    ? [{ mode: 1, speed: 200 }, { mode: 2, speed: 200 }]
    : TURBO
      ? // Headroom only: the FR-RDR-11 "Turbo" preset. Never part of the gate verdict.
        [{ mode: 4, speed: 1200 }]
      : [{ mode: 1, speed: 200 }, { mode: 2, speed: 200 }, { mode: 4, speed: 200 }, { mode: 3, speed: 200 }]
  const rows = []
  let stopped = false

  // devicePixelRatio + viewport, captured from the first live page (see runCell).

  process.on('SIGINT', () => {
    console.log('\nCtrl+C — stopping after this cell. Everything recorded so far is kept.')
    stopped = true
  })

  while (queue.length > 0 && !stopped) {
    const { mode, speed } = queue.shift()
    let attempt = 0
    for (;;) {
      const res = await runCell(mode, speed, durationS, outDir, attempt)
      if (displayInfo) {
        env.dpr = displayInfo.dpr
        env.viewport = displayInfo.viewport
      }
      if (res.status === 'RETRY') {
        attempt++
        continue
      }
      if (res.status === 'ABORTED') {
        rows.push({ mode, speed, status: 'ABORTED', verdict: 'ABORTED', cell: res.cell })
        console.log('  Esc pressed — stopping the whole run. Everything so far is kept.')
        stopped = true
        break
      }
      if (res.status === 'INVALID') {
        rows.push({ mode, speed, status: 'INVALID', verdict: 'INVALID', cell: res.cell ?? null })
        console.log(`  recorded INVALID (${res.cell ? 'hidden window' : res.note})`)
        break
      }
      const verdict = DRY ? 'N/A-dry' : verdictOf(res.cell)
      rows.push({ mode, speed, status: 'DONE', verdict, cell: res.cell })
      console.log(`  done: ${res.cell.fps} fps, p95 ${res.cell.p95Ms} ms — ${verdict}`)
      if (!DRY && !TURBO && verdict === 'PASS' && speed === 200) queue.push({ mode, speed: 400 })
      else if (!DRY && !TURBO && verdict === 'PASS' && speed === 400) queue.push({ mode, speed: 800 })
      break
    }
  }

  // dpr/viewport: read back from the last launch if any cell produced output.
  const summaryPath = writeSummary(outDir, env, rows)
  console.log(`\nsummary: ${summaryPath}`)
  console.log('SPIKE FINISHED. Tell OpenCode: spike done')
}

main().catch((e) => {
  console.error('runner failed:', e)
  process.exit(1)
})
