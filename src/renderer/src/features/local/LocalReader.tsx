import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'

import type { LocalArchive } from '@shared/local'

/**
 * FR-DL-05: a dropped archive, read straight from the app's own copy — no source, no engine, no
 * network. Pages are served by the `yomu-local` protocol, so the same CSP that guards engine
 * images guards these too.
 *
 * The view is deliberately a reader and not a library entry: one archive, one page at a time,
 * arrows and Esc. The page is fitted to the stage (never scrolled), the chrome is a header and a
 * footer that hold their height, and the progress bar is the only moving part, so the layout stays
 * balanced at any window size and in either theme.
 */
export function LocalReader() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [archive, setArchive] = useState<LocalArchive | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [index, setIndex] = useState(0)

  useEffect(() => {
    let cancelled = false
    if (!id) return
    void window.api.archiveInfo(id).then((result) => {
      if (cancelled) return
      if (result.ok) setArchive(result.archive)
      else setError(result.message)
    })
    return () => {
      cancelled = true
    }
  }, [id])

  const pages = useMemo(() => archive?.pages ?? [], [archive])
  const last = Math.max(0, pages.length - 1)

  const step = useCallback(
    (delta: number) => {
      setIndex((current) => Math.min(last, Math.max(0, current + delta)))
    },
    [last]
  )

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        navigate(-1)
        return
      }
      if (event.key === 'ArrowRight' || event.key === 'PageDown' || event.key === ' ') {
        event.preventDefault()
        step(1)
        return
      }
      if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
        event.preventDefault()
        step(-1)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [navigate, step])

  // The next page is local, but decoding it still costs a frame on a big scan; warming it here
  // keeps the flip instant without touching the current page's own paint.
  useEffect(() => {
    const next = archive && pages[index + 1]
    if (!archive || !next) return
    const warm = new Image()
    warm.src = `yomu-local://archive/${archive.id}/${next}`
  }, [archive, pages, index])

  const message = id ? error : 'That archive is not available.'

  if (message !== null) {
    return (
      <LocalReaderMessage
        message={message}
        hint="Drop the .cbz or .zip on the window again to reopen it."
        onBack={() => navigate(-1)}
      />
    )
  }

  if (!archive) {
    return (
      <div className="flex h-screen items-center justify-center bg-surface text-sm text-text-muted">
        Opening archive…
      </div>
    )
  }

  // Main refuses to unpack an archive with no pages, so this only fires if that contract ever
  // slips: without it the counter would read "1 / 0" over a broken image.
  if (pages.length === 0) {
    return (
      <LocalReaderMessage
        message="That archive has no pages."
        hint="It unpacked, but it holds no page images."
        onBack={() => navigate(-1)}
      />
    )
  }

  return (
    <LocalReaderView
      archiveId={archive.id}
      name={archive.name}
      pages={pages}
      index={index}
      onBack={() => navigate(-1)}
      onStep={step}
    />
  )
}

/** Shared failure screen: the message, one line of what to do, and the way back. */
export function LocalReaderMessage({
  message,
  hint,
  onBack
}: {
  message: string
  hint: string
  onBack: () => void
}) {
  return (
    <div className="flex h-screen flex-col items-center justify-center gap-3 bg-surface px-8 text-center text-text">
      <p className="text-lg font-medium">{message}</p>
      <p className="max-w-md text-sm text-text-muted">{hint}</p>
      <button
        type="button"
        className="mt-2 rounded-md border border-border px-4 py-2 text-sm font-medium text-text-muted transition-colors hover:bg-surface-raised hover:text-text"
        onClick={onBack}
      >
        Go back
      </button>
    </div>
  )
}

export interface LocalReaderViewProps {
  archiveId: string
  name: string
  pages: readonly string[]
  index: number
  onBack: () => void
  onStep: (delta: number) => void
}

/**
 * The reader with its data already resolved. Pure so the layout contract (fixed chrome, a stage
 * that clips rather than scrolls, the page fitted inside it) can be asserted from markup alone.
 * `pages` is never empty here; the container owns that guard.
 */
export function LocalReaderView({
  archiveId,
  name,
  pages,
  index,
  onBack,
  onStep
}: LocalReaderViewProps) {
  const page = pages[index] ?? pages[0]
  const last = Math.max(0, pages.length - 1)
  const position = ((index + 1) / pages.length) * 100
  const single = pages.length <= 1

  return (
    <div className="flex h-screen flex-col bg-surface text-text" data-testid="local-reader">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-4">
        <button
          type="button"
          className="rounded-md border border-border px-2.5 py-1.5 text-sm text-text-muted transition-colors hover:bg-surface-raised hover:text-text"
          onClick={onBack}
        >
          Back
        </button>
        <p className="min-w-0 flex-1 truncate text-sm font-medium" title={name}>
          {name}
        </p>
      </header>

      <main className="relative min-h-0 flex-1 overflow-hidden">
        <div className="absolute inset-0 flex items-center justify-center p-4 sm:p-6">
          <img
            key={page}
            src={`yomu-local://archive/${archiveId}/${page}`}
            alt={`Page ${index + 1} of ${pages.length}`}
            className="max-h-full max-w-full select-none object-contain shadow-[0_12px_36px_-10px_rgba(0,0,0,0.6)] ring-1 ring-white/10"
            draggable={false}
          />
        </div>
      </main>

      <footer className="shrink-0 border-t border-border">
        <div className="h-0.5 w-full bg-surface-raised">
          <div
            className="h-full bg-accent transition-[width] duration-150 ease-out"
            style={{ width: `${position}%` }}
          />
        </div>
        <div className="grid h-14 grid-cols-3 items-center gap-3 px-4">
          <button
            type="button"
            className="justify-self-start rounded-md border border-border px-3 py-1.5 text-sm text-text-muted transition-colors hover:bg-surface-raised hover:text-text disabled:pointer-events-none disabled:opacity-40"
            disabled={single || index === 0}
            onClick={() => onStep(-1)}
          >
            Previous
          </button>
          <span
            className="justify-self-center text-xs tabular-nums text-text-muted"
            aria-live="polite"
          >
            {index + 1} / {pages.length}
          </span>
          <button
            type="button"
            className="justify-self-end rounded-md border border-border px-3 py-1.5 text-sm text-text-muted transition-colors hover:bg-surface-raised hover:text-text disabled:pointer-events-none disabled:opacity-40"
            disabled={single || index === last}
            onClick={() => onStep(1)}
          >
            Next
          </button>
        </div>
      </footer>
    </div>
  )
}
