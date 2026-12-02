import { useEffect, useRef, useState } from 'react'

/**
 * The chapter's "face": page 1 of a stored chapter, served from the engine like reader pages.
 * Only rows near the viewport ask for it, and repeated visits reuse the session cache, so a
 * 400-chapter list does not fire 400 IPC calls.
 */
const cache = new Map<number, string | null>()
const inflight = new Map<number, Promise<string | null>>()

function firstPage(chapterId: number): Promise<string | null> {
  const cached = cache.get(chapterId)
  if (cached !== undefined) return Promise.resolve(cached)
  const running = inflight.get(chapterId)
  if (running) return running
  const task = window.api.readerChapterPages(chapterId).then((result) => {
    const url = result.ok && result.data.pages.length > 0 ? (result.data.pages[0] ?? null) : null
    cache.set(chapterId, url)
    inflight.delete(chapterId)
    return url
  })
  inflight.set(chapterId, task)
  return task
}

export function ChapterPageThumb({ chapterId, label }: { chapterId: number; label: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [src, setSrc] = useState<string | null>(() => cache.get(chapterId) ?? null)

  useEffect(() => {
    const element = box.current
    if (element === null) return
    let active = true
    const request = (): void => {
      void firstPage(chapterId).then((url) => {
        if (active && url !== null) setSrc(url)
      })
    }
    if (typeof IntersectionObserver === 'undefined') {
      request()
      return () => {
        active = false
      }
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        observer.disconnect()
        request()
      },
      { rootMargin: '200px' }
    )
    observer.observe(element)
    return () => {
      active = false
      observer.disconnect()
    }
  }, [chapterId])

  return (
    <div
      ref={box}
      data-testid={`chapter-page-thumb-${chapterId}`}
      aria-hidden="true"
      className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-md border border-border bg-surface text-[11px] font-semibold text-text-subtle"
    >
      {src !== null ? (
        <img src={src} alt="" draggable={false} className="size-full object-cover" />
      ) : (
        label
      )}
    </div>
  )
}
