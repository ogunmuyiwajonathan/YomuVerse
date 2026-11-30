/**
 * Screenshot tiles for the virtual Library "Screenshots" category (owner 2026-11-30): page images
 * saved locally from the manga reader, with no engine source requirement. Clicking a tile opens a
 * full-screen lightbox so it can be viewed without opening the file folder.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, FolderOpen, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'

import { toast } from '@/store/toasts'
import { SCREENSHOTS_QUERY_KEY, fetchScreenshots, type ScreenshotEntry } from './useScreenshotCount'

function shotActions(shot: ScreenshotEntry, done: () => void) {
  return {
    copy: async () => {
      const result = await window.api.screenshotsClipboard(shot.id)
      if (!result.ok) toast.error('Could not copy that image', result.error.message)
      else toast.success('Copied to clipboard')
      done()
    },
    reveal: async () => {
      const result = await window.api.screenshotsReveal(shot.id)
      if (!result.ok) toast.error('Could not open that folder', result.error.message)
      done()
    },
    remove: async () => {
      const result = await window.api.screenshotsDelete(shot.id)
      if (!result.ok) toast.error('Could not delete that screenshot', result.error.message)
      else toast.success('Screenshot deleted')
      done()
    }
  }
}

function ShotImage({ shot }: { shot: ScreenshotEntry }) {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    let active = true
    void window.api.screenshotsData(shot.id).then((result) => {
      if (active && result.ok) setSrc(result.data)
    })
    return () => {
      active = false
    }
  }, [shot.id])
  return src ? (
    <img src={src} alt={`${shot.mangaTitle} page ${shot.pageNumber}`} className="size-full object-contain" draggable={false} />
  ) : (
    <div className="grid size-full place-items-center text-xs text-text-subtle">Loading…</div>
  )
}

function ShotButtons({ shot, onChanged }: { shot: ScreenshotEntry; onChanged: () => void }) {
  const [busy, setBusy] = useState(false)
  const run = async (kind: 'copy' | 'reveal' | 'remove') => {
    setBusy(true)
    try {
      await shotActions(shot, onChanged)[kind]()
    } catch (error) {
      toast.error('Could not complete that', error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        aria-label="Copy screenshot image"
        title="Copy image"
        data-testid={`screenshot-copy-${shot.id}`}
        disabled={busy}
        onClick={() => void run('copy')}
        className="hit-target grid size-7 place-items-center rounded-pill border border-border text-text-muted transition-colors hover:border-accent hover:text-text disabled:opacity-40"
      >
        <Copy aria-hidden="true" className="size-3.5" />
      </button>
      <button
        type="button"
        aria-label="Show screenshot in folder"
        title="Show in folder"
        data-testid={`screenshot-reveal-${shot.id}`}
        onClick={() => void run('reveal')}
        className="hit-target grid size-7 place-items-center rounded-pill border border-border text-text-muted transition-colors hover:border-accent hover:text-text"
      >
        <FolderOpen aria-hidden="true" className="size-3.5" />
      </button>
      <button
        type="button"
        aria-label="Delete screenshot"
        title="Delete screenshot"
        data-testid={`screenshot-delete-${shot.id}`}
        onClick={() => void run('remove')}
        className="hit-target ml-auto grid size-7 place-items-center rounded-pill border border-border text-text-muted transition-colors hover:border-warning hover:text-warning"
      >
        <Trash2 aria-hidden="true" className="size-3.5" />
      </button>
    </div>
  )
}

function Lightbox({ shot, onClose, onChanged }: { shot: ScreenshotEntry; onClose: () => void; onChanged: () => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-black/85 p-6"
      data-testid="screenshot-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={`${shot.mangaTitle} page ${shot.pageNumber}`}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="max-h-[82vh] max-w-full overflow-hidden rounded-card bg-surface-raised shadow-2xl ring-1 ring-white/10">
        <div className="max-h-[82vh] max-w-[92vw] overflow-hidden">
          <ShotImage shot={shot} />
        </div>
      </div>
      <div className="flex w-full max-w-3xl items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-text">{shot.mangaTitle}</p>
          <p className="truncate text-xs text-text-muted">{shot.chapterTitle} · page {shot.pageNumber}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2 rounded-pill border border-border bg-surface/90 px-2 py-1 shadow-md backdrop-blur-md">
          <ShotButtons shot={shot} onChanged={onChanged} />
          <button
            type="button"
            aria-label="Close screenshot"
            title="Close"
            data-testid="screenshot-close"
            onClick={onClose}
            className="hit-target grid size-7 place-items-center rounded-pill border border-border text-text-muted transition-colors hover:border-accent hover:text-text"
          >
            <X aria-hidden="true" className="size-3.5" />
          </button>
        </div>
      </div>
    </div>
  )
}

export function ScreenshotGrid() {
  const queryClient = useQueryClient()
  const [openId, setOpenId] = useState<number | null>(null)
  const shots = useQuery({ queryKey: SCREENSHOTS_QUERY_KEY, queryFn: fetchScreenshots, staleTime: 30_000 })
  const items = shots.data?.ok ? shots.data.data : []
  const changed = () => void queryClient.invalidateQueries({ queryKey: SCREENSHOTS_QUERY_KEY })
  const open = items.find((shot) => shot.id === openId) ?? null

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6" data-testid="screenshots-grid">
      {items.map((shot) => (
        <div key={shot.id} className="overflow-hidden rounded-card border border-border/60 bg-surface-raised" data-testid={`screenshot-${shot.id}`}>
          <button
            type="button"
            aria-label={`View screenshot of ${shot.mangaTitle} page ${shot.pageNumber}`}
            title="View screenshot"
            data-testid={`screenshot-open-${shot.id}`}
            onClick={() => setOpenId(shot.id)}
            className="relative block aspect-[2/3] w-full cursor-pointer overflow-hidden bg-surface"
          >
            <ShotImage shot={shot} />
            <span className="absolute right-1.5 bottom-1.5 rounded-pill border border-border bg-surface/85 px-1.5 py-0.5 text-[11px] tabular-nums text-text">
              p{shot.pageNumber}
            </span>
          </button>
          <div className="p-2">
            <p className="line-clamp-1 text-xs font-medium" title={shot.mangaTitle}>{shot.mangaTitle}</p>
            <p className="mt-0.5 line-clamp-1 text-[11px] text-text-subtle" title={shot.chapterTitle}>{shot.chapterTitle}</p>
            <div className="mt-2">
              <ShotButtons shot={shot} onChanged={changed} />
            </div>
          </div>
        </div>
      ))}
      {open ? <Lightbox shot={open} onClose={() => setOpenId(null)} onChanged={changed} /> : null}
    </div>
  )
}
