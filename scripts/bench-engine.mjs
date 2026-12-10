#!/usr/bin/env node
/**
 * Engine benchmark (npm run bench:engine) - FR-ENGINE-PERF.
 *
 * Measures the real engine the app starts, never a mock:
 *   - cold start: app spawn -> engine answers GraphQL (and the app's own "[engine] ... selfTest=" line)
 *   - memory: JVM working set at warm-up, after 60 s idle, and after the request workload
 *   - CPU: JVM processor time over the idle window
 *   - request latency: p50 / p95 / max per operation (local DB reads, plus first and cached image)
 *   - sockets and child processes: leak check after the workload
 *
 * Conditions it records: Windows, the built app (out/), a throwaway --profile under %TEMP%,
 * AC power assumed on a desktop, display scaling irrelevant to these numbers, warm disk cache
 * (the engine jar and JVM are already on disk), sample size --samples (default 20).
 *
 * It is Windows-only on purpose: discovering the engine's port and per-launch credentials means
 * reading the JVM command line, which this machine's process table exposes.
 *
 * Usage: node scripts/bench-engine.mjs [--samples 20] [--idle 60] [--profile bench-perf] [--json]
 */

import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { performance } from 'node:perf_hooks'

const args = process.argv.slice(2)
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`)
  return index >= 0 && args[index + 1] !== undefined ? args[index + 1] : fallback
}
const SAMPLES = Number(option('samples', '20'))
const IDLE_SECONDS = Number(option('idle', '60'))
const PROFILE = option('profile', 'bench-perf')
const JSON_OUT = args.includes('--json')
const CDP_PORT = 9430
const ROOT = process.cwd()
const LOG = join(ROOT, 'docs', 'engine-perf-run.log')
/** Distinguishes this benchmark's processes from any other instance: the profile name, or the real engine root. */
const MARKER = PROFILE === 'default' ? 'Documents/yomuverse/engine' : PROFILE
const SPAWN_ARGS = PROFILE === 'default' ? ['.', `--remote-debugging-port=${CDP_PORT}`] : ['.', `--profile=${PROFILE}`, `--remote-debugging-port=${CDP_PORT}`]

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function ps(command) {
  try {
    return execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', command], {
      encoding: 'utf8',
      windowsHide: true
    }).trim()
  } catch {
    return ''
  }
}

/** The JVM the app started for this profile: its command line carries the port and credentials. */
function findEngine() {
  const line = ps(
    `Get-CimInstance Win32_Process -Filter "Name = 'java.exe'" | Where-Object { $_.CommandLine -like '*${MARKER}*' } | Select-Object -First 1 -ExpandProperty CommandLine`
  )
  if (!line) return null
  const port = /-Dsuwayomi\.tachidesk\.config\.server\.port=(\d+)/.exec(line)?.[1]
  const username = /-Dsuwayomi\.tachidesk\.config\.server\.authUsername=([^\s]+)/.exec(line)?.[1]
  const password = /-Dsuwayomi\.tachidesk\.config\.server\.authPassword=([^\s]+)/.exec(line)?.[1]
  if (!port || !username || !password) return null
  return { port: Number(port), username, password }
}

function processStats(pid) {
  const out = ps(
    `$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if ($p) { "{0} {1} {2} {3}" -f $p.WorkingSet64, $p.PrivateMemorySize64, [int64]$p.TotalProcessorTime.TotalMilliseconds, (Get-Date).ToUniversalTime().ToString('o') }`
  )
  const [workingSet, privateBytes, cpuMs] = out.split(' ').map(Number)
  return workingSet ? { workingSet, privateBytes, cpuMs } : null
}

function enginePid(port) {
  const out = ps(
    `Get-NetTCPConnection -State Listen -LocalPort ${port} -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty OwningProcess`
  )
  return out ? Number(out) : null
}

function socketCount(pid) {
  const out = ps(
    `(Get-NetTCPConnection -OwningProcess ${pid} -ErrorAction SilentlyContinue | Measure-Object).Count`
  )
  return Number(out) || 0
}

function electronChildCount() {
  const out = ps(
    `(Get-CimInstance Win32_Process -Filter "Name = 'electron.exe'" | Where-Object { $_.CommandLine -match 'YomuVerse' -and $_.CommandLine -notmatch 'yomuverse-profiles' } | Measure-Object).Count`
  )
  return Number(out) || 0
}

async function graphql(engine, query, variables = {}) {
  const auth = Buffer.from(`${engine.username}:${engine.password}`, 'utf8').toString('base64')
  const started = performance.now()
  const response = await fetch(`http://127.0.0.1:${engine.port}/api/graphql`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Basic ${auth}` },
    body: JSON.stringify({ query, variables })
  })
  const body = await response.json()
  const ms = performance.now() - started
  if (body.errors) throw new Error(`${query.split('\n')[0]}: ${body.errors[0].message}`)
  return { ms, data: body.data }
}

async function fetchImage(engine, url) {
  const auth = Buffer.from(`${engine.username}:${engine.password}`, 'utf8').toString('base64')
  const started = performance.now()
  const response = await fetch(url, { headers: { authorization: `Basic ${auth}` } })
  const bytes = (await response.arrayBuffer()).byteLength
  return { ms: performance.now() - started, status: response.status, bytes }
}

function percentile(values, fraction) {
  const sorted = [...values].sort((a, b) => a - b)
  if (sorted.length === 0) return 0
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(fraction * sorted.length) - 1))
  return sorted[index]
}

function summary(values) {
  return {
    p50: +percentile(values, 0.5).toFixed(1),
    p95: +percentile(values, 0.95).toFixed(1),
    max: +Math.max(...values).toFixed(1),
    samples: values.length
  }
}

async function measure(engine, name, query, variables, results) {
  const times = []
  for (let index = 0; index < SAMPLES; index++) {
    try {
      const { ms } = await graphql(engine, query, variables)
      times.push(ms)
    } catch (cause) {
      results[`${name}Error`] = String(cause).slice(0, 200)
      break
    }
  }
  if (times.length > 0) results[name] = summary(times)
}

async function main() {
  mkdirSync(join(ROOT, 'docs'), { recursive: true })
  const electron = join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe')
  const startedAt = performance.now()
  const child = spawn(electron, SPAWN_ARGS, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
  let log = ''
  child.stdout.on('data', (chunk) => (log += chunk))
  child.stderr.on('data', (chunk) => (log += chunk))

  const results = {
    profile: PROFILE,
    samples: SAMPLES,
    idleSeconds: IDLE_SECONDS,
    startedAt: new Date().toISOString()
  }

  try {
    // Cold start: until the engine answers a trivial query.
    let engine = null
    const deadline = Date.now() + 120_000
    while (Date.now() < deadline) {
      await sleep(500)
      engine = findEngine()
      if (engine) {
        try {
          await graphql(engine, '{ downloadStatus { state } }')
          break
        } catch {
          engine = null
        }
      }
    }
    if (!engine) throw new Error('engine did not answer within 120 s')
    results.coldStartMs = Math.round(performance.now() - startedAt)
    results.engine = { port: engine.port }
    const selfTestLine = /\[engine\][^\n]*selfTest=(\w+)/.exec(log)?.[1]
    results.selfTest = selfTestLine ?? 'not-in-log'

    const pid = enginePid(engine.port)
    results.enginePid = pid
    results.memoryWarm = pid ? processStats(pid) : null

    // Idle window: CPU time and memory after 60 s of no requests.
    if (pid) {
      const before = processStats(pid)
      await sleep(IDLE_SECONDS * 1000)
      const after = processStats(pid)
      results.idle = {
        seconds: IDLE_SECONDS,
        workingSetAfter: after?.workingSet ?? null,
        cpuMsDuringIdle: before && after ? after.cpuMs - before.cpuMs : null
      }
    }

    // Request latency matrix.
    const library = await graphql(engine, '{ mangas(first: 50) { totalCount nodes { id title } } }')
    results.libraryCount = library.data.mangas.totalCount
    const mangaId = library.data.mangas.nodes[0]?.id ?? null
    results.sampleMangaId = mangaId

    await measure(engine, 'sources', '{ sources { totalCount } }', {}, results)
    await measure(engine, 'library', '{ mangas(first: 50) { totalCount nodes { id title } } }', {}, results)
    if (mangaId !== null) {
      await measure(engine, 'mangaDetails', 'query ($id: Int!) { manga(id: $id) { id title thumbnailUrl } }', { id: mangaId }, results)
      await measure(
        engine,
        'chapterList',
        'query ($id: Int!) { chapters(filter: { mangaId: { equalTo: $id } }, first: 500) { totalCount nodes { id chapterNumber isRead } } }',
        { id: mangaId },
        results
      )
    }
    await measure(engine, 'downloadStatus', '{ downloadStatus { state queue { position state } } }', {}, results)

    if (mangaId !== null) {
      const details = await graphql(engine, 'query ($id: Int!) { manga(id: $id) { thumbnailUrl } }', { id: mangaId })
      const url = details.data.manga.thumbnailUrl
      if (url) {
        const absolute = url.startsWith('/') ? `http://127.0.0.1:${engine.port}${url}` : url
        const first = await fetchImage(engine, absolute)
        const second = await fetchImage(engine, absolute)
        results.imageFirst = { ms: +first.ms.toFixed(1), status: first.status, bytes: first.bytes }
        results.imageCached = { ms: +second.ms.toFixed(1), status: second.status, bytes: second.bytes }
      }
    }

    if (pid) {
      results.memoryAfterWorkload = processStats(pid)
      results.sockets = socketCount(pid)
    }
    results.electronProcesses = electronChildCount()
    // One status line prints before the first spawn (port=-); a real restart shows a new port.
    const starts = [...log.matchAll(/\[engine\] starting port=(\d+) pid=/g)].map((match) => match[1])
    results.enginePorts = [...new Set(starts)]
    results.restarts = Math.max(0, new Set(starts).size - 1)
    results.restartLines = (log.match(/\[engine\] restarting/g) ?? []).length
    results.logTail = log.split('\n').slice(-5).join('\n').slice(0, 800)
  } catch (cause) {
    results.failure = String(cause).slice(0, 500)
  } finally {
    try {
      execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true })
    } catch {
      // Already gone.
    }
    await sleep(3000)
    results.leakedAfterQuit = {
      javaForProfile: (ps(`(Get-CimInstance Win32_Process -Filter "Name = 'java.exe'" | Where-Object { $_.CommandLine -like '*${MARKER}*' } | Measure-Object).Count`) || '0').trim(),
      electronForProfile: String(electronChildCount())
    }
    writeFileSync(LOG, log)
  }

  const text = JSON.stringify(results, null, 2)
  console.log(text)
  if (!JSON_OUT) {
    const file = join(ROOT, 'docs', `engine-perf-${Date.now()}.json`)
    writeFileSync(file, text)
    console.log(`\nSaved ${file} (docs/ is local only, never committed).`)
  }
}

await main()
