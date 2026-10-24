import { useState } from 'react'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { EmptyState } from '@/components/EmptyState'
import { ErrorState } from '@/components/ErrorState'
import { Skeleton } from '@/components/Skeleton'
import { TimeoutBoundary } from '@/components/TimeoutBoundary'
import { WindowBar } from '@/components/WindowBar'
import { toast } from '@/store/toasts'

function Row({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="card p-5">
      <h2 className="mb-1 text-sm font-semibold">{title}</h2>
      <p className="mb-4 text-xs text-text-subtle">{title}</p>
      {children}
    </section>
  )
}

/**
 * Hidden developer route. Every screen in the app must build its states from these
 * components (FR-UI-01), so they are all visible in one place.
 */
export function DevComponents() {
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  // Every load attempt gets a fresh key: TimeoutBoundary remembers that it timed out and only a
  // remount clears that, so reusing a key would show the stale error instead of a new skeleton.
  const [attempt, setAttempt] = useState(0)

  return (
    <div className="flex h-full flex-col">
      <WindowBar className="flex-col items-start justify-center gap-0 border-b border-border px-6">
        <h1 className="text-lg font-semibold">Shared components</h1>
        <p className="font-mono text-xs text-text-subtle">/dev/components</p>
      </WindowBar>

      <div className="grid min-h-0 flex-1 grid-cols-2 gap-4 overflow-y-auto p-6">
        <Row title="Skeleton (FR-UI-01)">
          <div className="flex flex-col gap-3">
            <Skeleton height={18} width="60%" />
            <Skeleton height={12} width="40%" />
            <Skeleton height={96} radius="card" />
            <Skeleton height={28} width={120} radius="pill" />
          </div>
        </Row>

        <Row title="EmptyState (FR-UI-01)">
          <EmptyState
            title="Nothing in your library yet"
            description="Install an extension, then browse a source to add your first title."
            action={
              <button
                type="button"
                onClick={() => toast.info('Placeholder action')}
                className="hit-target btn-primary cursor-pointer rounded-pill px-4 text-sm font-semibold"
              >
                Browse sources
              </button>
            }
          />
        </Row>

        <Row title="ErrorState with Retry (FR-UI-01)">
          <ErrorState
            title="Source unavailable"
            message="Install the extension to browse this source."
            onRetry={() => toast.info('Retrying…')}
            actionLabel="Open Extensions"
            actionTo="/extensions"
          />
        </Row>

        <Row title="ConfirmDialog (FR-UI-02)">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              className="hit-target cursor-pointer rounded-pill bg-danger px-4 text-sm font-semibold text-bg"
            >
              Delete downloads
            </button>
            <button
              type="button"
              onClick={() => toast.success('Backup created', 'yomuverse-backup.zip')}
              className="hit-target btn-primary cursor-pointer rounded-pill px-4 text-sm font-semibold"
            >
              Create backup
            </button>
          </div>
        </Row>

        <Row title="Toast (FR-UI-03)">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => toast.info('Extension index updated')}
              className="hit-target cursor-pointer rounded-pill border border-border px-3 text-sm"
            >
              Info
            </button>
            <button
              type="button"
              onClick={() => toast.success('Extension installed', 'MangaDex 1.6.0')}
              className="hit-target cursor-pointer rounded-pill border border-border px-3 text-sm"
            >
              Success
            </button>
            <button
              type="button"
              onClick={() => toast.error('Engine stopped', 'Retry from Settings › Advanced')}
              className="hit-target cursor-pointer rounded-pill border border-border px-3 text-sm"
            >
              Error
            </button>
          </div>
        </Row>

        <Row title="Timeout: skeleton becomes ErrorState (NFR-01)">
          <p className="mb-3 text-xs text-text-muted">
            A skeleton that outlasts the timeout turns into a recoverable error instead of
            spinning forever. Short timeout here so the behaviour is visible.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setAttempt((n) => n + 1)
                setLoading(true)
              }}
              className="hit-target cursor-pointer rounded-pill border border-border px-3 text-sm"
            >
              Start loading (3s timeout)
            </button>
            <button
              type="button"
              onClick={() => setLoading(false)}
              className="hit-target cursor-pointer rounded-pill border border-border px-3 text-sm"
            >
              Resolve
            </button>
          </div>
          <div className="mt-4">
            <TimeoutBoundary
              key={attempt}
              waiting={loading}
              timeoutMs={3000}
              onRetry={() => {
                setAttempt((n) => n + 1)
                setLoading(true)
              }}
              timeoutTitle="The engine is taking too long"
              timeoutMessage="NFR-01 budgets 20 seconds for engine-ready, with a 60 second hard timeout."
            >
              <p className="text-sm text-success">Loaded.</p>
            </TimeoutBoundary>
          </div>
        </Row>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Delete all downloads?"
        description="Downloaded chapters will be removed from disk. This cannot be undone."
        confirmLabel="Delete"
        destructive
        onConfirm={() => {
          setConfirmOpen(false)
          toast.success('Downloads deleted')
        }}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  )
}
