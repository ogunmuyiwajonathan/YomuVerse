import { EmptyState } from '@/components/EmptyState'
import { Skeleton } from '@/components/Skeleton'

interface PagePlaceholderProps {
  title: string
  route: string
  stage: string
  note?: string
}

/**
 * Stage 0 ships a real shell, so every sidebar route needs a page that renders inside the
 * shared layout and shows honest loading/empty states (FR-UI-01).
 */
export function PagePlaceholder({ title, route, stage, note }: PagePlaceholderProps) {
  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center justify-between border-b border-border px-6 py-4">
        <div>
          <h1 className="text-lg font-semibold">{title}</h1>
          <p className="font-mono text-xs text-text-subtle">{route}</p>
        </div>
        <span className="chip border border-border px-3 py-1 text-xs text-text-muted">
          {stage}
        </span>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <EmptyState
          title={`${title} is not built yet`}
          description={note ?? 'This screen is part of the shell created in Stage 0.'}
          action={
            <div className="mt-2 flex w-full max-w-sm flex-col gap-2">
              <Skeleton height={12} width="70%" />
              <Skeleton height={12} width="45%" />
            </div>
          }
        />
      </div>
    </div>
  )
}
