import { History } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { RECENT_EMPTY_STATE } from '@/features/empty-states'
import { EmptyState } from '@/components/EmptyState'
import { TopBar } from '@/components/TopBar'

/** Stage 4 ships recents; this is its designed empty state. */
export function RecentScreen() {
  const navigate = useNavigate()
  return (
    <div className="flex h-full flex-col">
      <TopBar title="Recent" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <EmptyState
          title={RECENT_EMPTY_STATE.title}
          description={RECENT_EMPTY_STATE.description}
          glyph={<History aria-hidden="true" className="size-7" />}
          action={
            <button
              type="button"
              onClick={() => navigate(RECENT_EMPTY_STATE.actionTo)}
              className="hit-target btn-primary cursor-pointer rounded-pill px-4 text-sm font-semibold"
            >
              {RECENT_EMPTY_STATE.actionLabel}
            </button>
          }
        />
      </div>
    </div>
  )
}
