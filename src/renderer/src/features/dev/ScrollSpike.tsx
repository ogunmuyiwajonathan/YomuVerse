import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Stage 0 throwaway scroll spike (NFR-02, D-10).
 *
 * Builds 150 tall placeholder pages in a scroll container, drives them with an rAF
 * auto-scroller that uses delta time, and measures frame times. Everything here is
 * imperative DOM on purpose: React re-renders would pollute the numbers being measured.
 *
 * The pass bar was PRE-REGISTERED and committed into info/STAGES.md before this ran.
 */

const PAGE_COUNT = 150
const DISPLAY_WIDTH = 720
const PAGE_HEIGHT = 1040
const PASS_DURATION_MS = 12_000
const PASS_COUNT = 3
/** Mode 4 only: how many pages either side of the viewport keep a decoded image. */
const WINDOW_RADIUS = 4

/** 200 px/s is the reference speed the pass bar is written against; the others are headroom. */
const SPEEDS = [200, 400, 800] as const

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
    id: 3,
    name: 'C · createImageBitmap resize',
    detail: 'Each page is decoded, resized to display width and re-encoded, so the browser decodes a display-sized bitmap instead of a 2x one.'
  },
  {
    id: 4,
    name: 'D · Decoded-image window',
    detail: 'Only pages within a window of the viewport hold a decoded image; the rest are solid placeholders released from memory.'
  }
]

interface PassStats {
  readonly mode: ModeId
  readonly modeName: string
  readonly speed: number
  readonly pass: number
  readonly fps: number
  readonly p50Ms: number
  readonly p95Ms: number
  readonly p99Ms: number
  readonly meanMs: number
  readonly over20Pct: number
  readonly longFrames: number
  readonly frames: number
  readonly usedHeapMb: number | null
}

interface MemoryLike {
  readonly usedJSHeapSize: number
}

declare global {
  interface Window {
    /** CDP driver hook for the spike; only exists while the /dev/scroll-spike route is mounted. */
    __spike?: { run: (speed: number) => Promise<PassStats[]>; results: () => PassStats[] }
  }
}

function readHeapMb(): number | null {
  const perf = performance as Performance & { memory?: MemoryLike }
  return perf.memory ? Math.round((perf.memory.usedJSHeapSize / 1024 / 1024) * 10) / 10 : null
}

/** Nearest-rank quantile over an already-sorted array. */
function quantile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return 0
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0
}

/** Deterministic, network-free placeholder page art. Never a real cover (shared prompt header). */
function pageDataUrl(index: number, width: number, height: number): string {
  const hue = (index * 37) % 360
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
    `<rect width="100%" height="100%" fill="hsl(${hue},45%,16%)"/>` +
    `<rect x="48" y="48" width="${width - 96}" height="${height - 96}" fill="none" stroke="hsl(${hue},60%,40%)" stroke-width="8"/>` +
    `<text x="50%" y="50%" font-family="Segoe UI, sans-serif" font-size="${Math.round(height / 8)}" ` +
    `font-weight="700" fill="hsl(${hue},70%,68%)" text-anchor="middle" dominant-baseline="middle">${index + 1}</text>` +
    `</svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

/** Mode 3: decode at 2x, resize to display width, re-encode so the browser decodes the small one. */
async function resizedDataUrl(index: number): Promise<string> {
  try {
    const source = pageDataUrl(index, DISPLAY_WIDTH * 2, PAGE_HEIGHT * 2)
    const img = new Image()
    img.src = source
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
    bitmap.close()
    if (!ctx) return source
    ctx.drawImage(bitmap, 0, 0)
    return canvas.toDataURL('image/png')
  } catch {
    // Any decode failure falls back to the plain page so the run still produces numbers.
    return pageDataUrl(index, DISPLAY_WIDTH, PAGE_HEIGHT)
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

    if (mode === 4) {
      cell.style.background = `hsl(${(i * 37) % 360},45%,16%)`
    } else {
      const img = document.createElement('img')
      img.width = DISPLAY_WIDTH
      img.height = PAGE_HEIGHT
      img.decoding = mode === 2 ? 'async' : 'auto'
      img.draggable = false
      img.src = urls[i]
      cell.appendChild(img)
    }
    wrap.appendChild(cell)
  }
  return wrap
}

/** Mode 4: keep decoded images only near the viewport, releasing the rest. */
function updateWindow(wrap: HTMLElement, urls: readonly string[], tops: boolean[]): void {
  const cells = wrap.children
  const scroller = wrap.parentElement
  if (!scroller) return
  const scrollTop = scroller.scrollTop
  const viewport = scroller.clientHeight
  const first = Math.max(0, Math.floor(scrollTop / PAGE_HEIGHT) - WINDOW_RADIUS)
  const last = Math.min(PAGE_COUNT - 1, Math.ceil((scrollTop + viewport) / PAGE_HEIGHT) + WINDOW_RADIUS)

  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i]
    const inWindow = i >= first && i <= last
    if (inWindow && !tops[i]) {
      const el = document.createElement('img')
      el.width = DISPLAY_WIDTH
      el.height = PAGE_HEIGHT
      el.decoding = 'async'
      el.draggable = false
      el.src = urls[i]
      cell.replaceChildren(el)
      tops[i] = true
    } else if (!inWindow && tops[i]) {
      cell.replaceChildren()
      tops[i] = false
    }
  }
}

function measure(
  scroller: HTMLElement,
  spec: ModeSpec,
  ms: number,
  urls: readonly string[],
  speed: number
): Promise<PassStats> {
  const wrap = scroller.firstElementChild as HTMLElement | null
  const tops = new Array<boolean>(PAGE_COUNT).fill(false)

  return new Promise<PassStats>((resolve) => {
    const deltas: number[] = []
    const started = performance.now()
    let last = started
    let rafId = 0

    const step = (now: number): void => {
      // Clamp: a backgrounded tab must not inject one giant "frame".
      const dt = Math.min(now - last, 250)
      last = now
      deltas.push(dt)

      scroller.scrollTop += (speed * dt) / 1000
      if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1) {
        scroller.scrollTop = 0
      }
      if (spec.id === 4 && wrap instanceof HTMLElement) updateWindow(wrap, urls, tops)

      if (now - started < ms) {
        rafId = requestAnimationFrame(step)
        return
      }
      cancelAnimationFrame(rafId)

      const usable = deltas.slice(1) // drop the first frame: it carries setup cost
      const sorted = [...usable].sort((a, b) => a - b)
      const sum = usable.reduce((acc, d) => acc + d, 0)
      const mean = sum / Math.max(usable.length, 1)
      const over = usable.filter((d) => d > 20).length
      const long = usable.filter((d) => d > 50).length
      const round = (n: number): number => Math.round(n * 10) / 10

      resolve({
        mode: spec.id,
        modeName: spec.name,
        speed,
        pass: 0,
        fps: round(1000 / Math.max(mean, 0.001)),
        p50Ms: round(quantile(sorted, 0.5)),
        p95Ms: round(quantile(sorted, 0.95)),
        p99Ms: round(quantile(sorted, 0.99)),
        meanMs: round(mean),
        over20Pct: round((over / Math.max(usable.length, 1)) * 100),
        longFrames: long,
        frames: usable.length,
        usedHeapMb: readHeapMb()
      })
    }

    rafId = requestAnimationFrame(step)
  })
}

export function ScrollSpike() {
  const scrollerRef = useRef<HTMLDivElement | null>(null)
  const busyRef = useRef(false)
  /** Every pass collected so far, so a scripted run can be polled instead of awaited for 10 min. */
  const allRef = useRef<PassStats[]>([])
  const [results, setResults] = useState<PassStats[]>([])
  const [running, setRunning] = useState(false)
  const [log, setLog] = useState<string>('Idle.')

  const mount = useCallback((mode: ModeId, urls: readonly string[]): void => {
    const scroller = scrollerRef.current
    if (!scroller) return
    scroller.replaceChildren(buildPages(mode, urls))
    scroller.scrollTop = 0
  }, [])

  const clear = useCallback((): void => {
    scrollerRef.current?.replaceChildren()
    setResults([])
    setLog('Cleared.')
  }, [])

  /** Runs all four modes at one speed: 1 warm-up + 3 measured passes each. */
  const runAtSpeed = useCallback(
    async (speed: number): Promise<PassStats[]> => {
      const scroller = scrollerRef.current
      if (!scroller || busyRef.current) return []
      busyRef.current = true
      setRunning(true)
      const collected: PassStats[] = []
      try {
        for (const spec of MODES) {
          setLog(`${spec.name} @ ${speed} px/s: preparing 150 pages…`)
          const urls =
            spec.id === 3
              ? await Promise.all(Array.from({ length: PAGE_COUNT }, (_, i) => resizedDataUrl(i)))
              : Array.from({ length: PAGE_COUNT }, (_, i) =>
                  pageDataUrl(i, DISPLAY_WIDTH, PAGE_HEIGHT)
                )

          mount(spec.id, urls)
          // One warm-up pass so first-layout cost is not billed to the measurement.
          setLog(`${spec.name} @ ${speed} px/s: warm-up…`)
          await measure(scroller, spec, 2_000, urls, speed)

          for (let p = 1; p <= PASS_COUNT; p++) {
            setLog(`${spec.name} @ ${speed} px/s: pass ${p}/${PASS_COUNT}…`)
            const stats = await measure(scroller, spec, PASS_DURATION_MS, urls, speed)
            const row = { ...stats, pass: p }
            collected.push(row)
            // Publish per pass, not per speed: a scripted run must be able to see progress
            // while it is still going, otherwise a poll can never tell how far along it is.
            allRef.current = [...allRef.current, row]
            setResults((prev) => [...prev, row])
          }
        }
        setLog(`Done @ ${speed} px/s.`)
      } finally {
        busyRef.current = false
        setRunning(false)
      }
      return collected
    },
    [mount]
  )

  // CDP driver: lets the measurement be scripted and captured verbatim instead of hand-clicked.
  useEffect(() => {
    window.__spike = { run: runAtSpeed, results: () => allRef.current }
    return () => {
      delete window.__spike
    }
  }, [runAtSpeed])

  return (
    <div className="flex h-full flex-col">
      <header className="border-b border-border px-6 py-4">
        <h1 className="text-lg font-semibold">Scroll spike</h1>
        <p className="font-mono text-xs text-text-subtle">
          /dev/scroll-spike · {PAGE_COUNT} pages · {DISPLAY_WIDTH}x{PAGE_HEIGHT} ·{' '}
          {SPEEDS.join(' / ')} px/s
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-2 border-b border-border px-6 py-3">
        {SPEEDS.map((s) => (
          <button
            key={s}
            type="button"
            disabled={running}
            onClick={() => void runAtSpeed(s)}
            className="hit-target cursor-pointer rounded-pill bg-accent px-4 text-sm font-semibold text-bg disabled:opacity-50"
          >
            Run 4 modes @ {s} px/s
          </button>
        ))}
        <button
          type="button"
          disabled={running}
          onClick={clear}
          className="hit-target cursor-pointer rounded-pill border border-border px-3 text-sm disabled:opacity-50"
        >
          Clear
        </button>
        <span className="ml-auto text-xs text-text-subtle" data-testid="spike-log">
          {log}
        </span>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-2">
        <div
          ref={scrollerRef}
          data-testid="spike-scroller"
          className="min-h-0 overflow-y-auto overscroll-contain bg-bg"
        />

        <div className="min-h-0 overflow-y-auto p-6">
          <h2 className="mb-3 text-sm font-semibold">Results</h2>
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-border text-left text-text-subtle">
                <th className="py-1 pr-2">Mode</th>
                <th className="py-1 pr-2">px/s</th>
                <th className="py-1 pr-2">Pass</th>
                <th className="py-1 pr-2">fps</th>
                <th className="py-1 pr-2">p50</th>
                <th className="py-1 pr-2">p95</th>
                <th className="py-1 pr-2">p99</th>
                <th className="py-1 pr-2">% &gt;20ms</th>
                <th className="py-1 pr-2">&gt;50ms</th>
                <th className="py-1 pr-2">frames</th>
                <th className="py-1">heap MB</th>
              </tr>
            </thead>
            <tbody>
              {results.map((r) => (
                <tr key={`${r.speed}-${r.mode}-${r.pass}`} className="border-b border-border/50">
                  <td className="py-1 pr-2">{r.mode}</td>
                  <td className="py-1 pr-2">{r.speed}</td>
                  <td className="py-1 pr-2">{r.pass}</td>
                  <td className="py-1 pr-2">{r.fps}</td>
                  <td className="py-1 pr-2">{r.p50Ms}</td>
                  <td className="py-1 pr-2">{r.p95Ms}</td>
                  <td className="py-1 pr-2">{r.p99Ms}</td>
                  <td className="py-1 pr-2">{r.over20Pct}</td>
                  <td className="py-1 pr-2">{r.longFrames}</td>
                  <td className="py-1 pr-2">{r.frames}</td>
                  <td className="py-1">{r.usedHeapMb ?? 'n/a'}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <h2 className="mt-6 mb-2 text-sm font-semibold">Modes</h2>
          <ul className="space-y-1 text-xs text-text-muted">
            {MODES.map((m) => (
              <li key={m.id}>
                <span className="font-medium text-text">{m.name}</span> — {m.detail}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  )
}
