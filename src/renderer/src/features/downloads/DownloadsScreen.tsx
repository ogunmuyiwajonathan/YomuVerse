/**
 * Downloads, one page: manga cards with their chapter states, and a chapter list behind each card.
 * The engine still owns the queue and the files; this screen joins the two facts into cards and
 * follows them while the downloader runs.
 */
import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Download, Loader2, RotateCcw } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'

import { EmptyState } from '@/components/EmptyState'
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
  nextUnread,
  summarizeQueue,
  type DownloadChapterRow,
  type DownloadQueueItem,
  type DownloadedChapter
} from '@shared/download'
import { retryDownload } from './retryDownload'

type WriteResult = { ok: boolean; error?: { message: string } }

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

  async function queueUnread(): Promise<void> {
    if (selected === null || busy) return
    const picked = nextUnread(
      rows.filter((row) => row.state === 'available').map((row) => ({ id: row.id, isRead: row.isRead })),
      DOWNLOAD_BATCH_LIMIT
    )
    if (picked.length === 0) {
      toast.info('Nothing left to queue', 'Every chapter here is already downloaded, queued or read.')
      return
    }
    setBusy(true)
    try {
      const result = await window.api.downloadsEnqueueMany(picked.map((row) => row.id))
      if (result.ok) {
        toast.success(`Queued ${result.data.queued} chapters`, 'Follow them on this page.')
        await refresh()
      } else toast.error('Could not queue those chapters', result.error.message)
    } finally {
      setBusy(false)
    }
  }

  async function startAll(next: boolean): Promise<void> {
    await write(window.api.downloadsSet(next), 'Could not change the downloader')
  }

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
              variant={started ? 'glass-primary' : 'glass'}
              testId="downloads-toggle"
              label={started ? 'Pause all downloads' : 'Start all downloads'}
              onClick={() => void startAll(!started)}
              className="!px-3 !py-1.5 text-xs"
            >
              {started ? 'Pause all' : 'Start all'}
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
    </div>
  )

  if (selected !== null) {
    const statuses = rows.reduce(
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
        <div className="mt-3 flex items-center gap-4">
          <MangaCover src={detailCover} title={detailTitle} className="size-20 shrink-0" width={160} icon />
          <div className="min-w-0">
            <h2 className="line-clamp-2 text-lg font-semibold">{detailTitle}</h2>
            <p className="mt-1 text-xs text-text-muted">
              {statuses.downloaded} downloaded · {statuses.downloading} downloading · {statuses.queued} queued
              {statuses.failed > 0 ? ` · ${statuses.failed} failed` : ''}
            </p>
            <ToolbarButton
              variant="glass"
              testId="downloads-queue-unread"
              label="Queue the next unread chapters for this manga"
              onClick={() => void queueUnread()}
              disabled={busy || details.isPending}
              className="mt-2 !px-3 !py-1 text-xs"
            >
              {busy ? 'Queuing…' : 'Download unread'}
            </ToolbarButton>
          </div>
        </div>

        {details.isPending ? (
          <p role="status" className="mt-6 flex items-center gap-2 text-sm text-text-muted">
            <Loader2 className="size-4 animate-spin text-accent" aria-hidden="true" />
            Loading chapters…
          </p>
        ) : null}
        {details.isError ? (
          <p className="mt-6 text-sm text-warning">
            The chapter list could not be loaded. Use Refresh to try again.
          </p>
        ) : null}

        <div className="mt-5 space-y-2" data-testid="downloads-chapters">
          {rows.map((row) => (
            <div
              key={row.id}
              data-testid={`downloads-chapter-${row.id}`}
              className="flex items-center gap-3 rounded-card border border-border/60 bg-surface-raised p-3"
            >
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
              <span
                className={`shrink-0 rounded-pill border px-2 py-0.5 text-[11px] ${
                  row.state === 'failed'
                    ? 'border-warning/50 text-warning'
                    : row.state === 'downloaded'
                      ? 'border-success/40 text-success'
                      : 'border-border/70 text-text-muted'
                }`}
              >
                {row.state === 'downloading' && row.progress !== null
                  ? `${row.progress}%`
                  : STATE_LABEL[row.state]}
              </span>
              {row.state === 'failed' ? (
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
              {row.state === 'queued' || row.state === 'failed' ? (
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
              {row.state === 'downloaded' ? (
                <button
                  type="button"
                  data-testid={`downloads-read-${row.id}`}
                  onClick={() => navigate(`/read/${selected}?chapter=${row.id}`)}
                  className="hit-target shrink-0 rounded-pill border border-accent/60 px-2.5 py-1 text-xs text-text hover:bg-active-tint"
                >
                  Read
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
                <p className="mt-0.5 text-[11px] text-text-subtle">
                  {[
                    card.downloading > 0 ? `${card.downloading} downloading` : null,
                    card.queued > 0 ? `${card.queued} queued` : null,
                    card.failed > 0 ? `${card.failed} failed` : null,
                    card.downloaded > 0 ? `${card.downloaded} stored` : null
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
