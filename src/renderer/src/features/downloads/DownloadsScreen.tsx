import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { DOWNLOADS_EMPTY_STATE } from '@/features/empty-states'
import { EmptyState } from '@/components/EmptyState'
import { PageBanner } from '@/components/PageBanner'
import { ScreenHeader } from '@/components/ScreenHeader'
import { WindowBar } from '@/components/WindowBar'
import { toast } from '@/store/toasts'
import { downloadsPollInterval, groupDownloaded, moveTarget, summarizeQueue } from '@shared/download'
import { retryDownload } from './retryDownload'

type WriteResult = { ok: boolean; error?: { message: string } }

/** FR-DL-01: the engine-owned download queue, polled while the screen is open. */
export function DownloadsScreen() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  // Two tabs, the same pattern as Extensions/Repos: either job can be long enough to bury the other.
  const [tab, setTab] = useState<'downloading' | 'downloaded'>('downloading')
  const status = useQuery({
    queryKey: ['downloads'],
    queryFn: () => window.api.downloadsStatus(),
    // React Query passes the current result back, so the cadence follows the engine's own state
    // without a second copy of it in component state. Writes already invalidate this query.
    refetchInterval: (query) =>
      downloadsPollInterval(
        query.state.data?.ok ? query.state.data.data.state : undefined
      )
  })
  // The queue empties on Clear/restart while the files stay — two separate facts, two columns.
  const stored = useQuery({
    queryKey: ['downloads', 'stored'],
    queryFn: () => window.api.downloadsDownloaded(),
    refetchInterval: 5000
  })
  const queue = status.data?.ok ? status.data.data.queue : []
  const activeQueue = queue.filter((item) => item.state !== 'FINISHED')
  const storedChapters = stored.data?.ok ? stored.data.data.chapters : []
  const storedGroups = groupDownloaded(storedChapters)
  const started = status.data?.ok ? status.data.data.state === 'STARTED' : false
  const summary = summarizeQueue(queue)

  const write = async (run: Promise<WriteResult>, message: string): Promise<boolean> => {
    const result = await run
    if (!result.ok) {
      toast.error(message, result.error?.message ?? '')
      return false
    }
    void queryClient.invalidateQueries({ queryKey: ['downloads'] })
    return true
  }

  /**
   * FR-UI-06: clearing the queue is reversible — the files stay and the ids are still here — so
   * it offers Undo instead of a confirmation dialog. Undo re-queues in the same order and resumes
   * the downloader only if it was running when the queue was cleared.
   */
  async function clearQueue(): Promise<void> {
    const ids = queue.map((item) => item.chapter.id)
    const wasStarted = started
    const cleared = await write(window.api.downloadsClear(), 'Could not clear the queue')
    if (!cleared || ids.length === 0) return
    toast.info(
      'Queue cleared',
      ids.length === 1 ? '1 chapter left the queue' : `${ids.length} chapters left the queue`,
      {
        label: 'Undo',
        run: () => {
          void (async () => {
            const restored = await window.api.downloadsEnqueueMany(ids)
            if (!restored.ok) {
              toast.error('Could not restore the queue', restored.error.message)
              return
            }
            if (wasStarted) await window.api.downloadsSet(true)
            void queryClient.invalidateQueries({ queryKey: ['downloads'] })
          })()
        }
      }
    )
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
    void queryClient.invalidateQueries({ queryKey: ['downloads'] })
  }

  return (
    <div className="relative h-full">
      <div className="relative isolate h-full overflow-y-auto">
        <PageBanner heightClassName="h-[190px]" />
        <WindowBar
          testid="downloads-drag-bar"
          className="absolute inset-x-0 top-0 border-0 bg-transparent"
        >
          {null}
        </WindowBar>
        <div className="mx-auto w-full max-w-5xl px-6 pt-5">
          <ScreenHeader
            icon={<Download aria-hidden="true" className="size-5" />}
            title="Downloads"
            subtitle="Chapters kept for reading offline."
          />
          <div className="mt-4 flex flex-wrap items-center gap-2" data-testid="downloads-controls">
            <button
              type="button"
              data-testid="downloads-toggle"
              onClick={() =>
                void write(window.api.downloadsSet(!started), 'Could not change the downloader')
              }
              className="hit-target rounded-pill border border-border px-3 py-1.5 text-xs text-text transition-colors hover:border-accent"
            >
              {started ? 'Stop downloader' : 'Start downloader'}
            </button>
            {queue.length > 0 ? (
              <button
                type="button"
                data-testid="downloads-clear"
                onClick={() => void clearQueue()}
                className="hit-target rounded-pill border border-border px-3 py-1.5 text-xs text-text-muted transition-colors hover:border-accent hover:text-text"
              >
                Clear queue
              </button>
            ) : null}
            <span className="text-xs text-text-subtle" data-testid="downloads-state">
              {started ? 'Running' : 'Paused'}
            </span>
            {queue.length > 0 ? (
              <span className="text-xs text-text-subtle" data-testid="downloads-summary">
                {[
                  summary.downloading > 0 ? `${summary.downloading} downloading` : null,
                  summary.waiting > 0 ? `${summary.waiting} waiting` : null,
                  summary.failed > 0 ? `${summary.failed} failed` : null,
                  summary.finished > 0 ? `${summary.finished} finished` : null
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            ) : null}
          </div>
        </div>

        <div className="mx-auto w-full max-w-5xl px-6">
          <div role="tablist" aria-label="Downloads sections" className="mt-6 flex items-center gap-1 border-b border-border">
            <button
              type="button"
              role="tab"
              id="downloads-tab-downloading"
              aria-selected={tab === 'downloading'}
              aria-controls="downloads-panel"
              data-testid="downloads-tab-downloading"
              onClick={() => setTab('downloading')}
              className={`hit-target -mb-px cursor-pointer rounded-t-card border-b-2 px-4 text-sm font-medium transition-colors ${
                tab === 'downloading'
                  ? 'border-accent text-text'
                  : 'border-transparent text-text-muted hover:text-text'
              }`}
            >
              Downloading
              <span className="ml-2 text-xs text-text-subtle" data-testid="downloads-tab-downloading-count">
                {activeQueue.length}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              id="downloads-tab-downloaded"
              aria-selected={tab === 'downloaded'}
              aria-controls="downloads-panel"
              data-testid="downloads-tab-downloaded"
              onClick={() => setTab('downloaded')}
              className={`hit-target -mb-px cursor-pointer rounded-t-card border-b-2 px-4 text-sm font-medium transition-colors ${
                tab === 'downloaded'
                  ? 'border-accent text-text'
                  : 'border-transparent text-text-muted hover:text-text'
              }`}
            >
              Downloaded
              <span className="ml-2 text-xs text-text-subtle" data-testid="downloads-tab-downloaded-count">
                {storedChapters.length}
              </span>
            </button>
          </div>
        </div>

        {queue.length === 0 && storedGroups.length === 0 ? (
          <EmptyState
            title={DOWNLOADS_EMPTY_STATE.title}
            description={DOWNLOADS_EMPTY_STATE.description}
            glyph={<Download aria-hidden="true" className="size-7" />}
            action={
              <button
                type="button"
                onClick={() => navigate(DOWNLOADS_EMPTY_STATE.actionTo)}
                className="hit-target btn-primary cursor-pointer rounded-pill px-4 text-sm font-semibold"
              >
                {DOWNLOADS_EMPTY_STATE.actionLabel}
              </button>
            }
          />
        ) : (
          <div
            className="mx-auto w-full max-w-5xl px-6 py-4"
            data-testid="downloads-list"
            role="tabpanel"
            id="downloads-panel"
            aria-labelledby={`downloads-tab-${tab}`}
          >
            {tab === 'downloading' ? (
            <section className="min-w-0 rounded-card bg-surface-raised/40 p-3" data-testid="downloads-column-downloading">
              <div className="mb-3 flex items-baseline justify-between gap-2 px-1">
                <h2 className="text-sm font-semibold">Downloading</h2>
                <span className="text-xs tabular-nums text-text-subtle" data-testid="downloads-downloading-count">
                  {activeQueue.length} {activeQueue.length === 1 ? 'chapter' : 'chapters'}
                </span>
              </div>
              {activeQueue.length === 0 ? (
                <p className="px-1 py-6 text-center text-xs text-text-subtle">
                  Nothing in the queue right now.
                </p>
              ) : null}
              {activeQueue.map((item) => {
                const index = queue.indexOf(item)
                const up = moveTarget(queue, item.chapter.id, 'up')
              const down = moveTarget(queue, item.chapter.id, 'down')
              return (
                <div
                  key={item.chapter.id}
                  data-testid={`download-${item.chapter.id}`}
                  className="mb-2 rounded-card bg-surface-raised p-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {item.chapter.manga.title} · {item.chapter.name}
                      </p>
                      <p className="mt-0.5 text-xs text-text-subtle">
                        #{index + 1} · {item.state} · {Math.round(item.progress)}%
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        data-testid={`download-up-${item.chapter.id}`}
                        aria-label={`Move ${item.chapter.name} earlier`}
                        title="Move earlier in the queue"
                        disabled={up === null}
                        onClick={() => {
                          if (up === null) return
                          void write(
                            window.api.downloadsReorder(item.chapter.id, up),
                            'Could not reorder that download'
                          )
                        }}
                        className="hit-target rounded-pill border border-border px-2 py-1 text-xs text-text-muted transition-colors hover:border-accent disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        Up
                      </button>
                      <button
                        type="button"
                        data-testid={`download-down-${item.chapter.id}`}
                        aria-label={`Move ${item.chapter.name} later`}
                        title="Move later in the queue"
                        disabled={down === null}
                        onClick={() => {
                          if (down === null) return
                          void write(
                            window.api.downloadsReorder(item.chapter.id, down),
                            'Could not reorder that download'
                          )
                        }}
                        className="hit-target rounded-pill border border-border px-2 py-1 text-xs text-text-muted transition-colors hover:border-accent disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        Down
                      </button>
                      {item.state === 'ERROR' ? (
                        <button
                          type="button"
                          data-testid={`download-retry-${item.chapter.id}`}
                          onClick={() => void retry(item.chapter.id)}
                          className="hit-target rounded-pill border border-warning/50 px-2.5 py-1 text-xs text-warning transition-colors hover:border-warning"
                        >
                          Retry
                        </button>
                      ) : null}
                      <button
                        type="button"
                        data-testid={`download-remove-${item.chapter.id}`}
                        aria-label={`Remove ${item.chapter.name} from the queue`}
                        onClick={() =>
                          void write(
                            window.api.downloadsDequeue(item.chapter.id),
                            'Could not remove that download'
                          )
                        }
                        className="hit-target rounded-pill border border-border px-2.5 py-1 text-xs text-text-muted hover:border-accent"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                  <div className="mt-2 h-1 overflow-hidden rounded-pill bg-black/30">
                    <div
                      className="h-full bg-accent transition-[width] duration-200"
                      style={{ width: `${Math.min(100, Math.max(0, item.progress))}%` }}
                    />
                  </div>
                </div>
                )
              })}
            </section>
            ) : null}

            {tab === 'downloaded' ? (
            <section className="min-w-0 rounded-card bg-surface-raised/40 p-3" data-testid="downloads-column-downloaded">
              <div className="mb-3 flex items-baseline justify-between gap-2 px-1">
                <h2 className="text-sm font-semibold">Downloaded</h2>
                <span className="text-xs tabular-nums text-text-subtle" data-testid="downloads-downloaded-count">
                  {storedChapters.length} {storedChapters.length === 1 ? 'chapter' : 'chapters'}
                </span>
              </div>
              {storedGroups.length === 0 ? (
                <p className="px-1 py-6 text-center text-xs text-text-subtle">
                  No chapters stored on this device yet.
                </p>
              ) : null}
              {storedGroups.map((group) => (
                <div
                  key={group.mangaId}
                  data-testid={`downloads-stored-${group.mangaId}`}
                  className="mb-2 rounded-card bg-surface-raised p-3"
                >
                  <p className="truncate text-sm font-medium" title={group.title}>
                    {group.title}
                  </p>
                  <p className="mt-0.5 text-xs text-text-subtle">
                    {group.chapters.length} {group.chapters.length === 1 ? 'chapter' : 'chapters'} stored
                  </p>
                  <ul className="mt-2 max-h-40 space-y-0.5 overflow-y-auto text-xs text-text-muted">
                    {group.chapters.map((chapter) => (
                      <li key={chapter.id} className="truncate" title={chapter.name}>
                        {chapter.chapterNumber === null ? chapter.name : `#${chapter.chapterNumber} · ${chapter.name}`}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
            ) : null}
          </div>
        )}
      </div>
    </div>
  )
}
