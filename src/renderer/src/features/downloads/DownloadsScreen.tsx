import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { DOWNLOADS_EMPTY_STATE } from '@/features/empty-states'
import { EmptyState } from '@/components/EmptyState'
import { PageBanner } from '@/components/PageBanner'
import { ScreenHeader } from '@/components/ScreenHeader'
import { WindowBar } from '@/components/WindowBar'
import { toast } from '@/store/toasts'

/** FR-DL-01: the engine-owned download queue, polled while the screen is open. */
export function DownloadsScreen() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const status = useQuery({
    queryKey: ['downloads'],
    queryFn: () => window.api.downloadsStatus(),
    refetchInterval: 3000
  })
  const queue = status.data?.ok ? status.data.data.queue : []
  const started = status.data?.ok ? status.data.data.state === 'STARTED' : false

  const write = async (run: Promise<{ ok: boolean; error?: { message: string } }>, message: string) => {
    const result = await run
    if (!result.ok) {
      toast.error(message, result.error?.message ?? '')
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
          <div className="mt-4 flex items-center gap-2" data-testid="downloads-controls">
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
            <span className="text-xs text-text-subtle" data-testid="downloads-state">
              {started ? 'Running' : 'Paused'}
            </span>
          </div>
        </div>

        {queue.length === 0 ? (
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
          <div className="mx-auto w-full max-w-5xl px-6 py-4" data-testid="downloads-list">
            {queue.map((item) => (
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
                      #{item.position} · {item.state} · {Math.round(item.progress)}%
                    </p>
                  </div>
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
                <div className="mt-2 h-1 overflow-hidden rounded-pill bg-black/30">
                  <div
                    className="h-full bg-accent transition-[width] duration-200"
                    style={{ width: `${Math.min(100, Math.max(0, item.progress))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
