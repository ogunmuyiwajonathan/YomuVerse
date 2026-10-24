import type { ReactNode } from 'react'

import { SCREEN_LOAD_TIMEOUT_MS } from '@shared/config'
import { useSlowLoad } from '@/lib/useSlowLoad'

import { ErrorState } from './ErrorState'
import { Skeleton } from './Skeleton'

interface TimeoutBoundaryProps {
  /** True while the screen has no answer yet — including "the engine is still booting". */
  waiting: boolean
  /** The screen's own skeleton, shaped like the content it replaces. */
  skeleton?: ReactNode
  /** Fresh window starts when this runs, then the caller refetches. */
  onRetry: () => void
  timeoutMs?: number
  timeoutTitle?: string
  timeoutMessage?: string
  children: ReactNode
}

/**
 * A skeleton that never resolves must not shimmer forever — the engine can fail to start, and
 * an endless placeholder is the worst possible feedback (NFR-01, SYS-03, FR-UI-01).
 *
 * One state at a time: while waiting it renders the skeleton, and past the timeout it renders
 * the failure — never both. That double render was a real defect: a screen showed "The library
 * engine isn't ready" above "Loading…" because the error branch and the loading branch were
 * independent conditions.
 *
 * Screens that know what they look like pass `skeleton`; the default block is a fallback for
 * one-off surfaces and the component gallery.
 */
export function TimeoutBoundary({
  waiting,
  skeleton,
  onRetry,
  timeoutMs = SCREEN_LOAD_TIMEOUT_MS,
  timeoutTitle = 'This is taking longer than usual',
  timeoutMessage = 'The engine has not answered yet. Retry, and it will ask again.',
  children
}: TimeoutBoundaryProps) {
  const { slow, reset } = useSlowLoad(waiting, timeoutMs)

  if (!waiting) return <>{children}</>

  if (slow) {
    return (
      <ErrorState
        title={timeoutTitle}
        message={timeoutMessage}
        onRetry={() => {
          reset()
          onRetry()
        }}
      />
    )
  }

  return (
    <>
      {skeleton ?? (
        <div className="flex flex-col gap-3 p-6" data-testid="loading-skeleton">
          <Skeleton height={20} width="35%" />
          <Skeleton height={12} width="60%" />
          <div className="mt-2 grid grid-cols-3 gap-3">
            <Skeleton height={120} radius="card" />
            <Skeleton height={120} radius="card" />
            <Skeleton height={120} radius="card" />
          </div>
        </div>
      )}
    </>
  )
}
