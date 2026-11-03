import { useCallback, useEffect, useRef, useState } from 'react'
import { WindowBar } from '@/components/WindowBar'

/**
 * Stage 3 entry-gate scroll spike (NFR-02, D-10, D-34, D-35).
 *
 * The owner runs this BY HAND: pick a mode and a speed, press Start, stay away from the
 * laptop, press Esc to stop early. The harness never grabs focus, never forces the window
 * topmost, and never fights the owner for the window (D-35).
 *
 * Placeholders are RASTER JPEGs, not SVG: ~10 distinct encodings (1000x1500 manga page and
 * 800x4000 webtoon strip, noise + line content for realistic file sizes), each of the 150
 * pages its own byte-unique blob URL so decode cost and memory are real. Uniqueness comes
 * from bytes appended AFTER the JPEG EOI marker, which decoders ignore — the decoded
 * bitmap is identical to the base image, only the cache key differs.
 *
 * Protocol (owner-ordered amendment to the pre-registered bar, thresholds unchanged):
 * one 45 s pass per cell; A, B, D at 200 px/s first, then C; 400/800 px/s only for modes
 * that pass at 200. Heap growth is first-third vs last-third of the per-second samples.
 * A cell during which the window was hidden is marked INVALID, never silently counted.
 */

const PAGE_COUNT = 150
const DISPLAY_WIDTH = 720
const PAGE_HEIGHT = 1040
const CELL_DURATION_MS = 45_000
const WINDOW_RADIUS = 4

type ModeId = 1 | 2 | 3 | 4

interface ModeSpec {
  readonly id: ModeId
  readonly name: string
  readonly detail: string
}

const MODES: readonly ModeSpec[] = [
  {
    id: 1,
    name: 'A · Baseline',
    detail: 'Plain <img> elements, native scroll. No mitigation.'
  },
  {
    id: 2,
    name: 'B · content-visibility + decoding=async',
    detail: 'Adds content-visibility:auto with contain-intrinsic-size on each page, plus decoding="async".'
  },
  {
    id: 4,
    name: 'D · Decoded-image window',
    detail: 'Only pages within a window of the viewport hold a decoded image; the rest are placeholders (FR-RDR-23).'
  },
  {
    id: 3,
    name: 'C · createImageBitmap resize + window',
    detail: 'Each page decoded, resized to display size and re-encoded; only the window holds decoded images. Runs LAST.'
  }
]

const SPEEDS = [200, 400, 800, 1200] as const

interface CellResult {
  readonly mode: ModeId
  readonly modeName: string
  readonly speed: number
  readonly fps: number
  readonly p50Ms: number
  readonly p95Ms: number
  readonly p99Ms: number
  readonly meanMs: number
  readonly over20Pct: number
  readonly longFrames: number
  readonly frames: number
  readonly hiddenFrames: number
  /** True when the window was hidden at any point: never count this cell. */
  readonly invalid: boolean
  readonly aborted: boolean
  readonly heapStartMb: number | null
  readonly heapEndMb: number | null
  readonly heapGrowthPct: number | null
  /** PASS/FAIL against the entry-gate bar (baseline, 200 px/s criteria). */
  readonly verdict: 'PASS' | 'FAIL' | 'N/A'
}

interface MemoryLike {
  readonly usedJSHeapSize: number
}

declare global {
  interface Window {
    /** Read-only hook so results can be dumped later without touching the run. */
    __spike?: { results: () => CellResult[]; running: () => boolean }
  }
}

function readHeapMb(): number | null {
  const perf = performance as Performance & { memory?: MemoryLike }
  return perf.memory ? Math.round((perf.memory.usedJSHeapSize / 1024 / 1024) * 10) / 10 : null
}

function quantile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return 0
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0
}

/** Deterministic PRNG so runs are comparable. */
function mulberry32(seed: number): () => number {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * One distinct JPEG encoding: dark manga-ish page with panels, lines and noise so the
 * byte size resembles a real page. `tall` selects the webtoon-strip aspect.
 */
function renderBasePage(variant: number, tall: boolean): string {
  const w = tall ? 800 : 1000
  const h = tall ? 4000 : 1500
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''
  const rand = mulberry32(1000 + variant)

  ctx.fillStyle = '#101014'
  ctx.fillRect(0, 0, w, h)
  // Panels.
  const panels = tall ? 9 : 4
  for (let p = 0; p < panels; p++) {
    const ph = h / panels
    const shade = 18 + Math.floor(rand() * 22)
    ctx.fillStyle = `rgb(${shade},${shade},${shade + 6})`
    ctx.fillRect(8 + rand() * 20, p * ph + 8, w - 16 - rand() * 40, ph - 16)
    // Line work inside the panel.
    ctx.strokeStyle = 'rgba(200,200,210,0.5)'
    ctx.lineWidth = 2
    for (let l = 0; l < 14; l++) {
      ctx.beginPath()
      const x = rand() * w
      const y = p * ph + rand() * ph
      ctx.moveTo(x, y)
      ctx.lineTo(x + (rand() - 0.5) * 300, y + (rand() - 0.5) * 200)
      ctx.stroke()
    }
    // Speech bubble.
    ctx.fillStyle = 'rgba(230,230,235,0.85)'
    ctx.beginPath()
    ctx.ellipse(rand() * w, p * ph + rand() * ph, 40 + rand() * 60, 24 + rand() * 30, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  // Noise so the JPEG has realistic entropy.
  const grain = ctx.createImageData(w, Math.min(h, 200))
  for (let i = 0; i < grain.data.length; i += 4) {
    const v = Math.floor(rand() * 255)
    grain.data[i] = v
    grain.data[i + 1] = v
    grain.data[i + 2] = v
    grain.data[i + 3] = 255
  }
  for (let y = 0; y < h; y += 200) ctx.putImageData(grain, 0, y)

  const url = canvas.toDataURL('image/jpeg', 0.85)
  canvas.width = 0
  return url
}

/** Ten distinct base encodings, generated once and reused for every cell. */
let baseCache: string[] | null = null
function baseEncodings(): string[] {
  if (!baseCache) {
    baseCache = Array.from({ length: 10 }, (_, i) => renderBasePage(i, i % 2 === 0))
  }
  return baseCache
}

/**
 * 150 byte-unique blob URLs from the 10 bases. Uniqueness comes from a trailer appended
 * AFTER the JPEG end marker: decoders stop at EOI, so the decoded bitmap is identical and
 * only the bytes (and hence the cache entry) differ per page.
 */
function pageBlobUrls(): string[] {
  const bases = baseEncodings().map((dataUrl) => {
    const comma = dataUrl.indexOf(',')
    const bin = atob(dataUrl.slice(comma + 1))
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return bytes
  })
  return Array.from({ length: PAGE_COUNT }, (_, i) => {
    const base = bases[i % bases.length] ?? new Uint8Array(0)
    const trailer = new TextEncoder().encode(`yomu-spike-page-${i}`)
    const unique = new Uint8Array(base.length + trailer.length)
    unique.set(base, 0)
    unique.set(trailer, base.length)
    return URL.createObjectURL(new Blob([unique], { type: 'image/jpeg' }))
  })
}

export interface ScrollFixturePage {
  readonly url: string
  readonly width: number
  readonly height: number
}

/**
 * The same 150 byte-unique encodings, for the `/dev/reader-fixture` window-policy run. Even
 * indices are the 800x4000 webtoon strip and odd ones the 1000x1500 page, matching
 * `renderBasePage` above.
 */
// eslint-disable-next-line react-refresh/only-export-components -- shared with /dev/reader-fixture
export function scrollSpikeFixturePages(): ScrollFixturePage[] {
  return pageBlobUrls().map((url, i) =>
    i % 2 === 0
      ? { url, width: 800, height: 4000 }
      : { url, width: 1000, height: 1500 }
  )
}

/** Mode C prep: decode at full size, resize to display size, re-encode as JPEG. */
async function resizedDataUrl(src: string): Promise<string> {
  const img = new Image()
  img.src = src
  try {
    await img.decode()
    const bitmap = await createImageBitmap(img, {
      resizeWidth: DISPLAY_WIDTH,
      resizeHeight: PAGE_HEIGHT,
      resizeQuality: 'high'
    })
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')
    // Draw BEFORE closing: the bitmap is unusable after close().
    if (ctx) ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    const out = ctx ? canvas.toDataURL('image/jpeg', 0.85) : src
    canvas.width = 0
    return out
  } catch {
    return src
  }
}

function buildPages(mode: ModeId, urls: readonly string[]): HTMLElement {
  const wrap = document.createElement('div')
  wrap.style.width = `${DISPLAY_WIDTH}px`
  for (let i = 0; i < urls.length; i++) {
    const cell = document.createElement('div')
    cell.style.width = `${DISPLAY_WIDTH}px`
    cell.style.height = `${PAGE_HEIGHT}px`
    cell.style.overflow = 'hidden'

    if (mode === 2) {
      cell.style.contentVisibility = 'auto'
      cell.style.containIntrinsicSize = `${DISPLAY_WIDTH}px ${PAGE_HEIGHT}px`
    }

    // Modes 1/2 hold every image; modes 3/4 start empty and the window fills them in.
    if (mode === 1 || mode === 2) {
      const img = document.createElement('img')
      img.width = DISPLAY_WIDTH
      img.height = PAGE_HEIGHT
      img.decoding = mode === 2 ? 'async' : 'auto'
      img.draggable = false
      img.src = urls[i] ?? ''
      cell.appendChild(img)
    } else {
      cell.style.background = '#101014'
    }
    wrap.appendChild(cell)
  }
  return wrap
}

/** Modes 3/4: keep decoded images only near the viewport (FR-RDR-23). */
function updateWindow(wrap: HTMLElement, urls: readonly string[], tops: boolean[]): void {
  const cells = wrap.children
  const scroller = wrap.parentElement
  if (!scroller) return
  const scrollTop = scroller.scrollTop
  const viewport = scroller.clientHeight
  const first = Math.max(0, Math.floor(scrollTop / PAGE_HEIGHT) - WINDOW_RADIUS)
  const last = Math.min(
    PAGE_COUNT - 1,
    Math.ceil((scrollTop + viewport) / PAGE_HEIGHT) + WINDOW_RADIUS
  )

  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i] as HTMLElement
    const inWindow = i >= first && i <= last
    if (inWindow && !tops[i]) {
      const el = document.createElement('img')
      el.width = DISPLAY_WIDTH
      el.height = PAGE_HEIGHT
      el.decoding = 'async'
      el.draggable = false
      el.src = urls[i] ?? ''
      cell.replaceChildren(el)
      tops[i] = true
    } else if (!inWindow && tops[i]) {
      cell.replaceChildren()
      tops[i] = false
    }
  }
}

interface MeasureOpts {
  readonly speed: number
  readonly shouldAbort: () => boolean
  readonly onSecond: (heapMb: number | null, elapsedMs: number) => void
}

function measure(
  scroller: HTMLElement,
  spec: ModeSpec,
  ms: number,
  urls: readonly string[],
  opts: MeasureOpts
): Promise<Omit<CellResult, 'mode' | 'modeName' | 'speed' | 'verdict'>> {
  const wrap = scroller.firstElementChild as HTMLElement | null
  const tops = new Array<boolean>(PAGE_COUNT).fill(false)

  return new Promise((resolve) => {
    const deltas: number[] = []
    const heapSamples: Array<number | null> = []
    let hiddenFrames = 0
    let aborted = false
    const started = performance.now()
    let last = started
    let lastSecond = started
    let rafId = 0

    const finish = (): void => {
      cancelAnimationFrame(rafId)
      const usable = deltas.slice(1)
      const sorted = [...usable].sort((a, b) => a - b)
      const sum = usable.reduce((acc, d) => acc + d, 0)
      const mean = sum / Math.max(usable.length, 1)
      const over = usable.filter((d) => d > 20).length
      const long = usable.filter((d) => d > 50).length
      const round = (n: number): number => Math.round(n * 10) / 10
      const heapNums = heapSamples.filter((h): h is number => h !== null)
      const third = Math.max(1, Math.floor(heapNums.length / 3))
      const firstAvg = heapNums.slice(0, third).reduce((a, b) => a + b, 0) / Math.max(third, 1)
      const lastAvg =
        heapNums.slice(-third).reduce((a, b) => a + b, 0) / Math.max(Math.min(third, heapNums.length), 1)
      resolve({
        fps: round(1000 / Math.max(mean, 0.001)),
        p50Ms: round(quantile(sorted, 0.5)),
        p95Ms: round(quantile(sorted, 0.95)),
        p99Ms: round(quantile(sorted, 0.99)),
        meanMs: round(mean),
        over20Pct: round((over / Math.max(usable.length, 1)) * 100),
        longFrames: long,
        frames: usable.length,
        hiddenFrames,
        invalid: hiddenFrames > 0,
        aborted,
        heapStartMb: heapNums.length > 0 ? heapNums[0] ?? null : null,
        heapEndMb: heapNums.length > 0 ? heapNums[heapNums.length - 1] ?? null : null,
        heapGrowthPct:
          heapNums.length > 0 && firstAvg > 0 ? round(((lastAvg - firstAvg) / firstAvg) * 100) : null
      })
    }

    const step = (now: number): void => {
      if (opts.shouldAbort()) {
        aborted = true
        finish()
        return
      }
      // A hidden window produces no frames worth measuring: pause the clock, flag the cell.
      if (document.hidden) {
        hiddenFrames++
        last = now
        lastSecond = now
        rafId = requestAnimationFrame(step)
        return
      }
      const dt = Math.min(now - last, 250)
      last = now
      deltas.push(dt)

      scroller.scrollTop += (opts.speed * dt) / 1000
      if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1) {
        scroller.scrollTop = 0
      }
      if ((spec.id === 3 || spec.id === 4) && wrap instanceof HTMLElement) {
        updateWindow(wrap, urls, tops)
      }

      if (now - lastSecond >= 1000) {
        lastSecond = now
        const heap = readHeapMb()
        heapSamples.push(heap)
        opts.onSecond(heap, Math.round(now - started))
      }

      if (now - started < ms) {
        rafId = requestAnimationFrame(step)
        return
      }
      finish()
    }

    rafId = requestAnimationFrame(step)
  })
}

function gateVerdict(
  mode: ModeId,
  speed: number,
  fps: number,
  over20Pct: number,
  p95Ms: number,
  heapGrowthPct: number | null
): 'PASS' | 'FAIL' | 'N/A' {
  // The bar only gates the baseline at 200 px/s; anything else is characterised, not judged.
  if (mode !== 1 || speed !== 200) return 'N/A'
  if (fps < 55 || p95Ms > 20 || over20Pct >= 2) return 'FAIL'
  if (heapGrowthPct !== null && heapGrowthPct >= 10) return 'FAIL'
  return 'PASS'
}

export function ScrollSpike() {
  const scrollerRef = useRef<HTMLDivElement | null>(null)
  const abortRef = useRef(false)
  const runningRef = useRef(false)
  const autoStartedRef = useRef(false)
  const urlsRef = useRef<string[]>([])
  const resultsRef = useRef<CellResult[]>([])
  const [results, setResults] = useState<CellResult[]>([])
  const [running, setRunning] = useState(false)
  const [log, setLog] = useState<string>('Idle. Pick a mode and a speed, then press Start.')
  const [mode, setMode] = useState<ModeId>(1)
  const [speed, setSpeed] = useState<number>(200)
  const [heapLine, setHeapLine] = useState<string>('')

  const releaseUrls = useCallback((): void => {
    for (const u of urlsRef.current) URL.revokeObjectURL(u)
    urlsRef.current = []
  }, [])

  const clear = useCallback((): void => {
    abortRef.current = true
    scrollerRef.current?.replaceChildren()
    releaseUrls()
    resultsRef.current = []
    setResults([])
    setHeapLine('')
    setLog('Cleared.')
  }, [releaseUrls])

  useEffect(() => () => clear(), [clear])

  const runCell = useCallback(
    async (selMode: ModeId, selSpeed: number, selDurationMs: number): Promise<void> => {
      const scroller = scrollerRef.current
      if (!scroller || runningRef.current) return
      const spec = MODES.find((m) => m.id === selMode)
      if (!spec) return
      const durationMs = Math.min(Math.max(Math.round(selDurationMs), 1000), 120_000)

    // Pre-run rAF gate: never record a throttled cell.
    setLog('Pre-run gate: sampling rAF… (keep the window visible)')
    const gateHz = await new Promise<number>((resolve) => {
      let n = 0
      const t0 = performance.now()
      const f = (): void => {
        n++
        if (performance.now() - t0 < 1500) requestAnimationFrame(f)
        else resolve((n * 1000) / (performance.now() - t0))
      }
      requestAnimationFrame(f)
    })
    if (document.hidden || gateHz < 55) {
      setLog(
        `Gate FAILED: rAF ${gateHz.toFixed(1)} Hz (need ≥ 55 on a 60 Hz panel) or window hidden. ` +
          `Restore the window and press Start again — nothing was recorded.`
      )
      return
    }

    abortRef.current = false
    runningRef.current = true
    setRunning(true)
    setHeapLine('')
    try {
      setLog(`${spec.name} @ ${selSpeed} px/s: preparing 150 pages…`)
      releaseUrls()
      const pageUrls = pageBlobUrls()
      urlsRef.current = pageUrls

      let urls: readonly string[] = pageUrls
      if (spec.id === 3) {
        // Resize every page to display size first (draw BEFORE close), then window them.
        const resized: string[] = []
        for (let i = 0; i < pageUrls.length; i++) {
          setLog(`${spec.name} @ ${selSpeed} px/s: resizing page ${i + 1}/${pageUrls.length}…`)
          resized.push(await resizedDataUrl(pageUrls[i] ?? ''))
          if (abortRef.current) break
        }
        urls = resized
      }

      if (abortRef.current) {
        setLog('Aborted during prep — nothing recorded.')
        return
      }

      scroller.replaceChildren(buildPages(spec.id, urls))
      scroller.scrollTop = 0
      setLog(`${spec.name} @ ${selSpeed} px/s: running ${Math.round(durationMs / 1000)} s — press Esc to stop.`)

      const partial = await measure(scroller, spec, durationMs, urls, {
        speed: selSpeed,
        shouldAbort: () => abortRef.current,
        onSecond: (heapMb, elapsedMs) =>
          setHeapLine(`t=${elapsedMs}ms heap=${heapMb === null ? 'n/a' : `${heapMb} MB`}`)
      })

      const verdict = partial.invalid
        ? 'N/A'
        : gateVerdict(spec.id, selSpeed, partial.fps, partial.over20Pct, partial.p95Ms, partial.heapGrowthPct)
      const row: CellResult = { mode: spec.id, modeName: spec.name, speed: selSpeed, ...partial, verdict }
      resultsRef.current = [...resultsRef.current, row]
      setResults(resultsRef.current)
      setLog(
        partial.aborted
          ? `Aborted by Esc — partial cell kept (${partial.frames} frames).`
          : partial.invalid
            ? `Cell INVALID — the window was hidden for ${partial.hiddenFrames} frames. Restore it and run again.`
            : `Done: ${partial.frames} frames, ${partial.fps} fps, p95 ${partial.p95Ms} ms — ${verdict}.`
      )
    } finally {
      runningRef.current = false
      setRunning(false)
    }
  }, [releaseUrls])

  // Esc aborts cleanly and keeps the partial cell.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') abortRef.current = true
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Read-only hook for a later, non-intrusive results dump.
  useEffect(() => {
    window.__spike = { results: () => resultsRef.current, running: () => runningRef.current }
    return () => {
      delete window.__spike
    }
  }, [])

  // One-command runner support: `#/dev/scroll-spike?autostart=1&mode=1&speed=200&duration=45`.
  // No clicking, no focus tricks — the page starts its own cell on mount.
  const runCellRef = useRef(runCell)
  useEffect(() => {
    runCellRef.current = runCell
  })
  useEffect(() => {
    const hash = window.location.hash
    if (!/[?&]autostart=1/.test(hash)) return
    if (autoStartedRef.current) return
    autoStartedRef.current = true
    const param = (name: string): string | null => {
      const m = hash.match(new RegExp(`[?&]${name}=([^&]*)`))
      return m ? decodeURIComponent(m[1] ?? '') : null
    }
    const qMode = Number(param('mode'))
    const qSpeed = Number(param('speed'))
    const qDuration = Number(param('duration'))
    const useMode: ModeId = qMode === 2 || qMode === 3 || qMode === 4 ? qMode : 1
    const useSpeed = [200, 400, 800, 1200].includes(qSpeed) ? qSpeed : 200
    const useDuration = Number.isFinite(qDuration) ? qDuration * 1000 : CELL_DURATION_MS
    setMode(useMode)
    setSpeed(useSpeed)
    const t = setTimeout(() => void runCellRef.current(useMode, useSpeed, useDuration), 2000)
    return () => clearTimeout(t)
  }, [])

  const copyJson = useCallback((): void => {
    const payload = JSON.stringify(
      {
        power: 'Record AC/battery + power mode here when the run happens; battery runs are non-valid.',
        cells: resultsRef.current
      },
      null,
      2
    )
    void navigator.clipboard.writeText(payload).then(
      () => setLog(`Copied ${resultsRef.current.length} cell(s) to the clipboard.`),
      () => setLog('Clipboard write failed — select the table instead.')
    )
  }, [])

  const fasterEnabled = (s: number): boolean => {
    if (s === 200) return true
    // Each speed is earned by the one below it: 400 by a pass at 200, 800 by a pass at 400,
    // 1200 (Turbo, FR-RDR-11) by a pass at 800. Same rule the runner escalates with.
    const prerequisite = s === 400 ? 200 : s === 800 ? 400 : 800
    return results.some(
      (r) => r.mode === mode && r.speed === prerequisite && r.verdict === 'PASS' && !r.invalid
    )
  }

  return (
    <div className="flex h-full flex-col">
      <WindowBar className="flex-col items-start justify-center gap-0 border-b border-border px-6">
        <h1 className="text-lg font-semibold">Scroll spike</h1>
        <p className="font-mono text-xs text-text-subtle">
          /dev/scroll-spike · {PAGE_COUNT} raster pages · {DISPLAY_WIDTH}x{PAGE_HEIGHT} · 45 s cells
        </p>
      </WindowBar>

      {running && (
        <div
          role="alert"
          data-testid="spike-banner"
          className="border-b border-accent bg-accent/15 px-6 py-2 text-sm font-semibold"
        >
          Spike running — stay away from the laptop. Press Esc to stop (partial cell is kept).
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 border-b border-border px-6 py-3">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            disabled={running}
            onClick={() => setMode(m.id)}
            className={`hit-target cursor-pointer rounded-pill border px-3 text-sm disabled:opacity-50 ${
              mode === m.id ? 'border-accent bg-accent/20 font-semibold' : 'border-border'
            }`}
          >
            {m.name}
          </button>
        ))}
        <span className="mx-1 text-text-subtle">·</span>
        {SPEEDS.map((s) => (
          <button
            key={s}
            type="button"
            disabled={running || !fasterEnabled(s)}
            onClick={() => setSpeed(s)}
            title={s !== 200 && !fasterEnabled(s) ? 'Runs only after this mode passes at 200 px/s' : undefined}
            className={`hit-target cursor-pointer rounded-pill border px-3 text-sm disabled:opacity-50 ${
              speed === s ? 'border-accent bg-accent/20 font-semibold' : 'border-border'
            }`}
          >
            {s} px/s
          </button>
        ))}
        <button
          type="button"
          disabled={running}
          onClick={() => void runCell(mode, speed, CELL_DURATION_MS)}
          data-testid="spike-start"
          className="hit-target btn-primary cursor-pointer rounded-pill px-4 text-sm font-semibold disabled:opacity-50"
        >
          Start
        </button>
        <button
          type="button"
          disabled={running}
          onClick={clear}
          className="hit-target cursor-pointer rounded-pill border border-border px-3 text-sm disabled:opacity-50"
        >
          Clear
        </button>
        <button
          type="button"
          onClick={copyJson}
          className="hit-target cursor-pointer rounded-pill border border-border px-3 text-sm"
        >
          Copy results JSON
        </button>
        <span className="ml-auto text-xs text-text-subtle" data-testid="spike-log">
          {log} {heapLine}
        </span>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-2">
        <div
          ref={scrollerRef}
          data-testid="spike-scroller"
          className="min-h-0 overflow-y-auto overscroll-contain bg-bg"
        />

        <div className="min-h-0 overflow-y-auto p-6">
          <h2 className="mb-3 text-sm font-semibold">Cells (newest last)</h2>
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-border text-left text-text-subtle">
                <th className="py-1 pr-2">Mode</th>
                <th className="py-1 pr-2">px/s</th>
                <th className="py-1 pr-2">fps</th>
                <th className="py-1 pr-2">p50</th>
                <th className="py-1 pr-2">p95</th>
                <th className="py-1 pr-2">p99</th>
                <th className="py-1 pr-2">% &gt;20ms</th>
                <th className="py-1 pr-2">&gt;50ms</th>
                <th className="py-1 pr-2">frames</th>
                <th className="py-1 pr-2">hidden</th>
                <th className="py-1 pr-2">heap Δ%</th>
                <th className="py-1">verdict</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r, i) => (
                <tr key={`${r.mode}-${r.speed}-${i}`} className="border-b border-border/50">
                  <td className="py-1 pr-2">{r.mode}</td>
                  <td className="py-1 pr-2">{r.speed}</td>
                  <td className="py-1 pr-2">{r.fps}</td>
                  <td className="py-1 pr-2">{r.p50Ms}</td>
                  <td className="py-1 pr-2">{r.p95Ms}</td>
                  <td className="py-1 pr-2">{r.p99Ms}</td>
                  <td className="py-1 pr-2">{r.over20Pct}</td>
                  <td className="py-1 pr-2">{r.longFrames}</td>
                  <td className="py-1 pr-2">{r.frames}</td>
                  <td className="py-1 pr-2">{r.hiddenFrames}</td>
                  <td className="py-1 pr-2">{r.heapGrowthPct ?? 'n/a'}</td>
                  <td className="py-1">
                    {r.invalid ? 'INVALID' : r.aborted ? 'ABORTED' : r.verdict}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <h2 className="mt-6 mb-2 text-sm font-semibold">Modes (run A, B, D at 200 first, then C)</h2>
          <ul className="space-y-1 text-xs text-text-muted">
            {MODES.map((m) => (
              <li key={m.id}>
                <span className="font-medium text-text">{m.name}</span> — {m.detail}
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-text-muted">
            Run one mode per app launch. The laptop must be on AC in Best performance mode with
            screen/sleep set to never; battery runs are non-valid. If the window is minimized or
            hidden mid-cell, the cell is marked INVALID — restore the window and run it again.
          </p>
        </div>
      </div>
    </div>
  )
}
