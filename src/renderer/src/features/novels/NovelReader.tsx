/**
 * Novel Reader (FR-NOV-05, Stage A).
 *
 * Renders sanitized chapter HTML with font/theme/line-height/margin/width controls,
 * Space auto-scroll, [ ] chapter nav, F fullscreen, resume position, and a
 * page indicator. Progress saves to novel_history; finishing a chapter marks it read.
 *
 * Never evals chapter content: it is inserted as sanitized HTML from main.
 */

import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  Settings2,
  X
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'

import { toast } from '@/store/toasts'
import type { NovelChapter } from '@shared/novel'
import { pageFromScroll, pageTotal, scrollTopForPage } from './readerProgress'

type ReaderTheme = 'light' | 'sepia' | 'dark' | 'black'

const THEMES: Record<ReaderTheme, { bg: string; text: string; label: string }> = {
  light: { bg: '#fafafa', text: '#1a1a1a', label: 'Light' },
  sepia: { bg: '#f4ecd8', text: '#5b4636', label: 'Sepia' },
  dark: { bg: '#1f1f23', text: '#d4d4d8', label: 'Dark' },
  black: { bg: '#000000', text: '#a1a1aa', label: 'Black' }
}

const FONT_SIZES = [15, 16, 17, 18, 20, 22]
const LINE_HEIGHTS = [1.5, 1.6, 1.75, 1.9] as const
const MARGIN_LEVELS = [0, 1, 2] as const
const MARGIN_PX = [8, 32, 72] as const
/** Reading-column widths; literals are kept in source so Tailwind can see them. */
const WIDTH_LEVELS = [0, 1, 2] as const
const WIDTH_CLASSES = ['max-w-[34rem]', 'max-w-[42rem]', 'max-w-[56rem]'] as const

const STORAGE_KEY = 'novelReaderPrefs'

interface ReaderPrefs {
  theme: ReaderTheme
  fontSize: number
  lineHeight: number
  marginLevel: (typeof MARGIN_LEVELS)[number]
  widthLevel: (typeof WIDTH_LEVELS)[number]
}

const DEFAULT_PREFS: ReaderPrefs = {
  theme: 'dark',
  fontSize: 17,
  lineHeight: 1.75,
  marginLevel: 1,
  widthLevel: 1
}

function loadPrefs(): ReaderPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_PREFS
    const parsed = JSON.parse(raw) as Partial<ReaderPrefs>
    return {
      theme: parsed.theme && parsed.theme in THEMES ? parsed.theme : DEFAULT_PREFS.theme,
      fontSize: typeof parsed.fontSize === 'number' ? parsed.fontSize : DEFAULT_PREFS.fontSize,
      lineHeight:
        typeof parsed.lineHeight === 'number' ? parsed.lineHeight : DEFAULT_PREFS.lineHeight,
      marginLevel: MARGIN_LEVELS.includes(parsed.marginLevel as never)
        ? (parsed.marginLevel as ReaderPrefs['marginLevel'])
        : DEFAULT_PREFS.marginLevel,
      widthLevel: WIDTH_LEVELS.includes(parsed.widthLevel as never)
        ? (parsed.widthLevel as ReaderPrefs['widthLevel'])
        : DEFAULT_PREFS.widthLevel
    }
  } catch {
    return DEFAULT_PREFS
  }
}

export function NovelReader() {
  const { chapterId } = useParams<{ chapterId: string }>()
  const navigate = useNavigate()
  const chapterIdNum = Number(chapterId)

  const [chapter, setChapter] = useState<NovelChapter | null>(null)
  const [novelId, setNovelId] = useState<number | null>(null)
  const [html, setHtml] = useState<string>('')
  const [siblingIds, setSiblingIds] = useState<{ prev: number | null; next: number | null }>({
    prev: null,
    next: null
  })
  const [prefs, setPrefs] = useState<ReaderPrefs>(loadPrefs)
  const [showPrefs, setShowPrefs] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [progress, setProgress] = useState({ page: 1, total: 1 })

  const scrollRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const autoscrollRef = useRef<number | null>(null)
  /** Live page/total, readable without re-creating the autosave interval every scroll. */
  const progressRef = useRef({ page: 1, total: 1 })

  // Load the chapter, its HTML, and sibling ids for prev/next navigation.
  useEffect(() => {
    let active = true
    ;(async () => {
      if (!Number.isInteger(chapterIdNum) || chapterIdNum <= 0) return
      try {
        const chapterResult = await window.api.novelChapter(chapterIdNum)
        if (!active || !chapterResult.ok || !chapterResult.data) {
          if (active && !chapterResult.ok) toast.error('Chapter didn’t load', chapterResult.error.message)
          return
        }
        const entry = chapterResult.data
        setChapter(entry)
        setNovelId(entry.novelId)

        const [contentResult, listResult] = await Promise.all([
          window.api.novelChapterContent(chapterIdNum),
          window.api.novelChapters(entry.novelId)
        ])
        if (!active) return
        if (contentResult.ok) setHtml(contentResult.data.html)
        else toast.error('Chapter didn’t load', contentResult.error.message)

        if (listResult.ok) {
          const list = [...listResult.data]
          const index = list.findIndex((c) => c.id === chapterIdNum)
          setSiblingIds({
            prev: index > 0 ? list[index - 1].id : null,
            next: index !== -1 && index < list.length - 1 ? list[index + 1].id : null
          })
        }
      } catch (error) {
        if (active) toast.error('Chapter didn’t load', error instanceof Error ? error.message : String(error))
      }
    })()
    return () => {
      active = false
    }
  }, [chapterIdNum])

  // Persist prefs.
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs))
    } catch {
      // A blocked localStorage must not break reading.
    }
  }, [prefs])

  const saveProgress = useCallback(
    (finished: boolean) => {
      if (novelId === null || !chapter) return
      const container = scrollRef.current
      const { total } = progressRef.current
      // Same formula as the scroll handler (pageFromScroll), so what we save
      // is exactly what resume restores.
      const page = container
        ? pageFromScroll(container.scrollTop, container.scrollHeight, container.clientHeight, total)
        : 1
      void window.api.novelHistorySet({
        novelId,
        chapterId: chapter.id,
        pageIndex: finished ? total : page,
        totalPages: total,
        updatedAt: new Date().toISOString(),
        finished
      }).catch(() => undefined)
    },
    [novelId, chapter]
  )

  // Resume: restore scroll position once the content has rendered.
  useEffect(() => {
    if (!chapter || !html) return
    let cancelled = false
    ;(async () => {
      const result = await window.api.novelHistoryGet({
        novelId: chapter.novelId,
        chapterId: chapter.id
      })
      if (cancelled || !result.ok || !result.data || result.data.finished) return
      const container = scrollRef.current
      if (!container) return
      const target = scrollTopForPage(
        result.data.pageIndex,
        result.data.totalPages,
        container.scrollHeight,
        container.clientHeight
      )
      requestAnimationFrame(() => {
        container.scrollTop = target
      })
    })()
    return () => {
      cancelled = true
    }
  }, [chapter, html])

  // Page indicator + autosave on scroll.
  useEffect(() => {
    const container = scrollRef.current
    if (!container) return
    let raf = 0
    const onScroll = (): void => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const total = pageTotal(container.scrollHeight, container.clientHeight)
        const page = pageFromScroll(
          container.scrollTop,
          container.scrollHeight,
          container.clientHeight,
          total
        )
        progressRef.current = { page, total }
        setProgress({ page, total })
      })
    }
    container.addEventListener('scroll', onScroll, { passive: true })
    onScroll()
    return () => {
      container.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(raf)
    }
  }, [html])

  // Autosave every few seconds of stillness, and once on unmount.
  useEffect(() => {
    if (!chapter) return
    const interval = window.setInterval(() => saveProgress(false), 4000)
    return () => {
      window.clearInterval(interval)
      saveProgress(false)
    }
  }, [chapter, saveProgress])

  const goSibling = useCallback(
    (id: number | null) => {
      if (id === null) return
      saveProgress(false)
      navigate(`/novels/read/${id}`)
    },
    [navigate, saveProgress]
  )

  const toggleAutoScroll = useCallback(() => {
    if (autoscrollRef.current !== null) {
      window.cancelAnimationFrame(autoscrollRef.current)
      autoscrollRef.current = null
      return
    }
    const step = (): void => {
      const container = scrollRef.current
      if (container) container.scrollTop += 1
      autoscrollRef.current = requestAnimationFrame(step)
    }
    autoscrollRef.current = requestAnimationFrame(step)
  }, [])

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen()
      setFullscreen(false)
    } else {
      void document.documentElement.requestFullscreen().then(() => setFullscreen(true)).catch(() => undefined)
    }
  }, [])

  // Keyboard: Space auto-scroll, [ ] chapter nav, F fullscreen, Escape back.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return
      }
      if (event.code === 'Space') {
        event.preventDefault()
        toggleAutoScroll()
      } else if (event.key === '[') {
        goSibling(siblingIds.prev)
      } else if (event.key === ']') {
        goSibling(siblingIds.next)
      } else if (event.key === 'f' || event.key === 'F') {
        toggleFullscreen()
      } else if (event.key === 'Escape') {
        saveProgress(false)
        navigate(-1)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [goSibling, siblingIds, toggleAutoScroll, toggleFullscreen, saveProgress, navigate])

  const theme = THEMES[prefs.theme]
  const marginPx = MARGIN_PX[prefs.marginLevel]

  return (
    <div className="relative -mx-6 -mt-6 flex h-[calc(100vh-12rem)] flex-col" data-testid="novel-reader">
      {/* No banner here: the shared Novels header owns it (the layout also owns the
          drag strip, so the reader doesn't need its own). */}

      {/* Toolbar */}
      <div className="relative z-10 flex items-center gap-2 px-6 pt-4">
        <button
          type="button"
          onClick={() => {
            saveProgress(false)
            navigate(novelId !== null ? `/novels/novel/${novelId}` : '/novels/library')
          }}
          className="hit-target inline-flex cursor-pointer items-center gap-1.5 rounded-pill px-3 py-1.5 text-sm text-text-muted transition-colors hover:bg-white/5 hover:text-text"
          data-testid="reader-back"
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
          Back
        </button>

        <p className="min-w-0 flex-1 truncate px-2 text-center text-sm text-text" data-testid="reader-title">
          {chapter ? (chapter.title ?? `Chapter ${chapter.number}`) : 'Loading…'}
        </p>

        <button
          type="button"
          onClick={() => setShowPrefs((v) => !v)}
          className={`hit-target cursor-pointer rounded-pill p-2 transition-colors hover:bg-white/5 ${showPrefs ? 'text-accent' : 'text-text-muted hover:text-text'}`}
          aria-label="Reader settings"
          data-testid="reader-prefs-toggle"
        >
          <Settings2 aria-hidden="true" className="size-4" />
        </button>
        <button
          type="button"
          onClick={toggleFullscreen}
          className="hit-target cursor-pointer rounded-pill p-2 text-text-muted transition-colors hover:bg-white/5 hover:text-text"
          aria-label="Fullscreen"
          data-testid="reader-fullscreen"
        >
          {fullscreen ? (
            <Minimize2 aria-hidden="true" className="size-4" />
          ) : (
            <Maximize2 aria-hidden="true" className="size-4" />
          )}
        </button>
      </div>

      {/* Settings popover */}
      {showPrefs ? (
        <div
          className="absolute right-6 top-14 z-20 w-64 rounded-card bg-surface-raised p-4 shadow-xl ring-1 ring-white/10"
          data-testid="reader-prefs-panel"
        >
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-text">Reading</h3>
            <button
              type="button"
              onClick={() => setShowPrefs(false)}
              className="cursor-pointer rounded-pill p-1 text-text-muted hover:text-text"
              aria-label="Close settings"
            >
              <X aria-hidden="true" className="size-3.5" />
            </button>
          </div>

          <fieldset className="mb-3">
            <legend className="mb-1.5 text-xs text-text-subtle">Theme</legend>
            <div className="flex gap-1.5" role="radiogroup" aria-label="Theme">
              {(Object.keys(THEMES) as ReaderTheme[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={prefs.theme === key}
                  onClick={() => setPrefs((p) => ({ ...p, theme: key }))}
                  className={`hit-target flex-1 cursor-pointer rounded-md px-2 py-1.5 text-xs ring-1 transition-colors ${
                    prefs.theme === key ? 'ring-accent font-medium text-text' : 'ring-white/10 text-text-muted hover:text-text'
                  }`}
                  style={{ background: THEMES[key].bg, color: prefs.theme === key ? undefined : THEMES[key].text }}
                  data-testid={`reader-theme-${key}`}
                >
                  {THEMES[key].label}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="mb-3">
            <legend className="mb-1.5 text-xs text-text-subtle">Font size</legend>
            <div className="flex gap-1.5">
              {FONT_SIZES.map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => setPrefs((p) => ({ ...p, fontSize: size }))}
                  className={`hit-target flex-1 cursor-pointer rounded-md py-1.5 text-xs ring-1 transition-colors ${
                    prefs.fontSize === size ? 'bg-accent/20 ring-accent text-text' : 'ring-white/10 text-text-muted hover:text-text'
                  }`}
                  data-testid={`reader-fontsize-${size}`}
                >
                  {size}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="mb-3">
            <legend className="mb-1.5 text-xs text-text-subtle">Line height</legend>
            <div className="flex gap-1.5">
              {LINE_HEIGHTS.map((lh) => (
                <button
                  key={lh}
                  type="button"
                  onClick={() => setPrefs((p) => ({ ...p, lineHeight: lh }))}
                  className={`hit-target flex-1 cursor-pointer rounded-md py-1.5 text-xs ring-1 transition-colors ${
                    prefs.lineHeight === lh ? 'bg-accent/20 ring-accent text-text' : 'ring-white/10 text-text-muted hover:text-text'
                  }`}
                  data-testid={`reader-lineheight-${lh}`}
                >
                  {lh}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="mb-3">
            <legend className="mb-1.5 text-xs text-text-subtle">Width</legend>
            <div className="flex gap-1.5">
              {WIDTH_LEVELS.map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => setPrefs((p) => ({ ...p, widthLevel: level }))}
                  className={`hit-target flex-1 cursor-pointer rounded-md py-1.5 text-xs ring-1 transition-colors ${
                    prefs.widthLevel === level ? 'bg-accent/20 ring-accent text-text' : 'ring-white/10 text-text-muted hover:text-text'
                  }`}
                  data-testid={`reader-width-${level}`}
                >
                  {['Narrow', 'Normal', 'Wide'][level]}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-1.5 text-xs text-text-subtle">Margins</legend>
            <div className="flex gap-1.5">
              {MARGIN_LEVELS.map((level, index) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => setPrefs((p) => ({ ...p, marginLevel: level }))}
                  className={`hit-target flex-1 cursor-pointer rounded-md py-1.5 text-xs ring-1 transition-colors ${
                    prefs.marginLevel === level ? 'bg-accent/20 ring-accent text-text' : 'ring-white/10 text-text-muted hover:text-text'
                  }`}
                  data-testid={`reader-margin-${index}`}
                >
                  {['Narrow', 'Normal', 'Wide'][index]}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
      ) : null}

      {/* Content */}
      <div
        ref={scrollRef}
        className="relative z-0 min-h-0 flex-1 overflow-y-auto"
        style={{ background: theme.bg, color: theme.text }}
        data-testid="reader-scroll"
      >
        <div
          ref={contentRef}
          className={`mx-auto w-full ${WIDTH_CLASSES[prefs.widthLevel]} px-6 py-8`}
          style={{
            paddingLeft: marginPx + 24,
            paddingRight: marginPx + 24,
            fontSize: prefs.fontSize,
            lineHeight: prefs.lineHeight
          }}
        >
          {html === '' ? (
            <p className="py-16 text-center text-sm opacity-60">Loading chapter…</p>
          ) : (
            <div
              data-testid="reader-content"
              // Sanitized in main at import time; scripts and event handlers are stripped there.
              dangerouslySetInnerHTML={{ __html: html }}
            />
          )}

          {/* End-of-chapter: mark read + next */}
          <div className="mt-12 border-t pt-6" style={{ borderColor: 'currentColor', opacity: 0.4 }}>
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={siblingIds.prev === null}
                onClick={() => goSibling(siblingIds.prev)}
                className="hit-target cursor-pointer rounded-pill px-4 py-2 text-sm ring-1 ring-current disabled:cursor-default disabled:opacity-30"
                data-testid="reader-prev"
              >
                ← Previous
              </button>
              <button
                type="button"
                onClick={() => {
                  saveProgress(true)
                  if (siblingIds.next !== null) goSibling(siblingIds.next)
                  else toast.success('Chapter finished', 'You reached the last chapter.')
                }}
                className="hit-target rounded-pill bg-accent px-4 py-2 text-sm font-semibold text-bg cursor-pointer"
                data-testid="reader-finish"
              >
                Mark read{siblingIds.next !== null ? ' & next' : ''}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Page indicator */}
      <div
        className="relative z-10 flex items-center justify-center gap-4 px-6 py-2 text-xs"
        style={{ background: theme.bg, color: theme.text, opacity: 0.7 }}
        data-testid="reader-page-indicator"
      >
        <button
          type="button"
          disabled={siblingIds.prev === null}
          onClick={() => goSibling(siblingIds.prev)}
          className="hit-target cursor-pointer rounded-pill p-1.5 disabled:cursor-default disabled:opacity-30"
          aria-label="Previous chapter"
        >
          <ChevronLeft className="size-4" />
        </button>
        <span className="tabular-nums">
          {progress.page} / {progress.total}
        </span>
        <button
          type="button"
          disabled={siblingIds.next === null}
          onClick={() => goSibling(siblingIds.next)}
          className="hit-target cursor-pointer rounded-pill p-1.5 disabled:cursor-default disabled:opacity-30"
          aria-label="Next chapter"
        >
          <ChevronRight className="size-4" />
        </button>
      </div>
    </div>
  )
}
