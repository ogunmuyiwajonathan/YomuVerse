/**
 * Downloads, one page: manga cards with their chapter states, and a chapter list behind each card.
 * The engine still owns the queue and the files; this screen joins the two facts into cards and
 * follows them while the downloader runs.
 */
import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Download, Loader2, RotateCcw } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'

import { ConfirmDialog } from '@/components/ConfirmDialog'
import { EmptyState } from '@/components/EmptyState'
import { ItemContextMenu, type ItemContextMenuItem } from '@/components/ItemContextMenu'
import { MangaCover } from '@/components/MangaCover'
import { PageBanner } from '@/components/PageBanner'
import { ScreenHeader } from '@/components/ScreenHeader'
import { ToolbarButton } from '@/components/ToolbarButton'
import { WindowBar } from '@/components/WindowBar'
import { toast } from '@/store/toasts'
import {
  DOWNLOAD_BATCH_LIMIT,
  downloadsPollInterval,
  groupDownloadCards,
  mergeDownloadChapters,
  summarizeQueue,
  type DownloadChapterRow,
  type DownloadQueueItem,
  type DownloadedChapter
} from '@shared/download'
import { retryDownload } from './retryDownload'
import { ChapterPageThumb } from './ChapterPageThumb'
import { DownloadStateCount, DownloadStateIcon } from './DownloadStateIcon'

type WriteResult = { ok: boolean; error?: { message: string } }
type Confirmation = {
  title: string
  description: string
  confirmLabel: string
  run: () => Promise<void>
}

const STATE_LABEL: Record<DownloadChapterRow['state'], string> = {
  downloaded: 'Downloaded',
  downloading: 'Downloading',
  queued: 'Queued',
  failed: 'Failed',
  available: 'Available'
}

export function DownloadsScreen() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { mangaId: mangaIdParam } = useParams()
  const parsed = Number(mangaIdParam)
  const selected = Number.isFinite(parsed) && parsed > 0 ? parsed : null
  const [busy, setBusy] = useState(false)
  const [selecting, setSelecting] = useState(false)
  const [picked, setPicked] = useState<readonly number[]>([])
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)
  const [menu, setMenu] = useState<{
    mangaId: number
    point: { x: number; y: number }
    trigger: HTMLElement
  } | null>(null)

  const status = useQuery({
    queryKey: ['downloads'],
    queryFn: () => window.api.downloadsStatus(),
    refetchInterval: (query) =>
      downloadsPollInterval(query.state.data?.ok ? query.state.data.data.state : undefined)
  })
  const stored = useQuery({
    queryKey: ['downloads', 'stored'],
    queryFn: () => window.api.downloadsDownloaded(),
    refetchInterval: 5000
  })
  // One library call supplies every cover: the download types carry only an engine id and title.
  const library = useQuery({
    queryKey: ['library'],
    queryFn: () => window.api.libraryList(),
    staleTime: 60_000
  })
  const details = useQuery({
    queryKey: ['downloads', 'details', selected],
    queryFn: () => window.api.discoveryDetails(selected!),
    enabled: selected !== null,
    staleTime: 60_000
  })

  const queue = useMemo<readonly DownloadQueueItem[]>(
    () => (status.data?.ok ? status.data.data.queue : []),
    [status.data]
  )
  const storedChapters = useMemo<readonly DownloadedChapter[]>(
    () => (stored.data?.ok ? stored.data.data.chapters : []),
    [stored.data]
  )
  const covers = useMemo(
    () =>
      new Map(
        (library.data?.ok ? library.data.data : []).map((entry) => [entry.id, entry.thumbnailUrl] as const)
      ),
    [library.data]
  )
  const cards = useMemo(
    () => groupDownloadCards(queue, storedChapters, covers),
    [queue, storedChapters, covers]
  )
  const summary = summarizeQueue(queue)
  const started = status.data?.ok ? status.data.data.state === 'STARTED' : false

  const detail = details.data?.ok ? details.data.data : null
  const rows = useMemo(
    () => (selected === null ? [] : mergeDownloadChapters(queue, storedChapters, detail?.chapters ?? [])),
    [selected, queue, storedChapters, detail]
  )
  const visibleRows = useMemo(() => rows.filter((row) => row.state !== 'available'), [rows])
  const notDownloaded = rows.filter((row) => row.state === 'available').length
  const detailTitle =
    detail?.manga.title ?? cards.find((card) => card.mangaId === selected)?.title ?? `Manga ${selected}`
  const detailCover = detail?.manga.thumbnailUrl ?? (selected === null ? null : covers.get(selected) ?? null)

  const refresh = useCallback(async (): Promise<void> => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['downloads'] }),
      queryClient.invalidateQueries({ queryKey: ['downloads', 'stored'] })
    ])
  }, [queryClient])

  const write = async (run: Promise<WriteResult>, message: string): Promise<boolean> => {
    const result = await run
    if (!result.ok) {
      toast.error(message, result.error?.message ?? '')
      return false
    }
    await refresh()
    return true
  }

  async function retry(chapterId: number): Promise<void> {
    const result = await retryDownload(
      {
        downloadsDequeue: (id) => window.api.downloadsDequeue(id),
        downloadsEnqueue: (id) => window.api.downloadsEnqueue(id)
      },
      chapterId
    )
    if (!result.ok) {
      toast.error('Could not retry that chapter', result.message)
      return
    }
    await refresh()
  }

  /** Queue every chapter still missing for one manga, in the engine's bounded batches. */
  async function downloadAll(mangaId: number): Promise<void> {
    if (busy) return
    setBusy(true)
    try {
      const result = await window.api.discoveryDetails(mangaId)
      if (!result.ok) {
        toast.error('Could not list those chapters', result.error.message)
        return
      }
      const queuedIds = new Set(queue.map((item) => item.chapter.id))
      const storedIds = new Set(storedChapters.map((chapter) => chapter.id))
      const ids = result.data.chapters
        .filter((chapter) => !chapter.isDownloaded && !queuedIds.has(chapter.id) && !storedIds.has(chapter.id))
        .map((chapter) => chapter.id)
      if (ids.length === 0) {
        toast.info('Nothing to queue', 'Every chapter here is already stored or queued.')
        return
      }
      let queued = 0
      for (let i = 0; i < ids.length; i += DOWNLOAD_BATCH_LIMIT) {
        const batch = await window.api.downloadsEnqueueMany(ids.slice(i, i + DOWNLOAD_BATCH_LIMIT))
        if (!batch.ok) {
          toast.error('Could not queue those chapters', batch.error.message)
          break
        }
        queued += batch.data.queued
      }
      if (queued > 0) {
        toast.success(`Queued ${queued} chapters`, 'Follow them on this page.')
        await refresh()
      }
    } finally {
      setBusy(false)
    }
  }

  function askDelete(title: string, description: string, ids: number[], queuedIds: number[]): void {
    setConfirmation({
      title,
      description,
      confirmLabel: 'Delete',
      run: async () => {
        if (queuedIds.length > 0) {
          for (const id of queuedIds) await window.api.downloadsDequeue(id)
        }
        if (ids.length > 0) {
          const result = await window.api.downloadsDeleteFiles(ids)
          if (!result.ok) {
            toast.error('Could not delete those chapters', result.error.message)
            return
          }
        }
        toast.success(ids.length === 1 ? 'Chapter deleted' : `${ids.length} chapters deleted`)
        setPicked([])
        setSelecting(false)
        await refresh()
      }
    })
  }

  async function clearQueue(): Promise<void> {
    if (queue.length === 0) return
    const ids = queue.map((item) => item.chapter.id)
    const wasStarted = started
    const cleared = await write(window.api.downloadsClear(), 'Could not clear the queue')
    if (!cleared) return
    toast.info('Queue cleared', `${ids.length} chapters left the queue`, {
      label: 'Undo',
      run: () => {
        void (async () => {
          const restored = await window.api.downloadsEnqueueMany(ids.slice(0, DOWNLOAD_BATCH_LIMIT))
          if (!restored.ok) {
            toast.error('Could not restore the queue', restored.error.message)
            return
          }
          if (ids.length > DOWNLOAD_BATCH_LIMIT) {
            for (let i = DOWNLOAD_BATCH_LIMIT; i < ids.length; i += DOWNLOAD_BATCH_LIMIT) {
              await window.api.downloadsEnqueueMany(ids.slice(i, i + DOWNLOAD_BATCH_LIMIT))
            }
          }
          if (wasStarted) await window.api.downloadsSet(true)
          await refresh()
        })()
      }
    })
  }

  const menuItems: readonly ItemContextMenuItem[] = menu
    ? [
        {
          id: 'open',
          label: 'Open chapters',
          onSelect: () => navigate(`/downloads/${menu.mangaId}`)
        },
        {
          id: 'download-all',
          label: 'Download all',
          onSelect: () => void downloadAll(menu.mangaId)
        },
        {
          id: 'delete-all',
          label: 'Delete all for this manga',
          danger: true,
          onSelect: () => {
            const storedIds = storedChapters
              .filter((chapter) => chapter.manga.id === menu.mangaId)
              .map((chapter) => chapter.id)
            const queuedIds = queue
              .filter((item) => item.chapter.manga.id === menu.mangaId)
              .map((item) => item.chapter.id)
            askDelete(
              'Delete all downloaded chapters for this manga?',
              `This removes ${storedIds.length} stored chapters from disk and cancels ${queuedIds.length} queued chapters. It cannot be undone.`,
              storedIds,
              queuedIds
            )
          }
        },
        {
          id: 'clear-queue',
          label: 'Clear the whole queue',
          onSelect: () => void clearQueue()
        }
      ]
    : []

  const shell = (children: ReactNode): ReactNode => (
    <div className="relative h-full">
      <div className="relative isolate h-full overflow-y-auto" data-browse-scroller>
        <PageBanner heightClassName="h-[190px]" />
        <WindowBar testid="downloads-drag-bar" className="absolute inset-x-0 top-0 border-0 bg-transparent">
          {null}
        </WindowBar>
        <div className="mx-auto w-full max-w-5xl px-6 pt-5">
          <ScreenHeader
            icon={<Download aria-hidden="true" className="size-5" />}
            title="Downloads"
            subtitle="Chapters kept for reading offline."
          />
          <div className="mt-4 flex flex-wrap items-center gap-2" data-testid="downloads-controls">
            <ToolbarButton
              variant="glass"
              testId="downloads-pause"
              label="Pause all downloads"
              onClick={() => void write(window.api.downloadsSet(false), 'Could not pause the downloader')}
              disabled={!started}
              className="!px-3 !py-1.5 text-xs"
            >
              Pause all
            </ToolbarButton>
            <ToolbarButton
              variant={started ? 'glass' : 'glass-primary'}
              testId="downloads-start"
              label="Start all downloads"
              onClick={() => void write(window.api.downloadsSet(true), 'Could not start the downloader')}
              disabled={started}
              className="!px-3 !py-1.5 text-xs"
            >
              Start all
            </ToolbarButton>
            <ToolbarButton
              variant="glass"
              testId="downloads-clear"
              label="Clear the queue"
              onClick={() => void clearQueue()}
              disabled={queue.length === 0}
              className="!px-3 !py-1.5 text-xs"
            >
              Clear queue
            </ToolbarButton>
            <ToolbarButton
              variant="glass"
              testId="downloads-refresh"
              label="Refresh downloads"
              onClick={() => void refresh()}
              className="!px-3 !py-1.5 text-xs"
            >
              Refresh
            </ToolbarButton>
            <span className="text-xs text-text-subtle" data-testid="downloads-summary">
              {[
                summary.downloading > 0 ? `${summary.downloading} downloading` : null,
                summary.waiting > 0 ? `${summary.waiting} queued` : null,
                summary.failed > 0 ? `${summary.failed} failed` : null,
                storedChapters.length > 0 ? `${storedChapters.length} stored` : null
              ]
                .filter(Boolean)
                .join(' · ') || 'Nothing queued'}
            </span>
          </div>
        </div>
        <div className="mx-auto w-full max-w-5xl px-6 py-4">{children}</div>
      </div>
      <ConfirmDialog
        open={confirmation !== null}
        title={confirmation?.title ?? ''}
        description={confirmation?.description}
        confirmLabel={confirmation?.confirmLabel ?? 'Delete'}
        destructive
        onCancel={() => setConfirmation(null)}
        onConfirm={() => {
          const run = confirmation?.run
          setConfirmation(null)
          if (run) void run()
        }}
      />
    </div>
  )

  if (selected !== null) {
    const counts = rows.reduce(
      (acc, row) => {
        acc[row.state] += 1
        return acc
      },
      { downloaded: 0, downloading: 0, queued: 0, failed: 0, available: 0 } as Record<
        DownloadChapterRow['state'],
        number
      >
    )
    return shell(
      <section data-testid="downloads-manga" className="min-w-0">
        <button
          type="button"
          data-testid="downloads-back"
          onClick={() => navigate('/downloads')}
          className="hit-target inline-flex cursor-pointer items-center gap-1.5 rounded-pill py-1 pr-3 text-sm text-text-muted hover:text-text"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Downloads
        </button>
        <div className="mt-3 flex flex-col gap-6 sm:flex-row">
          <MangaCover
            src={detailCover}
            title={detailTitle}
            className="aspect-2/3 w-40 shrink-0"
            width={320}
            icon
          />
          <div className="min-w-0">
            <h2 className="line-clamp-2 text-2xl font-semibold">{detailTitle}</h2>
            <p className="mt-2 text-sm text-text-muted">
              {detail?.manga.status ?? 'Unknown'} · {detail?.chapters.length ?? counts.downloaded} chapters
            </p>
            <p className="mt-1 text-xs text-text-subtle">
              {counts.downloaded} downloaded · {counts.downloading} downloading · {counts.queued} queued
              {counts.failed > 0 ? ` · ${counts.failed} failed` : ''} · {notDownloaded} not downloaded
            </p>
            <p className="mt-1 text-xs text-text-muted">{detail?.manga.author ?? ''}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <ToolbarButton
                variant="glass-primary"
                testId="downloads-download-all"
                label="Download all chapters of this manga"
                onClick={() => void downloadAll(selected)}
                disabled={busy || details.isPending}
                className="!px-3 !py-1 text-xs"
              >
                {busy ? 'Queuing…' : 'Download all'}
              </ToolbarButton>
              <ToolbarButton
                variant="glass"
                testId="downloads-select"
                label={selecting ? 'Cancel selection' : 'Select downloaded chapters to delete'}
                onClick={() => {
                  setSelecting((value) => !value)
                  setPicked([])
                }}
                className="!px-3 !py-1 text-xs"
              >
                {selecting ? 'Cancel' : 'Select'}
              </ToolbarButton>
              {selecting && picked.length > 0 ? (
                <ToolbarButton
                  variant="glass"
                  testId="downloads-delete-selected"
                  label={`Delete ${picked.length} selected chapters`}
                  onClick={() =>
                    askDelete(
                      `Delete ${picked.length} chapters?`,
                      'The stored chapter files will be removed from this device. This cannot be undone.',
                      [...picked],
                      []
                    )
                  }
                  className="!px-3 !py-1 text-xs"
                >
                  Delete selected ({picked.length})
                </ToolbarButton>
              ) : null}
            </div>
          </div>
        </div>

        {details.isPending ? (
          <p role="status" className="mt-6 flex items-center gap-2 text-sm text-text-muted">
            <Loader2 className="size-4 animate-spin text-accent" aria-hidden="true" />
            Loading chapters…
          </p>
        ) : null}
        {details.isError ? (
          <p className="mt-6 text-sm text-warning">The chapter list could not be loaded. Use Refresh to try again.</p>
        ) : null}

        <div className="mt-5 space-y-2" data-testid="downloads-chapters">
          {visibleRows.map((row) => (
            <div
              key={row.id}
              data-testid={`downloads-chapter-${row.id}`}
              className="flex items-center gap-3 rounded-card border border-border/60 bg-surface-raised p-3"
            >
              {row.state === 'downloaded' ? (
                <ChapterPageThumb
                  chapterId={row.id}
                  label={row.chapterNumber === null ? '#' : `#${row.chapterNumber}`}
                />
              ) : null}
              {selecting && row.state === 'downloaded' ? (
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={picked.includes(row.id)}
                  aria-label={`Select chapter ${row.chapterNumber ?? row.id}`}
                  data-testid={`downloads-pick-${row.id}`}
                  onClick={() =>
                    setPicked((current) =>
                      current.includes(row.id) ? current.filter((id) => id !== row.id) : [...current, row.id]
                    )
                  }
                  className="hit-target grid size-7 shrink-0 place-items-center rounded-md border border-border text-sm text-text-muted hover:border-accent"
                >
                  {picked.includes(row.id) ? '✓' : ''}
                </button>
              ) : null}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {row.chapterNumber === null ? row.name : `#${row.chapterNumber} · ${row.name}`}
                </p>
                <p className="mt-0.5 text-xs text-text-subtle">{STATE_LABEL[row.state]}</p>
                {row.state === 'downloading' ? (
                  <div
                    className="mt-2 h-1 overflow-hidden rounded-pill bg-black/30"
                    role="progressbar"
                    aria-valuenow={row.progress ?? 0}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div
                      className="h-full bg-accent transition-[width] duration-200"
                      style={{ width: `${row.progress ?? 0}%` }}
                    />
                  </div>
                ) : null}
              </div>
              <DownloadStateIcon state={row.state} percent={row.progress} />
              {!selecting && row.state === 'failed' ? (
                <button
                  type="button"
                  data-testid={`downloads-retry-${row.id}`}
                  onClick={() => void retry(row.id)}
                  aria-label={`Retry chapter ${row.chapterNumber ?? row.id}`}
                  className="hit-target grid size-8 shrink-0 place-items-center rounded-pill border border-warning/50 text-warning hover:border-warning"
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                </button>
              ) : null}
              {!selecting && (row.state === 'queued' || row.state === 'failed') ? (
                <button
                  type="button"
                  data-testid={`downloads-cancel-${row.id}`}
                  onClick={() => void write(window.api.downloadsDequeue(row.id), 'Could not cancel that download')}
                  aria-label={`Cancel chapter ${row.chapterNumber ?? row.id}`}
                  className="hit-target grid size-8 shrink-0 place-items-center rounded-pill border border-border text-text-muted hover:border-accent hover:text-text"
                >
                  <span aria-hidden="true">×</span>
                </button>
              ) : null}
              {!selecting && row.state === 'downloaded' ? (
                <button
                  type="button"
                  data-testid={`downloads-read-${row.id}`}
                  onClick={() => navigate(`/read/${selected}?chapter=${row.id}`)}
                  className="hit-target shrink-0 rounded-pill border border-accent/60 px-2.5 py-1 text-xs text-text hover:bg-active-tint"
                >
                  Read
                </button>
              ) : null}
              {!selecting && row.state === 'downloaded' ? (
                <button
                  type="button"
                  data-testid={`downloads-delete-${row.id}`}
                  aria-label={`Delete stored chapter ${row.chapterNumber ?? row.id}`}
                  onClick={() =>
                    askDelete(
                      'Delete this downloaded chapter?',
                      `Chapter ${row.chapterNumber ?? row.id} will be removed from this device. This cannot be undone.`,
                      [row.id],
                      []
                    )
                  }
                  className="hit-target grid size-8 shrink-0 place-items-center rounded-pill border border-border text-text-muted hover:border-warning hover:text-warning"
                >
                  <span aria-hidden="true">×</span>
                </button>
              ) : null}
            </div>
          ))}
        </div>
      </section>
    )
  }

  return shell(
    <section data-testid="downloads-grid" className="min-w-0">
      {cards.length === 0 ? (
        <EmptyState
          title="No downloads yet"
          description="Chapters you download from any manga show up here as a cover, with their progress and stored chapters together."
        />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {cards.map((card) => (
            <button
              key={card.mangaId}
              type="button"
              data-testid={`downloads-card-${card.mangaId}`}
              onClick={() => navigate(`/downloads/${card.mangaId}`)}
              onContextMenu={(event) => {
                event.preventDefault()
                setMenu({
                  mangaId: card.mangaId,
                  point: { x: event.clientX, y: event.clientY },
                  trigger: event.currentTarget
                })
              }}
              onKeyDown={(event) => {
                if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return
                event.preventDefault()
                const rect = event.currentTarget.getBoundingClientRect()
                setMenu({
                  mangaId: card.mangaId,
                  point: { x: rect.left + 24, y: rect.top + 24 },
                  trigger: event.currentTarget
                })
              }}
              aria-haspopup="menu"
              className="min-w-0 cursor-pointer overflow-hidden rounded-card border border-border/60 bg-surface-raised text-left transition-colors hover:border-accent focus-visible:outline-2 focus-visible:outline-accent"
            >
              <div className="relative aspect-2/3 w-full overflow-hidden bg-surface">
                <MangaCover src={card.thumbnailUrl} title={card.title} className="size-full" width={320} />
                {card.progress !== null ? (
                  <div
                    className="absolute inset-x-0 bottom-0 h-1.5 bg-black/50"
                    role="progressbar"
                    aria-valuenow={card.progress}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div className="h-full bg-accent" style={{ width: `${card.progress}%` }} />
                  </div>
                ) : null}
              </div>
              <div className="p-2">
                <p className="line-clamp-1 text-xs font-medium" title={card.title}>{card.title}</p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-text-subtle">
                  {card.downloading > 0 ? <DownloadStateCount state="downloading" count={card.downloading} /> : null}
                  {card.queued > 0 ? <DownloadStateCount state="queued" count={card.queued} /> : null}
                  {card.failed > 0 ? <DownloadStateCount state="failed" count={card.failed} /> : null}
                  {card.downloaded > 0 ? <DownloadStateCount state="downloaded" count={card.downloaded} /> : null}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
      {menu ? (
        <ItemContextMenu
          title={`Downloads for ${cards.find((card) => card.mangaId === menu.mangaId)?.title ?? menu.mangaId}`}
          point={menu.point}
          trigger={menu.trigger}
          items={menuItems}
          onClose={() => setMenu(null)}
        />
      ) : null}
    </section>
  )
}
