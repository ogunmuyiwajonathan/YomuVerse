import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type {
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  SyntheticEvent
} from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Bookmark, BookmarkCheck, BookOpen, Camera, Check, ChevronLeft, ChevronRight, Download } from 'lucide-react'
import { ReaderTourHost } from '@/features/tour/ReaderTourHost'

import chapterNotFoundArt from '@/assets/errors/chapter-not-found.webp'
import { ErrorState } from '@/components/ErrorState'
import { ThemedTooltip } from '@/components/ThemedTooltip'
import { TOP_BAR_PX } from '@shared/config'
import { restoreProgress, chapterKey as progressChapterKey, lastKey } from '@shared/reading'
import { describeFailure, reportFailure } from '@/lib/errors'
import { toast } from '@/store/toasts'
import { readerChromeFill, readerChromeStyle } from '@/lib/readerChrome'
import { useEngineStatus } from '@/lib/useEngineStatus'
import {
  DEFAULT_FIT,
  DEFAULT_ZOOM,
  captureScrollAnchor,
  clampZoom,
  displaySize,
  nextZoom,
  pagedSize,
  scrollForAnchor,
  stripColumnWidth,
  stripPageSize,
  type FitMode,
  type PageSize
} from '@shared/reader/fit'
import { dimOpacity } from '@shared/reader/brightness'
import {
  AUTO_HIDE_IDLE_MS,
  autoHideDecision,
  autoHideDelay
} from '@shared/reader/autoHide'
import { colourFilterCss } from '@shared/reader/colourFilters'
import {
  actionForSide,
  type ReaderView,
  type ViewOption,
  clickZoneFor,
  navigationFor,
  pageAfter,
  perTitleKey,
  resolveSourceId,
  resolveTitleView,
  viewForOption,
  wheelAction
} from '@shared/reader/modes'
import type { ReaderTitleView } from '@shared/settings'
import {
  chapterLabel,
  chapterTargets,
  orderChapters,
  type ChapterRef
} from '@shared/reader/chapterNav'
import {
  DEFAULT_PRELOAD_PAGES,
  clampToSpan,
  planPageWindow,
  type PageSpan,
  type PageWindowPlan
} from '@shared/reader/pageWindow'
import {
  EMPTY_PAGE_LOAD,
  PAGE_RETRY_DELAY_MS,
  nextStallDeadline,
  pageFailureMessage,
  pageLoadAutoRetry,
  pageLoadMark,
  pageLoadRetry,
  pageLoadSrc,
  stalledPage,
  type PageLoadMap
} from '@shared/reader/pageLoad'
import {
  positionForSlider,
  positionFromScroll,
  scrubberLabel,
  scrollForPosition,
  sliderValue,
  type ScrubPosition
} from '@shared/reader/scrubber'
import { savedZoom, wheelZoomStep } from '@shared/reader/zoom'
import { READER_SPEED_PRESETS, shiftSpeedStep } from '@shared/reader/speed'
import { readerSurfaceColor } from '@shared/reader/surface'
import { useSettings } from '@/store/settings'

import { createFixtureChapter } from './fixtures'
import { ReaderBarLeft } from './ReaderBarLeft'
import { ReaderFitMenu } from './ReaderFitMenu'
import { ReaderSettingsPanel } from './ReaderSettingsPanel'
import { speedPercent } from './speedControl'
import { FIT_ZOOM_LANE_CLASS, TOOL_ICON_BUTTON, TOOL_STEPPER } from './toolbarClasses'
import { useAutoScroll } from './useAutoScroll'
import { useReadingLog } from './useReadingLog'
import { ZoomStepper } from './ZoomStepper'

/**
 * The reader (Stage 3).
 *
 * FR-RDR-49: auto-scroll is live in the vertical strip only (px/s, capped at the Fast preset).
 * The paged modes are manual by owner decision (D-64): no auto-scroll, no timed page turn, and
 * no speed control there — Space does nothing while paged.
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
 * (D-43): `titleBarOverlay.height` is the same `TOP_BAR_PX`, so a shorter bar would leave part
 * of the native strip unpainted and float the controls above the native buttons. Keeping one
 * number means the reader and the shell cannot drift apart (D-56).
 */
const BAR_PX = TOP_BAR_PX
/** `pr-40` in the shell is 10rem = 160 px; the reader reserves the same on its right. */
const CAPTION_RESERVE_CLASS = 'pr-40'
const FOOTER_PX = 140
const PAGE_COUNT = 24

/**
 * FR-RDR-48: a fast chapter open must not flash a loader, so the centre stays blank for the first
 * 300 ms; after 15 s the copy admits it is slow and offers Retry instead of a spinner forever.
 */
const CHAPTER_OPEN_DELAY_MS = 300
const CHAPTER_OPEN_SLOW_MS = 15_000
/**
 * A paged middle click toggles the drawer, but a middle double-click enters full screen. The
 * drawer toggle waits this long so the second click cancels it — short enough to feel immediate.
 */
/** One wheel gesture must not skip pages: a turn is accepted at most this often (FR-RDR-71). */
const WHEEL_PAGE_THROTTLE_MS = 280

/**
 * Real pages do not announce their pixel size until the image decodes, and a chapter can hold
 * 100+ pages. Every page therefore starts at a 2:3 guess and is corrected the moment its own
 * `<img>` loads; the anchor restore keeps the reader on the same spot while heights change.
 */
const GUESS_PAGE: PageSize = { width: 1000, height: 1500 }

const EMPTY_PLAN: PageWindowPlan = { visible: [], keep: [], preload: [], release: [] }

/**
 * The page whose slot contains a scroll offset. Paged slots are no longer a fixed height when
 * zoomed past 100 % (a slot grows to the page it holds), so the old `scrollTop / pageAreaHeight`
 * division cannot identify the page any more. The spans already carry the answer for both modes.
 */
function pageAtScroll(spans: readonly PageSpan[], scrollTop: number): number {
  for (const span of spans) {
    if (scrollTop < span.end) return span.index
  }
  return spans.length === 0 ? 1 : spans[spans.length - 1]!.index
}

/**
 * FR-RDR-50: the reader tour is built (steps, anchors) but switched off for now — owner decision
 * 2026-12-09: no reader tour until it is asked for. Re-enabling is mounting `ReaderTourHost` here.
 */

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
 * One chrome recipe for every control in the reader bar (D-56). The recipes live in
 * `toolbarClasses.ts` so the bar's left cluster (its own component) shares them.
 */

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
  const queryClient = useQueryClient()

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
    /** FR-RDR-41: Details carries the genres so the first view can match the title. */
    genres?: readonly string[]
    /** FR-RDR-15 / FR-RDR-37: carried by Details so both arrows can name their chapter. */
    chapters?: ReadonlyArray<ChapterRef>
    /** Display info saved with the progress so Recent renders rows without a lookup. */
    coverPath?: string
    sourceName?: string
  } | null
  /** FR-RDR-49: progress is keyed by source + title, so the reader needs the source too. */
  const routeSourceId = routeState?.sourceId ?? ''

  /**
   * FR-RDR-41: genres for a deep link or a reload, tagged with the manga they belong to so a
   * navigation to another title never reads the previous title's answer. Read here rather than
   * next to the fetch because the effective view needs them during render.
   */
  const [fetchedGenres, setFetchedGenres] = useState<{
    mangaId: number
    genres: readonly string[]
    /** The title's source, discovered by the same fetch. */
    sourceId: string
  } | null>(null)
  const routeGenres = routeState?.genres ?? null
  const fetched = fetchedGenres?.mangaId === mangaId ? fetchedGenres : null
  const mangaGenres = routeGenres ?? fetched?.genres ?? null
  /**
   * FR-RDR-35 (owner, 2026-12-02): one source id for every key this screen writes — the per-title
   * view, the reading position and its progress. A route that arrives without state (a reload, a
   * reopened window, a bare `/read/242`) used to key everything under `:242`, so the view saved as
   * `Manga Demon (EN):242` was never found again and the title reopened in the wrong mode.
   */
  const sourceId = resolveSourceId(routeSourceId, fetched?.sourceId)
  /** FR-RDR-35: the view the reader last chose for this title, if any. */
  const perTitle = useSettings((state) => state.reader.perTitle)
  const titleKey = perTitleKey(sourceId, mangaId)

  const scrollerRef = useRef<HTMLDivElement | null>(null)
  const chapterRef = useRef<ReaderChapter | null>(null)
  const rafRef = useRef(0)
  const decodedRef = useRef<readonly number[]>([])
  const planKeyRef = useRef('')
  const spansRef = useRef<PageSpan[]>([])
  const pendingAnchorRef = useRef<ReturnType<typeof captureScrollAnchor> | null>(null)
  const openedRef = useRef(false)
  const restoredForRef = useRef<number | null>(null)
  /** Pending paged middle-click drawer toggle; cancelled by a double-click. */
  const middleClickTimerRef = useRef<number | null>(null)
  const clearMiddleClickTimer = useCallback((): void => {
    if (middleClickTimerRef.current !== null) {
      window.clearTimeout(middleClickTimerRef.current)
      middleClickTimerRef.current = null
    }
  }, [])
  useEffect(() => clearMiddleClickTimer, [clearMiddleClickTimer])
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
  /** When the last wheel page turn fired (FR-RDR-71 throttle). */
  const wheelPageAtRef = useRef<number | null>(null)

  const [chapter, setChapter] = useState<ReaderChapter | null>(null)
  const [loadState, setLoadState] = useState<LoadState>('loading')
  /** The raw failure, so the shared classifier can say "offline" here too (2026-11-04). */
  const [loadCause, setLoadCause] = useState<unknown>(null)
  const [reloadKey, setReloadKey] = useState(0)
  /** FR-RDR-48: `hidden` for the first 300 ms, then `opening`, then `slow` at 15 s. */
  const [openStage, setOpenStage] = useState<'hidden' | 'opening' | 'slow'>('hidden')
  const [viewport, setViewport] = useState({ width: 0, height: 0 })
  const viewportRef = useRef({ width: 0, height: 0 })
  /**
   * FR-RDR-04: fit is a remembered layout choice (FR-RDR-36), written through the same
   * `settings:set` path the rest of the app uses. Zoom is remembered too (owner, 2026-12-02): one
   * value for the whole app, restored on every mount and every chapter, because a reader who
   * prefers 60 % for a tall scan prefers it for the next chapter as well. `savedZoom` clamps an old
   * or hand-edited value instead of trusting it.
   */
  const [fit, setFit] = useState<FitMode>(() => useSettings.getState().reader.fit ?? DEFAULT_FIT)
  const [zoom, setZoom] = useState(() => savedZoom(useSettings.getState().reader.zoom))
  const setReader = useSettings((state) => state.setReader)
  const saveReading = useSettings((state) => state.saveReading)
  const finishReading = useSettings((state) => state.finishReading)
  const incognito = useSettings((state) => state.incognito)
  /** FR-RDR-49: auto-scroll lives in the vertical strip only and its speed is global. */
  const readerMode = useSettings((state) => state.reader.mode)
  const readerDirection = useSettings((state) => state.reader.direction)
  const stripGaps = useSettings((state) => state.reader.stripGaps)
  /** FR-RDR-42: paged thirds turn pages; the middle third toggles the drawer. Default on. */
  const clickZones = useSettings((state) => state.reader.clickZones)
  const maxPageWidth = useSettings((state) => state.reader.maxPageWidth)
  /**
   * FR-RDR-07: the app-wide default, the view Settings → Reader writes. A title's own saved
   * choice, or its genre default, is layered over this below.
   */
  const globalView: ReaderView = useMemo(
    () => ({
      mode: readerMode === 'paged' ? 'paged' : 'webtoon',
      direction: readerDirection,
      stripGaps
    }),
    [readerMode, readerDirection, stripGaps]
  )
  /**
   * FR-RDR-35 / FR-RDR-41: the view in play is derived, never stored back into the globals —
   * 1. this title's saved choice, 2. the genre default, 3. the app-wide view. Keeping it derived
   * is what lets "Reset to default" fall through to (2) or (3) instead of resetting to the value
   * the reader just wrote.
   */
  const view: ReaderView = useMemo(
    () => resolveTitleView(perTitle[titleKey], mangaGenres, globalView).view,
    [perTitle, titleKey, mangaGenres, globalView]
  )
  const paged = view.mode === 'paged'
  const autoScrollSpeed = useSettings((state) => state.reader.autoScrollSpeed)
  /** FR-RDR-06a: dim the pages without touching the chrome. */
  const brightness = useSettings((state) => state.reader.brightness)
  /**
   * FR-RDR-46: the colour treatment for the artwork. Resolved once here to a CSS string (or
   * `undefined` for `none`) so every page image shares the same value and the unfiltered case sets
   * no `filter` property at all.
   */
  const pageFilterValue = useSettings((state) => state.reader.colourFilter)
  const pageFilter = colourFilterCss(pageFilterValue)
  /** The surface behind the pages: themed default, a fixed preset, or a validated custom colour. */
  const background = useSettings((state) => state.reader.background)
  const backgroundCustom = useSettings((state) => state.reader.backgroundCustom)
  const surfaceColor = readerSurfaceColor(background, backgroundCustom)
  /** FR-RDR-23: pages decoded ahead of the viewport, 1..6. */
  /** FR-RDR-39: hold the display awake while this screen is open. Global, default on. */
  const keepAwake = useSettings((state) => state.reader.keepAwake)
  /**
   * FR-RDR-52: how much of the page reads through the chrome that floats over it. One alpha for
   * the bar, the scrubber, its bubble and the status pills; the drawer and the chapter list are
   * excluded on purpose, because a setting has to stay readable while it is being changed.
   */
  const controlsAlpha = useSettings((state) => state.reader.controlsAlpha)
  /** FR-RDR-37: 'always' keeps the chrome pinned; 'auto' hides it while reading down the page. */
  const topBarMode = useSettings((state) => state.reader.topBar)
  const chromeStyle = useMemo(() => readerChromeStyle(controlsAlpha), [controlsAlpha])
  const chromeFillStyle = useMemo(() => readerChromeFill(controlsAlpha), [controlsAlpha])
  /**
   * The engine outlives the window but boots after it. A chapter deep link used to fetch while
   * the engine was still starting and landed on the chapter error screen with no retry.
   */
  const engine = useEngineStatus()
  const engineReady = engine?.status === 'ready'
  const [plan, setPlan] = useState<PageWindowPlan>(EMPTY_PLAN)
  /** FR-RDR-34: URLs whose `<img>` has decoded, so a stall can pause and then resume. */
  const [loadedUrls, setLoadedUrls] = useState<ReadonlySet<string>>(() => new Set())
  /**
   * FR-RDR-31: one entry per page slot — ring while loading, Retry tile on failure. The whole
   * map is namespaced by the chapter's first page URL, so a chapter change starts empty without
   * an effect that writes state during render.
   */
  const [pageLoadState, setPageLoadState] = useState<{ key: string; map: PageLoadMap }>({
    key: '',
    map: EMPTY_PAGE_LOAD
  })
  /** The map in play for the chapter on screen; a different chapter reads as empty. */
  const chapterKey = chapter?.pages[0]?.url ?? ''
  const pageLoads = pageLoadState.key === chapterKey ? pageLoadState.map : EMPTY_PAGE_LOAD
  const updatePageLoads = useCallback(
    (mutate: (map: PageLoadMap) => PageLoadMap): void => {
      setPageLoadState((prev) => {
        const map = prev.key === chapterKey ? prev.map : EMPTY_PAGE_LOAD
        const next = mutate(map)
        if (next === map) return prev
        return { key: chapterKey, map: next }
      })
    },
    [chapterKey]
  )
  const [scrubberRevealed, setScrubberRevealed] = useState(false)
  /** The gear panel: how to start, keys, and the settings that are built. */
  const [settingsOpen, setSettingsOpen] = useState(false)
  /**
   * FR-RDR-04: the bar shows the active fit and opens a small menu for the other two. The three
   * choices stay visible in the drawer as well, so either surface can change the same setting.
   */
  const [fitOpen, setFitOpen] = useState(false)
  const fitMenuRef = useRef<HTMLDivElement | null>(null)
  /** The chapter picker under the title: jump anywhere without leaving the reader. */
  const [chapterMenuOpen, setChapterMenuOpen] = useState(false)
  /** The picker's own popover, so a click anywhere else can close it like the fit menu does. */
  const chapterMenuRef = useRef<HTMLDivElement | null>(null)
  /** The page counter doubles as a jump field; `pageDraft` holds what is being typed. */
  const [pageJumpOpen, setPageJumpOpen] = useState(false)
  const [pageDraft, setPageDraft] = useState('1')
  /** `F` hides the bar and scrubber; the page uses the full window until `F` / Esc brings them back. */
  const [focusMode, setFocusMode] = useState(false)
  /**
   * FR-RDR-37 scroll auto-hide. Separate from `focusMode` on purpose: focus mode removes the bar
   * from layout (`barPx = 0`), while this only fades the existing chrome, so the page+fraction
   * anchor and the header's container-query measurements never move.
   */
  const [chromeVisible, setChromeVisible] = useState(true)
  const [pageEdgeHint, setPageEdgeHint] = useState(false)
  const edgeHintTimerRef = useRef<number | null>(null)
  const lastEdgeHintRef = useRef(0)
  const hideTimerRef = useRef<number | null>(null)
  /** The delay the pending hide timer was armed with, so a shorter one can replace it. */
  const hideDelayRef = useRef(0)
  const downTravelRef = useRef(0)
  const forwardTurnsRef = useRef(0)
  /** Paged mode stays on this page until an explicit turn changes it (LTR and RTL alike). */
  const lockedPageRef = useRef<number | null>(null)
  const lastScrollTopRef = useRef(0)
  const pointerYRef = useRef<number | null>(null)
  const chromeVisibleRef = useRef(true)
  const tapStartRef = useRef<{ x: number; y: number; t: number } | null>(null)
  const clearHideTimer = useCallback((): void => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current)
      hideTimerRef.current = null
    }
    hideDelayRef.current = 0
  }, [])
  /** One short notice per gesture when a paged reader refuses to cross into the next page. */
  const showPageEdgeHint = useCallback((): void => {
    const now = Date.now()
    if (now - lastEdgeHintRef.current < 2000) return
    lastEdgeHintRef.current = now
    setPageEdgeHint(true)
    if (edgeHintTimerRef.current !== null) window.clearTimeout(edgeHintTimerRef.current)
    edgeHintTimerRef.current = window.setTimeout(() => {
      edgeHintTimerRef.current = null
      setPageEdgeHint(false)
    }, 1800)
  }, [])
  /**
   * Arm the hide. A downward scroll while the bar is up gets the short delay (FR-RDR-37, owner
   * 2026-12-02) and may replace a pending idle timer: otherwise a page turn a second earlier would
   * keep the bar up for its full 1.5 s even though the reader has already started scrolling. The
   * same delay never restarts the timer, or continuous scrolling would defer the hide forever.
   */
  const armHideTimer = useCallback((delay: number = AUTO_HIDE_IDLE_MS): void => {
    if (!chromeVisibleRef.current) return
    if (hideTimerRef.current !== null) {
      if (delay >= hideDelayRef.current) return
      window.clearTimeout(hideTimerRef.current)
    }
    hideDelayRef.current = delay
    hideTimerRef.current = window.setTimeout(() => {
      hideTimerRef.current = null
      hideDelayRef.current = 0
      chromeVisibleRef.current = false
      setChromeVisible(false)
    }, delay)
  }, [])
  const revealChrome = useCallback((): void => {
    clearHideTimer()
    downTravelRef.current = 0
    forwardTurnsRef.current = 0
    chromeVisibleRef.current = true
    setChromeVisible(true)
  }, [clearHideTimer])
  useEffect(
    () => () => {
      clearHideTimer()
      if (edgeHintTimerRef.current !== null) window.clearTimeout(edgeHintTimerRef.current)
    },
    [clearHideTimer]
  )
  useEffect(() => {
    const onPointerMove = (event: PointerEvent): void => {
      pointerYRef.current = event.clientY
      if (event.clientY <= 72) revealChrome()
    }
    const onPointerLeave = (): void => {
      pointerYRef.current = null
    }
    window.addEventListener('pointermove', onPointerMove)
    document.addEventListener('pointerleave', onPointerLeave)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      document.removeEventListener('pointerleave', onPointerLeave)
    }
  }, [revealChrome])
  /**
   * The Full screen button and `F` enter cinema mode: real window fullscreen plus the hidden bar.
   * `fullscreenchange` is the single source of truth, so Esc (which the browser handles itself),
   * the centred pill and leaving the route all restore the bar instead of trapping the reader.
   */
  const [fullscreen, setFullscreen] = useState(false)
  /**
   * The centred pill says "Show controls", so it must restore the normal window too — leaving
   * the OS fullscreen on would keep the bar's button reading "Exit full screen" after the click.
   */
  const leaveFullscreen = useCallback((): void => {
    if (document.fullscreenElement !== null) {
      void document.exitFullscreen().catch(() => undefined)
    }
    setFullscreen(false)
    setFocusMode(false)
  }, [])
  const toggleFullscreen = useCallback((): void => {
    if (document.fullscreenElement !== null || fullscreen) {
      leaveFullscreen()
      return
    }
    // Hide the bar immediately, so the cinema layout still happens on machines (or runs) where
    // the window refuses the OS fullscreen request — the key never does nothing.
    setFocusMode(true)
    void document.documentElement.requestFullscreen().catch(() => undefined)
  }, [fullscreen, leaveFullscreen])
  useEffect(() => {
    const onChange = (): void => {
      const active = document.fullscreenElement !== null
      setFullscreen(active)
      // Leaving fullscreen (Esc, the window controls, the pill) always brings the bar back.
      if (!active) setFocusMode(false)
    }
    document.addEventListener('fullscreenchange', onChange)
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      if (document.fullscreenElement !== null) {
        void document.exitFullscreen().catch(() => undefined)
      }
    }
  }, [])
  useEffect(() => {
    const onChange = (): void => {
      const active = document.fullscreenElement !== null
      setFullscreen(active)
      setFocusMode(active)
    }
    document.addEventListener('fullscreenchange', onChange)
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      if (document.fullscreenElement !== null) {
        void document.exitFullscreen().catch(() => undefined)
      }
    }
  }, [])

  // FR-RDR-04: the bar's fit menu closes on the next click anywhere else, like the old popover.
  useEffect(() => {
    if (!fitOpen) return
    const onPointerDown = (event: PointerEvent): void => {
      if (!fitMenuRef.current?.contains(event.target as Node)) setFitOpen(false)
    }
    window.addEventListener('pointerdown', onPointerDown)
    return () => window.removeEventListener('pointerdown', onPointerDown)
  }, [fitOpen])

  /**
   * The chapter picker dismisses the same way Settings and the fit menu do: the next click
   * anywhere else closes it. Its own trigger is exempt — it toggles on click, so closing on the
   * pointerdown that precedes that click would close and immediately reopen it.
   *
   * Dismissing must not also act on the page underneath (turn a page, toggle the chrome), which
   * `handleScrollerClick` enforces while the picker is open.
   */
  useEffect(() => {
    if (!chapterMenuOpen) return
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target as Node | null
      if (chapterMenuRef.current?.contains(target)) return
      if ((target as HTMLElement | null)?.closest?.('[data-testid="reader-chapter-menu-button"]')) {
        return
      }
      setChapterMenuOpen(false)
    }
    window.addEventListener('pointerdown', onPointerDown)
    return () => window.removeEventListener('pointerdown', onPointerDown)
  }, [chapterMenuOpen])

  const [pageLabel, setPageLabel] = useState('1')
  /** FR-RDR-38: the scrubber follows the page+fraction anchor, not raw scroll. */
  const [scrub, setScrub] = useState<ScrubPosition>({ page: 1, fraction: 0 })
  const [scrubbing, setScrubbing] = useState(false)
  const scrubTrackRef = useRef<HTMLDivElement | null>(null)

  const engineChapterId = useMemo(() => {
    const raw = searchParams.get('chapter')
    if (raw === null || !/^\d+$/.test(raw)) return null
    const value = Number(raw)
    return Number.isSafeInteger(value) && value > 0 ? value : null
  }, [searchParams])

  /**
   * FR-SHOT-01: capture the current *page image* at its original resolution, not the UI. The
   * renderer fetch carries the engine's per-launch auth header (D-01), so the bytes are the same
   * ones the <img> painted. Incognito writes nothing, including screenshots.
   */
  const capturePage = useCallback(async (): Promise<void> => {
    if (incognito) return
    if (!chapter) {
      toast.error('Could not save that screenshot', 'The chapter is still loading.')
      return
    }
    const page = Math.min(
      Math.max(1, Math.round(scrub.page) || 1),
      Math.max(1, chapter.pages.length)
    )
    const url = chapter.pages[page - 1]?.url
    if (!url) {
      toast.error('Could not save that screenshot', 'This page image is not available yet.')
      return
    }
    const save = async (bytes: Uint8Array): Promise<boolean> => {
      const result = await window.api.screenshotsSave({
        mangaId,
        mangaTitle: chapter.mangaTitle || 'Untitled',
        chapterId: engineChapterId ?? null,
        chapterTitle: chapter.chapterLabel || pageLabel,
        pageNumber: page,
        sourceUrl: null,
        bytes
      })
      if (!result.ok) {
        toast.error('Could not save that screenshot', result.error.message)
        return false
      }
      toast.success('Screenshot saved', `Page ${page} is on your Library shelf.`)
      return true
    }
    try {
      const response = await fetch(url)
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      await save(new Uint8Array(await response.arrayBuffer()))
      return
    } catch {
      // The renderer fetch can be refused (engine auth/CORS) even though the same URL
      // painted fine as an <img>. Fall through to the rendered image below.
    }
    try {
      const suffix = url.split('/').pop() ?? ''
      const imgs = [...document.querySelectorAll('img')].filter(
        (el) => el.complete && el.naturalWidth > 0
      )
      const img =
        imgs.find((el) => el.src === url || (suffix !== '' && el.src.endsWith(suffix))) ?? imgs[0]
      if (!img) throw new Error('No rendered page image found')
      const canvas = document.createElement('canvas')
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas unavailable')
      ctx.drawImage(img, 0, 0)
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
      if (!blob) throw new Error('Could not render the page image')
      await save(new Uint8Array(await blob.arrayBuffer()))
    } catch (error) {
      toast.error('Could not save that screenshot', error instanceof Error ? error.message : String(error))
    }
  }, [chapter, engineChapterId, incognito, mangaId, pageLabel, scrub.page])

  const [bookmarked, setBookmarked] = useState(false)
  /** The chapter this reader session queued for download, so its button can show the check. */
  const [queuedFor, setQueuedFor] = useState<number | null>(null)
  const [busyAction, setBusyAction] = useState<'download' | 'bookmark' | null>(null)
  useEffect(() => {
    let active = true
    // A chapter change is an explicit reset of the reading surface, not a render-driven reaction.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBookmarked(false)
    if (engineChapterId === null) return
    void window.api.readerBookmarkState(engineChapterId).then((result) => {
      if (active && result.ok) setBookmarked(result.data)
    })
    return () => {
      active = false
    }
  }, [engineChapterId])

  const toggleBookmark = useCallback(async (): Promise<void> => {
    if (engineChapterId === null || busyAction !== null) return
    setBusyAction('bookmark')
    const next = !bookmarked
    try {
      const result = await window.api.readerBookmarkSet(engineChapterId, next)
      if (!result.ok) toast.error('Could not change the bookmark', result.error.message)
      else {
        setBookmarked(next)
        toast.success(next ? 'Bookmark added' : 'Bookmark removed')
        // The Library's Bookmarked row and this title's chapter chip read their own queries;
        // without invalidating them the toggle only showed after a full reload.
        queryClient.invalidateQueries({ queryKey: ['library', 'bookmarked'] })
        queryClient.invalidateQueries({ queryKey: ['details', mangaId] })
      }
    } finally {
      setBusyAction(null)
    }
  }, [bookmarked, busyAction, engineChapterId, mangaId, queryClient])

  /** A new chapter starts at the top with its bar visible, however the last one ended. */
  useEffect(() => {
    // A chapter change is an explicit reset of the reading surface, not a render-driven reaction.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    revealChrome()
    lastScrollTopRef.current = 0
    lockedPageRef.current = null
  }, [engineChapterId, revealChrome])

  /**
   * FR-RDR-37: the slim chapter list Details carries, or the same Details query when the reader
   * was opened from somewhere else. Failures leave both arrows disabled with an explanation.
   */
  const routeChapters = routeState?.chapters ?? null
  const [fetchedChapters, setFetchedChapters] = useState<readonly ChapterRef[] | null>(null)
  const [chaptersUnavailable, setChaptersUnavailable] = useState(false)
  const api = typeof window === 'undefined' ? undefined : window.api
  useEffect(() => {
    const needChapters = routeChapters === null || routeChapters.length === 0
    // One Details query answers both questions; skip it when Details already carried both.
    if (!needChapters && routeGenres !== null) return
    if (!api || !engineReady || !Number.isSafeInteger(mangaId) || mangaId <= 0) return
    let cancelled = false
    void api
      .discoveryDetails(mangaId)
      .then((result) => {
        if (cancelled) return
        if (result.ok) {
          setFetchedGenres({
            mangaId,
            genres: result.data.manga.genre,
            // Discovered rather than passed: this is what makes a stateless route key the same way
            // as one that came from Details.
            sourceId: result.data.manga.source?.id ?? ''
          })
          if (!needChapters) return
          setFetchedChapters(
            result.data.chapters.map((entry) => ({
              id: entry.id,
              number: entry.chapterNumber,
              name: entry.name,
              isDownloaded: entry.isDownloaded
            }))
          )
        } else if (needChapters) {
          setChaptersUnavailable(true)
        }
      })
      .catch(() => {
        if (!cancelled && needChapters) setChaptersUnavailable(true)
      })
    return () => {
      cancelled = true
    }
  }, [api, routeChapters, routeGenres, engineReady, mangaId])
  const chapterList: readonly ChapterRef[] = useMemo(
    () =>
      routeChapters !== null && routeChapters.length > 0 ? routeChapters : (fetchedChapters ?? []),
    [routeChapters, fetchedChapters]
  )
  const targets = useMemo(
    () => chapterTargets(chapterList, engineChapterId),
    [chapterList, engineChapterId]
  )
  const chapterStored = chapterList.find((c) => c.id === engineChapterId)?.isDownloaded === true
  const chapterQueuedHere = queuedFor !== null && queuedFor === engineChapterId && !chapterStored
  const chapterDownloaded = chapterStored || chapterQueuedHere

  const downloadChapter = useCallback(async (): Promise<void> => {
    if (engineChapterId === null || busyAction !== null) return
    if (chapterDownloaded) {
      toast.info(chapterStored ? 'Already downloaded' : 'Already queued for download')
      return
    }
    setBusyAction('download')
    try {
      const result = await window.api.downloadsEnqueue(engineChapterId)
      if (!result.ok) toast.error('Could not queue that chapter', result.error.message)
      else {
        setQueuedFor(engineChapterId)
        toast.success('Queued for download', chapter?.chapterLabel ?? 'Chapter')
      }
    } finally {
      setBusyAction(null)
    }
  }, [busyAction, chapter, chapterDownloaded, chapterStored, engineChapterId])
  /**
   * Open the picker at the chapter being read, not at Chapter 1. A 430-chapter title otherwise
   * opens a list of the first fifteen entries with its "Reading" row hundreds below the fold, so
   * the picker says nothing about where you are. `scrollTop` is written directly: `scrollIntoView`
   * would also scroll the page behind the popover.
   *
   * `chapterList.length` is a dependency because the popover only exists once there are rows: a
   * deep link can open the flag before the list arrives.
   */
  useEffect(() => {
    if (!chapterMenuOpen) return
    const menu = chapterMenuRef.current
    if (menu === null) return
    const row = menu.querySelector<HTMLElement>('[aria-current="true"]')
    if (row === null) return
    menu.scrollTop = Math.max(0, row.offsetTop - menu.clientHeight / 2 + row.clientHeight / 2)
  }, [chapterMenuOpen, chapterList.length])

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
        chapterLabel:
          routeState?.chapterName ??
          (routeState?.chapterNumber != null ? `Ch ${routeState.chapterNumber}` : 'Chapter'),
        pages: result.data.pages.map((url) => ({ url, ...GUESS_PAGE })),
        source: 'engine'
      }
      chapterRef.current = next
      progressRef.current = {
        chapterId: engineChapterId,
        totalPages: next.pages.length,
        sourceId,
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
  }, [engineChapterId, reloadKey, routeState, sourceId, fixture, engineReady])

  // If the engine restarts while the reader is on the error screen, retry once it is back.
  const wasEngineReady = useRef(engineReady)
  useEffect(() => {
    if (engineReady && !wasEngineReady.current && loadState === 'error') {
      setReloadKey((current) => current + 1)
    }
    wasEngineReady.current = engineReady
  }, [engineReady, loadState])

  /**
   * FR-RDR-48: the chapter loader is a two-step clock, not a spinner that lies. Nothing shows for
   * 300 ms (a fast open is not a loading state), then the mark and "Opening chapter…", and at 15 s
   * the copy admits the wait and offers Retry. A retry restarts the clock through `reloadKey`.
   */
  useEffect(() => {
    if (loadState !== 'loading') {
      /* eslint-disable-next-line react-hooks/set-state-in-effect -- the chapter answered */
      setOpenStage('hidden')
      return
    }
    const opening = window.setTimeout(() => setOpenStage('opening'), CHAPTER_OPEN_DELAY_MS)
    const slow = window.setTimeout(() => setOpenStage('slow'), CHAPTER_OPEN_SLOW_MS)
    return () => {
      window.clearTimeout(opening)
      window.clearTimeout(slow)
    }
  }, [loadState, engineChapterId, reloadKey])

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

  /**
   * FR-RDR-04: 100 % is the fit itself. Fitting is capped to the page column first, then zoom is
   * applied, so 200 % really doubles the drawn page instead of being clamped back to the column.
   * When that overflows, the strip scroller can pan horizontally (the column is `width: max`).
   */
  const barPx = focusMode ? 0 : BAR_PX
  const pageAreaHeight = Math.max(1, viewport.height - barPx)

  const display = useMemo<readonly PageSize[]>(() => {
    if (!chapter || viewport.width <= 0) return []
    const cap = Math.max(1, Math.round((viewport.width * maxPageWidth) / 100))
    const pages = chapter.pages
    /**
     * The strip shares one column across the chapter, and the fit decides that column: Width fills
     * it, Height shows the reference page's whole height, 1:1 uses its own pixel width. The
     * reference is the first page after the title, so the cover cannot decide how the chapter
     * reads; page 1 itself keeps its chosen fit.
     */
    const reference = pages.length > 1 ? pages[1] : pages[0]
    const column = reference
      ? stripColumnWidth({
          fit,
          page: { width: reference.width, height: reference.height },
          viewport: { width: cap, height: pageAreaHeight },
          cap
        })
      : cap
    return pages.map((page, index) => {
      if (paged) {
        // One whole page per slot, sized by the same fit as the strip; above 100 % the page
        // outgrows its slot, which the slot and the scroller grow to allow.
        return pagedSize({
          fit,
          zoom,
          page: { width: page.width, height: page.height },
          viewport: { width: cap, height: pageAreaHeight }
        })
      }
      /**
       * Page 1 is the title page and keeps the chosen fit, so a cover is not stretched with the
       * chapter. Every later page shares the column width, which is what keeps a narrow scan and
       * a wide scan from reading as two different sizes.
       */
      if (index > 0) {
        return stripPageSize({ width: page.width, height: page.height }, column, zoom)
      }
      const base = displaySize({
        fit,
        zoom: DEFAULT_ZOOM,
        page: { width: page.width, height: page.height },
        viewport: { width: cap, height: pageAreaHeight }
      })
      const fitted =
        base.width <= cap
          ? base
          : {
              width: cap,
              height: Math.max(1, Math.round(base.height * (cap / base.width)))
            }
      const factor = clampZoom(zoom)
      return {
        width: Math.max(1, Math.round(fitted.width * factor)),
        height: Math.max(1, Math.round(fitted.height * factor))
      }
    })
  }, [
    chapter,
    viewport,
    fit,
    zoom,
    maxPageWidth,
    paged,
    pageAreaHeight
  ])

  /**
   * Paged Width / 1:1 can draw a page taller than the slot area; that page needs the scroller to
   * pan, otherwise its lower half is unreachable. Fit Height always contains the whole page.
   */
  const pagedPan =
    paged &&
    display.some(
      (size) => size.height > pageAreaHeight + 1 || size.width > viewport.width + 1
    )

  const gapPx = stripGaps && !paged ? 24 : 0

  const spans = useMemo<PageSpan[]>(() => {
    if (display.length === 0) return []
    const result: PageSpan[] = []
    if (paged) {
      // One page per slot. At 100 % the slot is exactly one viewport, so the page-turn maths is
      // unchanged; above 100 % the slot grows to the page so every pixel can be panned to.
      let top = barPx
      for (let index = 0; index < display.length; index++) {
        const size = display[index]
        if (!size) continue
        const slot = Math.max(pageAreaHeight, size.height)
        result.push({ index: index + 1, start: top, end: top + slot })
        top += slot
      }
      return result
    }
    let top = barPx
    for (let index = 0; index < display.length; index++) {
      const size = display[index]
      if (!size) continue
      result.push({ index: index + 1, start: top, end: top + size.height })
      top += size.height + gapPx
    }
    return result
  }, [display, paged, pageAreaHeight, gapPx, barPx])

  useLayoutEffect(() => {
    spansRef.current = spans
  }, [spans])

  const contentWidth = useMemo(() => {
    if (display.length === 0) return viewport.width
    return Math.max(viewport.width, ...display.map((size) => size.width))
  }, [display, viewport.width])

  const chaptersEnd = spans[spans.length - 1]?.end ?? barPx
  const totalHeight = chapter
    ? paged
      ? chaptersEnd + pageAreaHeight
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
    // D-64: auto-scroll is vertical-strip only; paged modes are manual (Space is left to the browser).
    // The effective view, not the global setting: a title saved as paged stays manual even when
    // the app-wide default is a strip.
    enabled: view.mode === 'webtoon' && loadState === 'ready' && chapter !== null,
    pageReady,
    initialSpeedStep: autoScrollSpeed,
    onSpeedChange: persistAutoScrollSpeed
  })

  /**
   * FR-RDR-24 / FR-STAT-04/05: the reader's events and its reading-time clock. The keys are the
   * ones `settings.json` already uses for progress, so `events.manga_key` joins history rows.
   */
  const readingMangaKey =
    Number.isSafeInteger(mangaId) && mangaId > 0 ? lastKey(sourceId, mangaId) : null
  const readingChapterKey =
    readingMangaKey !== null && engineChapterId !== null
      ? progressChapterKey(sourceId, mangaId, engineChapterId)
      : null
  const { markChapterRead } = useReadingLog({
    mangaKey: readingMangaKey,
    chapterKey: readingChapterKey,
    incognito,
    readable: loadState === 'ready' && chapter !== null,
    autoScrollRunning: auto.moving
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

  // FR-RDR-11: the speed slider lives in the gear drawer only; the bar keeps its chrome minimal.

  const computeWindow = useCallback(() => {
    const el = scrollerRef.current
    if (!el || spans.length === 0) return
    const active = paged ? pageAtScroll(spans, el.scrollTop) : null
    const next = planPageWindow(
      spans,
      el.scrollTop,
      el.scrollTop + el.clientHeight,
      { preloadPages: DEFAULT_PRELOAD_PAGES },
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
  }, [spans, paged])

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
    // FR-LIB-08: incognito restores nothing. The chapter opens at its first page, the stored
    // position is left exactly as it was, and nothing about this session is written back.
    if (incognito) {
      restoredForRef.current = engineChapterId
      return
    }
    // A deep link can mount before `settings.json` finished loading; try again next render.
    if (!useSettings.getState().loaded) return
    restoredForRef.current = engineChapterId
    const saved = restoreProgress(
      useSettings.getState().reading,
      sourceId,
      mangaId,
      engineChapterId
    )
    if (saved === null) return
    const span = spans[Math.min(saved.pageIndex, spans.length) - 1]
    if (!span) return
    el.scrollTop = span.start
    el.scrollLeft = 0
    computeWindow()
  }, [
    loadState,
    chapter,
    engineChapterId,
    spans,
    mangaId,
    sourceId,
    incognito,
    computeWindow
  ])

  /**
   * FR-REC: save display info with the progress so Recent renders rows with no engine lookup.
   * Display fields come from the navigate state Details carried (title/cover/sourceName are
   * absent on deep links and reloads, so a missing field keeps whatever is already stored).
   */
  const saveCurrentPage = useCallback(() => {
    // FR-LIB-08 / DAT-02: incognito writes no progress, so no Recent row and no statistics row
    // can appear from it. Checked live, not from a closure: the chip can flip mid-chapter.
    if (useSettings.getState().incognito) return
    const target = progressRef.current
    if (target === null) return
    // FR-RDR-25: wait for the resume decision before writing anything. Pages lay out only after
    // the chapter's images arrive, so a mount-time save would stamp page 1 over the saved page
    // and the restore effect would then "restore" to it. `restoredForRef` is set once per
    // chapter, immediately before the saved position is applied (or when there is none).
    if (restoredForRef.current !== target.chapterId) return
    if (!Number.isFinite(mangaId) || mangaId <= 0) return
    const page = pageRef.current
    if (page < 1 || page > target.totalPages) return
    const key = `${target.chapterId}:${page}`
    if (savedFiredRef.current === key) return
    savedFiredRef.current = key
    let nextChapterId: number | undefined
    let nextChapterLabel: string | undefined
    if (page >= target.totalPages) {
      // The chapter is finished: store the next unread chapter so Recent can offer
      // "Continue Ch N+1" without fetching the chapter list.
      const ordered = orderChapters(chapterList)
      const index = ordered.findIndex((chapter) => chapter.id === target.chapterId)
      const next = index >= 0 ? ordered[index + 1] : undefined
      if (next !== undefined) {
        nextChapterId = next.id
        nextChapterLabel = chapterLabel(next)
      }
    }
    void saveReading({
      sourceId: target.sourceId,
      mangaId,
      chapterId: target.chapterId,
      chapterNumber: target.chapterNumber,
      chapterName: routeState?.chapterName,
      pageIndex: page,
      totalPages: target.totalPages,
      title: routeState?.mangaTitle,
      coverPath: routeState?.coverPath,
      sourceName: routeState?.sourceName,
      ...(page >= target.totalPages ? { nextChapterId, nextChapterLabel } : {})
    })
  }, [mangaId, saveReading, chapterList, routeState?.chapterName, routeState?.coverPath, routeState?.mangaTitle, routeState?.sourceName])

  // Save on page change, on a 500 ms debounce: a fast scroll through ten pages is one write,
  // not ten rewrites of `settings.json`.
  useEffect(() => {
    const page = Number(pageLabel)
    if (!Number.isInteger(page) || page < 1) return
    pageRef.current = page
    const target = progressRef.current
    if (target === null || loadState !== 'ready') return
    // Incognito: no finish mark either. The page still turns; nothing is recorded.
    if (incognito) return
    if (page >= target.totalPages) {
      // Reaching the last page finishes the chapter: keep the row marked read, stop resuming.
      if (savedFiredRef.current !== `${target.chapterId}:done`) {
        savedFiredRef.current = `${target.chapterId}:done`
        void finishReading(target.sourceId, mangaId, target.chapterId)
        markChapterRead()
      }
      return
    }
    const timer = window.setTimeout(saveCurrentPage, 500)
    return () => window.clearTimeout(timer)
  }, [pageLabel, loadState, mangaId, incognito, finishReading, saveCurrentPage, markChapterRead])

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
      ? (spans[Math.max(1, anchor.page) - 1]?.start ?? 0)
      : anchor.page === 1 && anchor.fraction === 0
        ? 0
        : scrollForAnchor(spans, anchor)
    computeWindow()
  }, [spans, computeWindow, paged])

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
      const scroller = scrollerRef.current
      if (paged && scroller !== null && spansRef.current.length > 0) {
        // Establish the lock from where the reader was, not from a scrollbar jump — otherwise a
        // big drag would pick its destination page and silently move the reader there.
        if (lockedPageRef.current === null) {
          lockedPageRef.current = pageAtScroll(spansRef.current, lastScrollTopRef.current)
        }
        const span = spansRef.current.find((entry) => entry.index === lockedPageRef.current)
        if (span) {
          const clamped = clampToSpan(span, scroller.scrollTop, scroller.clientHeight)
          if (clamped !== scroller.scrollTop) {
            // The page is locked. Tell the reader once per gesture that the edge is the limit;
            // turning pages is the left/right buttons (or their arrow-key equivalents).
            if (clamped < scroller.scrollTop) showPageEdgeHint()
            scroller.scrollTop = clamped
          }
        }
      }
      // FR-RDR-37: the same scroll tick drives the page window and the chrome decision, so the
      // fade never lags the position by a frame. No layout value is changed — only opacity.
      const scrollTop = scrollerRef.current?.scrollTop ?? 0
      const delta = scrollTop - lastScrollTopRef.current
      lastScrollTopRef.current = scrollTop
      downTravelRef.current = delta > 0 ? downTravelRef.current + delta : delta
      const busy =
        fitOpen || chapterMenuOpen || pageJumpOpen || settingsOpen || loadState !== 'ready'
      const decision = autoHideDecision({
        mode: topBarMode,
        scrollTop,
        downTravel: downTravelRef.current,
        pointerY: pointerYRef.current,
        busy,
        autoMoving: auto.moving,
        focusMode,
        pageTurns: forwardTurnsRef.current
      })
      if (decision === 'show') {
        revealChrome()
      } else if (decision === 'hide') {
        // `delta > 0` is the reader actually scrolling down this frame, which earns the 200 ms
        // hide; a page turn (no delta) keeps the idle delay.
        armHideTimer(autoHideDelay(delta > 0))
      }
    })
  }, [
    armHideTimer,
    computeWindow,
    paged,
    revealChrome,
    showPageEdgeHint,
    topBarMode,
    auto.moving,
    focusMode,
    fitOpen,
    chapterMenuOpen,
    pageJumpOpen,
    settingsOpen,
    loadState
  ])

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
  const handlePageLoad = useCallback(
    (index: number, event: SyntheticEvent<HTMLImageElement>) => {
      const image = event.currentTarget
      /**
       * FR-RDR-31: the slot answered, so the ring goes even if the natural size turns out
       * unusable. The key is the chapter's own page URL (never the possibly cache-busted `src`),
       * because `pageReady` matches on that same URL.
       */
      const url = chapterRef.current?.pages[index]?.url ?? image.getAttribute('src') ?? ''
      updatePageLoads((map) => pageLoadMark(map, url, 'loaded', performance.now()))
      const width = image.naturalWidth
      const height = image.naturalHeight
      if (!(width > 0) || !(height > 0)) return
      setLoadedUrls((prev) => {
        if (!url || prev.has(url)) return prev
        const next = new Set(prev)
        next.add(url)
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
    },
    [updatePageLoads]
  )

  /**
   * FR-RDR-31: a page that never answers — the connection hangs without failing the request —
   * is automatically retried once after 15 s. Only then does its Retry tile appear. One timer,
   * armed for the earliest deadline still waiting; a page that already answered has no deadline,
   * so a loaded page can never re-open.
   */
  useEffect(() => {
    const due = nextStallDeadline(pageLoads, PAGE_RETRY_DELAY_MS)
    if (due === null) return
    const timer = window.setTimeout(() => {
      updatePageLoads((map) => {
        const now = performance.now()
        const url = stalledPage(map, now)
        if (url === null) return map
        return pageLoadAutoRetry(map, url, now, 'stall') ?? pageLoadMark(map, url, 'failed', now)
      })
    }, Math.max(0, due - performance.now()))
    return () => window.clearTimeout(timer)
  }, [pageLoads, updatePageLoads])

  const changeLayout = useCallback(
    (next: { fit?: FitMode; zoom?: number }) => {
      const el = scrollerRef.current
      if (el && spansRef.current.length > 0) {
        pendingAnchorRef.current = captureScrollAnchor(spansRef.current, el.scrollTop)
      }
      if (next.fit !== undefined) {
        setFit(next.fit)
        // Both halves of the pair are remembered now (FR-RDR-36, owner 2026-12-02).
        void setReader({ fit: next.fit })
      }
      if (next.zoom !== undefined) {
        // One write path for every zoom control (stepper, Ctrl+wheel, keys, reset), so the stored
        // value can never disagree with what the page is drawn at.
        const value = clampZoom(next.zoom)
        setZoom(value)
        void setReader({ zoom: value })
      }
    },
    [setReader]
  )


  /**
   * FR-RDR-43: narrowing the column re-flows every span, so preserve the page + fraction exactly
   * like a fit/zoom change — the span list is read through the same helper there.
   */
  const changeMaxPageWidth = useCallback(
    (value: number) => {
      const el = scrollerRef.current
      if (el && spansRef.current.length > 0) {
        const pagedPage = pageAtScroll(spansRef.current, el.scrollTop)
        pendingAnchorRef.current = paged
          ? { page: pagedPage, fraction: 0 }
          : captureScrollAnchor(spansRef.current, el.scrollTop)
      }
      void setReader({ maxPageWidth: value })
    },
    [paged, setReader]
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
        // Read the page from the scroll position, not the label state: two turns in quick
        // succession (wheel, keys) would otherwise both start from the same stale label.
        const current =
          spans.length > 0 ? pageAtScroll(spans, el.scrollTop) : Number(pageLabel) || 1
        const target = pageAfter(current, spans.length, action === 'next' ? 'next' : 'prev')
        if (target === current) return
        const targetSpan = spans[target - 1]
        if (!targetSpan) return
        lockedPageRef.current = target
        el.scrollTop = targetSpan.start
        // A zoomed page can be panned sideways; the next page starts at its left edge.
        el.scrollLeft = 0
        computeWindow()
        // FR-RDR-37: a page turn is reading progress even when the fitted page cannot scroll —
        // this is the LTR/RTL case where auto-hide used to never arm itself.
        if (action === 'next') {
          forwardTurnsRef.current += 1
          armHideTimer()
        } else {
          revealChrome()
        }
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
    [auto, paged, pageLabel, spans, computeWindow, armHideTimer, revealChrome]
  )

  /**
   * Jump straight to a page number. Same span scroll as a page turn, clamped to the chapter, so
   * the counter, the anchor and a zoomed page's left edge all agree afterwards.
   */
  const jumpToPage = useCallback(
    (page: number) => {
      const el = scrollerRef.current
      if (!el || spans.length === 0 || !Number.isFinite(page)) return
      const target = Math.min(Math.max(1, Math.trunc(page)), spans.length)
      const span = spans[target - 1]
      if (!span) return
      lockedPageRef.current = target
      auto.pause('key')
      el.scrollTop = span.start
      el.scrollLeft = 0
      computeWindow()
    },
    [auto, spans, computeWindow]
  )

  /**
   * FR-RDR-42: paged click zones — the left and right thirds turn the page by action (so RTL
   * flips them), the middle third toggles the gear drawer, the only control surface that exists
   * today. The handler sits on the scroller rather than on an overlay so a broken page's Retry
   * button and the end-of-chapter card keep their own clicks (`button, a` are ignored).
   */
  const handlePageClick = useCallback(
    (event: ReactMouseEvent<HTMLDivElement>) => {
      if (!paged || !clickZones || loadState !== 'ready') return
      const target = event.target as HTMLElement
      if (target.closest('button, a, input, [data-zone-ignore]')) return
      const el = scrollerRef.current
      if (el === null) return
      const rect = el.getBoundingClientRect()
      if (rect.width <= 0) return
      const zone = clickZoneFor((event.clientX - rect.left) / rect.width)
      if (zone === 'middle') {
        // A center tap never opens the drawer: in auto-hide it toggles the chrome (below), and in
        // Always visible it does nothing. The gear button is the only way to open settings.
        clearMiddleClickTimer()
        return
      }
      navigatePage(actionForSide(zone, view.direction) === 'next' ? 'next' : 'previous')
    },
    [paged, clickZones, loadState, navigatePage, view.direction, clearMiddleClickTimer]
  )

  /**
   * Double-clicking the middle third toggles cinema mode in both layouts: windowed enters full
   * screen, full screen (or the focus fallback) leaves it and restores the bar. The paged middle
   * click's deferred drawer toggle is cancelled here, so the drawer never flashes on the way in.
   */
  const handlePageDoubleClick = useCallback(
    (event: ReactMouseEvent<HTMLDivElement>) => {
      const target = event.target as HTMLElement
      if (target.closest('button, a, input, textarea, select, [data-zone-ignore]')) return
      const el = scrollerRef.current
      if (el === null) return
      const rect = el.getBoundingClientRect()
      if (rect.width <= 0) return
      if (clickZoneFor((event.clientX - rect.left) / rect.width) !== 'middle') return
      clearMiddleClickTimer()
      event.preventDefault()
      // FR-RDR-37: auto-hide owns visibility; the middle double-click's cinema role belongs only
      // to Always visible mode, where F and the button are also available.
      if (topBarMode === 'auto') return
      if (document.fullscreenElement !== null || fullscreen) leaveFullscreen()
      else toggleFullscreen()
    },
    [clearMiddleClickTimer, fullscreen, leaveFullscreen, toggleFullscreen, topBarMode]
  )

  /**
   * FR-RDR-37: in auto-hide a single tap on the middle third toggles the chrome — one tap hides,
   * the next reveals. `tapStartRef` rejects drags (pan / auto-scroll) so only a deliberate tap
   * counts. Paged modes keep their existing thirds and never reach this branch.
   */
  const handleCenterTap = useCallback(
    (event: ReactMouseEvent<HTMLDivElement>) => {
      if (topBarMode !== 'auto' || loadState !== 'ready' || focusMode) return
      const target = event.target as HTMLElement
      if (target.closest('button, a, input, textarea, select, [data-zone-ignore]')) return
      const start = tapStartRef.current
      tapStartRef.current = null
      if (
        start === null ||
        Date.now() - start.t > 400 ||
        Math.abs(event.clientX - start.x) > 8 ||
        Math.abs(event.clientY - start.y) > 8
      ) {
        return
      }
      const el = scrollerRef.current
      if (el === null) return
      const rect = el.getBoundingClientRect()
      if (rect.width <= 0 || clickZoneFor((event.clientX - rect.left) / rect.width) !== 'middle') {
        return
      }
      event.preventDefault()
      if (chromeVisibleRef.current) {
        clearHideTimer()
        chromeVisibleRef.current = false
        setChromeVisible(false)
      } else {
        revealChrome()
      }
    },
    [topBarMode, loadState, focusMode, clearHideTimer, revealChrome]
  )

  const handleScrollerPointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    tapStartRef.current = { x: event.clientX, y: event.clientY, t: Date.now() }
  }, [])

  const handleScrollerClick = useCallback(
    (event: ReactMouseEvent<HTMLDivElement>) => {
      // The click that dismissed the chapter picker only dismisses it: on the same click it must
      // not also turn a page or toggle the chrome, or the page moves under the pointer.
      if (chapterMenuOpen) return
      handlePageClick(event)
      handleCenterTap(event)
    },
    [chapterMenuOpen, handlePageClick, handleCenterTap]
  )

  /**
   * Every Back action in the reader returns to the manga's details page, not to the previous
   * chapter. Chapter changes replace the history entry, and this is the explicit destination for
   * an old entry, a deep link or a Back pressed after scrolling several chapters.
   */
  const backToDetails = useCallback(() => {
    if (Number.isSafeInteger(mangaId) && mangaId > 0) navigate(`/manga/${mangaId}`)
    else navigate(-1)
  }, [navigate, mangaId])

  /**
   * FR-RDR-37: the one chapter transition. The end card and both arrows call this, so route
   * state, progress and the URL cannot drift apart. Zoom is a remembered preference, so opening
   * the next chapter keeps it (owner, 2026-12-02).
   * `replace` keeps the history clean: chapter 2 → 3 → 10 must not leave nine entries behind the
   * reader, or Back walks the chapters instead of leaving the book.
   */
  const openChapter = useCallback(
    (target: ChapterRef) => {
      auto.pause('key')
      saveCurrentPage()
      navigate(`/read/${mangaId}?chapter=${target.id}`, {
        replace: true,
        state: {
          mangaTitle: chapterRef.current?.mangaTitle ?? routeState?.mangaTitle,
          chapterName: target.name,
          sourceId,
          chapterNumber: target.number,
          // FR-RDR-41: keep the genre default stable from chapter to chapter within a title.
          genres: mangaGenres ?? undefined,
          chapters: chapterList
        }
      })
    },
    [auto, saveCurrentPage, navigate, mangaId, sourceId, routeState, chapterList, mangaGenres]
  )

  /** FR-RDR-04: Ctrl+0 returns to a fresh view — fit width at 100 %, not the previous layout. */
  const resetView = useCallback(() => {
    changeLayout({ fit: 'width', zoom: DEFAULT_ZOOM })
  }, [changeLayout])

  /**
   * FR-RDR-33/35/36: every view change — a drawer pick or a reset — captures the page + fraction
   * while the outgoing layout is still in the DOM, pauses a running strip scroll, and writes the
   * per-title map. The app-wide view is never written from the reader: Settings owns the default,
   * and a title's choice must not leak out to every other title.
   */
  const applyView = useCallback(
    (next: ReaderView, perTitleNext: Record<string, ReaderTitleView>) => {
      /**
       * FR-RDR-33: a mode/gap switch is a layout change, not a scroll. Capture the page + fraction
       * here, while the outgoing layout is still in the DOM and its scrollTop is valid; the anchor
       * effect places the reader on the same spot once the incoming spans exist. Capturing in an
       * effect cleanup is too late: the new layout has already clamped scrollTop to page 1.
       */
      const el = scrollerRef.current
      if (el && spansRef.current.length > 0) {
        /**
         * Paged slots start at the bar offset and grow past one viewport when zoomed; the span
         * list already answers which page contains the current offset. The strip keeps the
         * geometric page + fraction, where the anchor effect uses both.
         */
        const pagedPage = pageAtScroll(spansRef.current, el.scrollTop)
        pendingAnchorRef.current = paged
          ? { page: pagedPage, fraction: 0 }
          : captureScrollAnchor(spansRef.current, el.scrollTop)
      }
      if (next.mode === 'paged') auto.pause('key')
      void setReader({ perTitle: perTitleNext })
    },
    [auto, setReader, paged]
  )

  /**
   * FR-RDR-35: the choice belongs to this title only. A Manhwa opened later still starts in the
   * strip even though this comic was switched to paged, and the app-wide default never moves.
   */
  const changeView = useCallback(
    (option: ViewOption) => {
      const next = viewForOption(option)
      applyView(next, { ...perTitle, [titleKey]: next })
    },
    [applyView, perTitle, titleKey]
  )

  /**
   * FR-RDR-41 / item G: "Reset to default" forgets this title's saved choice. The effective view
   * then falls through to the genre default, else the app-wide view, derived on the next render —
   * so the only write is the map without this title.
   */
  const resetTitleView = useCallback(() => {
    const rest = { ...perTitle }
    delete rest[titleKey]
    applyView(resolveTitleView(null, mangaGenres, globalView).view, rest)
  }, [applyView, globalView, mangaGenres, perTitle, titleKey])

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
      if (event.ctrlKey) {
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
        return
      }
      // FR-RDR-71: a plain wheel turns one page in a paged mode, and the same gesture scrolls
      // the strip. A page taller than the window pans first, then turns at the edge.
      if (!paged) return
      const action = wheelAction({
        deltaX: event.deltaX,
        deltaY: event.deltaY,
        direction: view.direction
      })
      if (action === null) return
      const span = spansRef.current.find((entry) => entry.index === lockedPageRef.current)
      const atTop = span ? el.scrollTop <= span.start + 1 : el.scrollTop <= 1
      const atBottom = span
        ? el.scrollTop + el.clientHeight >= span.end - 1
        : el.scrollTop + el.clientHeight >= el.scrollHeight - 1
      if (action === 'next' && !atBottom) return
      if (action === 'previous' && !atTop) return
      const now = performance.now()
      event.preventDefault()
      if (wheelPageAtRef.current !== null && now - wheelPageAtRef.current < WHEEL_PAGE_THROTTLE_MS) {
        return
      }
      wheelPageAtRef.current = now
      navigatePage(action)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomBy, paged, view.direction, navigatePage])

  // FR-RDR-32 (Esc) and FR-RDR-04 (Ctrl + / - / 0).
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        // Chrome layers close first: chapter picker, fit menu, gear, then focus mode, then leave.
        if (chapterMenuOpen) {
          setChapterMenuOpen(false)
          // Esc closed a layer, as it would in Settings; put focus back where it came from.
          document.querySelector<HTMLElement>('[data-testid="reader-chapter-menu-button"]')?.focus()
          return
        }
        if (fitOpen) {
          setFitOpen(false)
          return
        }
        if (settingsOpen) {
          setSettingsOpen(false)
          return
        }
        if (focusMode) {
          // Esc is also the browser's own fullscreen exit; be explicit so the bar comes back
          // even when the keydown never reaches this handler.
          leaveFullscreen()
          return
        }
        backToDetails()
        return
      }
      // FR-RDR-37: `F` is the cinema shortcut of Always visible mode. Auto-hide owns visibility
      // through scroll / center tap in a normal window, so F does nothing there.
      if (
        (event.key === 'f' || event.key === 'F') &&
        !settingsOpen &&
        topBarMode === 'always' &&
        !(event.ctrlKey || event.metaKey || event.altKey)
      ) {
        event.preventDefault()
        toggleFullscreen()
        return
      }
      // Page keys follow the mode: paged flips ←/→ with the reading direction, while the
      // vertical strip moves one viewport with ↑/↓ (FR-RDR-37).
      if (
        !settingsOpen &&
        (event.key === 'ArrowLeft' ||
          event.key === 'ArrowRight' ||
          event.key === 'ArrowUp' ||
          event.key === 'ArrowDown') &&
        !(event.ctrlKey || event.metaKey || event.altKey)
      ) {
        if (paged) {
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            const nav = navigationFor(view)
            event.preventDefault()
            navigatePage(event.key === 'ArrowLeft' ? nav.left : nav.right)
          }
          return
        }
        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          event.preventDefault()
          navigatePage(event.key === 'ArrowUp' ? 'previous' : 'next')
        }
        return
      }
      // `[` / `]` tune auto-scroll speed whether it is running or paused (strip only).
      if (!settingsOpen && (event.key === '[' || event.key === ']')) {
        event.preventDefault()
        auto.setSpeed(shiftSpeedStep(auto.speedStep, event.key === ']' ? 1 : -1))
        return
      }
      // `P` / `N` move between chapters; the global map uses Ctrl only, so no clash.
      if (
        !settingsOpen &&
        (event.key === 'p' || event.key === 'P' || event.key === 'n' || event.key === 'N') &&
        !(event.ctrlKey || event.metaKey || event.altKey)
      ) {
        const target = event.key === 'p' || event.key === 'P' ? targets.previous : targets.next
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
  }, [
    backToDetails,
    zoomBy,
    resetView,
    settingsOpen,
    view,
    paged,
    navigatePage,
    targets,
    openChapter,
    fitOpen,
    chapterMenuOpen,
    focusMode,
    topBarMode,
    toggleFullscreen,
    leaveFullscreen,
    auto
  ])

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
   * FR-RDR-48: the header never shows a request id, and it never says "Loading" — the centre owns
   * that. Before the chapter resolves it shows the name Details carried, or nothing at all.
   */
  const subtitle = chapter !== null
    ? `${chapter.chapterLabel}${
        chapter.source === 'engine' ? ` · ${pageCount} pages` : ' · fixture pages'
      }`
    : (routeState?.chapterName ?? null)

  /**
   * The shared classifier decides whether this chapter failure is the network or the site. An
   * offline load gets the same panel and artwork as every other screen; anything else keeps the
   * chapter-not-found picture.
   */
  const chapterFailure = loadCause === null ? null : describeFailure(loadCause)

  return (
    <div
      className="relative h-full w-full overflow-hidden bg-bg"
      style={surfaceColor === null ? undefined : { backgroundColor: surfaceColor }}
      data-fit={fit}
      data-zoom={zoom}
      data-background={background}
    >
      <ReaderTourHost ready={loadState === 'ready'} />
      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        onPointerDown={handleScrollerPointerDown}
        onClick={handleScrollerClick}
        onDoubleClick={handlePageDoubleClick}
        className={
          paged && !pagedPan ? 'h-full overflow-hidden' : 'h-full overflow-auto'
        }
        data-testid="reader-scroller"
        data-scroll={paged ? 'locked' : 'free'}
        data-pan={pagedPan ? 'true' : undefined}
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
                onSecondary={backToDetails}
              />
            ) : (
              <ErrorState
                title="We couldn’t open this chapter"
                message="The site didn’t send the pages. Try again, or pick another chapter."
                artwork={{ src: chapterNotFoundArt, width: 900, height: 600 }}
                onRetry={() => setReloadKey((current) => current + 1)}
                secondaryActionLabel="Back to details"
                onSecondary={backToDetails}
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
              const entry = pageLoads[page.url]
              const status = entry?.status ?? (mounted ? 'loading' : null)
              const failed = status === 'failed'
              const waiting = mounted && !failed && status !== 'loaded'
              const online = typeof navigator === 'undefined' || navigator.onLine !== false
              return (
                <div
                  key={page.url}
                  className="absolute left-1/2 -translate-x-1/2 overflow-hidden bg-[#0b0d14]"
                  style={{ top: span.start, width: size.width, height: size.height }}
                  data-page={number}
                  data-mounted={mounted ? 'true' : 'false'}
                  data-load={status ?? 'idle'}
                  aria-busy={waiting}
                >
                  {mounted ? (
                    <img
                      key={`${page.url}#${entry?.attempt ?? 0}`}
                      src={pageLoadSrc(page.url, entry)}
                      width={page.width}
                      height={page.height}
                      alt={`Page ${number}`}
                      className={`h-full w-full object-cover transition-opacity duration-200 ${
                        status === 'loaded' ? 'opacity-100' : 'opacity-0'
                      }`}
                      /*
                        FR-RDR-46: the colour treatment goes on the artwork and nothing else. The
                        slot's number chip, the loading ring and the broken tile stay unfiltered,
                        and `none` leaves `filter` unset rather than writing `none`.
                      */
                      style={pageFilter ? { filter: pageFilter } : undefined}
                      draggable={false}
                      decoding="async"
                      onLoad={(event) => handlePageLoad(index, event)}
                      onError={() =>
                        updatePageLoads((map) => {
                          // FR-RDR-31: one silent automatic retry per failed request; the tile
                          // appears only when that retry fails as well.
                          const now = performance.now()
                          return (
                            pageLoadAutoRetry(map, page.url, now, 'error') ??
                            pageLoadMark(map, page.url, 'failed', now)
                          )
                        })
                      }
                    />
                  ) : null}
                  <span className="pointer-events-none absolute left-2 top-2 rounded bg-black/55 px-2 py-0.5 font-mono text-[11px] text-white/70">
                    {number}
                  </span>
                  {/*
                    FR-RDR-48: the ring sits in the slot, which already has the page's real size,
                    so nothing moves when the image decodes. Reduced motion keeps the number and
                    swaps the sweep for static text.
                  */}
                  {waiting ? (
                    <div
                      className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2"
                      data-testid={`reader-page-loading-${number}`}
                    >
                      <span
                        className="size-7 rounded-full border-2 border-white/25 border-t-white/80 animate-spin motion-reduce:hidden"
                        aria-hidden="true"
                      />
                      <span className="hidden text-[11px] text-text-muted motion-reduce:block">
                        Loading page {number}
                      </span>
                    </div>
                  ) : null}
                  {/*
                    FR-RDR-31: only this slot is broken. The rest of the chapter keeps working and
                    the retry remounts one image — nothing else is refetched or reset.
                  */}
                  {mounted && failed ? (
                    <div
                      className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-4 text-center"
                      data-testid={`reader-page-retry-${number}`}
                    >
                      <p className="text-sm text-text-muted">{pageFailureMessage(number, online)}</p>
                      <button
                        type="button"
                        data-testid={`reader-page-retry-button-${number}`}
                        aria-label={`Retry page ${number}`}
                        onClick={() =>
                          updatePageLoads((map) => pageLoadRetry(map, page.url, performance.now()))
                        }
                        className="chip border border-border px-3 py-1.5 text-sm text-text hover:border-accent"
                      >
                        Retry page {number}
                      </button>
                    </div>
                  ) : null}
                </div>
              )
            })}

            <div
              className="absolute inset-x-0 flex flex-col items-center gap-3 py-10"
              style={{ top: chaptersEnd + PAGE_GAP_PX }}
              data-zone-ignore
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
                onClick={backToDetails}
                className="chip border border-border px-4 py-1.5 text-sm text-text hover:border-accent"
              >
                Back to details
              </button>
            </div>
          </div>
        ) : (
          <div
            className="flex h-full flex-col items-center justify-center gap-3"
            data-testid="reader-chapter-loading"
            data-stage={engineChapterId !== null && !engineReady ? 'boot' : openStage}
          >
            {engineChapterId !== null && !engineReady ? (
              <p className="text-sm text-text-subtle">YomuVerse is still starting up</p>
            ) : openStage === 'opening' || openStage === 'slow' ? (
              <>
                {/*
                  FR-RDR-48: the mark is the whole animation — one CSS pulse on one element, and a
                  static mark under reduced motion. No skeleton, no injected style, no timer.
                */}
                <BookOpen
                  className="size-8 text-accent motion-safe:animate-pulse"
                  aria-hidden="true"
                />
                <p
                  role="status"
                  className="text-sm text-text-muted"
                  data-testid="reader-chapter-loading-copy"
                >
                  {openStage === 'slow' ? 'This is taking longer than usual' : 'Opening chapter…'}
                </p>
                {openStage === 'slow' ? (
                  <button
                    type="button"
                    data-testid="reader-chapter-retry"
                    onClick={() => setReloadKey((current) => current + 1)}
                    className="chip border border-border px-3 py-1.5 text-sm text-text hover:border-accent"
                  >
                    Retry
                  </button>
                ) : null}
              </>
            ) : null}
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

      {/*
        FR-RDR-42: paged modes get two big edge chevrons over the page area — the mouse-only way
        to turn a page. They mean the same thing as the click zones and the arrow keys: turn by
        the page, labelled by side, so RTL flips the glyph. Strips never show them; the whole
        chapter is one continuous scroll there.
      */}
      {paged && loadState === 'ready' && chapter !== null && pageCount > 1 ? (
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 top-16 z-[6] flex items-center justify-between px-3"
          data-testid="reader-edge-chevrons"
        >
          {(['left', 'right'] as const).map((side) => {
            const action = actionForSide(side, view.direction)
            const current = Number(pageLabel) || 1
            const atEdge = action === 'next' ? current >= pageCount : current <= 1
            const label = action === 'next' ? 'Next page' : 'Previous page'
            return (
              <button
                key={side}
                type="button"
                disabled={atEdge}
                aria-disabled={atEdge}
                aria-label={label}
                title={label}
                data-testid={`reader-edge-${side}`}
                onClick={() => navigatePage(action === 'next' ? 'next' : 'previous')}
                className={`pointer-events-auto flex size-12 items-center justify-center rounded-full border border-border/70 text-text shadow-lg transition hover:border-accent hover:text-text active:scale-95 ${
                  atEdge ? 'cursor-not-allowed opacity-35 hover:border-border/70' : ''
                }`}
                style={chromeFillStyle}
              >
                {side === 'left' ? (
                  <ChevronLeft className="size-7" aria-hidden="true" />
                ) : (
                  <ChevronRight className="size-7" aria-hidden="true" />
                )}
              </button>
            )
          })}
        </div>
      ) : null}

      {!focusMode ? (
      <header
        className={`app-drag @container absolute inset-x-0 top-0 z-10 flex items-center gap-3 border-b border-border pl-4 transition-opacity duration-200 motion-reduce:transition-none ${
          chromeVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
        } ${CAPTION_RESERVE_CLASS}`}
        style={{
          ...chromeStyle,
          // Same counter-scale as WindowBar: the native caption strip is TOP_BAR_PX at every UI zoom.
          height: `calc(${BAR_PX}px / var(--ui-zoom, 1))`
        }}
        data-testid="reader-bar"
        data-tour="reader-bar"
        data-chrome-alpha={controlsAlpha}
        data-chrome-visible={chromeVisible}
      >
        <ReaderBarLeft
          title={chapter?.mangaTitle ?? routeState?.mangaTitle ?? 'Reader'}
          subtitle={subtitle}
          incognito={incognito}
          fullscreen={fullscreen}
          onBack={backToDetails}
          onToggleFullscreen={toggleFullscreen}
          hideFullscreen={topBarMode === 'auto'}
          chapterMenuOpen={chapterMenuOpen}
          chapterMenuDisabled={chapterList.length === 0}
          onToggleChapterMenu={() => setChapterMenuOpen((open) => !open)}
          chapterMenu={
            chapterMenuOpen && chapterList.length > 0 ? (
              <div
                ref={chapterMenuRef}
                role="menu"
                data-testid="reader-chapter-menu"
                className="app-no-drag absolute left-0 top-full z-30 mt-1 max-h-[60vh] w-72 overflow-y-auto rounded-card border border-border bg-surface-raised p-1 shadow-xl [scrollbar-width:thin]"
              >
                {chapterList.map((entry) => {
                  const current = entry.id === engineChapterId
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      role="menuitem"
                      data-testid="reader-chapter-row"
                      aria-current={current ? 'true' : undefined}
                      onClick={() => {
                        setChapterMenuOpen(false)
                        if (!current) openChapter(entry)
                      }}
                      className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-hover-tint ${
                        current ? 'bg-active-tint font-semibold text-text' : 'text-text-muted'
                      }`}
                    >
                      <span className="truncate">{chapterLabel(entry)}</span>
                      {current ? (
                        <span className="shrink-0 text-[10px] tracking-wide text-accent uppercase">
                          Reading
                        </span>
                      ) : null}
                    </button>
                  )
                })}
              </div>
            ) : null
          }
        />

        <div
          data-testid="reader-right-tools"
          className="app-no-drag ml-auto flex shrink-0 items-center gap-3"
        >
          {/*
            FR-RDR-53: fit and zoom are the two controls that can leave the bar, because they are
            the ones that run into the centred page group. Download, bookmark and the gear stay.
            The header is the size container and `FIT_ZOOM_LANE_CLASS` is one literal class, so the
            move needs no JS measuring and no re-render — the technique the Full screen label uses.
          */}
          <div
            data-testid="reader-fit-zoom-lane"
            data-tour="reader-fit-zoom"
            className={`app-no-drag flex items-center gap-3 ${FIT_ZOOM_LANE_CLASS}`}
          >
            <ReaderFitMenu
              fit={fit}
              open={fitOpen}
              onToggle={() => setFitOpen((open) => !open)}
              onChange={(next) => {
                changeLayout({ fit: next })
                setFitOpen(false)
              }}
              menuRef={fitMenuRef}
            />

            <ZoomStepper
              zoom={zoom}
              onZoomIn={() => zoomBy(1)}
              onZoomOut={() => zoomBy(-1)}
              onReset={() => changeLayout({ zoom: DEFAULT_ZOOM })}
              testId="reader-zoom"
            />
          </div>

          {/* Reader toolbar: queued download and an engine-owned bookmark on the open chapter. */}
          <ThemedTooltip label={chapterDownloaded ? (chapterStored ? 'Downloaded' : 'Queued for download') : 'Download chapter'} align="end">
            <button
              type="button"
              aria-label={chapterDownloaded ? (chapterStored ? 'Downloaded' : 'Queued for download') : 'Download chapter'}
              data-testid="reader-download"

              onClick={() => void downloadChapter()}
              className={`app-no-drag ${TOOL_ICON_BUTTON}`}
            >
              {chapterDownloaded ? (
                <Check className="size-[18px] text-accent" aria-hidden="true" />
              ) : (
                <Download className="size-[18px]" aria-hidden="true" />
              )}
            </button>
          </ThemedTooltip>
            <ThemedTooltip label={bookmarked ? 'Remove bookmark' : 'Bookmark page'} align="end">
              <button
                type="button"
                aria-label={bookmarked ? 'Remove page bookmark' : 'Bookmark page'}
                data-testid="reader-bookmark"
                onClick={() => void toggleBookmark()}
              className={`app-no-drag ${TOOL_ICON_BUTTON}`}
            >
              {bookmarked ? <BookmarkCheck className="size-[18px] text-accent" aria-hidden="true" /> : <Bookmark className="size-[18px]" aria-hidden="true" />}
            </button>
          </ThemedTooltip>

          {!incognito ? (
            <ThemedTooltip label="Save page screenshot" align="end">
              <button
                type="button"
                aria-label="Save page screenshot"
                data-testid="reader-screenshot"
                onClick={() => void capturePage()}
                className={`app-no-drag ${TOOL_ICON_BUTTON}`}
              >
                <Camera className="size-[18px]" aria-hidden="true" />
              </button>
            </ThemedTooltip>
          ) : null}

          {/* The gear opens the reader panel: how to start, keys, and the built settings. */}
          <ThemedTooltip label="Reader settings" align="end">
            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={settingsOpen}
              aria-label="Reader settings"
              data-testid="reader-settings-button"
              data-tour="reader-gear"
              onClick={() => setSettingsOpen(true)}
              className={`app-no-drag ${TOOL_ICON_BUTTON}`}
            >
              ⚙
            </button>
          </ThemedTooltip>
        </div>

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
          {pageJumpOpen ? (
            <input
              type="number"
              min={1}
              max={pageCount || undefined}
              value={pageDraft}
              autoFocus
              data-testid="reader-page-input"
              aria-label="Go to page"
              onChange={(event) => setPageDraft(event.target.value)}
              onBlur={() => setPageJumpOpen(false)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  jumpToPage(Number(event.currentTarget.value))
                  setPageJumpOpen(false)
                } else if (event.key === 'Escape') {
                  event.preventDefault()
                  setPageJumpOpen(false)
                }
              }}
              className="h-7 w-16 rounded-md border border-accent/60 bg-surface-raised px-1.5 text-center font-mono text-xs tabular-nums text-text outline-none"
            />
          ) : (
            <button
              type="button"
              title="Go to page"
              aria-label={`Page ${pageLabel} of ${pageCount || 'unknown'}; click to jump`}
              disabled={pageCount <= 1}
              onClick={() => {
                setPageDraft(pageLabel)
                setPageJumpOpen(true)
              }}
              className="flex h-7 min-w-14 cursor-pointer items-center justify-center rounded-md border border-border/60 px-2 font-mono text-xs tabular-nums text-text-muted transition-colors hover:border-accent hover:text-text disabled:cursor-default disabled:hover:border-border/60 disabled:hover:text-text-muted"
              data-testid="reader-page"
              aria-live="off"
            >
              {pageLabel} / {pageCount || '—'}
            </button>
          )}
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
      ) : null}

      {/* FR-RDR-04: with the bar hidden, a small affordance brings it back (F or Esc also do). */}
      {/* FR-RDR-37: the pill is the fullscreen exit affordance only. In normal auto-hide the
          chrome returns on scroll-up, a center tap, or the top edge — no persistent pill. */}
      {focusMode ? (
        <button
          type="button"
          data-testid="reader-focus-exit"
          onClick={() => {
            if (focusMode) leaveFullscreen()
            else revealChrome()
          }}
          title="Show controls (F)"
          style={{
            ...chromeFillStyle,
            // FR-RDR-37: dimmer than the bar so it sits behind the artwork, not on top of it.
            backgroundColor: 'color-mix(in oklab, var(--color-surface-raised) 45%, transparent)'
          }}
          className="absolute left-1/2 top-4 z-30 -translate-x-1/2 rounded-pill border border-border/60 px-3 py-1 text-xs text-text-subtle shadow-lg backdrop-blur-md transition-colors hover:border-accent hover:text-text"
        >
          Show controls
        </button>
      ) : null}

      {/* FR-RDR-04: the page's own zoom readout, always available even with the bar hidden. */}
      {zoom !== DEFAULT_ZOOM ? (
        <button
          type="button"
          data-testid="reader-zoom-badge"
          title="Reset zoom to 100%"
          aria-label={`Zoom ${zoomLabel}. Reset to 100%`}
          onClick={() => changeLayout({ zoom: DEFAULT_ZOOM })}
          style={chromeFillStyle}
          className="absolute bottom-8 right-4 z-20 rounded-pill border border-border px-2.5 py-1 font-mono text-xs tabular-nums text-text-muted shadow-lg transition-colors hover:border-accent hover:text-text"
        >
          {zoomLabel}
        </button>
      ) : null}


      {/*
        FR-RDR-49: auto-scroll has no chrome of its own yet (the drawer slider is step D3), but a
        running scroll must say so — otherwise Space looks like it did nothing.
      */}
      {auto.running ? (
        <div
          style={chromeFillStyle}
          className="pointer-events-none absolute bottom-8 left-4 z-20 rounded-pill border border-border px-3 py-1 font-mono text-xs tabular-nums text-text-muted shadow-lg"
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
      {pageEdgeHint && !focusMode && paged ? (
        <div
          className="pointer-events-none absolute inset-x-0 bottom-5 z-20 flex justify-center"
          data-testid="reader-page-edge-hint"
        >
          <span className="rounded-pill border border-border bg-surface/90 px-3 py-1.5 text-xs text-text shadow-md backdrop-blur-sm">
            End of page — use the left / right buttons to turn
          </span>
        </div>
      ) : null}

      {!focusMode && !paged && loadState === 'ready' && spans.length > 1 && (!auto.moving || scrubberRevealed) ? (
        <div
          className={`absolute inset-x-0 bottom-0 z-20 px-4 pb-1.5 transition-opacity duration-200 motion-reduce:transition-none ${
            chromeVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
          }`}
          data-testid="reader-scrubber-host"
          data-tour="reader-scrubber-host"
          data-chrome-visible={chromeVisible}
        >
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
              <span className="pointer-events-none absolute bottom-full mb-2 -translate-x-1/2 rounded-md px-2 py-0.5 font-mono text-[11px] tabular-nums text-text shadow-lg ring-1 ring-border/60"
                style={{ ...chromeFillStyle, left: `${sliderValue(spans, scrub) * 100}%` }}
              >
                {scrubberLabel(spans, scrub)}
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      {settingsOpen ? (
        <ReaderSettingsPanel
          view={view}
          onViewChange={changeView}
          savedForTitle={perTitle[titleKey] !== undefined}
          onResetTitleView={resetTitleView}
          fit={fit}
          onFitChange={(next) => changeLayout({ fit: next })}
          zoom={zoom}
          onZoomIn={() => zoomBy(1)}
          onZoomOut={() => zoomBy(-1)}
          onZoomReset={() => changeLayout({ zoom: DEFAULT_ZOOM })}
          speedStep={auto.speedStep}
          speedPercent={speedPercentValue}
          speedMaxPxPerSecond={READER_SPEED_PRESETS.fast}
          onSpeedChange={auto.setSpeed}
          autoRunning={auto.running}
          onToggleAutoScroll={auto.toggle}
          brightness={brightness}
          onBrightnessChange={(value) => void setReader({ brightness: value })}
          colourFilter={pageFilterValue}
          onColourFilterChange={(value) => void setReader({ colourFilter: value })}
          controlsAlpha={controlsAlpha}
          onControlsAlphaChange={(value) => void setReader({ controlsAlpha: value })}
          background={background}
          backgroundCustom={backgroundCustom}
          onBackgroundChange={(value) => void setReader({ background: value })}
          onBackgroundCustomChange={(value) => void setReader({ backgroundCustom: value })}
          maxPageWidth={maxPageWidth}
          onMaxPageWidthChange={changeMaxPageWidth}
          keepAwake={keepAwake}
          onKeepAwakeChange={(value) => void setReader({ keepAwake: value })}
          clickZones={clickZones}
          onClickZonesChange={(value) => void setReader({ clickZones: value })}
          topBarMode={topBarMode}
          onTopBarModeChange={(value) => {
            void setReader({ topBar: value })
            if (value === 'always') revealChrome()
          }}
          onClose={() => setSettingsOpen(false)}
        />
      ) : null}
    </div>
  )
}
