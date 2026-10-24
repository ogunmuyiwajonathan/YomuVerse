import { Skeleton } from '@/components/Skeleton'

/**
 * Details while it waits: the cover, the title block and the chapter rows in their real places.
 * The engine has to fetch the title from the source before it can answer, so this is the screen
 * the owner stares at the longest.
 */
export function DetailsSkeleton() {
  return (
    <div data-testid="details-skeleton" aria-hidden="true">
      <div className="flex flex-col gap-6 sm:flex-row">
        {/* The box owns the aspect ratio; the skeleton fills it. `Skeleton` writes inline
            width/height, so asking it for `aspect-[2/3]` alone would pin it to 16 px tall. */}
        <div className="aspect-[2/3] w-44 shrink-0 md:w-56">
          <Skeleton width="100%" height="100%" radius="card" />
        </div>
        <div className="min-w-0 flex-1">
          <Skeleton height={26} width="60%" />
          <Skeleton className="mt-3" height={12} width="35%" />
          <div className="mt-4 flex flex-wrap gap-2">
            <Skeleton width={92} height={26} radius="pill" />
            <Skeleton width={110} height={26} radius="pill" />
            <Skeleton width={78} height={26} radius="pill" />
          </div>
          <div className="mt-5 space-y-2">
            <Skeleton height={11} width="100%" />
            <Skeleton height={11} width="96%" />
            <Skeleton height={11} width="88%" />
            <Skeleton height={11} width="52%" />
          </div>
        </div>
      </div>

      <div className="mt-8">
        <div className="mb-3 flex items-center justify-between">
          <Skeleton height={16} width={96} />
          <Skeleton height={14} width={64} />
        </div>
        <div className="space-y-2">
          {Array.from({ length: 6 }, (_, index) => (
            <div
              key={index}
              className="flex items-center justify-between rounded-card bg-surface-raised px-4 py-3"
            >
              <Skeleton height={12} width="38%" />
              <Skeleton height={10} width="14%" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
