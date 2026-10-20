import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'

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
 * FR-NAV-06: the layout already removes the sidebar on /read, so this component owns the window.
 */

const GAP_PX = 10
const BAR_PX = 56
const FOOTER_PX = 140
const MAX_PAGE_WIDTH_PX = 880
const MIN_PAGE_WIDTH_PX = 280
/** FR-RDR-23 bounds the ahead window at 1..6; the settings field lands with Stage 2 data. */
const PRELOAD_PAGES = 3
const PAGE_COUNT = 24

const EMPTY_PLAN: PageWindowPlan = { visible: [], keep: [], preload: [], release: [] }

export function Reader() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const scrollerRef = useRef<HTMLDivElement | null>(null)
  const chapterRef = useRef<FixtureChapter | null>(null)
  const rafRef = useRef(0)
  const decodedRef = useRef<readonly number[]>([])
  const planKeyRef = useRef('')

  const [chapter, setChapter] = useState<FixtureChapter | null>(null)
  const [pageWidth, setPageWidth] = useState(0)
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

  // The page column follows the window, clamped so a page is never squeezed or absurdly wide.
  useEffect(() => {
    const el = scrollerRef.current
    if (!el) return
    const measure = (): void => {
      const available = el.clientWidth - 32
      setPageWidth(Math.max(MIN_PAGE_WIDTH_PX, Math.min(MAX_PAGE_WIDTH_PX, available)))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Every page has the fixture's 2:3 aspect at the current column width.
  const pageHeight = useMemo(() => {
    const first = chapter?.pages[0]
    if (!first || pageWidth <= 0) return 0
    return Math.round(pageWidth * (first.height / first.width))
  }, [chapter, pageWidth])

  const spans = useMemo<PageSpan[]>(() => {
    if (!chapter || pageHeight <= 0) return []
    return chapter.pages.map((_, index) => {
      const start = BAR_PX + index * (pageHeight + GAP_PX)
      return { index: index + 1, start, end: start + pageHeight }
    })
  }, [chapter, pageHeight])

  const totalHeight = chapter ? BAR_PX + chapter.pages.length * (pageHeight + GAP_PX) + FOOTER_PX : 0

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

  // FR-RDR-32: Esc leaves the reader.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      navigate(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navigate])

  const pageCount = chapter?.pages.length ?? 0

  return (
    <div className="relative h-full w-full overflow-hidden bg-bg">
      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        className="h-full overflow-x-hidden overflow-y-auto"
        data-testid="reader-scroller"
      >
        {chapter ? (
          <div className="relative mx-auto" style={{ width: pageWidth, height: totalHeight }}>
            {chapter.pages.map((page, index) => {
              const number = index + 1
              const top = BAR_PX + index * (pageHeight + GAP_PX)
              const mounted = plan.keep.includes(number)
              return (
                <div
                  key={page.url}
                  className="absolute left-0 overflow-hidden rounded-sm bg-[#0b0d14]"
                  style={{ top, width: pageWidth, height: pageHeight }}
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
              style={{ top: BAR_PX + pageCount * (pageHeight + GAP_PX) }}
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

      <header className="absolute inset-x-0 top-0 z-10 flex h-14 items-center gap-3 border-b border-border bg-surface/85 px-4 backdrop-blur">
        <button
          type="button"
          onClick={() => navigate(-1)}
          aria-label="Back"
          className="rounded px-2 py-1 text-sm text-text-muted hover:bg-hover-tint hover:text-text"
        >
          ←
        </button>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-text">{chapter?.mangaTitle ?? 'Reader'}</p>
          <p className="truncate text-xs text-text-subtle">
            {chapter?.chapterLabel ?? 'Loading'} · id {id ?? '—'}
          </p>
        </div>
        <span className="ml-auto chip border border-border px-2 py-0.5 text-[11px] text-text-subtle">
          Fixture pages
        </span>
        <span className="font-mono text-xs tabular-nums text-text-muted" data-testid="reader-page">
          {pageLabel} / {pageCount || '—'}
        </span>
      </header>
    </div>
  )
}
