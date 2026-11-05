import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { SyntheticEvent } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'

import chapterNotFoundArt from '@/assets/errors/chapter-not-found.webp'
import { ErrorState } from '@/components/ErrorState'
import { TOP_BAR_PX } from '@shared/config'
import { restoreProgress } from '@shared/reading'
import { describeFailure, reportFailure } from '@/lib/errors'
import { useEngineStatus } from '@/lib/useEngineStatus'
import {
  DEFAULT_FIT,
  DEFAULT_ZOOM,
  MAX_ZOOM,
  captureScrollAnchor,
  clampZoom,
  displaySize,
  nextZoom,
  scrollForAnchor,
  type FitMode,
  type PageSize
} from '@shared/reader/fit'
import { dimOpacity } from '@shared/reader/brightness'
import { type ReaderView, navigationFor, pageAfter } from '@shared/reader/modes'
import {
  chapterLabel,
  chapterTargets,
  type ChapterRef
} from '@shared/reader/chapterNav'
import { planPageWindow, type PageSpan, type PageWindowPlan } from '@shared/reader/pageWindow'
import {
  positionForSlider,
  positionFromScroll,
  scrubberLabel,
  scrollForPosition,
  sliderValue,
  type ScrubPosition
} from '@shared/reader/scrubber'
import { sessionZoom, wheelZoomStep } from '@shared/reader/zoom'
import {
  READER_SPEED_PRESETS,
  READER_SPEED_STEPS,
  speedStepToPxPerSecond
} from '@shared/reader/speed'
import { useSettings } from '@/store/settings'

import { createFixtureChapter } from './fixtures'
import { ReaderSettingsPanel } from './ReaderSettingsPanel'
import { speedFromSliderInput, speedPercent } from './speedControl'
import { useAutoScroll } from './useAutoScroll'

/**
 * The reader (Stage 3).
 *
 * Manual scrolling only for now: auto-scroll is on hold by owner decision (D-53), so there is
 * no play/pause or speed control here yet — the tested engine modules (speed curve, delta-time,
 * pause lifecycle) are committed but deliberately not wired.
 *
 * FR-RDR-01/02: a chapter opened from Details carries `?chapter=<engine id>`; main resolves the
 * engine's relative page paths to loopback URLs (`readerChapterPages`). A path without a chapter
 * id still shows the fixture pages, which is the developer/browser-preview fallback.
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
const PAGE_COUNT = 24

/**
 * Real pages do not announce their pixel size until the image decodes, and a chapter can hold
 * 100+ pages. Every page therefore starts at a 2:3 guess and is corrected the moment its own
 * `<img>` loads; the anchor restore keeps the reader on the same spot while heights change.
 */
const GUESS_PAGE: PageSize = { width: 1000, height: 1500 }

const EMPTY_PLAN: PageWindowPlan = { visible: [], keep: [], preload: [], release: [] }

const FIT_OPTIONS: ReadonlyArray<{ value: FitMode; label: string; title: string }> = [
  { value: 'width', label: 'Width', title: 'Fit width (Ctrl+0)' },
  { value: 'height', label: 'Height', title: 'Fit height' },
  { value: 'original', label: '1:1', title: 'Original size' }
]

/** One page of either a real chapter or the fixture chapter. */
interface ReaderPage extends PageSize {
  readonly url: string
}

interface ReaderChapter {
  readonly mangaTitle: string
  readonly chapterLabel: string
  readonly pages: readonly ReaderPage[]
  /** `engine` pages are served by the loopback engine; `fixture` pages exist only in the app. */
  readonly source: 'engine' | 'fixture'
  /** Fixtures own blob URLs; real pages own nothing. */
  readonly revoke?: () => void
}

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

type LoadState = 'loading' | 'ready' | 'error'

export interface ReaderFixtureChapter {
  readonly mangaTitle: string
  readonly chapterLabel: string
  readonly pages: readonly ReaderPage[]
  /** Release the blob URLs when the reader unmounts. */
  readonly revoke?: () => void
}

interface ReaderProps {
  /**
   * DEV-ONLY (see `#/dev/reader-fixture`): a prepared fixture chapter for window-policy
   * measurements. Production routes never pass it, so the reader keeps its built-in 24-page
   * fallback; there is no query-string or test hook in this path.
   */
  readonly fixture?: ReaderFixtureChapter
}

export function Reader({ fixture }: ReaderProps = {}) {
  const navigate = useNavigate()
  const location = useLocation()
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const mangaId = Number(id)

  const scrollerRef = useRef<HTMLDivElement | null>(null)
  const chapterRef = useRef<ReaderChapter | null>(null)
  const rafRef = useRef(0)
  const decodedRef = useRef<readonly number[]>([])
  const planKeyRef = useRef('')
  const spansRef = useRef<PageSpan[]>([])
  const pendingAnchorRef = useRef<ReturnType<typeof captureScrollAnchor> | null>(null)
  const openedRef = useRef(false)
  const restoredForRef = useRef<number | null>(null)
  /** The page the reader is actually on, readable from unmount/close handlers. */
  const pageRef = useRef(1)
  /**
   * What to write if the reader disappears. Kept apart from `chapterRef` because that ref is
   * cleared by the load effect's own cleanup, which runs before this one on unmount.
   */
  const progressRef = useRef<{
    chapterId: number
    totalPages: number
    sourceId: string
    chapterNumber: number | null
  } | null>(null)
  const savedFiredRef = useRef('')
  /** When the last accepted Ctrl+wheel step fired (FR-RDR-04 throttle). */
  const wheelZoomAtRef = useRef<number | null>(null)
  /** The chapter the current zoom belongs to; a different chapter resets it to 100 %. */
  const [zoomChapter, setZoomChapter] = useState<number | null>(null)

  const [chapter, setChapter] = useState<ReaderChapter | null>(null)
  const [loadState, setLoadState] = useState<LoadState>('loading')
  /** The raw failure, so the shared classifier can say "offline" here too (2026-11-04). */
  const [loadCause, setLoadCause] = useState<unknown>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [viewport, setViewport] = useState({ width: 0, height: 0 })
  const viewportRef = useRef({ width: 0, height: 0 })
  /**
   * FR-RDR-04: fit is a remembered layout choice (FR-RDR-36), written through the same
   * `settings:set` path the rest of the app uses. Zoom is **per-session** — it starts at 100 % on
   * every mount and every chapter change and is never written back, so a stale zoom from an old
   * session cannot make the next chapter look broken.
   */
  const [fit, setFit] = useState<FitMode>(() => useSettings.getState().reader.fit ?? DEFAULT_FIT)
  const [zoom, setZoom] = useState(() => sessionZoom(useSettings.getState().reader.zoom))
  const setReader = useSettings((state) => state.setReader)
  const saveReading = useSettings((state) => state.saveReading)
  const finishReading = useSettings((state) => state.finishReading)
  /** FR-RDR-49: auto-scroll lives in the vertical strip only and its speed is global. */
  const readerMode = useSettings((state) => state.reader.mode)
  const readerDirection = useSettings((state) => state.reader.direction)
  const stripGaps = useSettings((state) => state.reader.stripGaps)
  const maxPageWidth = useSettings((state) => state.reader.maxPageWidth)
  const view: ReaderView = useMemo(
    () => ({
      mode: readerMode === 'paged' ? 'paged' : 'webtoon',
      direction: readerDirection,
      stripGaps
    }),
    [readerMode, readerDirection, stripGaps]
  )
  const paged = view.mode === 'paged'
  const autoScrollSpeed = useSettings((state) => state.reader.autoScrollSpeed)
  /** FR-RDR-06a: dim the pages without touching the chrome. */
  const brightness = useSettings((state) => state.reader.brightness)
  /** FR-RDR-23: pages decoded ahead of the viewport, 1..6. */
  const preloadPages = useSettings((state) => state.reader.preloadPages)
  /** FR-RDR-39: hold the display awake while this screen is open. Global, default on. */
  const keepAwake = useSettings((state) => state.reader.keepAwake)
  /**
   * The engine outlives the window but boots after it. A chapter deep link used to fetch while
   * the engine was still starting and landed on the chapter error screen with no retry.
   */
  const engine = useEngineStatus()
  const engineReady = engine?.status === 'ready'
  const [plan, setPlan] = useState<PageWindowPlan>(EMPTY_PLAN)
  /** FR-RDR-34: URLs whose `<img>` has decoded, so a stall can pause and then resume. */
  const [loadedUrls, setLoadedUrls] = useState<ReadonlySet<string>>(() => new Set())
  const [scrubberRevealed, setScrubberRevealed] = useState(false)
  /** FR-RDR-11: the speed popover is a reader-bar control, not a route. */
  const [speedOpen, setSpeedOpen] = useState(false)
  /** The gear panel: how to start, keys, and the settings that are built. */
  const [settingsOpen, setSettingsOpen] = useState(false)
  const speedMenuRef = useRef<HTMLDivElement>(null)
  const [pageLabel, setPageLabel] = useState('1')
  /** FR-RDR-38: the scrubber follows the page+fraction anchor, not raw scroll. */
  const [scrub, setScrub] = useState<ScrubPosition>({ page: 1, fraction: 0 })
  const [scrubbing, setScrubbing] = useState(false)
  const scrubTrackRef = useRef<HTMLDivElement | null>(null)

  /**
   * The chapter name is carried in router state by Details, so it survives the navigation but not
   * a reload. The URL keeps only the numeric id; a reload falls back to "Chapter <id>" instead of
   * asking the engine for a whole title just to render one line.
   */
  const routeState = location.state as {
    mangaTitle?: string
    chapterName?: string
    sourceId?: string
    chapterNumber?: number | null
    /** FR-RDR-15 / FR-RDR-37: carried by Details so both arrows can name their chapter. */
    chapters?: ReadonlyArray<ChapterRef>
  } | null
  /** FR-RDR-49: progress is keyed by source + title, so the reader needs the source too. */
  const routeSourceId = routeState?.sourceId ?? ''
  const engineChapterId = useMemo(() => {
    const raw = searchParams.get('chapter')
    if (raw === null || !/^\d+$/.test(raw)) return null
    const value = Number(raw)
    return Number.isSafeInteger(value) && value > 0 ? value : null
  }, [searchParams])

  /**
   * FR-RDR-37: the slim chapter list Details carries, or the same Details query when the reader
   * was opened from somewhere else. Failures leave both arrows disabled with an explanation.
   */
  const routeChapters = routeState?.chapters ?? null
  const [fetchedChapters, setFetchedChapters] = useState<readonly ChapterRef[] | null>(null)
  const [chaptersUnavailable, setChaptersUnavailable] = useState(false)
  const api = typeof window === 'undefined' ? undefined : window.api
  useEffect(() => {
    if (routeChapters !== null && routeChapters.length > 0) return
    if (!api || !engineReady || !Number.isSafeInteger(mangaId) || mangaId <= 0) return
    let cancelled = false
    void api
      .discoveryDetails(mangaId)
      .then((result) => {
        if (cancelled) return
        if (result.ok) {
          setFetchedChapters(
            result.data.chapters.map((entry) => ({
              id: entry.id,
              number: entry.chapterNumber,
              name: entry.name
            }))
          )
        } else {
          setChaptersUnavailable(true)
        }
      })
      .catch(() => {
        if (!cancelled) setChaptersUnavailable(true)
      })
    return () => {
      cancelled = true
    }
  }, [api, routeChapters, engineReady, mangaId])
  const chapterList: readonly ChapterRef[] = useMemo(
    () =>
      routeChapters !== null && routeChapters.length > 0 ? routeChapters : (fetchedChapters ?? []),
    [routeChapters, fetchedChapters]
  )
  const targets = useMemo(
    () => chapterTargets(chapterList, engineChapterId),
    [chapterList, engineChapterId]
  )

  // React's "adjusting state when a prop changes" pattern, done during render rather than in an
  // effect: opening another chapter (or the first mount, when `zoomChapter` is still null) puts
  // zoom back at 100 %. The reading position anchor is untouched.
  if (zoomChapter !== engineChapterId) {
    setZoomChapter(engineChapterId)
    setZoom(DEFAULT_ZOOM)
  }

  // A zoom written by an older build is never applied. Clear it once so the next settings write
  // (a fit change) cannot carry the stale value forward either.
  useEffect(() => {
    if (useSettings.getState().reader.zoom !== DEFAULT_ZOOM) {
      void setReader({ zoom: DEFAULT_ZOOM })
    }
  }, [setReader])

  // Load the requested chapter, or the fixtures when no chapter id was given (browser preview and
  // the bare `/read/:id` route). One effect owns both paths so the cleanup always releases blobs.
  useEffect(() => {
    let cancelled = false
    openedRef.current = false
    restoredForRef.current = null
    savedFiredRef.current = ''
    progressRef.current = null
    decodedRef.current = []
    planKeyRef.current = ''
    spansRef.current = []
    pendingAnchorRef.current = null
    // A new chapter is a new document: dropping the previous chapter is the point, not a cascade.
    // The resets are unconditional and happen once per request key, so the rule's warning about
    // repeated renders does not apply here.
    /* eslint-disable react-hooks/set-state-in-effect */
    setPlan(EMPTY_PLAN)
    setPageLabel('1')
    setChapter(null)
    setLoadCause(null)
    setLoadState('loading')
    /* eslint-enable react-hooks/set-state-in-effect */

    const showFixtures = (): void => {
      if (cancelled) return
      const created = fixture ?? createFixtureChapter(PAGE_COUNT)
      const next: ReaderChapter = {
        mangaTitle: created.mangaTitle,
        chapterLabel: created.chapterLabel,
        pages: created.pages,
        source: 'fixture',
        revoke: created.revoke
      }
      chapterRef.current = next
      setChapter(next)
      setLoadState('ready')
    }

    const api = window.api
    // Browser preview has no bridge; showing fixtures beats a blank screen there.
    if (engineChapterId === null || !api?.readerChapterPages) {
      const timer = window.setTimeout(showFixtures, 0)
      return () => {
        cancelled = true
        window.clearTimeout(timer)
        chapterRef.current?.revoke?.()
        chapterRef.current = null
      }
    }

    void (async () => {
      if (!engineReady) {
        // Deep-linking into a chapter while the engine is still booting used to end on the
        // chapter error screen. Wait instead: the status subscription re-runs this effect
        // when the engine turns ready, and the loading copy says what is happening.
        return
      }
      const result = await api.readerChapterPages(engineChapterId)
      if (cancelled) return
      if (!result.ok) {
        // The raw engine sentence goes to the log; the classifier decides whether this is the
        // site, the network, or us.
        reportFailure('reader:chapterPages', result.error.message)
        setLoadCause(result.error.message)
        setLoadState('error')
        return
      }
      if (result.data.pages.length === 0) {
        reportFailure('reader:chapterPages', 'the site returned no pages')
        setLoadCause('the site returned no pages')
        setLoadState('error')
        return
      }
      const next: ReaderChapter = {
        mangaTitle: routeState?.mangaTitle ?? 'Chapter',
        chapterLabel: routeState?.chapterName ?? `Chapter ${engineChapterId}`,
        pages: result.data.pages.map((url) => ({ url, ...GUESS_PAGE })),
        source: 'engine'
      }
      chapterRef.current = next
      progressRef.current = {
        chapterId: engineChapterId,
        totalPages: next.pages.length,
        sourceId: routeSourceId,
        chapterNumber: routeState?.chapterNumber ?? null
      }
      setChapter(next)
      setLoadState('ready')
    })()

    return () => {
      cancelled = true
      chapterRef.current?.revoke?.()
      chapterRef.current = null
    }
  }, [engineChapterId, reloadKey, routeState, routeSourceId, fixture, engineReady])

  // If the engine restarts while the reader is on the error screen, retry once it is back.
  const wasEngineReady = useRef(engineReady)
  useEffect(() => {
    if (engineReady && !wasEngineReady.current && loadState === 'error') {
      setReloadKey((current) => current + 1)
    }
    wasEngineReady.current = engineReady
  }, [engineReady, loadState])

  // The viewport drives both fit modes and the window. Resizes are throttled to one frame, and
  // the fit.ts page+fraction anchor is captured before the new widths are applied, so a resize
  // keeps the reading position on the same page and fraction, not only fit/zoom changes.
  useEffect(() => {
    const el = scrollerRef.current
    if (!el) return
    let frame = 0
    const apply = (): void => {
      const next = { width: el.clientWidth, height: el.clientHeight }
      const prev = viewportRef.current
      if (prev.width === next.width && prev.height === next.height) return
      if (prev.width > 0 && spansRef.current.length > 0) {
        pendingAnchorRef.current = captureScrollAnchor(spansRef.current, el.scrollTop)
      }
      viewportRef.current = next
      setViewport(next)
    }
    const measure = (): void => {
      if (frame !== 0) return
      frame = requestAnimationFrame(() => {
        frame = 0
        apply()
      })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => {
      observer.disconnect()
      if (frame !== 0) cancelAnimationFrame(frame)
    }
  }, [])

  const display = useMemo<readonly PageSize[]>(() => {
    if (!chapter || viewport.width <= 0) return []
    const cap = Math.max(1, Math.round((viewport.width * maxPageWidth) / 100))
    return chapter.pages.map((page) => {
      if (paged) {
        // Paged reading shows one whole page: contain it in the strip below the bar, then zoom.
        const areaHeight = Math.max(1, viewport.height - BAR_PX)
        const scale =
          Math.min(cap / Math.max(1, page.width), areaHeight / Math.max(1, page.height)) *
          clampZoom(zoom)
        return {
          width: Math.max(1, Math.round(page.width * scale)),
          height: Math.max(1, Math.round(page.height * scale))
        }
      }
      const fitted = displaySize({
        fit,
        zoom,
        page: { width: page.width, height: page.height },
        viewport: { width: cap, height: viewport.height }
      })
      if (fitted.width <= cap) return fitted
      const scale = cap / fitted.width
      return {
        width: cap,
        height: Math.max(1, Math.round(fitted.height * scale))
      }
    })
  }, [chapter, viewport, fit, zoom, maxPageWidth, paged])

  const pageAreaHeight = Math.max(1, viewport.height - BAR_PX)
  const gapPx = stripGaps && !paged ? 24 : 0

  const spans = useMemo<PageSpan[]>(() => {
    if (display.length === 0) return []
    const result: PageSpan[] = []
    if (paged) {
      // One page per viewport slot. The slot is the snap target, so the page+fraction anchor
      // still identifies the reader's place when the layout changes.
      for (let index = 0; index < display.length; index++) {
        const start = BAR_PX + index * pageAreaHeight
        result.push({ index: index + 1, start, end: start + pageAreaHeight })
      }
      return result
    }
    let top = BAR_PX
    for (let index = 0; index < display.length; index++) {
      const size = display[index]
      if (!size) continue
      result.push({ index: index + 1, start: top, end: top + size.height })
      top += size.height + gapPx
    }
    return result
  }, [display, paged, pageAreaHeight, gapPx])

  useLayoutEffect(() => {
    spansRef.current = spans
  }, [spans])

  const contentWidth = useMemo(() => {
    if (display.length === 0) return viewport.width
    return Math.max(viewport.width, ...display.map((size) => size.width))
  }, [display, viewport.width])

  const chaptersEnd = paged
    ? BAR_PX + display.length * pageAreaHeight
    : (spans[spans.length - 1]?.end ?? BAR_PX)
  const totalHeight = chapter
    ? paged
      ? BAR_PX + (display.length + 1) * pageAreaHeight
      : chaptersEnd + PAGE_GAP_PX + FOOTER_PX
    : 0

  /**
   * FR-RDR-34: a page counts as ready once its own `<img>` has fired `load`. Visible pages only —
   * a preloaded page two screens down must not hold the scroll.
   */
  const pageReady =
    chapter === null ||
    plan.visible.length === 0 ||
    plan.visible.every((page) => loadedUrls.has(chapter.pages[page - 1]?.url ?? ''))

  const persistAutoScrollSpeed = useCallback(
    (speedStep: number) => {
      void setReader({ autoScrollSpeed: speedStep })
    },
    [setReader]
  )

  const auto = useAutoScroll({
    scrollerRef,
    enabled: readerMode === 'webtoon' && loadState === 'ready' && chapter !== null,
    pageReady,
    initialSpeedStep: autoScrollSpeed,
    onSpeedChange: persistAutoScrollSpeed
  })

  /** FR-RDR-11: the bar and the gear panel show speed as a percent of the Fast cap. */
  const speedPercentValue = speedPercent(auto.speedPxPerSecond, READER_SPEED_PRESETS.fast)

  // Starting auto-scroll hides the scrubber; a pointer near the bottom edge brings it back
  // without pausing (FR-RDR-49). `moving` is the source of truth, so stopping restores it.
  useEffect(() => {
    if (!auto.moving) {
      /* eslint-disable-next-line react-hooks/set-state-in-effect -- hide it when the scroll starts */
      setScrubberRevealed(false)
      return
    }
    const onMove = (event: PointerEvent): void => {
      setScrubberRevealed(event.clientY >= window.innerHeight - 96)
    }
    window.addEventListener('pointermove', onMove)
    return () => window.removeEventListener('pointermove', onMove)
  }, [auto.moving])

  // FR-RDR-11: a click anywhere else closes the speed popover; the button itself toggles it.
  useEffect(() => {
    if (!speedOpen) return
    const onPointerDown = (event: PointerEvent): void => {
      if (!speedMenuRef.current?.contains(event.target as Node)) setSpeedOpen(false)
    }
    window.addEventListener('pointerdown', onPointerDown)
    return () => window.removeEventListener('pointerdown', onPointerDown)
  }, [speedOpen])

  const computeWindow = useCallback(() => {
    const el = scrollerRef.current
    if (!el || spans.length === 0) return
    const active = paged
      ? Math.min(spans.length, Math.max(1, Math.floor(el.scrollTop / pageAreaHeight) + 1))
      : null
    const next = planPageWindow(
      spans,
      el.scrollTop,
      el.scrollTop + el.clientHeight,
      { preloadPages },
      decodedRef.current
    )
    decodedRef.current = next.keep
    setScrub(paged ? { page: active ?? 1, fraction: 0 } : positionFromScroll(spans, el.scrollTop))
    const key = `${next.visible.join(',')}|${next.keep.join(',')}`
    if (key !== planKeyRef.current) {
      planKeyRef.current = key
      setPlan(next)
      if (!paged) setPageLabel(String(next.visible[0] ?? 1))
    }
    if (paged) setPageLabel(String(active ?? 1))
  }, [spans, preloadPages, paged, pageAreaHeight])

  useEffect(() => {
    computeWindow()
  }, [computeWindow])

  // Open at the top, once per chapter. Chrome can restore a stale scroll offset for a scroll
  // container it has seen before (observed on reload). A saved position (FR-RDR-25) overrides
  // this below, once the pages have a layout.
  useEffect(() => {
    const el = scrollerRef.current
    if (!el || !chapter || openedRef.current) return
    openedRef.current = true
    el.scrollTop = 0
    computeWindow()
  }, [chapter, computeWindow])

  /**
   * FR-RDR-25: resume at the saved page, but only after the pages have laid out — scrolling
   * before `spans` exist would land at an offset the reader immediately corrects. The first
   * pass uses the 2:3 guess; each decoded page then corrects its height while the anchor
   * effect holds the position.
   */
  useEffect(() => {
    if (loadState !== 'ready' || chapter === null || engineChapterId === null) return
    if (restoredForRef.current === engineChapterId) return
    if (spans.length === 0) return
    const el = scrollerRef.current
    if (!el) return
    // A deep link can mount before `settings.json` finished loading; try again next render.
    if (!useSettings.getState().loaded) return
    restoredForRef.current = engineChapterId
    const saved = restoreProgress(
      useSettings.getState().reading,
      routeSourceId,
      mangaId,
      engineChapterId
    )
    if (saved === null) return
    const span = spans[Math.min(saved.pageIndex, spans.length) - 1]
    if (!span) return
    el.scrollTop = paged ? (span.index - 1) * pageAreaHeight : span.start
    computeWindow()
  }, [
    loadState,
    chapter,
    engineChapterId,
    spans,
    mangaId,
    routeSourceId,
    computeWindow,
    paged,
    pageAreaHeight
  ])
  const saveCurrentPage = useCallback(() => {
    const target = progressRef.current
    if (target === null) return
    if (!Number.isFinite(mangaId) || mangaId <= 0) return
    const page = pageRef.current
    if (page < 1 || page > target.totalPages) return
    const key = `${target.chapterId}:${page}`
    if (savedFiredRef.current === key) return
    savedFiredRef.current = key
    void saveReading({
      sourceId: target.sourceId,
      mangaId,
      chapterId: target.chapterId,
      chapterNumber: target.chapterNumber,
      pageIndex: page,
      totalPages: target.totalPages
    })
  }, [mangaId, saveReading])

  // Save on page change, on a 500 ms debounce: a fast scroll through ten pages is one write,
  // not ten rewrites of `settings.json`.
  useEffect(() => {
    const page = Number(pageLabel)
    if (!Number.isInteger(page) || page < 1) return
    pageRef.current = page
    const target = progressRef.current
    if (target === null || loadState !== 'ready') return
    if (page >= target.totalPages) {
      // Reaching the last page finishes the chapter: keep the row marked read, stop resuming.
      if (savedFiredRef.current !== `${target.chapterId}:done`) {
        savedFiredRef.current = `${target.chapterId}:done`
        void finishReading(target.sourceId, mangaId, target.chapterId)
      }
      return
    }
    const timer = window.setTimeout(saveCurrentPage, 500)
    return () => window.clearTimeout(timer)
  }, [pageLabel, loadState, mangaId, finishReading, saveCurrentPage])

  // Back, Esc and unmount all pass through here; a window close fires beforeunload.
  useEffect(() => {
    const flush = (): void => saveCurrentPage()
    window.addEventListener('beforeunload', flush)
    return () => {
      window.removeEventListener('beforeunload', flush)
      flush()
    }
  }, [saveCurrentPage])

  // A layout change (fit, zoom, resize, page measurement) keeps the reader on the same spot in
  // the same page.
  useLayoutEffect(() => {
    const anchor = pendingAnchorRef.current
    if (!anchor) return
    const el = scrollerRef.current
    if (!el || spans.length === 0) return
    pendingAnchorRef.current = null
    // Page 1 at fraction 0 means the reader was above the first page (in the top padding);
    // restore the document top rather than the page edge, so the header never eats it.
    el.scrollTop = paged
      ? (Math.max(1, anchor.page) - 1) * pageAreaHeight
      : anchor.page === 1 && anchor.fraction === 0
        ? 0
        : scrollForAnchor(spans, anchor)
    computeWindow()
  }, [spans, computeWindow, paged, pageAreaHeight])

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

  /**
   * FR-RDR-38: a click or drag on the track resolves to a page + fraction and is applied through
   * the same anchor the fit/zoom changes use, so the reader never paints a half-loaded page.
   */
  const scrubTo = useCallback(
    (clientX: number) => {
      const el = scrollerRef.current
      const track = scrubTrackRef.current
      if (!el || !track || spans.length === 0) return
      const rect = track.getBoundingClientRect()
      if (rect.width <= 0) return
      const position = positionForSlider(spans, (clientX - rect.left) / rect.width)
      setScrub(position)
      el.scrollTop = scrollForPosition(spans, position)
      computeWindow()
    },
    [spans, computeWindow]
  )

  const stepScrubber = useCallback(
    (direction: 1 | -1) => {
      const el = scrollerRef.current
      if (!el || spans.length === 0) return
      const page = Math.min(spans.length, Math.max(1, scrub.page + direction))
      const position = { page, fraction: 0 }
      setScrub(position)
      el.scrollTop = scrollForPosition(spans, position)
      computeWindow()
    },
    [spans, scrub.page, computeWindow]
  )

  /**
   * A real page reports its true pixel size only after it decodes. Correcting the entry while
   * keeping the current page+fraction is what stops later pages from shoving the reader.
   */
  const handlePageLoad = useCallback((index: number, event: SyntheticEvent<HTMLImageElement>) => {
    const image = event.currentTarget
    const width = image.naturalWidth
    const height = image.naturalHeight
    if (!(width > 0) || !(height > 0)) return
    setLoadedUrls((prev) => {
      const src = image.getAttribute('src')
      if (!src || prev.has(src)) return prev
      const next = new Set(prev)
      next.add(src)
      return next
    })
    const el = scrollerRef.current
    if (el) pendingAnchorRef.current = captureScrollAnchor(spansRef.current, el.scrollTop)
    setChapter((prev) => {
      if (!prev) return prev
      const page = prev.pages[index]
      if (!page || (page.width === width && page.height === height)) return prev
      const pages = prev.pages.slice()
      pages[index] = { url: page.url, width, height }
      return { ...prev, pages }
    })
  }, [])

  const changeLayout = useCallback(
    (next: { fit?: FitMode; zoom?: number }) => {
      const el = scrollerRef.current
      if (el && spansRef.current.length > 0) {
        pendingAnchorRef.current = captureScrollAnchor(spansRef.current, el.scrollTop)
      }
      if (next.fit !== undefined) {
        setFit(next.fit)
        // Fit is the remembered half of the pair (FR-RDR-36); zoom never leaves the session.
        void setReader({ fit: next.fit })
      }
      if (next.zoom !== undefined) setZoom(clampZoom(next.zoom))
    },
    [setReader]
  )


  const zoomBy = useCallback(
    (direction: 1 | -1) => {
      changeLayout({ zoom: nextZoom(zoom, direction) })
    },
    [changeLayout, zoom]
  )

  /**
   * FR-RDR-37: one code path for the arrows and the arrow keys. Paged modes flip exactly one
   * page; strips move one viewport with a 10 % overlap, which keeps a line of context on screen.
   */
  const navigatePage = useCallback(
    (action: 'previous' | 'next') => {
      auto.pause('key')
      const el = scrollerRef.current
      if (!el) return
      if (paged) {
        const current = Number(pageLabel) || 1
        const target = pageAfter(current, spans.length, action === 'next' ? 'next' : 'prev')
        if (target === current) return
        el.scrollTop = (target - 1) * pageAreaHeight
        computeWindow()
        return
      }
      const reduced =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const distance = Math.max(1, Math.round(el.clientHeight * 0.9))
      el.scrollBy({
        top: action === 'next' ? distance : -distance,
        behavior: reduced ? 'auto' : 'smooth'
      })
    },
    [auto, paged, pageLabel, spans.length, pageAreaHeight, computeWindow]
  )

  /**
   * FR-RDR-37: the one chapter transition. The end card and both arrows call this, so route
   * state, progress and the URL cannot drift apart. Zoom is per-session and restarts at 100 %.
   */
  const openChapter = useCallback(
    (target: ChapterRef) => {
      auto.pause('key')
      saveCurrentPage()
      setZoom(DEFAULT_ZOOM)
      navigate(`/read/${mangaId}?chapter=${target.id}`, {
        state: {
          mangaTitle: chapterRef.current?.mangaTitle ?? routeState?.mangaTitle,
          chapterName: target.name,
          sourceId: routeSourceId,
          chapterNumber: target.number,
          chapters: chapterList
        }
      })
    },
    [auto, saveCurrentPage, navigate, mangaId, routeSourceId, routeState, chapterList]
  )

  /** FR-RDR-04: Ctrl+0 resets to fit width, not to the previous fit. */
  const resetView = useCallback(() => {
    changeLayout({ fit: DEFAULT_FIT, zoom: DEFAULT_ZOOM })
  }, [changeLayout])

  /**
   * FR-RDR-39: the blocker lives for exactly one mounted reader. The effect re-runs when the gear
   * toggle changes, so off releases immediately; the cleanup covers leaving the screen.
   */
  useEffect(() => {
    void window.api.setKeepAwake(keepAwake).catch(() => undefined)
    return () => {
      void window.api.setKeepAwake(false).catch(() => undefined)
    }
  }, [keepAwake])

  // Ctrl+wheel zooms the page, at most one step per 150 ms — a pinch emits a burst of events and
  // without the throttle a single gesture ratchets 100 % → 50 %. Native listener because React's
  // wheel handler is passive and cannot preventDefault, and because the shell pins its own zoom
  // (D-54).
  useEffect(() => {
    const el = scrollerRef.current
    if (!el) return
    const onWheel = (event: WheelEvent): void => {
      if (!event.ctrlKey) return
      event.preventDefault()
      const now = performance.now()
      const step = wheelZoomStep({
        ctrlKey: event.ctrlKey,
        deltaY: event.deltaY,
        now,
        lastAt: wheelZoomAtRef.current
      })
      if (step === 0) return
      wheelZoomAtRef.current = now
      zoomBy(step)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomBy])

  // FR-RDR-32 (Esc) and FR-RDR-04 (Ctrl + / - / 0).
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        // The gear panel is on top: Esc closes it before it can leave the reader.
        if (settingsOpen) {
          setSettingsOpen(false)
          return
        }
        navigate(-1)
        return
      }
      if (
        !settingsOpen &&
        (event.key === 'ArrowLeft' || event.key === 'ArrowRight') &&
        !(event.ctrlKey || event.metaKey || event.altKey)
      ) {
        const nav = navigationFor(view)
        event.preventDefault()
        navigatePage(event.key === 'ArrowLeft' ? nav.left : nav.right)
        return
      }
      // FR-RDR-37: "[" / "]" move between chapters. The global map uses Ctrl only, so no clash.
      if (!settingsOpen && (event.key === '[' || event.key === ']')) {
        const target = event.key === '[' ? targets.previous : targets.next
        if (target !== null) {
          event.preventDefault()
          openChapter(target)
        }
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
  }, [navigate, zoomBy, resetView, settingsOpen, view, navigatePage, targets, openChapter])

  const pageCount = chapter?.pages.length ?? 0
  const zoomLabel = `${Math.round(zoom * 100)}%`
  const navigation = navigationFor(view)
  /** FR-RDR-37: disabled follows the ACTION, so RTL paged swaps the pair with the labels. */
  const leftDisabled = targets[navigation.left] === null
  const rightDisabled = targets[navigation.right] === null
  const chapterTitle = (action: 'previous' | 'next'): string => {
    const base = action === 'previous' ? 'Previous chapter' : 'Next chapter'
    if (chaptersUnavailable) return base
    const target = targets[action]
    return target === null ? base : `${base}: ${chapterLabel(target)}`
  }

  /**
   * The header never shows a request id. Before the chapter resolves it can only say that it is
   * loading; on failure it shows the name Details carried in, or nothing at all.
   */
  const subtitle =
    chapter !== null
      ? `${chapter.chapterLabel}${
          chapter.source === 'engine' ? ` · ${pageCount} pages` : ' · fixture pages'
        }`
      : loadState === 'error'
        ? (routeState?.chapterName ?? null)
        : 'Loading chapter…'

  /**
   * The shared classifier decides whether this chapter failure is the network or the site. An
   * offline load gets the same panel and artwork as every other screen; anything else keeps the
   * chapter-not-found picture.
   */
  const chapterFailure = loadCause === null ? null : describeFailure(loadCause)

  return (
    <div className="relative h-full w-full overflow-hidden bg-bg" data-fit={fit} data-zoom={zoom}>
      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        className="h-full overflow-auto"
        data-testid="reader-scroller"
      >
        {loadState === 'error' ? (
          <div
            className="flex h-full items-center justify-center"
            data-testid="reader-error"
          >
            {/* Offline is the one failure the reader shares with every other screen; the site
                failing still gets the chapter picture and the chapter sentence (2026-11-04). */}
            {chapterFailure?.kind === 'offline' ? (
              <ErrorState
                cause={loadCause}
                onRetry={() => setReloadKey((current) => current + 1)}
                secondaryActionLabel="Back to details"
                onSecondary={() => navigate(-1)}
              />
            ) : (
              <ErrorState
                title="We couldn’t open this chapter"
                message="The site didn’t send the pages. Try again, or pick another chapter."
                artwork={{ src: chapterNotFoundArt, width: 900, height: 600 }}
                onRetry={() => setReloadKey((current) => current + 1)}
                secondaryActionLabel="Back to details"
                onSecondary={() => navigate(-1)}
              />
            )}
          </div>
        ) : chapter ? (
          <div className="relative mx-auto" style={{ width: contentWidth, height: totalHeight }}>
            {chapter.pages.map((page, index) => {
              const number = index + 1
              const size = display[index]
              const span = spans[index]
              if (!size || !span) return null
              const mounted = plan.keep.includes(number)
              return (
                <div
                  key={page.url}
                  className="absolute left-1/2 -translate-x-1/2 overflow-hidden bg-[#0b0d14]"
                  style={{ top: span.start, width: size.width, height: size.height }}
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
                      onLoad={(event) => handlePageLoad(index, event)}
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
              style={{ top: chaptersEnd + PAGE_GAP_PX }}
            >
              <p className="text-sm text-text-muted">End of chapter</p>
              {targets.next !== null ? (
                <button
                  type="button"
                  data-testid="reader-next-chapter"
                  onClick={() => {
                    if (targets.next !== null) openChapter(targets.next)
                  }}
                  className="chip border border-accent bg-accent/10 px-4 py-1.5 text-sm font-medium text-text hover:bg-accent/20"
                >
                  Next: {chapterLabel(targets.next)}
                </button>
              ) : null}
              {targets.previous !== null ? (
                <button
                  type="button"
                  data-testid="reader-previous-chapter"
                  onClick={() => {
                    if (targets.previous !== null) openChapter(targets.previous)
                  }}
                  className="chip border border-border px-4 py-1.5 text-sm text-text hover:border-accent"
                >
                  Previous: {chapterLabel(targets.previous)}
                </button>
              ) : null}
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
            <p className="text-sm text-text-subtle">
              {loadState === 'loading'
                ? engineChapterId !== null && !engineReady
                  ? 'YomuVerse is still starting up'
                  : 'Loading chapter…'
                : 'Preparing fixture pages…'}
            </p>
          </div>
        )}
      </div>

      {/*
        FR-RDR-06a: brightness is a black scrim over the page area only. The bar (z-10),
        scrubber (z-20), status pill and gear panel (z-30) all sit above it, so the chrome
        stays readable at 30 %.
      */}
      {brightness < 100 && (
        <div
          aria-hidden
          data-testid="reader-dim"
          className="pointer-events-none absolute inset-0 z-[5] bg-black"
          style={{ opacity: dimOpacity(brightness) }}
        />
      )}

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
          <p className="truncate text-sm font-semibold text-text">
            {chapter?.mangaTitle ?? routeState?.mangaTitle ?? 'Reader'}
          </p>
          {subtitle !== null && (
            <p className="truncate text-xs text-text-subtle">{subtitle}</p>
          )}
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
          <button
            type="button"
            className="flex h-7 w-14 cursor-pointer items-center justify-center rounded-md border border-border/60 font-mono text-xs tabular-nums text-text-muted transition-colors hover:bg-hover-tint hover:text-text"
            data-testid="reader-zoom"
            title="Reset zoom to 100%"
            aria-label="Reset zoom to 100%"
            onClick={() => changeLayout({ zoom: 1 })}
          >
            {zoomLabel}
          </button>
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => zoomBy(1)}
            disabled={zoom >= MAX_ZOOM}
            className={`${TOOL_STEPPER} disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-border disabled:hover:bg-surface-raised/60 disabled:hover:text-text-muted disabled:active:scale-100`}
          >
            +
          </button>
        </div>

        {/*
          FR-RDR-11: the speed slider (1–10) is a reader-bar popover, shown only in the vertical
          strip mode where auto-scroll exists. Position 10 is capped at the Fast preset (800 px/s)
          until Turbo is measured; the choice persists globally through the settings store.
        */}
        {readerMode === 'webtoon' && (
          <div ref={speedMenuRef} className="app-no-drag relative">
            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={speedOpen}
              data-testid="reader-speed-button"
              title="Auto-scroll speed"
              onClick={() => setSpeedOpen((open) => !open)}
              className={`${TOOL_BUTTON} px-2.5 py-1 text-xs ${speedOpen ? TOOL_SELECTED : TOOL_IDLE}`}
            >
              Speed {speedPercentValue}%
            </button>
            {speedOpen && (
              <div
                role="dialog"
                aria-label="Auto-scroll speed"
                data-testid="reader-speed-panel"
                className="absolute right-0 top-9 z-30 w-60 rounded-card border border-border bg-surface-raised p-3 shadow-lg"
              >
                <div className="flex items-baseline justify-between text-xs text-text-muted">
                  <span>Auto-scroll speed</span>
                  <span className="font-mono tabular-nums" data-testid="reader-speed-value">
                    {speedPercentValue}%
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={READER_SPEED_STEPS}
                  step={1}
                  value={auto.speedStep}
                  aria-label="Auto-scroll speed, 1 to 10"
                  aria-valuetext={`${auto.speedStep} of ${READER_SPEED_STEPS}, ${speedPercentValue} percent`}
                  data-testid="reader-speed-slider"
                  onChange={(event) => auto.setSpeed(speedFromSliderInput(event.target.value, auto.speedStep))}
                  className="mt-2 w-full accent-accent"
                />
                <p className="mt-1 text-[11px] text-text-subtle">
                  1 is slowest; 100% is the Fast preset cap (
                  {Math.round(speedStepToPxPerSecond(READER_SPEED_STEPS, READER_SPEED_PRESETS.fast))}{' '}
                  px/s).
                </p>
              </div>
            )}
          </div>
        )}

        {/* The gear opens the reader panel: how to start, keys, and the built settings. */}
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={settingsOpen}
          aria-label="Reader settings"
          title="Reader settings"
          data-testid="reader-settings-button"
          onClick={() => {
            setSpeedOpen(false)
            setSettingsOpen(true)
          }}
          className={`app-no-drag ${TOOL_ICON_BUTTON}`}
        >
          ⚙
        </button>

        {/*
          Retained from the original counter: centred on the bar itself, so it cannot drift when
          the title truncates. FR-RDR-37 adds the two arrows as one group, labelled by action.
        */}
        <div
          className="app-no-drag absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1"
          data-testid="reader-page-group"
        >
          <button
            type="button"
            aria-label={chapterTitle(navigation.left)}
            title={chaptersUnavailable ? 'Chapter list unavailable' : chapterTitle(navigation.left)}
            aria-disabled={leftDisabled}
            disabled={leftDisabled}
            data-testid="reader-page-left"
            onClick={() => {
              const target = targets[navigation.left]
              if (target !== null) openChapter(target)
            }}
            className={`${TOOL_STEPPER} disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-border disabled:hover:bg-surface-raised/60 disabled:hover:text-text-muted disabled:active:scale-100`}
          >
            <ChevronLeft className="size-4" />
          </button>
          <span
            className="flex h-7 min-w-14 items-center justify-center rounded-md border border-border/60 px-2 font-mono text-xs tabular-nums text-text-muted"
            data-testid="reader-page"
            aria-live="off"
          >
            {pageLabel} / {pageCount || '—'}
          </span>
          <button
            type="button"
            aria-label={chapterTitle(navigation.right)}
            title={chaptersUnavailable ? 'Chapter list unavailable' : chapterTitle(navigation.right)}
            aria-disabled={rightDisabled}
            disabled={rightDisabled}
            data-testid="reader-page-right"
            onClick={() => {
              const target = targets[navigation.right]
              if (target !== null) openChapter(target)
            }}
            className={`${TOOL_STEPPER} disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-border disabled:hover:bg-surface-raised/60 disabled:hover:text-text-muted disabled:active:scale-100`}
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      </header>

      {/*
        FR-RDR-49: auto-scroll has no chrome of its own yet (the drawer slider is step D3), but a
        running scroll must say so — otherwise Space looks like it did nothing.
      */}
      {auto.running ? (
        <div
          className="pointer-events-none absolute bottom-8 left-4 z-20 rounded-pill border border-border bg-surface-raised/90 px-3 py-1 font-mono text-xs tabular-nums text-text-muted shadow-lg"
          data-testid="reader-autoscroll-status"
        >
          {auto.moving
            ? `Auto-scroll · ${speedPercentValue}% · Space bar to pause`
            : 'Paused · Space bar to resume'}
        </div>
      ) : null}

      {/*
        FR-RDR-38: 3 px idle, 8 px on hover/drag; the fill and the bubble come from the page
        offset mapping, so the thumb sits where the reader actually is. Auto-hide is the default,
        which for v1 means the thin idle line.
      */}
      {loadState === 'ready' && spans.length > 1 && (!auto.moving || scrubberRevealed) ? (
        <div className="absolute inset-x-0 bottom-0 z-20 px-4 pb-1.5" data-testid="reader-scrubber-host">
          <div
            ref={scrubTrackRef}
            role="slider"
            tabIndex={0}
            aria-label="Page"
            aria-valuemin={1}
            aria-valuemax={spans.length}
            aria-valuenow={scrub.page}
            data-testid="reader-scrubber"
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId)
              auto.pause('drag')
              setScrubbing(true)
              scrubTo(event.clientX)
            }}
            onPointerMove={(event) => {
              if (scrubbing) scrubTo(event.clientX)
            }}
            onPointerUp={() => setScrubbing(false)}
            onPointerCancel={() => setScrubbing(false)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowLeft') {
                event.preventDefault()
                stepScrubber(-1)
              } else if (event.key === 'ArrowRight') {
                event.preventDefault()
                stepScrubber(1)
              }
            }}
            className={`relative w-full cursor-pointer touch-none rounded-full bg-white/20 outline-none transition-[height,background-color] focus-visible:ring-2 focus-visible:ring-accent ${
              scrubbing ? 'h-2 bg-white/30' : 'h-[3px] hover:h-2 hover:bg-white/30'
            }`}
          >
            <div
              className="pointer-events-none absolute inset-y-0 left-0 rounded-full bg-accent"
              style={{ width: `${sliderValue(spans, scrub) * 100}%` }}
            />
            {scrubbing ? (
              <span className="pointer-events-none absolute bottom-full mb-2 -translate-x-1/2 rounded-md bg-surface-raised px-2 py-0.5 font-mono text-[11px] tabular-nums text-text shadow-lg ring-1 ring-border/60"
                style={{ left: `${sliderValue(spans, scrub) * 100}%` }}
              >
                {scrubberLabel(spans, scrub)}
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      {settingsOpen ? (
        <ReaderSettingsPanel
          mode={readerMode}
          speedStep={auto.speedStep}
          speedPercent={speedPercentValue}
          speedMaxPxPerSecond={READER_SPEED_PRESETS.fast}
          onSpeedChange={auto.setSpeed}
          autoRunning={auto.running}
          onToggleAutoScroll={auto.toggle}
          brightness={brightness}
          onBrightnessChange={(value) => void setReader({ brightness: value })}
          preloadPages={preloadPages}
          onPreloadPagesChange={(value) => void setReader({ preloadPages: value })}
          keepAwake={keepAwake}
          onKeepAwakeChange={(value) => void setReader({ keepAwake: value })}
          onClose={() => setSettingsOpen(false)}
        />
      ) : null}
    </div>
  )
}
