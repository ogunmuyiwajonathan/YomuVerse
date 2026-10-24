import { Skeleton } from '@/components/Skeleton'

/**
 * Extensions while the catalogue loads. The engine walks every configured store on a cold
 * start, so this is not instant; keeping the card grid in place means the list does not jump
 * from one column to three when the rows land.
 */
export function ExtensionsSkeleton({ mode }: { mode: 'list' | 'grid' }) {
  return (
    <div data-testid="extensions-skeleton" aria-hidden="true">
      {mode === 'grid' ? (
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="rounded-card bg-surface-raised p-4">
              <div className="flex items-center gap-3">
                <Skeleton width={40} height={40} radius="card" />
                <div className="flex-1">
                  <Skeleton height={12} width="70%" />
                  <Skeleton className="mt-2" height={10} width="45%" />
                </div>
              </div>
              <Skeleton className="mt-4" height={30} width={92} radius="pill" />
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          {Array.from({ length: 6 }, (_, index) => (
            <div
              key={index}
              className="flex items-center gap-3 rounded-card bg-surface-raised p-3"
            >
              <Skeleton width={36} height={36} radius="card" />
              <div className="flex-1">
                <Skeleton height={12} width="38%" />
                <Skeleton className="mt-2" height={10} width="22%" />
              </div>
              <Skeleton width={72} height={28} radius="pill" />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
