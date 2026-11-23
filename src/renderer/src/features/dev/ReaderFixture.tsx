import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { Reader, type ReaderFixtureChapter } from '@/features/reader/Reader'
import { scrollSpikeFixturePages } from './ScrollSpike'

/**
 * Hidden developer route `#/dev/reader-fixture` (same access pattern as `#/dev/scroll-spike`):
 * nothing in the navigation links here, and the route carries no query-string hooks. It renders
 * the REAL `Reader` over the 150 byte-unique JPEG pages from the scroll spike so D-53's re-entry
 * condition can be measured on the shipped window policy (FR-RDR-23), not a stand-in.
 *
 * This is a FIXTURE run: the pages are generated raster placeholders, not a real 100+ page
 * chapter. The report says so everywhere.
 *
 * The owner runs it by hand, exactly like the spike: choose a speed, press Start, stay away.
 * The harness never grabs focus, never forces the window topmost, and Esc aborts the cell.
 */

const SPEEDS = [200, 400, 800] as const
const CELL_DURATION_MS = 45_000

interface MemoryLike {
  readonly usedJSHeapSize: number
}

interface CellResult {
  readonly speed: number
  readonly fps: number
  readonly p50Ms: number
  readonly p95Ms: number
  readonly p99Ms: number
  readonly meanMs: number
  readonly over20Pct: number
  readonly frames: number
  readonly hiddenFrames: number
  readonly invalid: boolean
  readonly aborted: boolean
  readonly heapStartMb: number | null
  readonly heapEndMb: number | null
  readonly heapGrowthPct: number | null
  /** Mounted `<img>` count sampled once per second. */
  readonly imgSamples: readonly number[]
  /** The planPageWindow bound at each sample: visible pages + 1 behind + 3 preload. */
  readonly boundSamples: readonly number[]
  /** False if a single sample exceeded the plan's bound. */
  readonly imgsWithinBound: boolean
  readonly verdict: 'PASS' | 'FAIL' | 'N/A'
}

declare global {
  interface Window {
    /** Read-only hook for the owner-run driver; exists only on this dev route. */
    __readerFixture?: {
      start: (speed: number, durationMs?: number) => Promise<void>
      abort: () => void
      results: () => CellResult[]
      running: () => boolean
    }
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

/** Pages intersecting the scroller's box right now, used to check the window bound. */
function visiblePageCount(scroller: HTMLElement): number {
  const box = scroller.getBoundingClientRect()
  let count = 0
  for (const page of scroller.querySelectorAll<HTMLElement>('[data-page]')) {
    const rect = page.getBoundingClientRect()
    if (rect.bottom > box.top && rect.top < box.bottom) count += 1
  }
  return count
}

function verdictFor(result: Omit<CellResult, 'verdict'>): CellResult['verdict'] {
  if (result.invalid) return 'N/A'
  if (
    result.fps < 55 ||
    result.p95Ms > 20 ||
    result.over20Pct >= 2 ||
    result.heapGrowthPct === null ||
    result.heapGrowthPct >= 10 ||
    !result.imgsWithinBound
  ) {
    return 'FAIL'
  }
  return 'PASS'
}

export function ReaderFixture() {
  /**
   * FR-RDR-53 verification only: `?title=` lets the bar be measured with invented titles of
   * known lengths. Nothing else on this route reads it, and the default stays the fixture name.
   */
  const [search] = useSearchParams()
  const title = search.get('title') ?? 'YomuVerse fixture'

  const scrollerSelector = '[data-testid="reader-scroller"]'
  const abortRef = useRef(false)
  const runningRef = useRef(false)
  const urlsRef = useRef<string[]>([])
  const resultsRef = useRef<CellResult[]>([])
  const [pages, setPages] = useState<readonly { url: string; width: number; height: number }[]>([])
  const [results, setResults] = useState<CellResult[]>([])
  const [running, setRunning] = useState(false)
  const [speed, setSpeed] = useState<number>(200)
  const [log, setLog] = useState('Preparing 150 fixture pages…')

  // Build the spike's encodings once. The route owns the blob URLs.
  useEffect(() => {
    const created = scrollSpikeFixturePages()
    urlsRef.current = created.map((page) => page.url)
    /* eslint-disable react-hooks/set-state-in-effect -- one-time fixture prep for a dev route */
    setPages(created)
    setLog('Idle. Pick a speed, then press Start — press Esc to stop a cell.')
    /* eslint-enable react-hooks/set-state-in-effect */
    return () => {
      for (const url of urlsRef.current) URL.revokeObjectURL(url)
      urlsRef.current = []
    }
  }, [])

  const fixture = useMemo<ReaderFixtureChapter | undefined>(() => {
    if (pages.length === 0) return undefined
    return {
      mangaTitle: title,
      chapterLabel: '150-page fixture · not a real chapter',
      pages
    }
  }, [pages, title])

  const runCell = useCallback(
    async (selSpeed: number, durationMs: number): Promise<void> => {
      const scroller = document.querySelector<HTMLElement>(scrollerSelector)
      if (!scroller || runningRef.current) return
      const duration = Math.min(Math.max(Math.round(durationMs), 1000), 120_000)

      // Wait for the reader to lay out the fixture chapter before the gate.
      for (let i = 0; i < 40 && scroller.querySelectorAll('[data-page]').length < 150; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 150))
      }

      setLog('Pre-run gate: sampling rAF… (keep the window visible)')
      const gateHz = await new Promise<number>((resolve) => {
        let n = 0
        const t0 = performance.now()
        const f = (): void => {
          n += 1
          if (performance.now() - t0 < 1500) requestAnimationFrame(f)
          else resolve((n * 1000) / (performance.now() - t0))
        }
        requestAnimationFrame(f)
      })
      if (document.hidden || gateHz < 55) {
        setLog(
          `Gate FAILED: rAF ${gateHz.toFixed(1)} Hz (need ≥ 55) or window hidden. ` +
            'Restore the window and press Start again — nothing was recorded.'
        )
        return
      }

      abortRef.current = false
      runningRef.current = true
      setRunning(true)
      setLog(`Fixture @ ${selSpeed} px/s: running ${Math.round(duration / 1000)} s — press Esc to stop.`)
      scroller.scrollTop = 0
      await new Promise((resolve) => requestAnimationFrame(() => resolve(null)))

      const deltas: number[] = []
      const heapSamples: Array<number | null> = []
      const imgSamples: number[] = []
      const boundSamples: number[] = []
      let hiddenFrames = 0
      let aborted = false
      let imgsWithinBound = true

      await new Promise<void>((resolve) => {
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
          const round = (n: number): number => Math.round(n * 10) / 10
          const heapNums = heapSamples.filter((h): h is number => h !== null)
          const third = Math.max(1, Math.floor(heapNums.length / 3))
          const firstAvg = heapNums.slice(0, third).reduce((a, b) => a + b, 0) / Math.max(third, 1)
          const lastAvg =
            heapNums.slice(-third).reduce((a, b) => a + b, 0) /
            Math.max(Math.min(third, heapNums.length), 1)
          const partial: Omit<CellResult, 'verdict'> = {
            speed: selSpeed,
            fps: round(1000 / Math.max(mean, 0.001)),
            p50Ms: round(quantile(sorted, 0.5)),
            p95Ms: round(quantile(sorted, 0.95)),
            p99Ms: round(quantile(sorted, 0.99)),
            meanMs: round(mean),
            over20Pct: round((over / Math.max(usable.length, 1)) * 100),
            frames: usable.length,
            hiddenFrames,
            invalid: hiddenFrames > 0,
            aborted,
            heapStartMb: heapNums.length > 0 ? heapNums[0] ?? null : null,
            heapEndMb: heapNums.length > 0 ? heapNums[heapNums.length - 1] ?? null : null,
            heapGrowthPct:
              heapNums.length > 0 && firstAvg > 0
                ? round(((lastAvg - firstAvg) / firstAvg) * 100)
                : null,
            imgSamples,
            boundSamples,
            imgsWithinBound
          }
          const row: CellResult = { ...partial, verdict: verdictFor(partial) }
          resultsRef.current = [...resultsRef.current, row]
          setResults(resultsRef.current)
          setLog(
            partial.aborted
              ? `Aborted by Esc — partial cell kept (${partial.frames} frames).`
              : partial.invalid
                ? `Cell INVALID — the window was hidden. Restore it and run again.`
                : `Done: ${partial.frames} frames, ${partial.fps} fps, p95 ${partial.p95Ms} ms — ${row.verdict}.`
          )
          runningRef.current = false
          setRunning(false)
          resolve()
        }

        const step = (now: number): void => {
          if (abortRef.current) {
            aborted = true
            finish()
            return
          }
          if (document.hidden) {
            hiddenFrames += 1
            last = now
            lastSecond = now
            rafId = requestAnimationFrame(step)
            return
          }
          const dt = Math.min(now - last, 250)
          last = now
          deltas.push(dt)
          scroller.scrollTop += (selSpeed * dt) / 1000

          if (now - lastSecond >= 1000) {
            lastSecond = now
            heapSamples.push(readHeapMb())
            const imgs = scroller.querySelectorAll('img').length
            const visible = visiblePageCount(scroller)
            const bound = visible + 1 + 3
            imgSamples.push(imgs)
            boundSamples.push(bound)
            if (imgs > bound) imgsWithinBound = false
          }

          if (now - started < duration) {
            rafId = requestAnimationFrame(step)
            return
          }
          finish()
        }

        rafId = requestAnimationFrame(step)
      })
    },
    [scrollerSelector]
  )

  // Esc aborts the cell before the Reader's own Esc-to-back handler sees it.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || !runningRef.current) return
      event.preventDefault()
      event.stopImmediatePropagation()
      abortRef.current = true
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  // Owner-run driver hook. It exists only on this dev route.
  useEffect(() => {
    window.__readerFixture = {
      start: (selSpeed, durationMs = CELL_DURATION_MS) => runCell(selSpeed, durationMs),
      abort: () => {
        abortRef.current = true
      },
      results: () => resultsRef.current,
      running: () => runningRef.current
    }
    return () => {
      delete window.__readerFixture
    }
  }, [runCell])

  const copyJson = useCallback((): void => {
    void navigator.clipboard.writeText(JSON.stringify(resultsRef.current, null, 2)).then(
      () => setLog(`Copied ${resultsRef.current.length} cell(s).`),
      () => setLog('Clipboard write failed.')
    )
  }, [])

  if (!fixture) {
    return (
      <div className="flex h-full items-center justify-center bg-bg text-sm text-text-subtle">
        Preparing 150 fixture pages…
      </div>
    )
  }

  return (
    <div className="relative h-full w-full" data-testid="reader-fixture">
      <Reader fixture={fixture} />

      {running ? (
        <div
          role="alert"
          data-testid="fixture-banner"
          className="absolute inset-x-0 top-16 z-30 border-b border-accent bg-accent/15 px-4 py-2 text-sm font-semibold"
        >
          Fixture run in progress — stay away from the laptop. Press Esc to stop (partial cell kept).
        </div>
      ) : null}

      <div className="absolute bottom-6 left-4 z-30 w-[min(30rem,calc(100%-2rem))] rounded-lg border border-border bg-surface/95 p-3 text-xs shadow-xl backdrop-blur">
        <p className="font-mono text-[11px] text-text-subtle">
          /dev/reader-fixture · 150-page FIXTURE (not a real chapter) · real Reader + window plan
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              disabled={running}
              onClick={() => setSpeed(s)}
              className={`cursor-pointer rounded-pill border px-3 py-1 disabled:opacity-50 ${
                speed === s ? 'border-accent bg-accent/20 font-semibold' : 'border-border'
              }`}
            >
              {s} px/s
            </button>
          ))}
          <button
            type="button"
            disabled={running}
            onClick={() => void runCell(speed, CELL_DURATION_MS)}
            data-testid="fixture-start"
            className="btn-primary cursor-pointer rounded-pill px-4 py-1 font-semibold disabled:opacity-50"
          >
            Start 45 s
          </button>
          <button
            type="button"
            onClick={copyJson}
            className="cursor-pointer rounded-pill border border-border px-3 py-1"
          >
            Copy JSON
          </button>
        </div>
        <p className="mt-2 font-mono text-[11px]" data-testid="fixture-log">
          {log}
        </p>
        {results.length > 0 ? (
          <table className="mt-2 w-full font-mono text-[11px]">
            <thead>
              <tr className="text-text-subtle">
                <th className="text-left">px/s</th>
                <th className="text-right">fps</th>
                <th className="text-right">p95</th>
                <th className="text-right">&gt;20ms</th>
                <th className="text-right">heap Δ</th>
                <th className="text-right">imgs</th>
                <th className="text-right">verdict</th>
              </tr>
            </thead>
            <tbody>
              {results.map((row, i) => (
                <tr key={`${row.speed}-${i}`}>
                  <td>{row.speed}</td>
                  <td className="text-right">{row.fps}</td>
                  <td className="text-right">{row.p95Ms}</td>
                  <td className="text-right">{row.over20Pct}%</td>
                  <td className="text-right">{row.heapGrowthPct ?? 'n/a'}%</td>
                  <td className="text-right">{Math.max(0, ...row.imgSamples)}</td>
                  <td className="text-right">{row.verdict}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </div>
    </div>
  )
}
