import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'

import type { LocalArchive } from '@shared/local'

/**
 * FR-DL-05: a dropped archive, read straight from the app's own copy — no source, no engine, no
 * network. Pages are served by the `yomu-local` protocol, so the same CSP that guards engine
 * images guards these too.
 *
 * The view is deliberately a reader and not a library entry: one archive, one scroll, arrows and
 * Esc. Closing it forgets the archive id; reopening happens by dropping the file again.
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

  const pages = archive?.pages ?? []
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

  const message = id ? error : 'That archive is not available.'

  if (message !== null) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-zinc-950 px-8 text-center text-zinc-200">
        <p className="text-lg font-medium">{message}</p>
        <p className="max-w-md text-sm text-zinc-400">
          Drop the .cbz or .zip on the window again to reopen it.
        </p>
        <button
          type="button"
          className="rounded-md bg-zinc-800 px-4 py-2 text-sm font-medium hover:bg-zinc-700"
          onClick={() => navigate(-1)}
        >
          Go back
        </button>
      </div>
    )
  }

  if (!archive) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-950 text-sm text-zinc-400">
        Opening archive…
      </div>
    )
  }

  const page = pages[index] ?? pages[0]

  return (
    <div className="flex min-h-screen flex-col bg-zinc-950 text-zinc-100">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-zinc-800 px-4 text-sm">
        <button
          type="button"
          className="rounded px-2 py-1 text-zinc-300 hover:bg-zinc-800 hover:text-white"
          onClick={() => navigate(-1)}
        >
          Back
        </button>
        <p className="min-w-0 flex-1 truncate font-medium" title={archive.name}>
          {archive.name}
        </p>
        <span className="text-zinc-400">
          {index + 1} / {pages.length}
        </span>
      </header>
      <main className="flex flex-1 flex-col items-center gap-2 overflow-y-auto p-4">
        <img
          key={page}
          src={`yomu-local://archive/${archive.id}/${page}`}
          alt={`Page ${index + 1} of ${pages.length}`}
          className="max-w-full"
        />
        <div className="flex items-center gap-3 py-2">
          <button
            type="button"
            className="rounded bg-zinc-800 px-3 py-1 text-sm disabled:opacity-40"
            disabled={index === 0}
            onClick={() => step(-1)}
          >
            Previous
          </button>
          <button
            type="button"
            className="rounded bg-zinc-800 px-3 py-1 text-sm disabled:opacity-40"
            disabled={index === last}
            onClick={() => step(1)}
          >
            Next
          </button>
        </div>
      </main>
    </div>
  )
}
