import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'

import { TOP_BAR_PX } from '@shared/config'
import {
  DEFAULT_FIT,
  DEFAULT_ZOOM,
  captureScrollAnchor,
  displaySize,
  nextZoom,
  scrollForAnchor,
  type FitMode
} from '@shared/reader/fit'
import { planPageWindow, type PageSpan, type PageWindowPlan } from '@shared/reader/pageWindow'

import { createFixtureChapter, type FixtureChapter } from './fixtures'

/**
 * The reader (Stage 3).
 *
 * Manual scrolling only for now: auto-scroll is on hold by owner decision (D-53), so there is
 * no play/pause or speed control here yet — the tested engine modules (speed curve, delta-time,
 * pause lifecycle) are committed but deliberately not wired.
 *
 * What *is* live is the part the scroll spike proved necessary (FR-RDR-23, D-49): pages are
 * positioned by computed offsets and only a small window around the viewport keeps a decoded
 * `<img>`. Everything outside it is released, which is what held ~59 fps at 800 px/s while the
 * naive `<img>` reader fell to 24 fps.
 *
 * FR-RDR-04 lives here too: fit width / height / original, plus zoom (Ctrl + / -, Ctrl+0 and
 * Ctrl+wheel). A layout change never moves the reader — the page under the top edge and the
 * fraction scrolled into it are captured first and restored against the new geometry.
 *
 * FR-NAV-06: the layout already removes the sidebar on /read, so this component owns the window.
 */

/** FR-RDR-01: pages stack without gaps by default; the configurable gap arrives with the gear panel. */
const PAGE_GAP_PX = 0
/**
 * The reader bar is exactly `TOP_BAR_PX` tall and reserves the same caption strip as the shell
 * (D-43): `titleBarOverlay.height` is 64, so a 56 px bar would leave 8 px of its own strip
 * unpainted and float the controls above the native buttons. Keeping one number means the
 * reader and the shell cannot drift apart (D-56).
 */
const BAR_PX = TOP_BAR_PX
/** `pr-40` in the shell is 10rem = 160 px; the reader reserves the same on its right. */
const CAPTION_RESERVE_CLASS = 'pr-40'
const FOOTER_PX = 140
/** FR-RDR-23 bounds the ahead window at 1..6; the settings field lands with Stage 2 data. */
const PRELOAD_PAGES = 3
const PAGE_COUNT = 24

const EMPTY_PLAN: PageWindowPlan = { visible: [], keep: [], preload: [], release: [] }

const FIT_OPTIONS: ReadonlyArray<{ value: FitMode; label: string; title: string }> = [
  { value: 'width', label: 'Width', title: 'Fit width (Ctrl+0)' },
  { value: 'height', label: 'Height', title: 'Fit height' },
  { value: 'original', label: '1:1', title: 'Original size' }
]

/**
 * One chrome recipe for every control in the reader bar (D-56).
 *
 * Hover is the sidebar's `hover-tint`; `active:scale-95` gives a press that is felt before the
 * page has repainted; the focus ring is the only keyboard affordance in the bar. The selected
 * fit mode reuses the sidebar's own `nav-active` fill with white text, so it reads as a filled
 * pill instead of coloured text — the same treatment as an active nav row.
 */
const TOOL_BUTTON =
  'rounded-pill transition duration-100 ease-out active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
const TOOL_IDLE = 'text-text-subtle hover:bg-hover-tint hover:text-text active:bg-active-tint'
const TOOL_SELECTED = 'nav-active font-medium text-white hover:brightness-110'
/** Same recipe as the sidebar's icon buttons (`Sidebar.tsx`): 36 px square, rounded-md. */
const TOOL_ICON_BUTTON =
  'flex size-9 shrink-0 items-center justify-center rounded-md text-lg text-text-muted transition duration-100 ease-out hover:bg-hover-tint hover:text-text active:scale-95 active:bg-active-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
/**
 * Boxed − / + stepper buttons. The bar's other controls are borderless until hovered; these two
 * carry a resting edge so the zoom stepper reads as three controls, not three loose glyphs.
 */
const TOOL_STEPPER =
  'flex size-7 items-center justify-center rounded-md border border-border bg-surface-raised/60 text-sm text-text-muted transition duration-100 ease-out hover:border-accent/60 hover:bg-hover-tint hover:text-text active:scale-95 active:bg-active-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'

export function Reader() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const scrollerRef = useRef<HTMLDivElement | null>(null)
  const chapterRef = useRef<FixtureChapter | null>(null)
  const rafRef = useRef(0)
  const decodedRef = useRef<readonly number[]>([])
  const planKeyRef = useRef('')
  const spansRef = useRef<PageSpan[]>([])
  const pendingAnchorRef = useRef<ReturnType<typeof captureScrollAnchor> | null>(null)

  const [chapter, setChapter] = useState<FixtureChapter | null>(null)
  const [viewport, setViewport] = useState({ width: 0, height: 0 })
  const [fit, setFit] = useState<FitMode>(DEFAULT_FIT)
  const [zoom, setZoom] = useState(DEFAULT_ZOOM)
  const [plan, setPlan] = useState<PageWindowPlan>(EMPTY_PLAN)
  const [pageLabel, setPageLabel] = useState('1')

  // Fixture pages are generated after the first paint, so the shell appears immediately.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const created = createFixtureChapter(PAGE_COUNT)
      chapterRef.current = created
      setChapter(created)
    }, 0)
    return () => {
      window.clearTimeout(timer)
      chapterRef.current?.revoke()
      chapterRef.current = null
    }
  }, [])

  // The viewport drives both fit modes and the window; resizes keep the reading position.
  useEffect(() => {
    const el = scrollerRef.current
    if (!el) return
    const measure = (): void => {
      const next = { width: el.clientWidth, height: el.clientHeight }
      setViewport((prev) => {
        if (prev.width === next.width && prev.height === next.height) return prev
        if (prev.width > 0 && spansRef.current.length > 0) {
          pendingAnchorRef.current = captureScrollAnchor(spansRef.current, el.scrollTop)
        }
        return next
      })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const pageSize = useMemo(() => {
    const first = chapter?.pages[0]
    return first ? { width: first.width, height: first.height } : null
  }, [chapter])

  const display = useMemo(() => {
    if (!pageSize || viewport.width <= 0) return { width: 0, height: 0 }
    return displaySize({ fit, zoom, page: pageSize, viewport })
  }, [pageSize, viewport, fit, zoom])

  const spans = useMemo<PageSpan[]>(() => {
    if (!chapter || display.height <= 0) return []
    return chapter.pages.map((_, index) => {
      const start = BAR_PX + index * (display.height + PAGE_GAP_PX)
      return { index: index + 1, start, end: start + display.height }
    })
  }, [chapter, display.height])

  useLayoutEffect(() => {
    spansRef.current = spans
  }, [spans])

  const totalHeight = chapter ? BAR_PX + chapter.pages.length * (display.height + PAGE_GAP_PX) + FOOTER_PX : 0

  const computeWindow = useCallback(() => {
    const el = scrollerRef.current
    if (!el || spans.length === 0) return
    const next = planPageWindow(
      spans,
      el.scrollTop,
      el.scrollTop + el.clientHeight,
      { preloadPages: PRELOAD_PAGES },
      decodedRef.current
    )
    decodedRef.current = next.keep
    const key = `${next.visible.join(',')}|${next.keep.join(',')}`
    if (key !== planKeyRef.current) {
      planKeyRef.current = key
      setPlan(next)
      setPageLabel(String(next.visible[0] ?? 1))
    }
  }, [spans])

  useEffect(() => {
    computeWindow()
  }, [computeWindow])

  // Open at the top, once. Chrome can restore a stale scroll offset for a scroll container it
  // has seen before (observed on reload), and a reader that opens mid-chapter is a bug.
  // Saved-position resume is FR-RDR-25 and needs the Stage 2 page schema — it replaces this.
  const openedRef = useRef(false)
  useEffect(() => {
    const el = scrollerRef.current
    if (!el || !chapter || openedRef.current) return
    openedRef.current = true
    el.scrollTop = 0
    computeWindow()
  }, [chapter, computeWindow])

  // A layout change (fit, zoom, resize) keeps the reader on the same spot in the same page.
  useLayoutEffect(() => {
    const anchor = pendingAnchorRef.current
    if (!anchor) return
    const el = scrollerRef.current
    if (!el || spans.length === 0) return
    pendingAnchorRef.current = null
    // Page 1 at fraction 0 means the reader was above the first page (in the top padding);
    // restore the document top rather than the page edge, so the header never eats it.
    el.scrollTop = anchor.page === 1 && anchor.fraction === 0 ? 0 : scrollForAnchor(spans, anchor)
    computeWindow()
  }, [spans, computeWindow])

  useEffect(() => {
    if (rafRef.current === 0) return
    return () => {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = 0
    }
  }, [])

  const handleScroll = useCallback(() => {
    if (rafRef.current !== 0) return
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0
      computeWindow()
    })
  }, [computeWindow])

  const changeLayout = useCallback((next: { fit?: FitMode; zoom?: number }) => {
    const el = scrollerRef.current
    if (el && spansRef.current.length > 0) {
      pendingAnchorRef.current = captureScrollAnchor(spansRef.current, el.scrollTop)
    }
    if (next.fit !== undefined) setFit(next.fit)
    if (next.zoom !== undefined) setZoom(next.zoom)
  }, [])

  const zoomBy = useCallback(
    (direction: 1 | -1) => {
      changeLayout({ zoom: nextZoom(zoom, direction) })
    },
    [changeLayout, zoom]
  )

  /** FR-RDR-04: Ctrl+0 resets to fit width, not to the previous fit. */
  const resetView = useCallback(() => {
    changeLayout({ fit: 'width', zoom: 1 })
  }, [changeLayout])

  // Ctrl+wheel zooms the page. Native listener because React's wheel handler is passive and
  // cannot preventDefault, and because the shell pins its own zoom (D-54).
  useEffect(() => {
    const el = scrollerRef.current
    if (!el) return
    const onWheel = (event: WheelEvent): void => {
      if (!event.ctrlKey) return
      event.preventDefault()
      zoomBy(event.deltaY < 0 ? 1 : -1)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomBy])

  // FR-RDR-32 (Esc) and FR-RDR-04 (Ctrl + / - / 0).
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        navigate(-1)
        return
      }
      if (!(event.ctrlKey || event.metaKey)) return
      if (event.key === '=' || event.key === '+') {
        event.preventDefault()
        zoomBy(1)
      } else if (event.key === '-') {
        event.preventDefault()
        zoomBy(-1)
      } else if (event.key === '0') {
        event.preventDefault()
        resetView()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navigate, zoomBy, resetView])

  const pageCount = chapter?.pages.length ?? 0
  const zoomLabel = `${Math.round(zoom * 100)}%`

  return (
    <div
      className="relative h-full w-full overflow-hidden bg-bg"
      data-fit={fit}
      data-zoom={zoom}
    >
      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        className="h-full overflow-auto"
        data-testid="reader-scroller"
      >
        {chapter ? (
          <div className="relative mx-auto" style={{ width: display.width, height: totalHeight }}>
            {chapter.pages.map((page, index) => {
              const number = index + 1
              const top = BAR_PX + index * (display.height + PAGE_GAP_PX)
              const mounted = plan.keep.includes(number)
              return (
                <div
                  key={page.url}
                  className="absolute left-0 overflow-hidden bg-[#0b0d14]"
                  style={{ top, width: display.width, height: display.height }}
                  data-page={number}
                  data-mounted={mounted ? 'true' : 'false'}
                >
                  {mounted ? (
                    <img
                      src={page.url}
                      width={page.width}
                      height={page.height}
                      alt={`Page ${number}`}
                      className="h-full w-full object-cover"
                      draggable={false}
                      decoding="async"
                    />
                  ) : null}
                  <span className="pointer-events-none absolute left-2 top-2 rounded bg-black/55 px-2 py-0.5 font-mono text-[11px] text-white/70">
                    {number}
                  </span>
                </div>
              )
            })}

            <div
              className="absolute inset-x-0 flex flex-col items-center gap-3 py-10"
              style={{ top: BAR_PX + pageCount * (display.height + PAGE_GAP_PX) }}
            >
              <p className="text-sm text-text-muted">End of chapter</p>
              <button
                type="button"
                onClick={() => navigate(-1)}
                className="chip border border-border px-4 py-1.5 text-sm text-text hover:border-accent"
              >
                Back to details
              </button>
            </div>
          </div>
        ) : (
          <div className="flex h-full items-center justify-center">
            <p className="text-sm text-text-subtle">Preparing fixture pages…</p>
          </div>
        )}
      </div>

      <header
        className={`app-drag absolute inset-x-0 top-0 z-10 flex h-16 items-center gap-3 border-b border-border bg-surface/90 pl-4 backdrop-blur ${CAPTION_RESERVE_CLASS}`}
        data-testid="reader-bar"
      >
        <button
          type="button"
          onClick={() => navigate(-1)}
          aria-label="Back"
          className={`app-no-drag ${TOOL_ICON_BUTTON}`}
        >
          ←
        </button>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-text">{chapter?.mangaTitle ?? 'Reader'}</p>
          <p className="truncate text-xs text-text-subtle">
            {chapter?.chapterLabel ?? 'Loading'} · fixture pages · id {id ?? '—'}
          </p>
        </div>

        <div className="app-no-drag ml-auto flex items-center gap-1" role="group" aria-label="Fit mode">
          {FIT_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              title={option.title}
              aria-pressed={fit === option.value}
              data-testid={`reader-fit-${option.value}`}
              onClick={() => changeLayout({ fit: option.value })}
              className={`${TOOL_BUTTON} px-2.5 py-1 text-xs ${
                fit === option.value ? TOOL_SELECTED : TOOL_IDLE
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div className="app-no-drag flex items-center gap-1" data-testid="reader-zoom-group">
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => zoomBy(-1)}
            className={TOOL_STEPPER}
          >
            −
          </button>
          <span
            className="flex h-7 w-14 items-center justify-center rounded-md border border-border/60 font-mono text-xs tabular-nums text-text-muted"
            data-testid="reader-zoom"
            title="Zoom relative to the current fit"
          >
            {zoomLabel}
          </span>
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => zoomBy(1)}
            className={TOOL_STEPPER}
          >
            +
          </button>
        </div>

        {/*
          Centred on the bar itself, not on the space the side groups leave — it must not drift
          when the title truncates or the fit group's active tab changes width. It stays bound to
          the live scroll position (`pageLabel`), and is out of the drag hit-test so the bar can
          still be used to move the window.
        */}
        <span
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 font-mono text-xs tabular-nums text-text-muted"
          data-testid="reader-page"
          aria-live="off"
        >
          {pageLabel} / {pageCount || '—'}
        </span>
      </header>
    </div>
  )
}
