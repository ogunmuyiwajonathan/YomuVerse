import { BarChart3 } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { STATISTICS_EMPTY_STATE } from '@/features/empty-states'
import { EmptyState } from '@/components/EmptyState'
import { TopBar } from '@/components/TopBar'

/** Stage 7 ships analytics; this is its designed empty state. */
export function StatisticsScreen() {
  const navigate = useNavigate()
  return (
    <div className="flex h-full flex-col">
      <TopBar title="Statistics" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <EmptyState
          title={STATISTICS_EMPTY_STATE.title}
          description={STATISTICS_EMPTY_STATE.description}
          glyph={<BarChart3 aria-hidden="true" className="size-7" />}
          action={
            <button
              type="button"
              onClick={() => navigate(STATISTICS_EMPTY_STATE.actionTo)}
              className="hit-target btn-primary cursor-pointer rounded-pill px-4 text-sm font-semibold"
            >
              {STATISTICS_EMPTY_STATE.actionLabel}
            </button>
          }
        />
      </div>
    </div>
  )
}
