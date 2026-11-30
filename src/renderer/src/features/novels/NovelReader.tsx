/**
 * Novel Reader (FR-NOV-05/06, D-95).
 *
 * Full-window reading surface: it mounts outside AppLayout, so there is no
 * sidebar, banner or tab bar between the reader and the text. Two slim bars
 * (top: back/chapter/settings; bottom: chapter position + progress line) hide
 * themselves while reading and come back on a centre click or an edge hover.
 *
 * Two layouts share one chapter:
 * - Scroll (default): the chapter is one vertical column; the bottom bar shows
 *   the chapter position and a percentage.
 * - Pages: CSS multi-column at surface height, one column below 1100 px and two
 *   above. The track slides a full surface width per page, so a page count is
 *   only shown in this mode. Repagination keeps the top paragraph in place.
 *
 * The chapter HTML is sanitized in main at import time; this component only
 * ever inserts it with dangerouslySetInnerHTML and never executes it.
 */

import { ChevronLeft, ChevronRight, Settings2 } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'

import { toast } from '@/store/toasts'
import { CAPTION_RESERVE_PX } from '@shared/config'
import type { NovelChapter, NovelEntry, NovelHistory } from '@shared/novel'
import './readerFonts.css'
import { NovelCover } from './NovelCover'
import { ReaderSettingsPanel } from './ReaderSettingsPanel'
import { clampRatio, pageCount, ratioToScrollTop, restorePage } from './readerProgress'
import {
  COLUMN_CH,
  DEFAULT_PREFS,
  FONT_SIZE_MAX,
  FONT_SIZE_MIN,
  FONT_STACKS,
  MARGIN_PX,
  loadPrefs,
  resolveTheme,
  savePrefs,
  type ReaderPrefs
} from './readerPrefs'

const TOP_BAR_PX = 44
const BOTTOM_BAR_PX = 36
const CHROME_HIDE_MS = 2500
const EDGE_HOVER_PX = 72
const SPLASH_FADE_MS = 300
const SPLASH_SKIP_MS = 1500
/**
 * The opening splash greets once per app session, not once per chapter. A chapter switch can
 * remount this component, so component state alone cannot remember that the greeting already
 * happened; a module-level flag survives the remount and clears on reload.
 */
let splashSeenThisSession = false
/** Below this content width a page shows one column; above it, two. */
const TWO_COLUMN_MIN_PX = 1100

type SplashState = 'open' | 'leaving' | 'closed'

export function NovelReader() {
  const { chapterId } = useParams<{ chapterId: string }>()
  const navigate = useNavigate()
  const chapterIdNum = Number(chapterId)

  const [chapter, setChapter] = useState<NovelChapter | null>(null)
  const [novel, setNovel] = useState<NovelEntry | null>(null)
  const [html, setHtml] = useState<string>('')
  const [siblingIds, setSiblingIds] = useState<{ prev: number | null; next: number | null }>({
    prev: null,
    next: null
  })
  const [chapterPosition, setChapterPosition] = useState<{ index: number; count: number }>({ index: 0, count: 0 })
  const [prefs, setPrefs] = useState<ReaderPrefs>(loadPrefs)
  const [showSettings, setShowSettings] = useState(false)
  const [chromeVisible, setChromeVisible] = useState(true)

  const [percent, setPercent] = useState(0)
  const [autoScrolling, setAutoScrolling] = useState(false)
  const [splash, setSplash] = useState<SplashState>(() => (splashSeenThisSession ? 'closed' : 'open'))
  const [pageIndex, setPageIndex] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [surfaceWidth, setSurfaceWidth] = useState(0)
  const [fontsReady, setFontsReady] = useState(false)
  const [historyState, setHistoryState] = useState<{ loaded: boolean; row: NovelHistory | null }>({
    loaded: false,
    row: null
  })

  const pagesMode = prefs.mode === 'pages'

  const scrollRef = useRef<HTMLDivElement>(null)
  const columnRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const autoscrollRef = useRef<number | null>(null)
  const hideTimerRef = useRef<number | null>(null)
  /** Live position, readable from timers/unmount without re-subscribing. */
  const percentRef = useRef(0)
  const paragraphRef = useRef(-1)
  const lastParagraphProbeRef = useRef(0)
  const lastFrameRef = useRef(0)
  const saveTimerRef = useRef<number | null>(null)
  const finishedRef = useRef(false)
  const prefetchedRef = useRef<Map<number, string>>(new Map())
  const pageIndexRef = useRef(0)
  const totalPagesRef = useRef(1)
  /** True once the saved position has been applied (or declared absent). */
  const positionReadyRef = useRef(false)
  /** Chapter id whose saved position has already been consumed. */
  const restoredForRef = useRef<number | null>(null)
  /** "Start from beginning" wins over the saved position for this chapter. */
  const startAtTopRef = useRef(false)

  // Load the chapter, its HTML, its siblings and the owning novel.
  useEffect(() => {
    let active = true
    ;(async () => {
      // Clear the previous chapter inside the async body: a synchronous reset in
      // the effect body would cascade renders (react-hooks/set-state-in-effect).
      setHtml('')
      setChapter(null)
      positionReadyRef.current = false
      restoredForRef.current = null
      startAtTopRef.current = false
      paragraphRef.current = -1
      if (!Number.isInteger(chapterIdNum) || chapterIdNum <= 0) return
      try {
        const chapterResult = await window.api.novelChapter(chapterIdNum)
        if (!active) return
        if (!chapterResult.ok || !chapterResult.data) {
          if (!chapterResult.ok) toast.error('Chapter didn’t load', chapterResult.error.message)
          return
        }
        const entry = chapterResult.data
        setChapter(entry)
        setHistoryState({ loaded: false, row: null })
        finishedRef.current = false

        const [contentResult, listResult, novelResult] = await Promise.all([
          window.api.novelChapterContent(chapterIdNum),
          window.api.novelChapters(entry.novelId),
          window.api.novelsGet(entry.novelId)
        ])
        if (!active) return
        const cached = prefetchedRef.current.get(chapterIdNum)
        if (cached !== undefined) setHtml(cached)
        else if (contentResult.ok) setHtml(contentResult.data.html)
        else toast.error('Chapter didn’t load', contentResult.error.message)
        if (novelResult.ok) setNovel(novelResult.data)

        if (listResult.ok) {
          const list = [...listResult.data]
          const index = list.findIndex((c) => c.id === chapterIdNum)
          setSiblingIds({
            prev: index > 0 ? list[index - 1].id : null,
            next: index !== -1 && index < list.length - 1 ? list[index + 1].id : null
          })
          setChapterPosition({ index: Math.max(1, index + 1), count: list.length })
        }
      } catch (error) {
        if (active) toast.error('Chapter didn’t load', error instanceof Error ? error.message : String(error))
      }
    })()
    return () => {
      active = false
    }
  }, [chapterIdNum])

  // The saved position, read once per chapter: the splash quotes it and the
  // restorer applies it, so both read the same row.
  useEffect(() => {
    if (!chapter) return
    let active = true
    void window.api
      .novelHistoryGet({ novelId: chapter.novelId, chapterId: chapter.id })
      .then((result) => {
        if (!active) return
        setHistoryState({ loaded: true, row: result.ok ? result.data : null })
      })
      .catch(() => {
        if (active) setHistoryState({ loaded: true, row: null })
      })
    return () => {
      active = false
    }
  }, [chapter])

  // Persist prefs.
  useEffect(() => {
    savePrefs(prefs)
  }, [prefs])

  const patchPrefs = useCallback((patch: Partial<ReaderPrefs>) => {
    // Auto-scroll only moves scrollTop; leaving the scrolling layout retires it.
    if (patch.mode === 'pages') {
      if (autoscrollRef.current !== null) {
        cancelAnimationFrame(autoscrollRef.current)
        autoscrollRef.current = null
      }
      setAutoScrolling(false)
    }
    setPrefs((current) => ({ ...current, ...patch }))
  }, [])

  const margin = MARGIN_PX[prefs.marginLevel]
  const columns = surfaceWidth >= TWO_COLUMN_MIN_PX ? 2 : 1

  // Follow the surface's width so repagination happens on a window resize.
  useEffect(() => {
    const surface = scrollRef.current
    if (!surface) return
    const observer = new ResizeObserver((entries) => {
      const width = Math.round(entries[0].contentRect.width)
      setSurfaceWidth((current) => (current === width ? current : width))
    })
    observer.observe(surface)
    return () => observer.disconnect()
  }, [])

  // A webfont swap changes every line box; repaginate once the faces are in.
  useEffect(() => {
    let active = true
    void document.fonts?.ready.then(() => {
      if (active) setFontsReady(true)
    })
    return () => {
      active = false
    }
  }, [])

  const probePageParagraph = useCallback(
    (page: number): void => {
      const track = columnRef.current
      const paragraphs = contentRef.current?.querySelectorAll('p')
      if (!track || !paragraphs || paragraphs.length === 0) return
      const pageStart = margin + page * Math.max(1, track.clientWidth)
      let found = 0
      for (let index = 0; index < paragraphs.length; index++) {
        const element = paragraphs[index]
        if (element.offsetLeft + element.offsetWidth > pageStart + 1) {
          found = index
          break
        }
      }
      paragraphRef.current = found
    },
    [margin]
  )

  /** Index of the first paragraph whose bottom is below the viewport top. */
  const probeParagraph = useCallback((container: HTMLDivElement): void => {
    const now = performance.now()
    if (now - lastParagraphProbeRef.current < 400) return
    lastParagraphProbeRef.current = now
    const paragraphs = contentRef.current?.querySelectorAll('p')
    if (!paragraphs || paragraphs.length === 0) return
    const top = container.getBoundingClientRect().top + TOP_BAR_PX
    let found = paragraphs.length - 1
    for (let index = 0; index < paragraphs.length; index++) {
      const rect = paragraphs[index].getBoundingClientRect()
      if (rect.bottom > top) {
        found = index
        break
      }
    }
    paragraphRef.current = found
  }, [])

  const saveProgress = useCallback(
    (finished: boolean) => {
      if (!chapter) return
      void window.api
        .novelHistorySet({
          novelId: chapter.novelId,
          chapterId: chapter.id,
          ratio: clampRatio(percentRef.current / 100),
          paragraphIndex: paragraphRef.current,
          updatedAt: new Date().toISOString(),
          finished
        })
        .catch(() => undefined)
    },
    [chapter]
  )

  /** Debounced write used by both layouts. */
  const scheduleProgressSave = useCallback(() => {
    if (!positionReadyRef.current) return
    if (percentRef.current >= 95 && !finishedRef.current) {
      finishedRef.current = true
      saveProgress(true)
    }
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current)
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null
      saveProgress(false)
    }, 1000)
  }, [saveProgress])

  /** Move to a page: the index, the ratio and the top paragraph all follow. */
  const applyPage = useCallback(
    (next: number, options?: { save?: boolean }): void => {
      const total = Math.max(1, totalPagesRef.current)
      const clamped = Math.min(Math.max(0, next), total - 1)
      pageIndexRef.current = clamped
      setPageIndex(clamped)
      const ratio = total <= 1 ? 0 : clamped / (total - 1)
      const nextPercent = Math.round(ratio * 100)
      percentRef.current = nextPercent
      setPercent(nextPercent)
      probePageParagraph(clamped)
      if (options?.save !== false) scheduleProgressSave()
    },
    [probePageParagraph, scheduleProgressSave]
  )

  // Scroll layout: ratio + paragraph probe, driven from the scroll handler.
  useEffect(() => {
    if (pagesMode) return
    const container = scrollRef.current
    if (!container) return
    let raf = 0
    const onScroll = (): void => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const max = container.scrollHeight - container.clientHeight
        const next = max <= 0 ? 100 : Math.round((container.scrollTop / max) * 100)
        percentRef.current = next
        setPercent(next)
        probeParagraph(container)
        scheduleProgressSave()
      })
    }
    container.addEventListener('scroll', onScroll, { passive: true })
    onScroll()
    return () => {
      container.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(raf)
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current)
    }
  }, [html, pagesMode, probeParagraph, scheduleProgressSave])

  // Page layout: measure how many pages the column set produced, then keep the
  // top paragraph in view across font/width/window changes.
  useLayoutEffect(() => {
    if (!pagesMode) {
      totalPagesRef.current = 1
      return
    }
    const surface = scrollRef.current
    const track = columnRef.current
    if (!surface || !track) return
    const width = surface.clientWidth
    if (width <= 0) return
    const total = pageCount(track.scrollWidth, width)
    totalPagesRef.current = total
    setTotalPages(total)

    const paragraphs = contentRef.current?.querySelectorAll('p')
    const element = paragraphRef.current >= 0 ? paragraphs?.[paragraphRef.current] : null
    // Same anchor rule as restore: a paragraph that fragments across pages is
    // the first paragraph of every page it touches, so it cannot name the page.
    const paragraphPage = element ? Math.floor((element.offsetLeft - margin) / width) : null
    const spansPages = element ? element.offsetWidth > width : false
    const ratioPage = Math.round((percentRef.current / 100) * (total - 1))
    const next = restorePage(paragraphPage, spansPages, ratioPage, total)
    const ratio = total <= 1 ? 0 : next / (total - 1)
    pageIndexRef.current = next
    setPageIndex(next)
    percentRef.current = Math.round(ratio * 100)
    setPercent(percentRef.current)
  }, [
    pagesMode,
    prefs.fontSize,
    prefs.lineHeight,
    prefs.marginLevel,
    prefs.widthLevel,
    prefs.justify,
    prefs.indent,
    prefs.hyphenate,
    html,
    surfaceWidth,
    fontsReady,
    margin
  ])

  // Restore position: paragraph first, ratio as the fallback, page index in
  // pages mode. Runs once per chapter, after the HTML and the history row exist.
  const restorePosition = useCallback(() => {
    if (!chapter) return
    if (restoredForRef.current === chapter.id) return
    const surface = scrollRef.current
    const track = columnRef.current
    if (!surface) return
    restoredForRef.current = chapter.id
    const row = historyState.row
    if (startAtTopRef.current || !row || row.finished) {
      paragraphRef.current = 0
      if (pagesMode) applyPage(0, { save: false })
      positionReadyRef.current = true
      return
    }
    const paragraphs = contentRef.current?.querySelectorAll('p')
    const targetParagraph = row.paragraphIndex >= 0 ? paragraphs?.[row.paragraphIndex] : undefined
    if (pagesMode && track) {
      const width = Math.max(1, track.clientWidth)
      const total = Math.max(1, totalPagesRef.current)
      // A paragraph is a good page anchor only while it starts inside one page.
      // A paragraph that fragments across pages (a single-paragraph chapter, a
      // long quote) starts on the first of them on every page it appears on, so
      // the saved ratio is the only thing that can name the page the reader left.
      const paragraphPage =
        targetParagraph !== undefined ? Math.floor((targetParagraph.offsetLeft - margin) / width) : null
      const spansPages = targetParagraph !== undefined && targetParagraph.offsetWidth > width
      const target = restorePage(paragraphPage, spansPages, Math.round((row.ratio ?? 0) * (total - 1)), total)
      applyPage(target, { save: false })
      paragraphRef.current = row.paragraphIndex >= 0 ? row.paragraphIndex : paragraphRef.current
      positionReadyRef.current = true
      return
    }
    const offset =
      targetParagraph !== undefined
        ? Math.max(0, targetParagraph.offsetTop - TOP_BAR_PX - 12)
        : ratioToScrollTop(row.ratio ?? 0, surface.scrollHeight, surface.clientHeight)
    surface.scrollTop = offset
    if (row.paragraphIndex >= 0) paragraphRef.current = row.paragraphIndex
    else probeParagraph(surface)
    positionReadyRef.current = true
  }, [applyPage, chapter, historyState.row, margin, pagesMode, probeParagraph])

  // Preload the next chapter once the reader is past 70%, so chapter turns are instant.
  useEffect(() => {
    const nextId = siblingIds.next
    if (percent < 70 || nextId === null) return
    if (prefetchedRef.current.has(nextId)) return
    prefetchedRef.current.set(nextId, '')
    void window.api
      .novelChapterContent(nextId)
      .then((result) => {
        if (result.ok) prefetchedRef.current.set(nextId, result.data.html)
        else prefetchedRef.current.delete(nextId)
      })
      .catch(() => prefetchedRef.current.delete(nextId))
  }, [percent, siblingIds.next])

  // Save on exit and on chapter change.
  useEffect(() => {
    return () => {
      saveProgress(false)
    }
  }, [saveProgress])

  // ---- Auto-scroll (scroll mode only) -----------------------------------
  const stopAutoScroll = useCallback(() => {
    if (autoscrollRef.current !== null) {
      cancelAnimationFrame(autoscrollRef.current)
      autoscrollRef.current = null
    }
    setAutoScrolling(false)
  }, [])

  const startAutoScroll = useCallback(() => {
    const container = scrollRef.current
    if (!container) return
    lastFrameRef.current = performance.now()
    const step = (now: number): void => {
      const el = scrollRef.current
      if (!el) {
        autoscrollRef.current = null
        return
      }
      const dt = Math.min(0.1, Math.max(0, (now - lastFrameRef.current) / 1000))
      lastFrameRef.current = now
      el.scrollTop = Math.min(el.scrollHeight - el.clientHeight, el.scrollTop + prefs.autoScrollSpeed * dt)
      autoscrollRef.current = requestAnimationFrame(step)
    }
    autoscrollRef.current = requestAnimationFrame(step)
    setAutoScrolling(true)
  }, [prefs.autoScrollSpeed])

  const toggleAutoScroll = useCallback(() => {
    if (autoscrollRef.current !== null) stopAutoScroll()
    else startAutoScroll()
  }, [startAutoScroll, stopAutoScroll])

  // Stop auto-scroll at the end of the chapter instead of spinning forever.
  useEffect(() => {
    if (!autoScrolling) return
    const container = scrollRef.current
    if (!container) return
    const onScroll = (): void => {
      if (container.scrollTop >= container.scrollHeight - container.clientHeight - 2) stopAutoScroll()
    }
    container.addEventListener('scroll', onScroll, { passive: true })
    return () => container.removeEventListener('scroll', onScroll)
  }, [autoScrolling, stopAutoScroll])

  useEffect(() => () => stopAutoScroll(), [stopAutoScroll])

  // ---- Chrome auto-hide -------------------------------------------------
  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current)
      hideTimerRef.current = null
    }
  }, [])

  const scheduleHide = useCallback(() => {
    clearHideTimer()
    hideTimerRef.current = window.setTimeout(() => {
      setChromeVisible(false)
    }, CHROME_HIDE_MS)
  }, [clearHideTimer])

  const revealChrome = useCallback(() => {
    setChromeVisible(true)
    scheduleHide()
  }, [scheduleHide])

  useEffect(() => {
    scheduleHide()
    return clearHideTimer
  }, [scheduleHide, clearHideTimer])

  useEffect(() => {
    const onMouseMove = (event: MouseEvent): void => {
      if (event.clientY <= EDGE_HOVER_PX || event.clientY >= window.innerHeight - EDGE_HOVER_PX) {
        revealChrome()
      }
    }
    window.addEventListener('mousemove', onMouseMove)
    return () => window.removeEventListener('mousemove', onMouseMove)
  }, [revealChrome])

  // ---- Splash ------------------------------------------------------------
  const reducedMotion = useMemo(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    []
  )

  const dismissSplash = useCallback(() => {
    splashSeenThisSession = true
    setSplash((current) => {
      if (current !== 'open') return current
      return reducedMotion ? 'closed' : 'leaving'
    })
  }, [reducedMotion])

  useEffect(() => {
    if (splash !== 'leaving') return
    const timer = window.setTimeout(() => setSplash('closed'), SPLASH_FADE_MS)
    return () => window.clearTimeout(timer)
  }, [splash])

  // "Skip intro" closes the splash on its own after a beat.
  useEffect(() => {
    if (splash !== 'open' || !prefs.skipIntro) return
    const timer = window.setTimeout(dismissSplash, SPLASH_SKIP_MS)
    return () => window.clearTimeout(timer)
  }, [dismissSplash, prefs.skipIntro, splash])

  const startFromBeginning = useCallback(() => {
    startAtTopRef.current = true
    restoredForRef.current = chapter?.id ?? null
    paragraphRef.current = 0
    percentRef.current = 0
    setPercent(0)
    if (pagesMode) {
      applyPage(0, { save: false })
    } else if (scrollRef.current) {
      scrollRef.current.scrollTop = 0
    }
    positionReadyRef.current = true
    saveProgress(false)
    dismissSplash()
  }, [applyPage, chapter, dismissSplash, pagesMode, saveProgress])

  // ---- Navigation -------------------------------------------------------
  const goSibling = useCallback(
    (id: number | null) => {
      if (id === null) return
      saveProgress(false)
      stopAutoScroll()
      navigate(`/novels/read/${id}`)
    },
    [navigate, saveProgress, stopAutoScroll]
  )

  const leaveReader = useCallback(() => {
    saveProgress(false)
    stopAutoScroll()
    navigate(chapter ? `/novels/novel/${chapter.novelId}` : '/novels/library')
  }, [chapter, navigate, saveProgress, stopAutoScroll])

  const turnPage = useCallback(
    (delta: number) => {
      if (!pagesMode) return
      applyPage(pageIndexRef.current + delta)
    },
    [applyPage, pagesMode]
  )

  const scrollByScreen = useCallback((direction: 1 | -1) => {
    const container = scrollRef.current
    if (!container) return
    container.scrollBy({ top: direction * container.clientHeight * 0.85, behavior: 'smooth' })
  }, [])

  // Keyboard: Space, [ ], F focus, +/- size, arrows/pages, Esc closes.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        if (event.key === 'Escape') setShowSettings(false)
        return
      }
      if (splash === 'open') {
        if (event.key === 'Enter' || event.code === 'Space' || event.key === 'Escape') {
          event.preventDefault()
          dismissSplash()
        } else if (event.key === ']' || event.key === '[') {
          // Chapter browsing is not the splash's business: dismiss and move on in one press,
          // so a reader does not need a key to close the card before every step.
          event.preventDefault()
          dismissSplash()
          goSibling(event.key === ']' ? siblingIds.next : siblingIds.prev)
        }
        return
      }
      if (event.code === 'Space') {
        event.preventDefault()
        if (pagesMode) turnPage(event.shiftKey ? -1 : 1)
        else toggleAutoScroll()
      } else if (event.key === '[') {
        goSibling(siblingIds.prev)
      } else if (event.key === ']') {
        goSibling(siblingIds.next)
      } else if (event.key === '+' || event.key === '=') {
        patchPrefs({ fontSize: Math.min(FONT_SIZE_MAX, prefs.fontSize + 1) })
      } else if (event.key === '-' || event.key === '_') {
        patchPrefs({ fontSize: Math.max(FONT_SIZE_MIN, prefs.fontSize - 1) })
      } else if (event.key === 'ArrowRight' || event.key === 'PageDown' || event.key === 'ArrowDown') {
        event.preventDefault()
        if (pagesMode) turnPage(1)
        else scrollByScreen(1)
      } else if (event.key === 'ArrowLeft' || event.key === 'PageUp' || event.key === 'ArrowUp') {
        event.preventDefault()
        if (pagesMode) turnPage(-1)
        else scrollByScreen(-1)
      } else if (event.key === 'Escape') {
        if (splash !== 'closed') {
          dismissSplash()
        } else if (showSettings) {
          setShowSettings(false)
        } else {
          leaveReader()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    dismissSplash,
    goSibling,
    leaveReader,
    pagesMode,
    patchPrefs,
    prefs.fontSize,
    scrollByScreen,
    showSettings,
    siblingIds,
    splash,
    toggleAutoScroll,
    turnPage
  ])

  const theme = useMemo(() => resolveTheme(prefs), [prefs])
  const chapterTitle = chapter ? (chapter.title ?? `Chapter ${chapter.number}`) : 'Loading…'
  const readingChrome = theme.light ? 'text-black/70' : 'text-white/75'
  const chromeBackground = theme.light ? 'rgba(250,250,247,0.92)' : 'rgba(10,10,12,0.88)'
  const chromeBorder = theme.light ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.12)'

  const onSurfaceClick = (event: React.MouseEvent): void => {
    const target = event.target as HTMLElement
    if (target.closest('button, a, input, select, textarea, [data-testid="reader-end-card"]')) return
    if (pagesMode) {
      const surface = scrollRef.current
      if (surface) {
        const rect = surface.getBoundingClientRect()
        const ratio = (event.clientX - rect.left) / Math.max(1, rect.width)
        if (ratio < 0.3) {
          turnPage(-1)
          revealChrome()
          return
        }
        if (ratio > 0.7) {
          turnPage(1)
          revealChrome()
          return
        }
      }
    }
    if (chromeVisible) {
      setChromeVisible(false)
      clearHideTimer()
    } else {
      revealChrome()
    }
  }

  const positionLabel = pagesMode
    ? `Page ${pageIndex + 1} of ${totalPages}${
        chapterPosition.count > 0 ? ` · Ch ${chapterPosition.index} of ${chapterPosition.count}` : ''
      }`
    : chapterPosition.count > 0
      ? `Ch ${chapterPosition.index} of ${chapterPosition.count} · ${percent}%`
      : percent > 0
        ? `${percent}%`
        : ''

  const splashPosition = (() => {
    const row = historyState.row
    if (!historyState.loaded) return 'Finding your place…'
    if (!row) return 'Not started yet'
    if (row.finished) return 'Finished last time'
    const ratio = Math.round((row.ratio ?? 0) * 100)
    return ratio > 0 ? `${ratio}% through this chapter` : 'Just started'
  })()

  return (
    <div
      className="novel-reader fixed inset-0 flex flex-col overflow-hidden"
      data-testid="novel-reader"
      style={
        {
          background: theme.bg,
          color: theme.text,
          '--reader-bg': theme.bg,
          '--reader-text': theme.text,
          '--reader-muted': theme.muted,
          '--reader-accent': theme.accent,
          '--reader-indent': prefs.indent ? '1.6em' : '0',
          '--reader-para-gap': prefs.indent ? '0.25em' : '0.9em'
        } as React.CSSProperties
      }
    >
      {/* Top bar: drag region + caption reserve for the frameless window. */}
      {/* A slim drag strip keeps the frameless window movable; the bar below it must be
          clickable, so it is explicitly no-drag (a drag parent eats real mouse clicks). */}
      <div className="app-drag absolute inset-x-0 top-0 z-40 h-2" aria-hidden="true" />
      <header
        className="app-no-drag absolute inset-x-0 top-0 z-30 flex items-center gap-2 border-b px-2 transition-transform duration-200 ease-out"
        style={{
          height: `calc(${TOP_BAR_PX}px / var(--ui-zoom, 1))`,
          paddingRight: `calc(${CAPTION_RESERVE_PX}px / var(--ui-zoom, 1))`,
          background: chromeBackground,
          borderColor: chromeBorder,
          color: theme.text,
          transform: chromeVisible ? 'translateY(0)' : 'translateY(-100%)'
        }}
        data-testid="reader-top-bar"
        onMouseEnter={clearHideTimer}
        onMouseLeave={scheduleHide}
      >
        <button
          type="button"
          onClick={leaveReader}
          className={`app-no-drag hit-target inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[13px] ${readingChrome} transition-colors hover:bg-black/10 dark:hover:bg-white/10`}
          data-testid="reader-back"
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
          Back
        </button>
        {/* Chapter arrows flank the title itself, not the far right of the bar. */}
        <div className="absolute left-1/2 flex -translate-x-1/2 items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => goSibling(siblingIds.prev)}
            disabled={siblingIds.prev === null}
            className={`app-no-drag hit-target shrink-0 cursor-pointer rounded-lg p-1.5 ${readingChrome} transition-colors hover:bg-black/10 dark:hover:bg-white/10 disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent`}
            aria-label="Previous chapter"
            title="Previous chapter ([)"
            data-testid="reader-prev-chapter"
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
          </button>
          <div className="min-w-0 text-center">
            <p className="truncate text-[13px] font-medium leading-tight" data-testid="reader-chapter-title">
              {chapterTitle}
            </p>
            {novel ? (
              <p className="truncate text-[10px] leading-tight opacity-55" data-testid="reader-novel-title">
                {novel.title}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => goSibling(siblingIds.next)}
            disabled={siblingIds.next === null}
            className={`app-no-drag hit-target shrink-0 cursor-pointer rounded-lg p-1.5 ${readingChrome} transition-colors hover:bg-black/10 dark:hover:bg-white/10 disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent`}
            aria-label="Next chapter"
            title="Next chapter (])"
            data-testid="reader-next-chapter"
          >
            <ChevronRight aria-hidden="true" className="size-4" />
          </button>
        </div>
        <button
          type="button"
          onClick={() => {
            setShowSettings((current) => !current)
            revealChrome()
          }}
          className={`app-no-drag hit-target cursor-pointer rounded-lg p-1.5 ${readingChrome} transition-colors hover:bg-black/10 dark:hover:bg-white/10`}
          aria-label="Reading settings"
          aria-expanded={showSettings}
          data-testid="reader-settings-toggle"
        >
          <Settings2 aria-hidden="true" className="size-4" />
        </button>
      </header>

      {/* Reading surface. Scroll mode scrolls it; pages mode slides the track. */}
      <div
        ref={scrollRef}
        onClick={onSurfaceClick}
        className={`novel-reader-surface relative min-h-0 flex-1 ${pagesMode ? 'novel-reader-pages' : 'overflow-y-auto'}`}
        style={{
          background: theme.bg,
          color: theme.text,
          overflowY: pagesMode ? 'hidden' : 'auto',
          overflowX: 'hidden',
          filter: prefs.brightness === 1 ? undefined : `brightness(${prefs.brightness})`
        }}
        data-testid="reader-scroll"
        data-mode={prefs.mode}
      >
        <div
          ref={columnRef}
          className="novel-reader-track relative mx-auto w-full"
          style={{
            maxWidth: pagesMode ? undefined : `${COLUMN_CH[prefs.widthLevel]}ch`,
            height: pagesMode ? '100%' : undefined,
            boxSizing: 'border-box',
            paddingLeft: margin,
            paddingRight: margin,
            paddingTop: pagesMode
              ? `calc(${TOP_BAR_PX}px / var(--ui-zoom, 1) + 1.75rem)`
              : `calc(${TOP_BAR_PX}px / var(--ui-zoom, 1) + 2.5rem)`,
            paddingBottom: pagesMode ? '2.5rem' : '6rem',
            columnCount: pagesMode ? columns : undefined,
            columnGap: pagesMode ? margin * 2 : undefined,
            columnFill: pagesMode ? 'auto' : undefined,
            transform: pagesMode ? `translateX(-${pageIndex * 100}%)` : undefined,
            fontFamily: FONT_STACKS[prefs.font],
            fontSize: prefs.fontSize,
            lineHeight: prefs.lineHeight,
            textAlign: prefs.justify ? 'justify' : 'start',
            hyphens: prefs.hyphenate ? 'auto' : 'manual'
          }}
          data-testid="reader-column"
        >
          {chapter ? (
            <header className={pagesMode ? 'mb-8' : 'mb-10 mt-4'}>
              <p className="text-[0.7em] font-semibold uppercase tracking-[0.18em] opacity-55">
                Chapter {chapter.number}
              </p>
              <h1 className="mt-1 text-[1.6em] font-semibold leading-tight" data-testid="reader-heading">
                {chapterTitle}
              </h1>
            </header>
          ) : null}

          {html === '' ? (
            <p className="py-16 text-center text-sm opacity-60">Loading chapter…</p>
          ) : (
            <div
              ref={contentRef}
              className="novel-prose"
              data-testid="reader-content"
              // Sanitized in main at import time; scripts and handlers are stripped there.
              dangerouslySetInnerHTML={{ __html: html }}
            />
          )}

          {chapter ? (
            <section
              className={`${pagesMode ? 'mt-10' : 'mt-14'} border-t pt-6`}
              style={{ borderColor: 'currentColor', opacity: 0.85 }}
              data-testid="reader-end-card"
            >
              <p className="text-[0.75em] uppercase tracking-[0.16em] opacity-60">
                {siblingIds.next === null ? 'You’re all caught up' : `End of Chapter ${chapter.number}`}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2.5">
                {siblingIds.next !== null ? (
                  <button
                    type="button"
                    onClick={() => {
                      saveProgress(true)
                      goSibling(siblingIds.next)
                    }}
                    className="hit-target cursor-pointer rounded-full px-5 py-2 text-sm font-semibold"
                    style={{ background: theme.accent, color: theme.light ? '#FFFFFF' : '#14110F' }}
                    data-testid="reader-next-chapter"
                  >
                    Next chapter
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    saveProgress(false)
                    navigate(`/novels/novel/${chapter.novelId}`)
                  }}
                  className="hit-target cursor-pointer rounded-full border px-4 py-2 text-sm"
                  style={{ borderColor: 'currentColor' }}
                  data-testid="reader-back-to-novel"
                >
                  Back to novel
                </button>
                {siblingIds.prev !== null ? (
                  <button
                    type="button"
                    onClick={() => goSibling(siblingIds.prev)}
                    className="hit-target cursor-pointer rounded-full px-3 py-2 text-sm opacity-70 hover:opacity-100"
                    data-testid="reader-prev-chapter"
                  >
                    ← Previous
                  </button>
                ) : null}
              </div>
            </section>
          ) : null}
        </div>
      </div>

      {/* Bottom bar: chapter position and progress, plus the progress line. */}
      <footer
        className="absolute inset-x-0 bottom-0 z-30 flex items-center justify-center border-t transition-transform duration-200 ease-out"
        style={{
          height: `calc(${BOTTOM_BAR_PX}px / var(--ui-zoom, 1))`,
          background: chromeBackground,
          borderColor: chromeBorder,
          color: theme.text,
          transform: chromeVisible ? 'translateY(0)' : 'translateY(100%)'
        }}
        data-testid="reader-bottom-bar"
        onMouseEnter={clearHideTimer}
        onMouseLeave={scheduleHide}
      >
        {/* Page arrows sit either side of the indicator, so the whole control is one centred group. */}
        <div className="flex items-center justify-center gap-3">
          {pagesMode ? (
            <button
              type="button"
              onClick={() => turnPage(-1)}
              disabled={pageIndex <= 0}
              className={`hit-target shrink-0 cursor-pointer rounded-lg p-1.5 ${readingChrome} transition-colors hover:bg-black/10 dark:hover:bg-white/10 disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent`}
              aria-label="Previous page"
              title="Previous page"
              data-testid="reader-prev-page"
            >
              <ChevronLeft aria-hidden="true" className="size-3.5" />
            </button>
          ) : null}
          <p className="text-[11px] tabular-nums tracking-wide opacity-70" data-testid="reader-position">
            {positionLabel}
          </p>
          {pagesMode ? (
            <button
              type="button"
              onClick={() => turnPage(1)}
              disabled={pageIndex >= totalPages - 1}
              className={`hit-target shrink-0 cursor-pointer rounded-lg p-1.5 ${readingChrome} transition-colors hover:bg-black/10 dark:hover:bg-white/10 disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent`}
              aria-label="Next page"
              title="Next page"
              data-testid="reader-next-page"
            >
              <ChevronRight aria-hidden="true" className="size-3.5" />
            </button>
          ) : null}
        </div>
        <span
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-[2px]"
          style={{ background: theme.light ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)' }}
        >
          <span
            className="block h-full transition-[width] duration-150"
            style={{ width: `${percent}%`, background: theme.accent }}
            data-testid="reader-progress-fill"
          />
        </span>
      </footer>

      {showSettings ? (
        <ReaderSettingsPanel
          prefs={prefs}
          onChange={patchPrefs}
          onClose={() => setShowSettings(false)}
          onReset={() => {
            setPrefs(DEFAULT_PREFS)
            toast.success('Reader reset', 'Typography and theme are back to their defaults.')
          }}
          autoScrolling={autoScrolling}
          onToggleAutoScroll={toggleAutoScroll}
        />
      ) : null}

      {splash !== 'closed' ? (
        <div
          className="reader-splash absolute inset-0 z-40 flex items-center justify-center overflow-hidden px-8"
          onClick={dismissSplash}
          data-testid="reader-splash"
          data-state={splash}
          style={{
            background: theme.bg,
            color: theme.text,
            opacity: splash === 'leaving' ? 0 : 1,
            transition: reducedMotion ? undefined : `opacity ${SPLASH_FADE_MS}ms ease-out`
          }}
        >
          <div className="absolute inset-0 overflow-hidden" aria-hidden="true">
            {novel ? (
              <div
                className="absolute inset-[-12%]"
                style={{ filter: 'blur(38px) saturate(1.1)' }}
              >
                <NovelCover
                  src={novel.thumbnail}
                  title={novel.title}
                  author={novel.author}
                  className="h-full w-full"
                />
              </div>
            ) : null}
            <div className="absolute inset-0" style={{ background: theme.bg, opacity: 0.84 }} />
          </div>

          <div className="relative z-10 flex w-full max-w-sm flex-col items-center text-center">
            <div className="w-40 overflow-hidden rounded-card shadow-2xl ring-1 ring-black/20">
              <NovelCover
                src={novel?.thumbnail ?? null}
                title={novel?.title ?? chapterTitle}
                author={novel?.author ?? null}
                className="aspect-[2/3] w-full"
              />
            </div>
            <p className="mt-6 text-xl font-semibold leading-snug" data-testid="reader-splash-title">
              {novel?.title ?? chapterTitle}
            </p>
            {novel?.author ? (
              <p className="mt-1 text-sm opacity-60" data-testid="reader-splash-author">
                {novel.author}
              </p>
            ) : null}
            <p className="mt-4 text-[13px] opacity-70" data-testid="reader-splash-position">
              {chapterPosition.count > 0
                ? `Chapter ${chapterPosition.index} of ${chapterPosition.count}`
                : chapterTitle}
              {' · '}
              {splashPosition}
            </p>
            <div className="mt-7 flex w-full flex-col gap-2">
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation()
                  dismissSplash()
                }}
                className="hit-target w-full cursor-pointer rounded-full px-5 py-2.5 text-sm font-semibold"
                style={{ background: theme.accent, color: theme.light ? '#FFFFFF' : '#14110F' }}
                data-testid="reader-splash-continue"
              >
                Continue reading
              </button>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation()
                  startFromBeginning()
                }}
                className="hit-target w-full cursor-pointer rounded-full border px-5 py-2.5 text-sm"
                style={{ borderColor: 'currentColor' }}
                data-testid="reader-splash-start"
              >
                Start from beginning
              </button>
            </div>
            <p className="mt-5 text-[11px] opacity-40">Click anywhere to begin</p>
          </div>
        </div>
      ) : null}

      {/* Restore position once the chapter's HTML and its saved row are ready. */}
      <PositionRestorer chapter={chapter} html={html} historyLoaded={historyState.loaded} restore={restorePosition} />
    </div>
  )
}

/**
 * Seeks to the saved position after a chapter's HTML has rendered and its
 * history row has been read. Kept in a child so the seek effect does not re-run
 * on every parent state change.
 */
function PositionRestorer({
  chapter,
  html,
  historyLoaded,
  restore
}: {
  chapter: NovelChapter | null
  html: string
  historyLoaded: boolean
  restore: () => void
}) {
  useEffect(() => {
    if (!chapter || !html || !historyLoaded) return
    const handle = window.setTimeout(restore, 60)
    return () => window.clearTimeout(handle)
  }, [chapter, historyLoaded, html, restore])
  return null
}
