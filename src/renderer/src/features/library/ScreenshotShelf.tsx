/**
 * Screenshot tiles for the virtual Library "Screenshots" category (owner 2026-11-30): page images
 * saved locally from the manga reader, with no engine source requirement. Clicking a tile opens a
 * full-screen lightbox so it can be viewed without opening the file folder.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, FolderOpen, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'

import { ItemContextMenu, type ItemContextMenuItem } from '@/components/ItemContextMenu'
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

type ShotAction = 'copy' | 'reveal' | 'remove'

/** One runner per tile: the visible buttons and the right-click menu call the same handlers. */
function useShotRunner(shot: ScreenshotEntry, onChanged: () => void) {
  const [busy, setBusy] = useState(false)
  const run = useCallback(
    async (kind: ShotAction) => {
      setBusy(true)
      try {
        await shotActions(shot, onChanged)[kind]()
      } catch (error) {
        toast.error('Could not complete that', error instanceof Error ? error.message : String(error))
      } finally {
        setBusy(false)
      }
    },
    [shot, onChanged]
  )
  return { busy, run }
}

function ShotButtons({
  shotId,
  busy,
  run
}: {
  shotId: number
  busy: boolean
  run: (kind: ShotAction) => Promise<void>
}) {
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        aria-label="Copy screenshot image"
        title="Copy image"
        data-testid={`screenshot-copy-${shotId}`}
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
        data-testid={`screenshot-reveal-${shotId}`}
        onClick={() => void run('reveal')}
        className="hit-target grid size-7 place-items-center rounded-pill border border-border text-text-muted transition-colors hover:border-accent hover:text-text"
      >
        <FolderOpen aria-hidden="true" className="size-3.5" />
      </button>
      <button
        type="button"
        aria-label="Delete screenshot"
        title="Delete screenshot"
        data-testid={`screenshot-delete-${shotId}`}
        onClick={() => void run('remove')}
        className="hit-target ml-auto grid size-7 place-items-center rounded-pill border border-border text-text-muted transition-colors hover:border-warning hover:text-warning"
      >
        <Trash2 aria-hidden="true" className="size-3.5" />
      </button>
    </div>
  )
}

function Lightbox({ shot, onClose, onChanged }: { shot: ScreenshotEntry; onClose: () => void; onChanged: () => void }) {
  const { busy, run } = useShotRunner(shot, onChanged)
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
          <ShotButtons shotId={shot.id} busy={busy} run={run} />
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

function ShotTile({
  shot,
  onOpen,
  onChanged
}: {
  shot: ScreenshotEntry
  onOpen: () => void
  onChanged: () => void
}) {
  const { busy, run } = useShotRunner(shot, onChanged)
  const [menu, setMenu] = useState<{
    point: { x: number; y: number }
    trigger: HTMLElement
  } | null>(null)
  const items: readonly ItemContextMenuItem[] = [
    { id: 'copy', label: 'Copy image', icon: <Copy aria-hidden="true" />, onSelect: () => void run('copy') },
    {
      id: 'reveal',
      label: 'Show in folder',
      icon: <FolderOpen aria-hidden="true" />,
      onSelect: () => void run('reveal')
    },
    {
      id: 'remove',
      label: 'Delete screenshot',
      icon: <Trash2 aria-hidden="true" />,
      danger: true,
      onSelect: () => void run('remove')
    }
  ]
  const openMenu = (point: { x: number; y: number }, trigger: HTMLElement): void => setMenu({ point, trigger })

  return (
    <div className="overflow-hidden rounded-card border border-border/60 bg-surface-raised" data-testid={`screenshot-${shot.id}`}>
      <button
        type="button"
        aria-label={`View screenshot of ${shot.mangaTitle} page ${shot.pageNumber}`}
        title="View screenshot"
        aria-haspopup="menu"
        aria-expanded={menu !== null}
        data-testid={`screenshot-open-${shot.id}`}
        onClick={onOpen}
        onContextMenu={(event) => {
          event.preventDefault()
          openMenu({ x: event.clientX, y: event.clientY }, event.currentTarget)
        }}
        onKeyDown={(event) => {
          if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return
          event.preventDefault()
          const rect = event.currentTarget.getBoundingClientRect()
          openMenu({ x: rect.left + 24, y: rect.bottom - 8 }, event.currentTarget)
        }}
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
          <ShotButtons shotId={shot.id} busy={busy} run={run} />
        </div>
      </div>
      {menu ? (
        <ItemContextMenu
          title={`${shot.mangaTitle} page ${shot.pageNumber}`}
          point={menu.point}
          trigger={menu.trigger}
          items={items}
          onClose={() => setMenu(null)}
        />
      ) : null}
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
        <ShotTile
          key={shot.id}
          shot={shot}
          onOpen={() => setOpenId(shot.id)}
          onChanged={changed}
        />
      ))}
      {open ? <Lightbox shot={open} onClose={() => setOpenId(null)} onChanged={changed} /> : null}
    </div>
  )
}
