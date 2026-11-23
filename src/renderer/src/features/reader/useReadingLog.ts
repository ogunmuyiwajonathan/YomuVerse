import { useCallback, useEffect, useRef } from 'react'

import { reportFailure } from '@/lib/errors'
import {
  FLUSH_SECONDS,
  createReadingClock,
  isInteractionFresh,
  localDayKey,
  takeWholeSeconds,
  tickReadingClock,
  wholeSeconds,
  type ReadingClock
} from '@shared/readingLog'

/**
 * How often the clock is evaluated. Five seconds is short enough that a flush lands within a
 * fifth of the smallest useful slice and long enough to cost nothing; the accrual itself is
 * measured from timestamps, so the tick rate never changes the number.
 */
const TICK_MS = 5000

export interface UseReadingLogOptions {
  /** `source:manga` — the same key `settings.json` already uses for progress (FR-RDR-49). */
  readonly mangaKey: string | null
  /** `source:manga:chapter`; null until the chapter is known. */
  readonly chapterKey: string | null
  /** FR-LIB-08 / DAT-02: while incognito is on nothing is recorded. */
  readonly incognito: boolean
  /** A loaded chapter is on screen; time before that is not reading. */
  readonly readable: boolean
  /** FR-STAT-05: auto-scroll keeps the clock alive without pointer or key events. */
  readonly autoScrollRunning: boolean
}

export interface ReadingLog {
  /** FR-RDR-24: the last page was reached, so the chapter counts as read. Call once per turn. */
  markChapterRead: () => void
}

/**
 * FR-RDR-24 / FR-STAT-04/05: the reader's contribution to `events` and `reading_time`.
 *
 * The hook owns the two facts the reader knows and the database wants: a chapter was opened, a
 * chapter was finished, and how long the window was actually being read. Main owns the write and
 * re-checks incognito on its side (DAT-02), so a stale flag here can lose a write but can never
 * record a private session.
 *
 * Nothing ticks while the window is unfocused, hidden, or idle for two minutes, and one gap never
 * counts more than `MAX_SEGMENT_MS` — see `readingLog.ts` for why.
 */
export function useReadingLog({
  mangaKey,
  chapterKey,
  incognito,
  readable,
  autoScrollRunning
}: UseReadingLogOptions): ReadingLog {
  const api = typeof window === 'undefined' ? undefined : window.api
  // Both refs are born empty: `Date.now()` during render is impure (react-hooks/purity), and the
  // clock only has to exist from the first tick, not from the first paint.
  const clock = useRef<ReadingClock | null>(null)
  const lastInteraction = useRef<number | null>(null)
  const incognitoRef = useRef(incognito)
  const readableRef = useRef(readable)
  const autoRef = useRef(autoScrollRunning)
  const mangaRef = useRef(mangaKey)
  const chapterRef = useRef(chapterKey)
  /** The chapter whose `chapter_opened` was already handled (written, or deliberately skipped). */
  const openedRef = useRef<string | null>(null)
  const readFiredRef = useRef<string | null>(null)

  useEffect(() => {
    incognitoRef.current = incognito
    readableRef.current = readable
    autoRef.current = autoScrollRunning
    mangaRef.current = mangaKey
    chapterRef.current = chapterKey
  }, [autoScrollRunning, chapterKey, incognito, mangaKey, readable])

  /** Send the whole seconds and keep the remainder, so nothing is rounded away every flush. */
  const flush = useCallback(() => {
    const current = clock.current
    if (current === null) return
    const taken = takeWholeSeconds(current)
    clock.current = taken.clock
    const key = mangaRef.current
    if (taken.seconds <= 0 || key === null || api === undefined || incognitoRef.current) return
    void api
      .statsReadingAdd({ day: localDayKey(Date.now()), mangaKey: key, seconds: taken.seconds })
      .catch((cause: unknown) => reportFailure('stats:reading', cause))
  }, [api])

  useEffect(() => {
    const mountedAt = Date.now()
    clock.current ??= createReadingClock(mountedAt)
    lastInteraction.current ??= mountedAt

    function touch(): void {
      lastInteraction.current = Date.now()
    }
    function onVisibility(): void {
      // Hiding the window is the last moment the app is certainly still reading.
      if (document.visibilityState === 'hidden') flush()
    }

    const touchEvents = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'focus'] as const
    for (const type of touchEvents) window.addEventListener(type, touch, { passive: true })
    // `scroll` does not bubble; capture catches the reader's own scroller.
    window.addEventListener('scroll', touch, { passive: true, capture: true })
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('blur', flush)

    const timer = window.setInterval(() => {
      const now = Date.now()
      const current = clock.current ?? createReadingClock(now)
      const interaction = lastInteraction.current ?? now
      const awake = document.visibilityState === 'visible' && document.hasFocus()
      const active =
        readableRef.current &&
        awake &&
        (autoRef.current || isInteractionFresh(interaction, now))
      clock.current = tickReadingClock(current, now, active)
      if (wholeSeconds(clock.current) >= FLUSH_SECONDS) flush()
    }, TICK_MS)

    return () => {
      window.clearInterval(timer)
      for (const type of touchEvents) window.removeEventListener(type, touch)
      window.removeEventListener('scroll', touch, true)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('blur', flush)
      // Leaving the reader is an exit, not a pause: keep what was read.
      flush()
    }
  }, [flush])

  // FR-RDR-24: opening a chapter is one event, written once per chapter. A chapter opened while
  // incognito is marked handled without a write, so turning the chip off mid-chapter cannot
  // resurrect an event for a private session.
  useEffect(() => {
    if (chapterKey === null || openedRef.current === chapterKey) return
    openedRef.current = chapterKey
    const key = mangaRef.current
    if (incognitoRef.current || key === null || api === undefined) return
    void api
      .statsEventRecord({ type: 'chapter_opened', mangaKey: key, chapterKey, pageIndex: 1 })
      .catch((cause: unknown) => reportFailure('stats:event', cause))
  }, [api, chapterKey])

  const markChapterRead = useCallback(() => {
    const key = mangaRef.current
    const chapter = chapterRef.current
    if (api === undefined || key === null || chapter === null) return
    if (incognitoRef.current) return
    if (readFiredRef.current === chapter) return
    readFiredRef.current = chapter
    void api
      .statsEventRecord({ type: 'chapter_read', mangaKey: key, chapterKey: chapter })
      .catch((cause: unknown) => reportFailure('stats:event', cause))
  }, [api])

  return { markChapterRead }
}
