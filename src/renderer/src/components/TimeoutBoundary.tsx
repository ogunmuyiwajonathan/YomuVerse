import { useEffect, useState, type ReactNode } from 'react'
import { ErrorState } from './ErrorState'
import { Skeleton } from './Skeleton'

interface TimeoutBoundaryProps {
  /** True while the data is still loading. */
  loading: boolean
  children: ReactNode
  /** After this long, a still-loading skeleton becomes an ErrorState with Retry. */
  timeoutMs?: number
  onRetry: () => void
  timeoutTitle?: string
  timeoutMessage?: string
}

/**
 * A skeleton that never resolves must not spin forever — the engine can fail to start, and a
 * permanent shimmer is the worst possible feedback (NFR-01, SYS-03, FR-UI-01).
 *
 * IMPORTANT: give this component a new `key` for every load attempt. A timeout is remembered in
 * state and the component cannot clear it itself (calling setState in an effect is a lint error
 * — react-hooks/set-state-in-effect), so reusing a key after a timeout shows the stale error
 * immediately on the next load instead of a fresh skeleton.
 */
export function TimeoutBoundary({
  loading,
  children,
  timeoutMs = 25_000,
  onRetry,
  timeoutTitle = 'Still loading',
  timeoutMessage = 'This is taking longer than expected.'
}: TimeoutBoundaryProps) {
  const [timedOut, setTimedOut] = useState(false)

  useEffect(() => {
    if (!loading) return
    // setState lives in the timer callback, not the effect body: the timer is the external
    // system this effect is synchronising with.
    const t = setTimeout(() => setTimedOut(true), timeoutMs)
    return () => clearTimeout(t)
  }, [loading, timeoutMs])

  if (!loading) return <>{children}</>

  if (timedOut) {
    return (
      <ErrorState
        title={timeoutTitle}
        message={timeoutMessage}
        onRetry={() => {
          setTimedOut(false)
          onRetry()
        }}
      />
    )
  }

  return (
    <div className="flex flex-col gap-3 p-6" data-testid="loading-skeleton">
      <Skeleton height={20} width="35%" />
      <Skeleton height={12} width="60%" />
      <div className="mt-2 grid grid-cols-3 gap-3">
        <Skeleton height={120} radius="card" />
        <Skeleton height={120} radius="card" />
        <Skeleton height={120} radius="card" />
      </div>
    </div>
  )
}
