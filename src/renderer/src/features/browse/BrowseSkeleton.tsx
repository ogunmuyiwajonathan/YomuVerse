import { Skeleton } from '@/components/Skeleton'

/**
 * Browse while it waits, shaped like Browse when it is done (FR-UI-01).
 *
 * The point of matching the layout is that nothing jumps: the cover boxes keep their 2:3
 * aspect and the grid keeps its columns, so when the rows arrive the page is already in the
 * right place. A centred spinner plus "Loading…" told the owner nothing about what was coming
 * and collapsed the whole screen for a second.
 */
export function BrowseSkeleton({ mode }: { mode: 'list' | 'grid' }) {
  return (
    <div data-testid="browse-skeleton" aria-hidden="true">
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Skeleton width={220} height={38} radius="pill" />
        <Skeleton width={104} height={32} radius="pill" />
        <Skeleton width={82} height={32} radius="pill" />
        <Skeleton width={88} height={32} radius="pill" />
      </div>

      <div className="mb-3 flex items-center justify-between">
        <Skeleton width={112} height={34} radius="pill" />
        <Skeleton width={64} height={20} radius="pill" />
      </div>

      {mode === 'grid' ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 8 }, (_, index) => (
            <div
              key={index}
              className="relative overflow-hidden rounded-card bg-surface-raised"
            >
              {/* The real card draws its title inside the cover's bottom gradient, so the
                  placeholder holds the same 2:3 box and puts the two text lines where they land. */}
              <div className="aspect-[2/3] w-full animate-pulse bg-surface-raised" />
              <div className="absolute inset-x-0 bottom-0 p-2.5">
                <Skeleton height={11} width="82%" />
                <Skeleton className="mt-1.5" height={9} width="48%" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {Array.from({ length: 7 }, (_, index) => (
            <div
              key={index}
              className="flex items-center gap-3 rounded-card bg-surface-raised p-3"
            >
              <Skeleton width={40} height={56} radius="card" />
              <div className="flex-1 pl-2">
                <Skeleton height={12} width="40%" />
                <Skeleton className="mt-2" height={10} width="24%" />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
